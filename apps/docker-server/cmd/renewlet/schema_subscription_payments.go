package main

import (
	"errors"
	"strings"

	"github.com/pocketbase/pocketbase/core"
)

const (
	merchantAutoRenewEnabled  = "enabled"
	merchantAutoRenewDisabled = "disabled"
	merchantAutoRenewUnknown  = "unknown"

	subscriptionPaymentSourceManual = "manual"
	subscriptionPaymentSourceAPI    = "api"
	maxSubscriptionPaymentNoteRunes = 1000
)

func ensureSubscriptionPaymentsCollection(app core.App, users *core.Collection) error {
	subscriptions, err := app.FindCollectionByNameOrId("subscriptions")
	if err != nil {
		return err
	}
	return ensureCollection(app, "subscription_payments", func(c *core.Collection) error {
		ownerRules(c)
		fields := []core.Field{
			userRelation(users),
			&core.RelationField{
				Name:          "subscription",
				CollectionId:  subscriptions.Id,
				CascadeDelete: true,
				MinSelect:     1,
				MaxSelect:     1,
				Required:      true,
			},
			&core.TextField{Name: "paidAt", Required: true, Max: 10, Pattern: `^\d{4}-\d{2}-\d{2}$`},
			&core.TextField{Name: "periodDate", Max: 10, Pattern: `^$|^\d{4}-\d{2}-\d{2}$`},
			&core.TextField{Name: "amount", Required: true, Max: 32},
			&core.TextField{Name: "currency", Required: true, Max: 8, Pattern: `^[A-Z]{3}$`},
			&core.TextField{Name: "note", Max: maxSubscriptionPaymentNoteRunes},
			&core.SelectField{Name: "source", Required: true, Values: []string{subscriptionPaymentSourceManual, subscriptionPaymentSourceAPI}},
		}
		for _, field := range fields {
			if err := upsertField(c, field); err != nil {
				return err
			}
		}
		if err := ensureAutodates(c); err != nil {
			return err
		}
		c.AddIndex("idx_subscription_payments_sub_paid_at", false, "user, subscription, paidAt DESC, created DESC, id DESC", "")
		c.AddIndex("idx_subscription_payments_user_paid_at", false, "user, paidAt DESC, created DESC, id DESC", "")
		return nil
	})
}

func migrateSubscriptionMerchantAutoRenew(app core.App) error {
	_, err := app.DB().NewQuery(`UPDATE subscriptions SET merchantAutoRenew = 'unknown'
		WHERE TRIM(COALESCE(merchantAutoRenew, '')) = ''`).Execute()
	return err
}

func normalizeMerchantAutoRenew(value string) (string, error) {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return merchantAutoRenewUnknown, nil
	}
	switch trimmed {
	case merchantAutoRenewEnabled, merchantAutoRenewDisabled, merchantAutoRenewUnknown:
		return trimmed, nil
	default:
		return "", errors.New("MERCHANT_AUTO_RENEW_INVALID")
	}
}

func merchantAutoRenewForRead(value string) string {
	normalized, err := normalizeMerchantAutoRenew(value)
	if err != nil {
		return merchantAutoRenewUnknown
	}
	return normalized
}
