import { PHYSICAL_ASSET_MAX_IMAGE_BYTES } from "@renewlet/shared/schemas/physical-assets";

export const ALLOWED_PHYSICAL_ASSET_IMAGE_TYPES = new Set([
  "image/png",
  "image/webp",
  "image/jpeg",
]);

export type PhysicalAssetImageValidationError = "unsupported" | "tooLarge";

export interface PreparedPhysicalAssetImage {
  file: File;
  hasTransparency: boolean;
  previewUrl: string;
}

export function validatePhysicalAssetImageFile(file: File): PhysicalAssetImageValidationError | null {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_PHYSICAL_ASSET_IMAGE_TYPES.has(mime)) {
    return "unsupported";
  }
  if (file.size <= 0 || file.size > PHYSICAL_ASSET_MAX_IMAGE_BYTES) {
    return "tooLarge";
  }
  return null;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode image"));
    img.src = src;
  });
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
    reader.readAsDataURL(blob);
  });
}

/** 采样探测图像是否包含透明像素（如 PNG/WebP 抠图），用于自动启用白色贴纸描边。 */
export function detectTransparencyFromImageElement(img: HTMLImageElement): boolean {
  const maxProbeSide = 160;
  const width = Math.max(1, img.naturalWidth || img.width);
  const height = Math.max(1, img.naturalHeight || img.height);
  const ratio = Math.min(1, maxProbeSide / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * ratio));
  const targetHeight = Math.max(1, Math.round(height * ratio));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;

  ctx.clearRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const { data } = ctx.getImageData(0, 0, targetWidth, targetHeight);

  let transparentPixels = 0;
  const totalPixels = targetWidth * targetHeight;
  for (let i = 3; i < data.length; i += 4) {
    if ((data[i] ?? 255) < 245) {
      transparentPixels += 1;
    }
  }
  return transparentPixels / totalPixels >= 0.01;
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * 预处理上传或粘贴的图片：
 * - 自动探测透明通道（PNG/WebP 抠图 -> hasTransparency = true）
 * - 超大尺寸等比压缩至 1024px 以内，透明图保留 PNG 通道，普通不透明照片转轻量 WebP/JPEG
 */
export async function preparePhysicalAssetImage(
  source: File | Blob,
  filename = "asset-image.png",
  maxSide = 1024,
): Promise<PreparedPhysicalAssetImage> {
  const dataUrl = await readBlobAsDataUrl(source);
  const img = await loadImageElement(dataUrl);
  const hasTransparency = detectTransparencyFromImageElement(img);

  const naturalWidth = Math.max(1, img.naturalWidth || img.width);
  const naturalHeight = Math.max(1, img.naturalHeight || img.height);
  const needsResize = Math.max(naturalWidth, naturalHeight) > maxSide;

  if (!needsResize && source instanceof File && ALLOWED_PHYSICAL_ASSET_IMAGE_TYPES.has(source.type.toLowerCase()) && source.size <= PHYSICAL_ASSET_MAX_IMAGE_BYTES) {
    return { file: source, hasTransparency, previewUrl: dataUrl };
  }

  const scale = needsResize ? maxSide / Math.max(naturalWidth, naturalHeight) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const fallbackFile = source instanceof File ? source : new File([source], filename, { type: source.type || "image/png" });
    return { file: fallbackFile, hasTransparency, previewUrl: dataUrl };
  }
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  let outputMime = hasTransparency ? "image/png" : "image/webp";
  let blob = await canvasToBlob(canvas, outputMime, hasTransparency ? undefined : 0.86);
  if (!blob || !ALLOWED_PHYSICAL_ASSET_IMAGE_TYPES.has(blob.type.toLowerCase())) {
    outputMime = hasTransparency ? "image/png" : "image/jpeg";
    blob = await canvasToBlob(canvas, outputMime, hasTransparency ? undefined : 0.88);
  }
  if (!blob) {
    const fallbackFile = source instanceof File ? source : new File([source], filename, { type: source.type || "image/png" });
    return { file: fallbackFile, hasTransparency, previewUrl: dataUrl };
  }
  if (hasTransparency && blob.size > PHYSICAL_ASSET_MAX_IMAGE_BYTES) {
    const webpBlob = await canvasToBlob(canvas, "image/webp", 0.9);
    if (webpBlob && webpBlob.size <= PHYSICAL_ASSET_MAX_IMAGE_BYTES) {
      blob = webpBlob;
      outputMime = "image/webp";
    }
  }

  const ext = outputMime === "image/png" ? "png" : outputMime === "image/webp" ? "webp" : "jpg";
  const baseName = filename.replace(/\.[^.]+$/, "") || "asset-image";
  const file = new File([blob], `${baseName}.${ext}`, { type: outputMime });
  const previewUrl = await readBlobAsDataUrl(blob);
  return { file, hasTransparency, previewUrl };
}

export async function dataUrlToPreparedPhysicalAssetImage(dataUrl: string): Promise<PreparedPhysicalAssetImage> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return preparePhysicalAssetImage(blob, "cropped-asset.png");
}
