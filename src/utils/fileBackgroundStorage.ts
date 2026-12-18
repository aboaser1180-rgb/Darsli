import type { FileBackgroundConfig } from "../types";

const STORAGE_PREFIX = "darsli_file_backgrounds_v1";

function storageKeyForOwner(ownerUid?: string): string {
  const safeOwner = ownerUid && ownerUid.trim() ? ownerUid.trim() : "guest";
  return `${STORAGE_PREFIX}_${safeOwner}`;
}

export const DEFAULT_FILE_BACKGROUND: FileBackgroundConfig = {
  preset: "white",
  customColor: "#F2F8FC",
  imageDataUrl: undefined,
  imageOpacity: 0.18,
};

function readAllBackgrounds(ownerUid?: string): Record<string, FileBackgroundConfig> {
  try {
    const key = storageKeyForOwner(ownerUid);
    const raw =
      localStorage.getItem(key) ||
      (!ownerUid ? localStorage.getItem(STORAGE_PREFIX) : null);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getFileBackgroundConfig(
  fileId: string,
  ownerUid?: string
): FileBackgroundConfig {
  if (!fileId) return { ...DEFAULT_FILE_BACKGROUND };
  const map = readAllBackgrounds(ownerUid);
  const found = map[fileId];
  if (!found) return { ...DEFAULT_FILE_BACKGROUND };
  return {
    preset: found.preset || "white",
    customColor: found.customColor || "#F2F8FC",
    imageDataUrl: typeof found.imageDataUrl === "string" ? found.imageDataUrl : undefined,
    imageOpacity:
      typeof found.imageOpacity === "number"
        ? Math.max(0.08, Math.min(0.45, found.imageOpacity))
        : 0.18,
  };
}

export function saveFileBackgroundConfig(
  fileId: string,
  config: FileBackgroundConfig,
  ownerUid?: string
): boolean {
  if (!fileId) return false;
  try {
    const map = readAllBackgrounds(ownerUid);
    map[fileId] = config;
    localStorage.setItem(storageKeyForOwner(ownerUid), JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

export async function compressBackgroundImageFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("تعذر قراءة الصورة"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = dataUrl;
  });

  const maxDim = 1240;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.78);
}
