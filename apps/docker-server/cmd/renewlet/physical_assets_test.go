package main

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"strings"
	"testing"
)

func createValidTestPNG(t *testing.T, transparent bool) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, 8, 8))
	for y := 0; y < 8; y++ {
		for x := 0; x < 8; x++ {
			if transparent && (x == 0 || y == 0) {
				img.SetNRGBA(x, y, color.NRGBA{0, 0, 0, 0})
			} else {
				img.SetNRGBA(x, y, color.NRGBA{56, 130, 246, 255})
			}
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestPhysicalAssetsSchemaIdempotency(t *testing.T) {
	app := newSchemaTestApp(t)
	if err := ensureSchema(app); err != nil {
		t.Fatal(err)
	}
	// Second run must be completely idempotent.
	if err := ensureSchema(app); err != nil {
		t.Fatalf("second ensureSchema failed: %v", err)
	}
	if _, err := app.FindCollectionByNameOrId("physical_asset_groups"); err != nil {
		t.Fatalf("missing physical_asset_groups collection: %v", err)
	}
	if _, err := app.FindCollectionByNameOrId("physical_assets"); err != nil {
		t.Fatalf("missing physical_assets collection: %v", err)
	}
}

func TestPhysicalAssetGroupsAndAssetsLifecycleAndIsolation(t *testing.T) {
	app := newSchemaTestApp(t)
	if err := ensureSchema(app); err != nil {
		t.Fatal(err)
	}
	registerRecordHooks(app)

	_, sessionA := createRouteTestUser(t, app, "assets-owner-a")
	_, sessionB := createRouteTestUser(t, app, "assets-owner-b")

	// 1. Create group for user A.
	gCreate := serveTestRequest(t, app, http.MethodPost, "/api/app/physical-asset-groups",
		`{"name":"Apple 全家桶","icon":"🍎"}`, sessionA)
	if gCreate.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating group, got %d: %s", gCreate.Code, gCreate.Body.String())
	}
	groupA := decodeAPISuccessDataForTest[physicalAssetGroupResponse](t, gCreate.Body.Bytes()).Group
	if groupA.Name != "Apple 全家桶" || groupA.SortOrder != 0 {
		t.Fatalf("unexpected group DTO: %#v", groupA)
	}

	// Duplicate group name for same user returns 409.
	gDup := serveTestRequest(t, app, http.MethodPost, "/api/app/physical-asset-groups",
		`{"name":"Apple 全家桶"}`, sessionA)
	if gDup.Code != http.StatusConflict {
		t.Fatalf("expected 409 on duplicate group name, got %d: %s", gDup.Code, gDup.Body.String())
	}

	// User B can create a group with the same name without conflict.
	gCreateB := serveTestRequest(t, app, http.MethodPost, "/api/app/physical-asset-groups",
		`{"name":"Apple 全家桶"}`, sessionB)
	if gCreateB.Code != http.StatusCreated {
		t.Fatalf("expected 201 for user B same group name, got %d: %s", gCreateB.Code, gCreateB.Body.String())
	}

	// 2. User B cannot create an asset linked to user A's group.
	crossGroupRes := serveTestRequest(t, app, http.MethodPost, "/api/app/physical-assets",
		`{"name":"Stolen Link","purchasePrice":"100","currency":"CNY","purchaseDate":"2026-01-01","groupId":"`+groupA.ID+`"}`, sessionB)
	if crossGroupRes.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when linking another user's group, got %d: %s", crossGroupRes.Code, crossGroupRes.Body.String())
	}

	// 3. Create active asset for user A.
	aCreate := serveTestRequest(t, app, http.MethodPost, "/api/app/physical-assets",
		`{"name":"MacBook Pro 14","purchasePrice":"14999.00","currency":"CNY","purchaseDate":"2026-01-10","groupId":"`+groupA.ID+`","notes":"M4 Pro"}`, sessionA)
	if aCreate.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating asset, got %d: %s", aCreate.Code, aCreate.Body.String())
	}
	assetA := decodeAPISuccessDataForTest[physicalAssetResponse](t, aCreate.Body.Bytes()).Asset
	if assetA.Status != "active" || assetA.PurchasePrice != "14999" || assetA.ImageStyle != "auto" {
		t.Fatalf("unexpected asset DTO: %#v", assetA)
	}

	// 4. Reject invalid retiredDate < purchaseDate.
	badRetire := serveTestRequest(t, app, http.MethodPatch, "/api/app/physical-assets/"+assetA.ID,
		`{"status":"retired","retiredDate":"2026-01-01"}`, sessionA)
	if badRetire.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when retiredDate < purchaseDate, got %d: %s", badRetire.Code, badRetire.Body.String())
	}

	// 5. Transition active -> retired.
	retireRes := serveTestRequest(t, app, http.MethodPatch, "/api/app/physical-assets/"+assetA.ID,
		`{"status":"retired","retiredDate":"2026-06-01"}`, sessionA)
	if retireRes.Code != http.StatusOK {
		t.Fatalf("expected 200 retiring asset, got %d: %s", retireRes.Code, retireRes.Body.String())
	}
	retiredAsset := decodeAPISuccessDataForTest[physicalAssetResponse](t, retireRes.Body.Bytes()).Asset
	if retiredAsset.Status != "retired" || retiredAsset.RetiredDate == nil || *retiredAsset.RetiredDate != "2026-06-01" {
		t.Fatalf("unexpected retired asset: %#v", retiredAsset)
	}

	// 6. Reject sold without soldPrice.
	badSold := serveTestRequest(t, app, http.MethodPatch, "/api/app/physical-assets/"+assetA.ID,
		`{"status":"sold","soldDate":"2026-07-01"}`, sessionA)
	if badSold.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when sold without soldPrice, got %d: %s", badSold.Code, badSold.Body.String())
	}

	// 7. Transition retired -> sold (clears retiredDate).
	soldRes := serveTestRequest(t, app, http.MethodPatch, "/api/app/physical-assets/"+assetA.ID,
		`{"status":"sold","soldDate":"2026-07-01","soldPrice":"11500.50"}`, sessionA)
	if soldRes.Code != http.StatusOK {
		t.Fatalf("expected 200 selling asset, got %d: %s", soldRes.Code, soldRes.Body.String())
	}
	soldAsset := decodeAPISuccessDataForTest[physicalAssetResponse](t, soldRes.Body.Bytes()).Asset
	if soldAsset.Status != "sold" || soldAsset.RetiredDate != nil || soldAsset.SoldDate == nil || *soldAsset.SoldDate != "2026-07-01" || soldAsset.SoldPrice == nil || *soldAsset.SoldPrice != "11500.5" {
		t.Fatalf("unexpected sold asset: %#v", soldAsset)
	}

	// 8. Transition sold -> active (clears soldDate & soldPrice).
	reactivateRes := serveTestRequest(t, app, http.MethodPatch, "/api/app/physical-assets/"+assetA.ID,
		`{"status":"active"}`, sessionA)
	if reactivateRes.Code != http.StatusOK {
		t.Fatalf("expected 200 reactivating asset, got %d: %s", reactivateRes.Code, reactivateRes.Body.String())
	}
	reactivated := decodeAPISuccessDataForTest[physicalAssetResponse](t, reactivateRes.Body.Bytes()).Asset
	if reactivated.Status != "active" || reactivated.SoldDate != nil || reactivated.SoldPrice != nil {
		t.Fatalf("unexpected reactivated asset: %#v", reactivated)
	}

	// 9. Cross-user isolation: user B cannot list/get/patch/delete user A's asset or group.
	listB := serveTestRequest(t, app, http.MethodGet, "/api/app/physical-assets", "", sessionB)
	if listB.Code != http.StatusOK {
		t.Fatalf("expected 200 listing user B assets, got %d", listB.Code)
	}
	if len(decodeAPISuccessDataForTest[physicalAssetsListResponse](t, listB.Body.Bytes()).Assets) != 0 {
		t.Fatalf("user B must not see user A assets")
	}
	for _, tc := range []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodGet, "/api/app/physical-assets/" + assetA.ID, ""},
		{http.MethodPatch, "/api/app/physical-assets/" + assetA.ID, `{"name":"Hijacked"}`},
		{http.MethodDelete, "/api/app/physical-assets/" + assetA.ID, ""},
		{http.MethodPatch, "/api/app/physical-asset-groups/" + groupA.ID, `{"name":"Hijacked"}`},
		{http.MethodDelete, "/api/app/physical-asset-groups/" + groupA.ID, ""},
	} {
		res := serveTestRequest(t, app, tc.method, tc.path, tc.body, sessionB)
		if res.Code != http.StatusNotFound {
			t.Fatalf("expected 404 for cross-user %s %s, got %d: %s", tc.method, tc.path, res.Code, res.Body.String())
		}
	}

	// 10. Deleting group A unlinks assetA without deleting assetA.
	delGroup := serveTestRequest(t, app, http.MethodDelete, "/api/app/physical-asset-groups/"+groupA.ID, "", sessionA)
	if delGroup.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting group, got %d: %s", delGroup.Code, delGroup.Body.String())
	}
	readA := serveTestRequest(t, app, http.MethodGet, "/api/app/physical-assets/"+assetA.ID, "", sessionA)
	if readA.Code != http.StatusOK {
		t.Fatalf("expected assetA to survive group delete, got %d", readA.Code)
	}
	afterGroupDel := decodeAPISuccessDataForTest[physicalAssetResponse](t, readA.Body.Bytes()).Asset
	if afterGroupDel.GroupID != nil {
		t.Fatalf("expected groupId to be cleared after group delete, got %#v", afterGroupDel.GroupID)
	}
}

func TestPhysicalAssetImageUploadAuthorizationAndDelete(t *testing.T) {
	app := newSchemaTestApp(t)
	if err := ensureSchema(app); err != nil {
		t.Fatal(err)
	}
	registerRecordHooks(app)

	_, sessionA := createRouteTestUser(t, app, "img-owner-a")
	_, sessionB := createRouteTestUser(t, app, "img-owner-b")

	aCreate := serveTestRequest(t, app, http.MethodPost, "/api/app/physical-assets",
		`{"name":"iPhone 17 Pro","purchasePrice":"9999","currency":"CNY","purchaseDate":"2026-02-01"}`, sessionA)
	if aCreate.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", aCreate.Code, aCreate.Body.String())
	}
	assetA := decodeAPISuccessDataForTest[physicalAssetResponse](t, aCreate.Body.Bytes()).Asset

	// Spoofed SVG/text with .png extension must be rejected.
	badUpload := serveMultipartTestRequest(t, app, "/api/app/physical-assets/"+assetA.ID+"/image",
		sessionA, map[string]string{"hasTransparency": "true"}, "file", "fake.png", "<svg xmlns='http://www.w3.org/2000/svg'></svg>")
	if badUpload.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 rejecting spoofed svg upload, got %d: %s", badUpload.Code, badUpload.Body.String())
	}

	// Valid transparent PNG upload succeeds.
	pngBytes := createValidTestPNG(t, true)
	okUpload := serveMultipartTestRequest(t, app, "/api/app/physical-assets/"+assetA.ID+"/image",
		sessionA, map[string]string{"hasTransparency": "true", "imageStyle": "auto"}, "file", "iphone.png", string(pngBytes))
	if okUpload.Code != http.StatusOK {
		t.Fatalf("expected 200 uploading png, got %d: %s", okUpload.Code, okUpload.Body.String())
	}
	withImg := decodeAPISuccessDataForTest[physicalAssetResponse](t, okUpload.Body.Bytes()).Asset
	if withImg.Image == nil || !strings.HasPrefix(*withImg.Image, "/api/app/physical-assets/"+assetA.ID+"/image?v=") || !withImg.HasTransparency {
		t.Fatalf("unexpected asset after image upload: %#v", withImg)
	}

	// Owner can read the image.
	readOwner := serveTestRequest(t, app, http.MethodGet, *withImg.Image, "", sessionA)
	if readOwner.Code != http.StatusOK || readOwner.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("expected 200 image/png for owner, got %d ct=%q", readOwner.Code, readOwner.Header().Get("Content-Type"))
	}
	if !bytes.Equal(readOwner.Body.Bytes(), pngBytes) {
		t.Fatalf("returned image bytes mismatch")
	}

	// Other user gets 404 on image read, upload, and delete.
	readOther := serveTestRequest(t, app, http.MethodGet, *withImg.Image, "", sessionB)
	if readOther.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for other user reading image, got %d", readOther.Code)
	}
	uploadOther := serveMultipartTestRequest(t, app, "/api/app/physical-assets/"+assetA.ID+"/image",
		sessionB, nil, "file", "hack.png", string(pngBytes))
	if uploadOther.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for other user uploading image, got %d", uploadOther.Code)
	}
	deleteOther := serveTestRequest(t, app, http.MethodDelete, "/api/app/physical-assets/"+assetA.ID+"/image", "", sessionB)
	if deleteOther.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for other user deleting image, got %d", deleteOther.Code)
	}

	// Unauthenticated request gets 401.
	readAnon := serveTestRequest(t, app, http.MethodGet, *withImg.Image, "", "")
	if readAnon.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unauthenticated image read, got %d", readAnon.Code)
	}

	// Owner deletes the image.
	delImg := serveTestRequest(t, app, http.MethodDelete, "/api/app/physical-assets/"+assetA.ID+"/image", "", sessionA)
	if delImg.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting image, got %d: %s", delImg.Code, delImg.Body.String())
	}
	afterDel := decodeAPISuccessDataForTest[physicalAssetResponse](t, delImg.Body.Bytes()).Asset
	if afterDel.Image != nil || afterDel.HasTransparency {
		t.Fatalf("expected image cleared after delete, got %#v", afterDel)
	}
	readAfterDel := serveTestRequest(t, app, http.MethodGet, "/api/app/physical-assets/"+assetA.ID+"/image", "", sessionA)
	if readAfterDel.Code != http.StatusNotFound {
		t.Fatalf("expected 404 after image deleted, got %d", readAfterDel.Code)
	}
}
