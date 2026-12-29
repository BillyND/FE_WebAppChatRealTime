import { api } from "./api";

export const DEFAULT_AVATAR = "/default-avatar.webp";
const MAX_INPUT = 20 * 1024 * 1024;
const MAX_UPLOAD = 5 * 1024 * 1024;

/** Cloudinary resizes and re-encodes on delivery; other addresses are used as they are. */
export function sized(url, width, square) {
  if (!url || !url.includes("/image/upload/")) return url;
  const crop = square ? `c_fill,g_auto,w_${width},h_${width}` : `c_limit,w_${width}`;
  return url.replace("/image/upload/", `/image/upload/f_auto,q_auto,${crop}/`);
}

const toBlob = (canvas, type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));

/** Shrinks a picture in the browser before it is uploaded. */
export async function compressImage(file, maxSide = 1600) {
  if (!file.type.startsWith("image/")) throw new Error("Please select an image!");
  if (file.size > MAX_INPUT) throw new Error("Please select an image smaller than 20MB.");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This image can't be read, please choose another one.");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  // Animated GIFs would lose their animation on a canvas.
  if (file.type === "image/gif" && file.size <= MAX_UPLOAD) {
    bitmap.close();
    return { blob: file, width, height };
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  let blob = await toBlob(canvas, "image/webp");
  if (blob?.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg");
  if (!blob || blob.size > MAX_UPLOAD) throw new Error("This image is too large, please choose another one.");
  return { blob, width, height };
}

/** Browser -> Cloudinary directly, with a signature from our server. Returns the reference to save. */
export async function uploadImage(kind, blob) {
  const ticket = await api("/uploads/sign", { method: "POST", body: { kind } });
  const form = new FormData();
  Object.entries(ticket.fields).forEach(([key, value]) => form.set(key, value));
  form.set("file", blob);
  let result;
  try {
    const response = await fetch(ticket.url, { method: "POST", body: form, signal: AbortSignal.timeout(60_000) });
    result = response.ok ? await response.json() : null;
  } catch {
    result = null;
  }
  if (!result) throw new Error("Image upload failed. Please try again.");
  const { public_id: publicId, version, signature, format, width, height } = result;
  return { publicId, version, signature, format, width, height };
}
