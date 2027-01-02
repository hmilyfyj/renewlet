package main

// physical_assets.go 实现实物资产与分组管理的产品 API（/api/app/physical-assets* 与 /api/app/physical-asset-groups*）。
import (
	"database/sql"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

type physicalAssetGroupDTO struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Icon      *string `json:"icon,omitempty"`
	SortOrder int     `json:"sortOrder"`
	CreatedAt string  `json:"createdAt"`
	UpdatedAt string  `json:"updatedAt"`
}

type physicalAssetGroupsListResponse struct {
	Groups []physicalAssetGroupDTO `json:"groups"`
}

type physicalAssetGroupResponse struct {
	Group physicalAssetGroupDTO `json:"group"`
}

type physicalAssetGroupCreateRequest struct {
	Name      optionalJSONField[string] `json:"name"`
	Icon      optionalJSONField[string] `json:"icon"`
	SortOrder optionalJSONField[int]    `json:"sortOrder"`
}

type physicalAssetGroupUpdateRequest struct {
	Name      optionalJSONField[string] `json:"name"`
	Icon      optionalJSONField[string] `json:"icon"`
	SortOrder optionalJSONField[int]    `json:"sortOrder"`
}

type physicalAssetDTO struct {
	ID              string  `json:"id"`
	Name            string  `json:"name"`
	Image           *string `json:"image,omitempty"`
	ImageURL        *string `json:"imageUrl,omitempty"`
	ImageStyle      string  `json:"imageStyle"`
	HasTransparency bool    `json:"hasTransparency"`
	PurchasePrice   string  `json:"purchasePrice"`
	Currency        string  `json:"currency"`
	PurchaseDate    string  `json:"purchaseDate"`
	GroupID         *string `json:"groupId,omitempty"`
	Status          string  `json:"status"`
	RetiredDate     *string `json:"retiredDate,omitempty"`
	SoldDate        *string `json:"soldDate,omitempty"`
	SoldPrice       *string `json:"soldPrice,omitempty"`
	Notes           *string `json:"notes,omitempty"`
	CreatedAt       string  `json:"createdAt"`
	UpdatedAt       string  `json:"updatedAt"`
}

type physicalAssetsListResponse struct {
	Assets []physicalAssetDTO `json:"assets"`
}

type physicalAssetResponse struct {
	Asset physicalAssetDTO `json:"asset"`
}

type physicalAssetWriteRequest struct {
	Name            optionalJSONField[string] `json:"name"`
	ImageURL        optionalJSONField[string] `json:"imageUrl"`
	ImageStyle      optionalJSONField[string] `json:"imageStyle"`
	HasTransparency optionalJSONField[bool]   `json:"hasTransparency"`
	PurchasePrice   optionalJSONField[string] `json:"purchasePrice"`
	Currency        optionalJSONField[string] `json:"currency"`
	PurchaseDate    optionalJSONField[string] `json:"purchaseDate"`
	GroupID         optionalJSONField[string] `json:"groupId"`
	Status          optionalJSONField[string] `json:"status"`
	RetiredDate     optionalJSONField[string] `json:"retiredDate"`
	SoldDate        optionalJSONField[string] `json:"soldDate"`
	SoldPrice       optionalJSONField[string] `json:"soldPrice"`
	Notes           optionalJSONField[string] `json:"notes"`
}

func registerPhysicalAssetRoutes(app core.App, auth *productRouteGroup) {
	auth.GET("/physical-asset-groups", func(e *core.RequestEvent) error { return handlePhysicalAssetGroupsList(app, e) })
	auth.POST("/physical-asset-groups", func(e *core.RequestEvent) error { return handlePhysicalAssetGroupCreate(app, e) })
	auth.PATCH("/physical-asset-groups/{id}", func(e *core.RequestEvent) error { return handlePhysicalAssetGroupUpdate(app, e) })
	auth.DELETE("/physical-asset-groups/{id}", func(e *core.RequestEvent) error { return handlePhysicalAssetGroupDelete(app, e) })

	auth.GET("/physical-assets", func(e *core.RequestEvent) error { return handlePhysicalAssetsList(app, e) })
	auth.POST("/physical-assets", func(e *core.RequestEvent) error { return handlePhysicalAssetCreate(app, e) })
	auth.GET("/physical-assets/{id}", func(e *core.RequestEvent) error { return handlePhysicalAssetRead(app, e) })
	auth.PATCH("/physical-assets/{id}", func(e *core.RequestEvent) error { return handlePhysicalAssetUpdate(app, e) })
	auth.DELETE("/physical-assets/{id}", func(e *core.RequestEvent) error { return handlePhysicalAssetDelete(app, e) })
	auth.GET("/physical-assets/{id}/image", func(e *core.RequestEvent) error { return handlePhysicalAssetImageRead(app, e) })
	auth.POST("/physical-assets/{id}/image", func(e *core.RequestEvent) error { return handlePhysicalAssetImageUpload(app, e) })
	auth.DELETE("/physical-assets/{id}/image", func(e *core.RequestEvent) error { return handlePhysicalAssetImageDelete(app, e) })
}

func physicalAssetGroupDTOFromRecord(record *core.Record) physicalAssetGroupDTO {
	return physicalAssetGroupDTO{
		ID:        record.Id,
		Name:      record.GetString("name"),
		Icon:      trimmedSubscriptionString(record.GetString("icon")),
		SortOrder: record.GetInt("sortOrder"),
		CreatedAt: recordTimeString(record, "created"),
		UpdatedAt: recordTimeString(record, "updated"),
	}
}

func physicalAssetDTOFromRecord(record *core.Record) physicalAssetDTO {
	var imagePath *string
	if filename := strings.TrimSpace(record.GetString("image")); filename != "" {
		path := "/api/app/physical-assets/" + record.Id + "/image?v=" + url.QueryEscape(filename)
		imagePath = &path
	}
	var soldPrice *string
	if raw := strings.TrimSpace(record.GetString("soldPrice")); raw != "" {
		canonical := moneyForRecord(raw)
		soldPrice = &canonical
	}
	imageStyle := strings.TrimSpace(record.GetString("imageStyle"))
	if imageStyle == "" {
		imageStyle = physicalAssetImageStyleAuto
	}
	return physicalAssetDTO{
		ID:              record.Id,
		Name:            record.GetString("name"),
		Image:           imagePath,
		ImageURL:        trimmedSubscriptionString(record.GetString("imageUrl")),
		ImageStyle:      imageStyle,
		HasTransparency: record.GetBool("hasTransparency"),
		PurchasePrice:   moneyForRecord(record.Get("purchasePrice")),
		Currency:        record.GetString("currency"),
		PurchaseDate:    record.GetString("purchaseDate"),
		GroupID:         trimmedSubscriptionString(record.GetString("group")),
		Status:          record.GetString("status"),
		RetiredDate:     trimmedSubscriptionString(record.GetString("retiredDate")),
		SoldDate:        trimmedSubscriptionString(record.GetString("soldDate")),
		SoldPrice:       soldPrice,
		Notes:           trimmedSubscriptionString(record.GetString("notes")),
		CreatedAt:       recordTimeString(record, "created"),
		UpdatedAt:       recordTimeString(record, "updated"),
	}
}

func handlePhysicalAssetGroupsList(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	rows, err := app.FindRecordsByFilter(
		"physical_asset_groups",
		"user = {:user}",
		"sortOrder,created,id",
		500,
		0,
		dbx.Params{"user": e.Auth.Id},
	)
	if err != nil {
		return e.InternalServerError(serverText(locale, "common.internalError"), err)
	}
	groups := make([]physicalAssetGroupDTO, 0, len(rows))
	for _, row := range rows {
		groups = append(groups, physicalAssetGroupDTOFromRecord(row))
	}
	return apiSuccessJSON(e, http.StatusOK, physicalAssetGroupsListResponse{Groups: groups})
}

func handlePhysicalAssetGroupCreate(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	body, err := decodeStrictJSON[physicalAssetGroupCreateRequest](e.Request, locale)
	if err != nil {
		return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
	}
	if !body.Name.Set || body.Name.Null {
		return e.BadRequestError(serverText(locale, "common.invalidRequestParameters"), nil)
	}
	name := strings.TrimSpace(body.Name.Value)
	if existing, err := app.FindFirstRecordByFilter("physical_asset_groups", "user = {:user} && name = {:name}", dbx.Params{"user": e.Auth.Id, "name": name}); err == nil && existing != nil {
		return apiErrorJSON(e, http.StatusConflict, "PHYSICAL_ASSET_GROUP_NAME_EXISTS", serverText(locale, "common.invalidRequestParameters"), nil)
	}
	collection, err := app.FindCollectionByNameOrId("physical_asset_groups")
	if err != nil {
		return e.InternalServerError(serverText(locale, "common.internalError"), err)
	}
	record := core.NewRecord(collection)
	record.Set("user", e.Auth.Id)
	record.Set("name", name)
	if body.Icon.Set && !body.Icon.Null {
		record.Set("icon", strings.TrimSpace(body.Icon.Value))
	}
	if body.SortOrder.Set && !body.SortOrder.Null {
		record.Set("sortOrder", body.SortOrder.Value)
	} else {
		count, _ := app.CountRecords("physical_asset_groups", dbx.HashExp{"user": e.Auth.Id})
		record.Set("sortOrder", int(count))
	}
	if err := app.Save(record); err != nil {
		return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
	}
	return apiSuccessJSON(e, http.StatusCreated, physicalAssetGroupResponse{Group: physicalAssetGroupDTOFromRecord(record)})
}

func handlePhysicalAssetGroupUpdate(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	id := strings.TrimSpace(e.Request.PathValue("id"))
	record, err := findOwnedPhysicalAssetGroup(app, e.Auth.Id, id)
	if err != nil {
		return e.NotFoundError(serverText(locale, "asset.missing"), err)
	}
	body, err := decodeStrictJSON[physicalAssetGroupUpdateRequest](e.Request, locale)
	if err != nil {
		return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
	}
	if body.Name.Set {
		if body.Name.Null {
			return e.BadRequestError(serverText(locale, "common.invalidRequestParameters"), nil)
		}
		name := strings.TrimSpace(body.Name.Value)
		if existing, err := app.FindFirstRecordByFilter(
			"physical_asset_groups",
			"user = {:user} && name = {:name} && id != {:id}",
			dbx.Params{"user": e.Auth.Id, "name": name, "id": record.Id},
		); err == nil && existing != nil {
			return apiErrorJSON(e, http.StatusConflict, "PHYSICAL_ASSET_GROUP_NAME_EXISTS", serverText(locale, "common.invalidRequestParameters"), nil)
		}
		record.Set("name", name)
	}
	if body.Icon.Set {
		if body.Icon.Null {
			record.Set("icon", "")
		} else {
			record.Set("icon", strings.TrimSpace(body.Icon.Value))
		}
	}
	if body.SortOrder.Set {
		if body.SortOrder.Null {
			return e.BadRequestError(serverText(locale, "common.invalidRequestParameters"), nil)
		}
		record.Set("sortOrder", body.SortOrder.Value)
	}
	if err := app.Save(record); err != nil {
		return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
	}
	return apiSuccessJSON(e, http.StatusOK, physicalAssetGroupResponse{Group: physicalAssetGroupDTOFromRecord(record)})
}

func handlePhysicalAssetGroupDelete(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	id := strings.TrimSpace(e.Request.PathValue("id"))
	err := app.RunInTransaction(func(tx core.App) error {
		record, err := findOwnedPhysicalAssetGroup(tx, e.Auth.Id, id)
		if err != nil {
			return err
		}
		// 删除分组时保留组内物品，只把物品的 group 关联置空，避免误删用户实物资产。
		if _, err := tx.DB().NewQuery("UPDATE physical_assets SET `group` = '' WHERE user = {:user} AND `group` = {:group}").
			Bind(dbx.Params{"user": e.Auth.Id, "group": record.Id}).Execute(); err != nil {
			return err
		}
		return tx.Delete(record)
	})
	if errors.Is(err, sql.ErrNoRows) {
		return e.NotFoundError(serverText(locale, "asset.missing"), err)
	}
	if err != nil {
		return e.InternalServerError(serverText(locale, "common.internalError"), err)
	}
	return apiEmptySuccessJSON(e, http.StatusOK)
}

func handlePhysicalAssetsList(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	filterParts := []string{"user = {:user}"}
	params := dbx.Params{"user": e.Auth.Id}

	if groupID := strings.TrimSpace(e.Request.URL.Query().Get("groupId")); groupID != "" {
		if groupID == "ungrouped" {
			filterParts = append(filterParts, "group = ''")
		} else if groupID != "all" {
			filterParts = append(filterParts, "group = {:groupId}")
			params["groupId"] = groupID
		}
	}
	if status := strings.TrimSpace(e.Request.URL.Query().Get("status")); status != "" && status != "all" {
		if status != physicalAssetStatusActive && status != physicalAssetStatusRetired && status != physicalAssetStatusSold {
			return e.BadRequestError(serverText(locale, "common.invalidRequestParameters"), nil)
		}
		filterParts = append(filterParts, "status = {:status}")
		params["status"] = status
	}

	rows, err := app.FindRecordsByFilter(
		"physical_assets",
		strings.Join(filterParts, " && "),
		"-purchaseDate,-created,-id",
		2000,
		0,
		params,
	)
	if err != nil {
		return e.InternalServerError(serverText(locale, "common.internalError"), err)
	}
	assets := make([]physicalAssetDTO, 0, len(rows))
	for _, row := range rows {
		assets = append(assets, physicalAssetDTOFromRecord(row))
	}
	return apiSuccessJSON(e, http.StatusOK, physicalAssetsListResponse{Assets: assets})
}

func handlePhysicalAssetCreate(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	body, err := decodeStrictJSON[physicalAssetWriteRequest](e.Request, locale)
	if err != nil {
		return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
	}
	collection, err := app.FindCollectionByNameOrId("physical_assets")
	if err != nil {
		return e.InternalServerError(serverText(locale, "common.internalError"), err)
	}
	record := core.NewRecord(collection)
	record.Set("user", e.Auth.Id)
	if err := applyPhysicalAssetWriteRequest(record, body, true); err != nil {
		return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
	}
	if err := app.Save(record); err != nil {
		return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
	}
	return apiSuccessJSON(e, http.StatusCreated, physicalAssetResponse{Asset: physicalAssetDTOFromRecord(record)})
}

func handlePhysicalAssetRead(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	record, err := findOwnedPhysicalAsset(app, e.Auth.Id, strings.TrimSpace(e.Request.PathValue("id")))
	if err != nil {
		return e.NotFoundError(serverText(locale, "asset.missing"), err)
	}
	return apiSuccessJSON(e, http.StatusOK, physicalAssetResponse{Asset: physicalAssetDTOFromRecord(record)})
}

func handlePhysicalAssetUpdate(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	record, err := findOwnedPhysicalAsset(app, e.Auth.Id, strings.TrimSpace(e.Request.PathValue("id")))
	if err != nil {
		return e.NotFoundError(serverText(locale, "asset.missing"), err)
	}
	body, err := decodeStrictJSON[physicalAssetWriteRequest](e.Request, locale)
	if err != nil {
		return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
	}
	if err := applyPhysicalAssetWriteRequest(record, body, false); err != nil {
		return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
	}
	if err := app.Save(record); err != nil {
		return e.BadRequestError(validationErrorMessage(locale, "common.invalidRequestBody", err), err)
	}
	return apiSuccessJSON(e, http.StatusOK, physicalAssetResponse{Asset: physicalAssetDTOFromRecord(record)})
}

func handlePhysicalAssetDelete(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	record, err := findOwnedPhysicalAsset(app, e.Auth.Id, strings.TrimSpace(e.Request.PathValue("id")))
	if err != nil {
		return e.NotFoundError(serverText(locale, "asset.missing"), err)
	}
	if err := app.Delete(record); err != nil {
		return e.BadRequestError(serverText(locale, "common.invalidRequestParameters"), err)
	}
	return apiEmptySuccessJSON(e, http.StatusOK)
}

func handlePhysicalAssetImageUpload(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	record, err := findOwnedPhysicalAsset(app, e.Auth.Id, strings.TrimSpace(e.Request.PathValue("id")))
	if err != nil {
		return e.NotFoundError(serverText(locale, "asset.missing"), err)
	}
	e.Request.Body = http.MaxBytesReader(e.Response, e.Request.Body, maxPhysicalAssetUploadBodyBytes)
	if err := e.Request.ParseMultipartForm(maxPhysicalAssetImageBytes + 1024); err != nil {
		return e.BadRequestError(serverText(locale, "asset.uploadChooseImage"), err)
	}
	files, err := e.FindUploadedFiles("file")
	if err != nil || len(files) == 0 {
		return e.BadRequestError(serverText(locale, "asset.uploadChooseImage"), err)
	}
	if len(files) > 1 {
		return e.BadRequestError(serverText(locale, "asset.invalidImageSize"), nil)
	}

	record.Set("image", files[0])
	// 上传本地实物图后清空外链地址，保持单一图片源。
	record.Set("imageUrl", "")
	if rawTransparency := strings.TrimSpace(e.Request.FormValue("hasTransparency")); rawTransparency != "" {
		parsed, err := strconv.ParseBool(rawTransparency)
		if err != nil {
			return e.BadRequestError(serverText(locale, "common.invalidRequestParameters"), err)
		}
		record.Set("hasTransparency", parsed)
	}
	if rawStyle := strings.TrimSpace(e.Request.FormValue("imageStyle")); rawStyle != "" {
		record.Set("imageStyle", rawStyle)
	}
	if err := app.Save(record); err != nil {
		return e.BadRequestError(serverText(locale, "asset.invalidImageType"), err)
	}
	return apiSuccessJSON(e, http.StatusOK, physicalAssetResponse{Asset: physicalAssetDTOFromRecord(record)})
}

func handlePhysicalAssetImageDelete(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	record, err := findOwnedPhysicalAsset(app, e.Auth.Id, strings.TrimSpace(e.Request.PathValue("id")))
	if err != nil {
		return e.NotFoundError(serverText(locale, "asset.missing"), err)
	}
	record.Set("image", "")
	record.Set("imageMimeType", "")
	record.Set("hasTransparency", false)
	if err := app.Save(record); err != nil {
		return e.BadRequestError(serverText(locale, "common.invalidRequestParameters"), err)
	}
	return apiSuccessJSON(e, http.StatusOK, physicalAssetResponse{Asset: physicalAssetDTOFromRecord(record)})
}

func handlePhysicalAssetImageRead(app core.App, e *core.RequestEvent) error {
	locale := requestLocale(e.Request)
	record, err := findOwnedPhysicalAsset(app, e.Auth.Id, strings.TrimSpace(e.Request.PathValue("id")))
	if err != nil {
		return e.NotFoundError(serverText(locale, "asset.missing"), err)
	}
	filename := strings.TrimSpace(record.GetString("image"))
	if filename == "" {
		return e.NotFoundError(serverText(locale, "asset.fileMissing"), nil)
	}

	fsys, err := app.NewFilesystem()
	if err != nil {
		return e.InternalServerError(serverText(locale, "asset.fileSystemOpenFailed"), err)
	}
	defer fsys.Close()

	reader, err := fsys.GetReader(record.BaseFilesPath() + "/" + filename)
	if err != nil {
		return e.NotFoundError(serverText(locale, "asset.fileMissing"), err)
	}
	defer reader.Close()

	contentType := strings.TrimSpace(record.GetString("imageMimeType"))
	if contentType == "" {
		contentType = reader.ContentType()
	}
	if contentType == "" {
		contentType = "application/octet-stream"
	}

	headers := e.Response.Header()
	headers.Set("Content-Type", contentType)
	headers.Set("Cache-Control", "private, max-age=31536000, immutable")
	headers.Set("X-Content-Type-Options", "nosniff")
	if size := reader.Size(); size >= 0 {
		headers.Set("Content-Length", strconv.FormatInt(size, 10))
	}
	e.Response.WriteHeader(http.StatusOK)
	_, copyErr := io.Copy(e.Response, reader)
	return copyErr
}

func applyPhysicalAssetWriteRequest(record *core.Record, body physicalAssetWriteRequest, isCreate bool) error {
	if isCreate {
		if !body.Name.Set || body.Name.Null || !body.PurchasePrice.Set || body.PurchasePrice.Null || !body.Currency.Set || body.Currency.Null || !body.PurchaseDate.Set || body.PurchaseDate.Null {
			return errors.New("PHYSICAL_ASSET_REQUIRED_FIELDS_MISSING")
		}
		record.Set("imageStyle", physicalAssetImageStyleAuto)
		record.Set("status", physicalAssetStatusActive)
	}

	if body.Name.Set {
		if body.Name.Null {
			return errors.New("PHYSICAL_ASSET_NAME_REQUIRED")
		}
		record.Set("name", body.Name.Value)
	}
	if body.ImageURL.Set {
		if body.ImageURL.Null {
			record.Set("imageUrl", "")
		} else {
			record.Set("imageUrl", body.ImageURL.Value)
		}
	}
	if body.ImageStyle.Set {
		if body.ImageStyle.Null {
			record.Set("imageStyle", physicalAssetImageStyleAuto)
		} else {
			record.Set("imageStyle", body.ImageStyle.Value)
		}
	}
	if body.HasTransparency.Set {
		if body.HasTransparency.Null {
			record.Set("hasTransparency", false)
		} else {
			record.Set("hasTransparency", body.HasTransparency.Value)
		}
	}
	if body.PurchasePrice.Set {
		if body.PurchasePrice.Null {
			return errors.New("PHYSICAL_ASSET_PRICE_INVALID")
		}
		record.Set("purchasePrice", body.PurchasePrice.Value)
	}
	if body.Currency.Set {
		if body.Currency.Null {
			return errors.New("CURRENCY_CODE_INVALID")
		}
		record.Set("currency", body.Currency.Value)
	}
	if body.PurchaseDate.Set {
		if body.PurchaseDate.Null {
			return errors.New("PURCHASE_DATE_DATE_FORMAT")
		}
		record.Set("purchaseDate", body.PurchaseDate.Value)
	}
	if body.GroupID.Set {
		if body.GroupID.Null {
			record.Set("group", "")
		} else {
			record.Set("group", strings.TrimSpace(body.GroupID.Value))
		}
	}
	if body.Status.Set {
		if body.Status.Null {
			return errors.New("PHYSICAL_ASSET_STATUS_INVALID")
		}
		record.Set("status", body.Status.Value)
	}
	if body.RetiredDate.Set {
		if body.RetiredDate.Null {
			record.Set("retiredDate", "")
		} else {
			record.Set("retiredDate", body.RetiredDate.Value)
		}
	}
	if body.SoldDate.Set {
		if body.SoldDate.Null {
			record.Set("soldDate", "")
		} else {
			record.Set("soldDate", body.SoldDate.Value)
		}
	}
	if body.SoldPrice.Set {
		if body.SoldPrice.Null {
			record.Set("soldPrice", "")
		} else {
			record.Set("soldPrice", body.SoldPrice.Value)
		}
	}
	if body.Notes.Set {
		if body.Notes.Null {
			record.Set("notes", "")
		} else {
			record.Set("notes", body.Notes.Value)
		}
	}
	return nil
}

func findOwnedPhysicalAssetGroup(app core.App, userID string, id string) (*core.Record, error) {
	if id == "" {
		return nil, sql.ErrNoRows
	}
	return app.FindFirstRecordByFilter("physical_asset_groups", "id = {:id} && user = {:user}", dbx.Params{"id": id, "user": userID})
}

func findOwnedPhysicalAsset(app core.App, userID string, id string) (*core.Record, error) {
	if id == "" {
		return nil, sql.ErrNoRows
	}
	return app.FindFirstRecordByFilter("physical_assets", "id = {:id} && user = {:user}", dbx.Params{"id": id, "user": userID})
}
