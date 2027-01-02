package main

import (
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

const (
	physicalAssetStatusActive  = "active"
	physicalAssetStatusRetired = "retired"
	physicalAssetStatusSold    = "sold"

	physicalAssetImageStyleAuto    = "auto"
	physicalAssetImageStyleSticker = "sticker"
	physicalAssetImageStyleCard    = "card"

	maxPhysicalAssetImageBytes      = 5 * 1024 * 1024
	maxPhysicalAssetUploadBodyBytes = maxPhysicalAssetImageBytes + 64*1024
	maxPhysicalAssetGroupNameRunes  = 40
	maxPhysicalAssetGroupIconRunes  = 16
	maxPhysicalAssetNameRunes       = 120
	maxPhysicalAssetNotesRunes      = 2000
)

func ensurePhysicalAssetsSchema(app core.App, users *core.Collection) error {
	if err := ensurePhysicalAssetGroupsCollection(app, users); err != nil {
		return err
	}
	return ensurePhysicalAssetsCollection(app, users)
}

func ensurePhysicalAssetGroupsCollection(app core.App, users *core.Collection) error {
	return ensureCollection(app, "physical_asset_groups", func(c *core.Collection) error {
		ownerRules(c)
		minZero := 0.0
		fields := []core.Field{
			userRelation(users),
			&core.TextField{Name: "name", Required: true, Max: maxPhysicalAssetGroupNameRunes},
			&core.TextField{Name: "icon", Max: maxPhysicalAssetGroupIconRunes},
			&core.NumberField{Name: "sortOrder", OnlyInt: true, Min: &minZero},
		}
		for _, field := range fields {
			if err := upsertField(c, field); err != nil {
				return err
			}
		}
		if err := ensureAutodates(c); err != nil {
			return err
		}
		c.AddIndex("idx_physical_asset_groups_user_name_unique", true, "user, name", "")
		c.AddIndex("idx_physical_asset_groups_user_sort", false, "user, sortOrder, created, id", "")
		return nil
	})
}

func ensurePhysicalAssetsCollection(app core.App, users *core.Collection) error {
	groups, err := app.FindCollectionByNameOrId("physical_asset_groups")
	if err != nil {
		return err
	}
	return ensureCollection(app, "physical_assets", func(c *core.Collection) error {
		ownerRules(c)
		fields := []core.Field{
			userRelation(users),
			&core.TextField{Name: "name", Required: true, Max: maxPhysicalAssetNameRunes},
			&core.FileField{
				Name:      "image",
				MaxSelect: 1,
				MaxSize:   maxPhysicalAssetImageBytes,
				MimeTypes: []string{"image/png", "image/webp", "image/jpeg"},
				Protected: true,
				Required:  false,
			},
			&core.TextField{Name: "imageMimeType", Max: 100},
			&core.TextField{Name: "imageUrl", Max: maxLogoReferenceLength},
			&core.SelectField{
				Name:     "imageStyle",
				Required: true,
				Values:   []string{physicalAssetImageStyleAuto, physicalAssetImageStyleSticker, physicalAssetImageStyleCard},
			},
			&core.BoolField{Name: "hasTransparency"},
			&core.TextField{Name: "purchasePrice", Required: true, Max: 32},
			&core.TextField{Name: "currency", Required: true, Max: 8, Pattern: `^[A-Z]{3}$`},
			&core.TextField{Name: "purchaseDate", Required: true, Max: 10, Pattern: `^\d{4}-\d{2}-\d{2}$`},
			&core.RelationField{
				Name:          "group",
				CollectionId:  groups.Id,
				CascadeDelete: false,
				MinSelect:     0,
				MaxSelect:     1,
				Required:      false,
			},
			&core.SelectField{
				Name:     "status",
				Required: true,
				Values:   []string{physicalAssetStatusActive, physicalAssetStatusRetired, physicalAssetStatusSold},
			},
			&core.TextField{Name: "retiredDate", Max: 10, Pattern: `^$|^\d{4}-\d{2}-\d{2}$`},
			&core.TextField{Name: "soldDate", Max: 10, Pattern: `^$|^\d{4}-\d{2}-\d{2}$`},
			&core.TextField{Name: "soldPrice", Max: 32},
			&core.TextField{Name: "notes", Max: maxPhysicalAssetNotesRunes},
		}
		for _, field := range fields {
			if err := upsertField(c, field); err != nil {
				return err
			}
		}
		if err := ensureAutodates(c); err != nil {
			return err
		}
		c.AddIndex("idx_physical_assets_user_status_purchase", false, "user, status, purchaseDate DESC, created DESC, id DESC", "")
		c.AddIndex("idx_physical_assets_user_group", false, "user, `group`, purchaseDate DESC", "")
		return nil
	})
}

func normalizePhysicalAssetGroupRecord(record *core.Record) error {
	if strings.TrimSpace(record.GetString("user")) == "" {
		return errors.New("PHYSICAL_ASSET_GROUP_OWNER_REQUIRED")
	}
	name := strings.TrimSpace(record.GetString("name"))
	if name == "" {
		return errors.New("PHYSICAL_ASSET_GROUP_NAME_REQUIRED")
	}
	if len([]rune(name)) > maxPhysicalAssetGroupNameRunes {
		return errors.New("PHYSICAL_ASSET_GROUP_NAME_TOO_LONG")
	}
	record.Set("name", name)

	icon := strings.TrimSpace(record.GetString("icon"))
	if len([]rune(icon)) > maxPhysicalAssetGroupIconRunes {
		return errors.New("PHYSICAL_ASSET_GROUP_ICON_TOO_LONG")
	}
	record.Set("icon", icon)

	if record.GetInt("sortOrder") < 0 {
		record.Set("sortOrder", 0)
	}
	return nil
}

func normalizePhysicalAssetRecord(app core.App, record *core.Record) error {
	userID := strings.TrimSpace(record.GetString("user"))
	if userID == "" {
		return errors.New("PHYSICAL_ASSET_OWNER_REQUIRED")
	}

	name := strings.TrimSpace(record.GetString("name"))
	if name == "" {
		return errors.New("PHYSICAL_ASSET_NAME_REQUIRED")
	}
	if len([]rune(name)) > maxPhysicalAssetNameRunes {
		return errors.New("PHYSICAL_ASSET_NAME_TOO_LONG")
	}
	record.Set("name", name)

	rawPrice, ok := record.Get("purchasePrice").(string)
	if !ok {
		return errors.New("PHYSICAL_ASSET_PRICE_INVALID")
	}
	purchasePrice, err := canonicalMoneyString(rawPrice)
	if err != nil {
		return errors.New("PHYSICAL_ASSET_PRICE_INVALID")
	}
	record.Set("purchasePrice", purchasePrice)

	currency := strings.ToUpper(strings.TrimSpace(record.GetString("currency")))
	if !currencyCodeRe.MatchString(currency) {
		return errors.New("CURRENCY_CODE_INVALID")
	}
	record.Set("currency", currency)

	purchaseDate := strings.TrimSpace(record.GetString("purchaseDate"))
	if err := requireDateOnly(purchaseDate, "PURCHASE_DATE"); err != nil {
		return err
	}
	record.Set("purchaseDate", purchaseDate)

	groupID := strings.TrimSpace(record.GetString("group"))
	if groupID != "" {
		if _, err := app.FindFirstRecordByFilter("physical_asset_groups", "id = {:id} && user = {:user}", dbx.Params{"id": groupID, "user": userID}); err != nil {
			return errors.New("PHYSICAL_ASSET_GROUP_OWNER_INVALID")
		}
	}
	record.Set("group", groupID)

	imageStyle := strings.TrimSpace(record.GetString("imageStyle"))
	if imageStyle == "" {
		imageStyle = physicalAssetImageStyleAuto
	}
	if imageStyle != physicalAssetImageStyleAuto && imageStyle != physicalAssetImageStyleSticker && imageStyle != physicalAssetImageStyleCard {
		return errors.New("PHYSICAL_ASSET_IMAGE_STYLE_INVALID")
	}
	record.Set("imageStyle", imageStyle)

	imageURL := strings.TrimSpace(record.GetString("imageUrl"))
	if imageURL != "" {
		if len([]rune(imageURL)) > maxLogoReferenceLength {
			return errors.New("PHYSICAL_ASSET_IMAGE_URL_TOO_LONG")
		}
		if err := validateOptionalLogoHTTPURL(imageURL); err != nil {
			return err
		}
	}
	record.Set("imageUrl", imageURL)

	if err := validatePhysicalAssetUploadedImage(record); err != nil {
		return err
	}

	status := strings.TrimSpace(record.GetString("status"))
	if status == "" {
		status = physicalAssetStatusActive
	}
	switch status {
	case physicalAssetStatusActive:
		record.Set("retiredDate", "")
		record.Set("soldDate", "")
		record.Set("soldPrice", "")
	case physicalAssetStatusRetired:
		retiredDate := strings.TrimSpace(record.GetString("retiredDate"))
		if err := requireDateOnly(retiredDate, "RETIRED_DATE"); err != nil {
			return err
		}
		if retiredDate < purchaseDate {
			return errors.New("RETIRED_DATE_BEFORE_PURCHASE_DATE")
		}
		record.Set("retiredDate", retiredDate)
		record.Set("soldDate", "")
		record.Set("soldPrice", "")
	case physicalAssetStatusSold:
		soldDate := strings.TrimSpace(record.GetString("soldDate"))
		if err := requireDateOnly(soldDate, "SOLD_DATE"); err != nil {
			return err
		}
		if soldDate < purchaseDate {
			return errors.New("SOLD_DATE_BEFORE_PURCHASE_DATE")
		}
		rawSoldPrice, ok := record.Get("soldPrice").(string)
		if !ok || strings.TrimSpace(rawSoldPrice) == "" {
			return errors.New("SOLD_PRICE_REQUIRED")
		}
		soldPrice, err := canonicalMoneyString(rawSoldPrice)
		if err != nil {
			return errors.New("SOLD_PRICE_INVALID")
		}
		record.Set("retiredDate", "")
		record.Set("soldDate", soldDate)
		record.Set("soldPrice", soldPrice)
	default:
		return errors.New("PHYSICAL_ASSET_STATUS_INVALID")
	}
	record.Set("status", status)

	notes := strings.TrimSpace(record.GetString("notes"))
	if len([]rune(notes)) > maxPhysicalAssetNotesRunes {
		return errors.New("PHYSICAL_ASSET_NOTES_TOO_LONG")
	}
	record.Set("notes", notes)

	_ = types.Pointer(0)
	return nil
}

func validatePhysicalAssetUploadedImage(record *core.Record) error {
	files := record.GetUnsavedFiles("image")
	if len(files) == 0 {
		return nil
	}
	if len(files) > 1 {
		return errors.New("PHYSICAL_ASSET_IMAGE_TOO_MANY")
	}
	file := files[0]
	if file.Size <= 0 || file.Size > maxPhysicalAssetImageBytes {
		return errors.New("PHYSICAL_ASSET_IMAGE_SIZE_INVALID")
	}
	mimeType, err := detectPhysicalAssetImageMimeType(file.Reader)
	if err != nil {
		return err
	}
	if !isAllowedPhysicalAssetImageMime(mimeType) {
		return errors.New("PHYSICAL_ASSET_IMAGE_TYPE_INVALID")
	}
	record.Set("imageMimeType", mimeType)
	return nil
}

func detectPhysicalAssetImageMimeType(reader interface {
	Open() (io.ReadSeekCloser, error)
}) (string, error) {
	f, err := reader.Open()
	if err != nil {
		return "", errors.New("PHYSICAL_ASSET_IMAGE_READ_FAILED")
	}
	defer f.Close()

	header := make([]byte, 512)
	n, err := io.ReadFull(f, header)
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		return "", errors.New("PHYSICAL_ASSET_IMAGE_READ_FAILED")
	}
	return http.DetectContentType(header[:n]), nil
}

func isAllowedPhysicalAssetImageMime(mimeType string) bool {
	normalized := strings.ToLower(strings.TrimSpace(strings.Split(mimeType, ";")[0]))
	switch normalized {
	case "image/png", "image/jpeg", "image/webp":
		return true
	default:
		return false
	}
}
