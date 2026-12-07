package main

// subscription_payments.go 实现订阅还款/续费打卡流水（/api/app 与 /api/public/v1 共用域逻辑）。
import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/router"
)

var (
	errSubscriptionPaymentInvalidCursor    = errors.New("SUBSCRIPTION_PAYMENT_INVALID_CURSOR")
	errSubscriptionPaymentAdvanceConflict  = errors.New("SUBSCRIPTION_PAYMENT_ADVANCE_CONFLICT")
	errSubscriptionPaymentAdvanceNotAllow  = errors.New("SUBSCRIPTION_PAYMENT_ADVANCE_NOT_ALLOWED")
)

type subscriptionPaymentDTO struct {
	ID             string  `json:"id"`
	SubscriptionID string  `json:"subscriptionId"`
	PaidAt         string  `json:"paidAt"`
	PeriodDate     *string `json:"periodDate,omitempty"`
	Amount         string  `json:"amount"`
	Currency       string  `json:"currency"`
	Note           *string `json:"note,omitempty"`
	Source         string  `json:"source"`
	CreatedAt      string  `json:"createdAt"`
}

type subscriptionPaymentsListResponse struct {
	Payments   []subscriptionPaymentDTO `json:"payments"`
	NextCursor *string                  `json:"nextCursor"`
	Total      int64                    `json:"total"`
}

type subscriptionPaymentCreateRequest struct {
	PaidAt                 optionalJSONField[string] `json:"paidAt"`
	PeriodDate             optionalJSONField[string] `json:"periodDate"`
	Amount                 optionalJSONField[string] `json:"amount"`
	Currency               optionalJSONField[string] `json:"currency"`
	Note                   optionalJSONField[string] `json:"note"`
	AdvanceNextBillingDate optionalJSONField[bool]   `json:"advanceNextBillingDate"`
	NextBillingDate        optionalJSONField[string] `json:"nextBillingDate"`
}

type appSubscriptionPaymentCreateResponse struct {
	Payment      subscriptionPaymentDTO     `json:"payment"`
	Subscription subscriptionDetailResponse `json:"subscription"`
}

type publicAPISubscriptionPaymentCreateResponse struct {
	Payment      subscriptionPaymentDTO        `json:"payment"`
	Subscription publicAPISubscriptionResponse `json:"subscription"`
}

type subscriptionPaymentCursorPayload struct {
	PaidAt    string `json:"paidAt"`
	CreatedAt string `json:"createdAt"`
	ID        string `json:"id"`
}

func normalizeSubscriptionPaymentRecord(app core.App, record *core.Record) error {
	userID := strings.TrimSpace(record.GetString("user"))
	subscriptionID := strings.TrimSpace(record.GetString("subscription"))
	if userID == "" || subscriptionID == "" {
		return errors.New("SUBSCRIPTION_PAYMENT_OWNER_REQUIRED")
	}
	if _, err := app.FindFirstRecordByFilter("subscriptions", "id = {:id} && user = {:user}", dbx.Params{"id": subscriptionID, "user": userID}); err != nil {
		return errors.New("SUBSCRIPTION_PAYMENT_SUBSCRIPTION_OWNER_INVALID")
	}

	paidAt := strings.TrimSpace(record.GetString("paidAt"))
	if err := requireDateOnly(paidAt, "PAID_AT"); err != nil {
		return err
	}
	record.Set("paidAt", paidAt)

	periodDate := strings.TrimSpace(record.GetString("periodDate"))
	if periodDate != "" {
		if err := requireDateOnly(periodDate, "PERIOD_DATE"); err != nil {
			return err
		}
	}
	record.Set("periodDate", periodDate)

	rawAmount, ok := record.Get("amount").(string)
	if !ok {
		return errors.New("SUBSCRIPTION_PAYMENT_AMOUNT_INVALID")
	}
	amount, err := canonicalMoneyString(rawAmount)
	if err != nil {
		return errors.New("SUBSCRIPTION_PAYMENT_AMOUNT_INVALID")
	}
	record.Set("amount", amount)

	currency := strings.ToUpper(strings.TrimSpace(record.GetString("currency")))
	if !currencyCodeRe.MatchString(currency) {
		return errors.New("CURRENCY_CODE_INVALID")
	}
	record.Set("currency", currency)

	note := strings.TrimSpace(record.GetString("note"))
	if len([]rune(note)) > maxSubscriptionPaymentNoteRunes {
		return errors.New("SUBSCRIPTION_PAYMENT_NOTE_TOO_LONG")
	}
	record.Set("note", note)

	source := strings.TrimSpace(record.GetString("source"))
	if source != subscriptionPaymentSourceManual && source != subscriptionPaymentSourceAPI {
		return errors.New("SUBSCRIPTION_PAYMENT_SOURCE_INVALID")
	}
	record.Set("source", source)

	return nil
}

func handleAppSubscriptionPaymentsList(app core.App, e *core.RequestEvent) error {
	return handleSubscriptionPaymentsList(app, e, e.Auth.Id, false)
}

func handlePublicAPISubscriptionPaymentsList(app core.App, e *core.RequestEvent) error {
	auth, err := authenticatePublicAPIRequest(app, e)
	if err != nil {
		return publicAPIAuthError(e, err)
	}
	return handleSubscriptionPaymentsList(app, e, auth.User.Id, true)
}

func handleSubscriptionPaymentsList(app core.App, e *core.RequestEvent, userID string, publicAPI bool) error {
	locale := requestLocale(e.Request)
	subscriptionID := strings.TrimSpace(e.Request.PathValue("id"))
	if _, err := findSubscriptionForPublicAPI(app, userID, subscriptionID); err != nil {
		return e.NotFoundError(serverText(locale, "subscription.notFound"), err)
	}
	limit, err := parsePositiveQueryInt(e.Request.URL.Query().Get("limit"), 50, 1, 100)
	if err != nil {
		return e.BadRequestError(serverText(locale, "common.invalidRequestParameters"), err)
	}
	response, err := subscriptionPaymentsForSubscription(app, userID, subscriptionID, limit, e.Request.URL.Query().Get("cursor"))
	if err != nil {
		if errors.Is(err, errSubscriptionPaymentInvalidCursor) {
			return e.BadRequestError(serverText(locale, "common.invalidRequestParameters"), err)
		}
		return e.InternalServerError(serverText(locale, "common.internalError"), err)
	}
	if publicAPI {
		setPublicAPIHeaders(e.Response.Header())
	}
	return apiSuccessJSON(e, http.StatusOK, response)
}

func handleSubscriptionPaymentCreate(app core.App, e *core.RequestEvent, publicAPI bool) error {
	locale := requestLocale(e.Request)
	body, err := decodeStrictJSON[subscriptionPaymentCreateRequest](e.Request, locale)
	if err != nil {
		return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
	}
	if !body.PaidAt.Set || body.PaidAt.Null || body.Amount.Null || body.Currency.Null || body.AdvanceNextBillingDate.Null || body.NextBillingDate.Null {
		return e.BadRequestError(serverText(locale, "common.invalidRequestParameters"), nil)
	}
	if body.AdvanceNextBillingDate.Set && body.AdvanceNextBillingDate.Value && body.NextBillingDate.Set {
		return apiErrorJSON(e, http.StatusBadRequest, "SUBSCRIPTION_PAYMENT_ADVANCE_CONFLICT", serverText(locale, "common.invalidRequestParameters"), nil)
	}
	subscriptionID := strings.TrimSpace(e.Request.PathValue("id"))
	var paymentRecord *core.Record
	var updatedSub *core.Record

	// 打卡流水写入与订阅下次计费日推进必须位于同一事务，避免出现只写了流水或只推进了日期的半状态。
	err = app.RunInTransaction(func(tx core.App) error {
		sub, err := tx.FindFirstRecordByFilter("subscriptions", "id = {:id} && user = {:user}", dbx.Params{"id": subscriptionID, "user": e.Auth.Id})
		if err != nil {
			return err
		}
		paymentsCollection, err := tx.FindCollectionByNameOrId("subscription_payments")
		if err != nil {
			return err
		}

		amount := moneyForRecord(sub.Get("price"))
		if body.Amount.Set {
			canonical, err := canonicalMoneyString(body.Amount.Value)
			if err != nil {
				return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
			}
			amount = canonical
		}
		currency := sub.GetString("currency")
		if body.Currency.Set {
			currency = strings.ToUpper(strings.TrimSpace(body.Currency.Value))
		}
		periodDate := ""
		if body.PeriodDate.Set && !body.PeriodDate.Null {
			periodDate = strings.TrimSpace(body.PeriodDate.Value)
		}
		note := ""
		if body.Note.Set && !body.Note.Null {
			note = strings.TrimSpace(body.Note.Value)
		}
		source := subscriptionPaymentSourceManual
		if publicAPI {
			source = subscriptionPaymentSourceAPI
		}

		payment := core.NewRecord(paymentsCollection)
		payment.Set("user", e.Auth.Id)
		payment.Set("subscription", sub.Id)
		payment.Set("paidAt", strings.TrimSpace(body.PaidAt.Value))
		payment.Set("periodDate", periodDate)
		payment.Set("amount", amount)
		payment.Set("currency", currency)
		payment.Set("note", note)
		payment.Set("source", source)

		if err := tx.Validate(payment); err != nil {
			return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
		}
		if err := tx.SaveNoValidate(payment); err != nil {
			return err
		}

		if (body.AdvanceNextBillingDate.Set && body.AdvanceNextBillingDate.Value) || body.NextBillingDate.Set {
			var nextDate string
			if body.AdvanceNextBillingDate.Set && body.AdvanceNextBillingDate.Value {
				if sub.GetString("billingCycle") == "one-time" {
					return errSubscriptionPaymentAdvanceNotAllow
				}
				advanced, err := advanceBillingDateByOneCycle(subscriptionRenewalInputFromRecord(sub))
				if err != nil {
					return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
				}
				nextDate = advanced
			} else {
				nextDate = strings.TrimSpace(body.NextBillingDate.Value)
				if err := requireDateOnly(nextDate, "NEXT_BILLING_DATE"); err != nil {
					return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
				}
			}
			sub.Set("nextBillingDate", nextDate)
			if sub.GetString("status") == "expired" {
				today := todayDateOnly(time.Now(), currentUserSettingsTimezone(tx, e.Auth))
				if nextDate >= today {
					sub.Set("status", "active")
				}
			}
			if err := tx.Validate(sub); err != nil {
				return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
			}
			if err := tx.SaveNoValidate(sub); err != nil {
				return err
			}
		}

		paymentRecord = payment
		updatedSub = sub
		return nil
	})
	if errors.Is(err, sql.ErrNoRows) {
		return e.NotFoundError(serverText(locale, "subscription.notFound"), err)
	}
	if errors.Is(err, errSubscriptionPaymentAdvanceNotAllow) {
		return apiErrorJSON(e, http.StatusBadRequest, "SUBSCRIPTION_PAYMENT_ADVANCE_NOT_ALLOWED", serverText(locale, "common.invalidRequestParameters"), nil)
	}
	if err != nil {
		var apiErr *router.ApiError
		if errors.As(err, &apiErr) {
			return err
		}
		return e.InternalServerError(serverText(locale, "common.internalError"), err)
	}
	if publicAPI {
		setPublicAPIHeaders(e.Response.Header())
		return apiSuccessJSON(e, http.StatusCreated, publicAPISubscriptionPaymentCreateResponse{
			Payment:      subscriptionPaymentDTOFromRecord(paymentRecord),
			Subscription: publicAPISubscriptionFromRecord(updatedSub),
		})
	}
	return apiSuccessJSON(e, http.StatusCreated, appSubscriptionPaymentCreateResponse{
		Payment:      subscriptionPaymentDTOFromRecord(paymentRecord),
		Subscription: subscriptionAPIFromRecord(updatedSub),
	})
}

func subscriptionPaymentsForSubscription(app core.App, userID string, subscriptionID string, limit int, rawCursor string) (subscriptionPaymentsListResponse, error) {
	filter := "user = {:user} && subscription = {:subscription}"
	params := dbx.Params{"user": userID, "subscription": subscriptionID}
	if cursorText := strings.TrimSpace(rawCursor); cursorText != "" {
		cursor, err := parseSubscriptionPaymentCursor(cursorText)
		if err != nil {
			return subscriptionPaymentsListResponse{}, errSubscriptionPaymentInvalidCursor
		}
		filter = "user = {:user} && subscription = {:subscription} && (paidAt < {:paidAt} || (paidAt = {:paidAt} && (created < {:createdAt} || (created = {:createdAt} && id < {:id}))))"
		params["paidAt"] = cursor.PaidAt
		params["createdAt"] = cursor.CreatedAt
		params["id"] = cursor.ID
	}
	rows, err := app.FindRecordsByFilter("subscription_payments", filter, "-paidAt,-created,-id", limit+1, 0, params)
	if err != nil {
		return subscriptionPaymentsListResponse{}, err
	}
	pageRows := rows
	var nextCursor *string
	if len(rows) > limit {
		pageRows = rows[:limit]
		encoded := encodeSubscriptionPaymentCursor(pageRows[len(pageRows)-1])
		nextCursor = &encoded
	}
	payments := make([]subscriptionPaymentDTO, 0, len(pageRows))
	for _, record := range pageRows {
		payments = append(payments, subscriptionPaymentDTOFromRecord(record))
	}
	total, err := app.CountRecords("subscription_payments", dbx.HashExp{"user": userID, "subscription": subscriptionID})
	if err != nil {
		return subscriptionPaymentsListResponse{}, err
	}
	return subscriptionPaymentsListResponse{
		Payments:   payments,
		NextCursor: nextCursor,
		Total:      total,
	}, nil
}

func subscriptionPaymentDTOFromRecord(record *core.Record) subscriptionPaymentDTO {
	return subscriptionPaymentDTO{
		ID:             record.Id,
		SubscriptionID: record.GetString("subscription"),
		PaidAt:         record.GetString("paidAt"),
		PeriodDate:     trimmedSubscriptionString(record.GetString("periodDate")),
		Amount:         moneyForRecord(record.Get("amount")),
		Currency:       record.GetString("currency"),
		Note:           trimmedSubscriptionString(record.GetString("note")),
		Source:         record.GetString("source"),
		CreatedAt:      recordTimeString(record, "created"),
	}
}

func parseSubscriptionPaymentCursor(value string) (subscriptionPaymentCursorPayload, error) {
	var cursor subscriptionPaymentCursorPayload
	data, err := base64.StdEncoding.DecodeString(value)
	if err != nil {
		return cursor, err
	}
	if err := json.Unmarshal(data, &cursor); err != nil {
		return cursor, err
	}
	if !isValidDateOnly(cursor.PaidAt) || strings.TrimSpace(cursor.CreatedAt) == "" || strings.TrimSpace(cursor.ID) == "" {
		return cursor, errors.New("invalid cursor")
	}
	return cursor, nil
}

func encodeSubscriptionPaymentCursor(record *core.Record) string {
	cursor := subscriptionPaymentCursorPayload{
		PaidAt:    record.GetString("paidAt"),
		CreatedAt: record.GetDateTime("created").String(),
		ID:        record.Id,
	}
	data, _ := json.Marshal(cursor)
	return base64.StdEncoding.EncodeToString(data)
}
