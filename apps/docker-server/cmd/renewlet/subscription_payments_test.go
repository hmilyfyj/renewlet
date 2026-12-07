package main

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/pocketbase/dbx"
)

func TestSubscriptionMerchantAutoRenewMigrationAndValidation(t *testing.T) {
	app := newSchemaTestApp(t)
	if err := ensureSchema(app); err != nil {
		t.Fatal(err)
	}
	registerRecordHooks(app)
	user, _ := createRouteTestUser(t, app, "merchant-auto-renew")
	sub := createRouteTestSubscription(t, app, user.Id, map[string]interface{}{
		"name":            "Legacy Sub",
		"nextBillingDate": "2027-02-01",
	})

	// Simulate a pre-upgrade row with empty merchantAutoRenew column.
	if _, err := app.DB().NewQuery(`UPDATE subscriptions SET merchantAutoRenew = '' WHERE id = {:id}`).
		Bind(dbx.Params{"id": sub.Id}).Execute(); err != nil {
		t.Fatal(err)
	}
	if _, err := app.DB().NewQuery(`DELETE FROM `+schemaDataMigrationsTable+` WHERE name = {:name}`).
		Bind(dbx.Params{"name": "subscription_merchant_auto_renew_v1"}).Execute(); err != nil {
		t.Fatal(err)
	}

	if err := ensureSchema(app); err != nil {
		t.Fatal(err)
	}
	reloaded, err := app.FindRecordById("subscriptions", sub.Id)
	if err != nil {
		t.Fatal(err)
	}
	if got := reloaded.GetString("merchantAutoRenew"); got != merchantAutoRenewUnknown {
		t.Fatalf("expected migrated merchantAutoRenew=%q, got %q", merchantAutoRenewUnknown, got)
	}
	if reloaded.GetString("name") != "Legacy Sub" || reloaded.GetString("nextBillingDate") != "2027-02-01" {
		t.Fatalf("migration must preserve existing fields: name=%q nextBillingDate=%q", reloaded.GetString("name"), reloaded.GetString("nextBillingDate"))
	}

	reloaded.Set("merchantAutoRenew", "bogus")
	if err := app.Validate(reloaded); err == nil {
		t.Fatal("expected invalid merchantAutoRenew value to fail validation")
	}
}

func TestSubscriptionPaymentHistoryAndAdvanceLogic(t *testing.T) {
	app := newSchemaTestApp(t)
	if err := ensureSchema(app); err != nil {
		t.Fatal(err)
	}
	registerRecordHooks(app)
	user, session := createRouteTestUser(t, app, "payment-history")
	_, otherSession := createRouteTestUser(t, app, "payment-history-other")

	sub := createRouteTestSubscription(t, app, user.Id, map[string]interface{}{
		"name":                         "Card Installment",
		"price":                        "299.50",
		"currency":                     "CNY",
		"billingCycle":                 "monthly",
		"status":                       "active",
		"startDate":                    "2026-01-31",
		"nextBillingDate":              "2026-02-28",
		"autoCalculateNextBillingDate": true,
		"autoRenew":                    false,
		"merchantAutoRenew":            "disabled",
	})

	// Mutual exclusion: advanceNextBillingDate + explicit nextBillingDate must fail.
	conflictRes := serveTestRequest(t, app, http.MethodPost, "/api/app/subscriptions/"+sub.Id+"/payments",
		`{"paidAt":"2026-02-28","advanceNextBillingDate":true,"nextBillingDate":"2026-04-01"}`, session)
	if conflictRes.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on conflicting advance options, got %d: %s", conflictRes.Code, conflictRes.Body.String())
	}

	// Record payment with default amount/currency and auto-advance (end-of-month anchor clamping 01-31 -> 02-28 -> 03-31).
	createRes1 := serveTestRequest(t, app, http.MethodPost, "/api/app/subscriptions/"+sub.Id+"/payments",
		`{"paidAt":"2026-02-28","periodDate":"2026-02-28","note":"Feb paid","advanceNextBillingDate":true}`, session)
	if createRes1.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", createRes1.Code, createRes1.Body.String())
	}
	body1 := decodeAPISuccessDataForTest[appSubscriptionPaymentCreateResponse](t, createRes1.Body.Bytes())
	if body1.Payment.Amount != "299.5" || body1.Payment.Currency != "CNY" || body1.Payment.Source != "manual" {
		t.Fatalf("unexpected payment DTO: %#v", body1.Payment)
	}
	if body1.Payment.PeriodDate == nil || *body1.Payment.PeriodDate != "2026-02-28" {
		t.Fatalf("expected periodDate=2026-02-28, got %#v", body1.Payment.PeriodDate)
	}
	if body1.Subscription.NextBillingDate != "2026-03-31" {
		t.Fatalf("expected nextBillingDate to clamp to 2026-03-31, got %q", body1.Subscription.NextBillingDate)
	}

	// Record a second payment with custom amount and explicit nextBillingDate.
	createRes2 := serveTestRequest(t, app, http.MethodPost, "/api/app/subscriptions/"+sub.Id+"/payments",
		`{"paidAt":"2026-03-30","periodDate":"2026-03-31","amount":"310","currency":"CNY","note":"Mar paid early","nextBillingDate":"2026-04-30"}`, session)
	if createRes2.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", createRes2.Code, createRes2.Body.String())
	}
	body2 := decodeAPISuccessDataForTest[appSubscriptionPaymentCreateResponse](t, createRes2.Body.Bytes())
	if body2.Payment.Amount != "310" || body2.Subscription.NextBillingDate != "2026-04-30" {
		t.Fatalf("unexpected second payment result: %#v", body2)
	}

	// Explicit nextBillingDate before startDate must fail atomically without creating a payment.
	badDateRes := serveTestRequest(t, app, http.MethodPost, "/api/app/subscriptions/"+sub.Id+"/payments",
		`{"paidAt":"2026-04-01","nextBillingDate":"2025-12-01"}`, session)
	if badDateRes.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when nextBillingDate < startDate, got %d: %s", badDateRes.Code, badDateRes.Body.String())
	}

	// Record a third older payment to verify reverse chronological sort by paidAt.
	createRes3 := serveTestRequest(t, app, http.MethodPost, "/api/app/subscriptions/"+sub.Id+"/payments",
		`{"paidAt":"2026-01-31","note":"Jan backfill"}`, session)
	if createRes3.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", createRes3.Code, createRes3.Body.String())
	}

	// Paginate with limit=2 and verify order: 2026-03-30, 2026-02-28, then 2026-01-31.
	page1Res := serveTestRequest(t, app, http.MethodGet, "/api/app/subscriptions/"+sub.Id+"/payments?limit=2", "", session)
	if page1Res.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", page1Res.Code, page1Res.Body.String())
	}
	page1 := decodeAPISuccessDataForTest[subscriptionPaymentsListResponse](t, page1Res.Body.Bytes())
	if page1.Total != 3 || len(page1.Payments) != 2 || page1.NextCursor == nil {
		t.Fatalf("unexpected page1: %#v", page1)
	}
	if page1.Payments[0].PaidAt != "2026-03-30" || page1.Payments[1].PaidAt != "2026-02-28" {
		t.Fatalf("expected reverse chronological order on page1, got %#v", page1.Payments)
	}

	page2Res := serveTestRequest(t, app, http.MethodGet,
		"/api/app/subscriptions/"+sub.Id+"/payments?limit=2&cursor="+url.QueryEscape(*page1.NextCursor), "", session)
	if page2Res.Code != http.StatusOK {
		t.Fatalf("expected 200 on page2, got %d: %s", page2Res.Code, page2Res.Body.String())
	}
	page2 := decodeAPISuccessDataForTest[subscriptionPaymentsListResponse](t, page2Res.Body.Bytes())
	if page2.Total != 3 || len(page2.Payments) != 1 || page2.NextCursor != nil || page2.Payments[0].PaidAt != "2026-01-31" {
		t.Fatalf("unexpected page2: %#v", page2)
	}

	// Cross-user isolation on /api/app payments routes.
	if foreignList := serveTestRequest(t, app, http.MethodGet, "/api/app/subscriptions/"+sub.Id+"/payments", "", otherSession); foreignList.Code != http.StatusNotFound {
		t.Fatalf("expected cross-user app list 404, got %d", foreignList.Code)
	}
	if foreignCreate := serveTestRequest(t, app, http.MethodPost, "/api/app/subscriptions/"+sub.Id+"/payments", `{"paidAt":"2026-04-01"}`, otherSession); foreignCreate.Code != http.StatusNotFound {
		t.Fatalf("expected cross-user app create 404, got %d", foreignCreate.Code)
	}

	// One-time subscription cannot auto-advance nextBillingDate, but can still log a payment.
	oneTime := createRouteTestSubscription(t, app, user.Id, map[string]interface{}{
		"name":            "Lifetime License",
		"billingCycle":    "one-time",
		"startDate":       "2026-01-01",
		"nextBillingDate": "2026-01-01",
	})
	if res := serveTestRequest(t, app, http.MethodPost, "/api/app/subscriptions/"+oneTime.Id+"/payments",
		`{"paidAt":"2026-01-01","advanceNextBillingDate":true}`, session); res.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when auto-advancing one-time subscription, got %d: %s", res.Code, res.Body.String())
	}
	if res := serveTestRequest(t, app, http.MethodPost, "/api/app/subscriptions/"+oneTime.Id+"/payments",
		`{"paidAt":"2026-01-01","note":"Paid once"}`, session); res.Code != http.StatusCreated {
		t.Fatalf("expected 201 for one-time payment without advance, got %d: %s", res.Code, res.Body.String())
	}

	// Deleting the subscription cascades its payments.
	if del := serveTestRequest(t, app, http.MethodDelete, "/api/app/subscriptions/"+sub.Id, "", session); del.Code != http.StatusOK {
		t.Fatalf("expected 200 delete, got %d", del.Code)
	}
	remaining, err := app.CountRecords("subscription_payments", dbx.HashExp{"subscription": sub.Id})
	if err != nil || remaining != 0 {
		t.Fatalf("expected cascade delete of payments, remaining=%d err=%v", remaining, err)
	}
}

func TestPublicAPISubscriptionPaymentsAndVisibilityIsolation(t *testing.T) {
	app := newSchemaTestApp(t)
	if err := ensureSchema(app); err != nil {
		t.Fatal(err)
	}
	registerRecordHooks(app)
	_, ownerSession := createRouteTestUser(t, app, "public-pay-owner")
	_, otherSession := createRouteTestUser(t, app, "public-pay-other")

	request := func(method, path, body, auth string, want int) *httptest.ResponseRecorder {
		t.Helper()
		res := serveTestRequest(t, app, method, path, body, auth)
		if res.Code != want {
			t.Fatalf("%s %s: expected %d, got %d: %s", method, path, want, res.Code, res.Body.String())
		}
		return res
	}
	issueToken := func(session, body string) string {
		res := request(http.MethodPost, "/api/app/api-tokens", body, session, http.StatusCreated)
		return "Bearer " + decodeAPISuccessDataForTest[apiTokenCreateResponse](t, res.Body.Bytes()).PlainToken
	}

	readOnlyToken := issueToken(ownerSession, `{"name":"Read only"}`)
	writeToken := issueToken(ownerSession, `{"name":"Writer","allowWrite":true}`)
	otherWriteToken := issueToken(otherSession, `{"name":"Other Writer","allowWrite":true}`)

	// 1. Create hidden subscription with explicit merchantAutoRenew via Public API write token.
	createSubBody := `{"name":"AI Hidden Sub","price":"20","currency":"USD","billingCycle":"monthly","category":"ai_tools","status":"active","publicHidden":true,"merchantAutoRenew":"unknown","nextBillingDate":"2027-01-15","autoCalculateNextBillingDate":false,"reminderDays":3,"repeatReminderEnabled":false,"repeatReminderInterval":"1h","repeatReminderWindow":"72h"}`
	createdRes := request(http.MethodPost, "/api/public/v1/subscriptions", createSubBody, writeToken, http.StatusCreated)
	sub := decodeAPISuccessDataForTest[publicAPISubscriptionEnvelope](t, createdRes.Body.Bytes()).Subscription
	if !sub.PublicHidden || sub.MerchantAutoRenew != "unknown" {
		t.Fatalf("expected publicHidden=true and merchantAutoRenew=unknown, got %#v", sub)
	}

	// 2. Patch merchantAutoRenew to enabled.
	patchedRes := request(http.MethodPatch, "/api/public/v1/subscriptions/"+sub.ID, `{"merchantAutoRenew":"enabled"}`, writeToken, http.StatusOK)
	patched := decodeAPISuccessDataForTest[publicAPISubscriptionEnvelope](t, patchedRes.Body.Bytes()).Subscription
	if patched.MerchantAutoRenew != "enabled" || !patched.PublicHidden {
		t.Fatalf("expected merchantAutoRenew=enabled and publicHidden=true, got %#v", patched)
	}

	// 3. Record payment and auto-advance nextBillingDate via Public API write token.
	paymentsPath := "/api/public/v1/subscriptions/" + sub.ID + "/payments"
	payBody := `{"paidAt":"2027-01-15","periodDate":"2027-01-15","amount":"20","currency":"USD","note":"Jan API check-in","advanceNextBillingDate":true}`

	// Auth & permission boundaries.
	request(http.MethodPost, paymentsPath, payBody, ownerSession, http.StatusUnauthorized)
	request(http.MethodPost, paymentsPath, payBody, readOnlyToken, http.StatusForbidden)
	request(http.MethodPost, paymentsPath, payBody, otherWriteToken, http.StatusNotFound)
	request(http.MethodGet, paymentsPath, "", otherWriteToken, http.StatusNotFound)

	payRes := request(http.MethodPost, paymentsPath, payBody, writeToken, http.StatusCreated)
	payOut := decodeAPISuccessDataForTest[publicAPISubscriptionPaymentCreateResponse](t, payRes.Body.Bytes())
	if payOut.Payment.Source != "api" || payOut.Payment.PaidAt != "2027-01-15" || payOut.Subscription.NextBillingDate != "2027-02-15" {
		t.Fatalf("unexpected public API payment response: %#v", payOut)
	}

	// 4. Read back payments list (read-only token allowed) and subscription detail.
	listRes := request(http.MethodGet, paymentsPath+"?limit=10", "", readOnlyToken, http.StatusOK)
	listOut := decodeAPISuccessDataForTest[subscriptionPaymentsListResponse](t, listRes.Body.Bytes())
	if listOut.Total != 1 || len(listOut.Payments) != 1 || listOut.Payments[0].ID != payOut.Payment.ID {
		t.Fatalf("unexpected payment list readback: %#v", listOut)
	}

	detailRes := request(http.MethodGet, "/api/public/v1/subscriptions/"+sub.ID, "", readOnlyToken, http.StatusOK)
	detail := decodeAPISuccessDataForTest[publicAPISubscriptionEnvelope](t, detailRes.Body.Bytes()).Subscription
	if detail.NextBillingDate != "2027-02-15" || !detail.PublicHidden || detail.MerchantAutoRenew != "enabled" {
		t.Fatalf("unexpected subscription detail readback: %#v", detail)
	}
}
