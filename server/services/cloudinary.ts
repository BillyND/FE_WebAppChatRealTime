// Browsers upload straight to Cloudinary with a signature issued here; images never pass through the API.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";
import type { ImageDoc } from "../db.js";
import { HttpError, badRequest } from "../http/errors.js";
import type { ImageRef } from "../http/validate.js";

export type UploadKind = "post" | "avatar" | "message";

/** Applied by Cloudinary on upload. It is part of the signature, so a client cannot remove it. */
const INCOMING: Record<UploadKind, string> = {
  post: "c_limit,w_1600,h_1600",
  message: "c_limit,w_1600,h_1600",
  avatar: "c_fill,g_auto,w_512,h_512",
};

const sign = (params: Record<string, string | number>) => {
  const base = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1")
    .update(base + config.cloudinary.apiSecret)
    .digest("hex");
};

const folder = (kind: UploadKind, userId: string) => `connectify/${config.mongoDb}/${kind}/${userId}`;

function assertConfigured() {
  const { cloudName, apiKey, apiSecret } = config.cloudinary;
  if (!cloudName || !apiKey || !apiSecret) throw new HttpError(503, "UPLOADS_DISABLED", "Image upload is not available right now.");
}

export function uploadTicket(kind: UploadKind, userId: string) {
  assertConfigured();
  const signed = {
    allowed_formats: "jpg,jpeg,png,webp,gif",
    public_id: `${folder(kind, userId)}/${randomBytes(12).toString("hex")}`,
    timestamp: Math.floor(Date.now() / 1000),
    transformation: INCOMING[kind],
  };
  return {
    url: `${config.cloudinary.apiBase}/v1_1/${config.cloudinary.cloudName}/image/upload`,
    fields: { ...signed, api_key: config.cloudinary.apiKey, signature: sign(signed) },
  };
}

/**
 * Server-side upload, used only to move pictures that the old app stored inline in the database.
 * The name is derived from the record, so running it again replaces the same file.
 */
export async function uploadInline(kind: UploadKind, userId: string, name: string, dataUri: string): Promise<ImageDoc> {
  assertConfigured();
  const signed = {
    overwrite: "true",
    public_id: `${folder(kind, userId)}/${name}`,
    timestamp: Math.floor(Date.now() / 1000),
    transformation: INCOMING[kind],
  };
  const body = new FormData();
  for (const [key, value] of Object.entries(signed)) body.set(key, String(value));
  body.set("api_key", config.cloudinary.apiKey);
  body.set("signature", sign(signed));
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUri);
  if (!match) throw new Error("not a base64 picture");
  body.set("file", new Blob([Buffer.from(match[2]!, "base64")], { type: match[1]! }), "legacy");
  const response = await fetch(`${config.cloudinary.apiBase}/v1_1/${config.cloudinary.cloudName}/image/upload`, { method: "POST", body, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`upload answered ${response.status}`);
  const result = (await response.json()) as { public_id: string; version: number; format: string; width: number; height: number };
  return { publicId: result.public_id, version: result.version, format: result.format, width: result.width, height: result.height };
}

/** Accepts an upload only if Cloudinary signed it and it sits in this user's own folder. */
export function acceptUpload(kind: UploadKind, userId: string, ref: ImageRef): ImageDoc {
  assertConfigured();
  const expected = sign({ public_id: ref.publicId, version: ref.version });
  const genuine = timingSafeEqual(Buffer.from(expected), Buffer.from(ref.signature));
  if (!genuine || !ref.publicId.startsWith(`${folder(kind, userId)}/`)) throw badRequest("The image upload could not be verified.");
  const { publicId, version, format, width, height } = ref;
  return { publicId, version, format, width, height };
}

export const imageUrl = (image: ImageDoc) =>
  image.url ?? `${config.cloudinary.deliveryBase}/${config.cloudinary.cloudName}/image/upload/v${image.version}/${image.publicId}.${image.format}`;

/** Best effort: a failed delete leaves an unused file but must not fail the user's action. */
export async function deleteImage(image: ImageDoc | null | undefined) {
  if (!image?.publicId || !config.cloudinary.apiSecret) return;
  const signed = { invalidate: "true", public_id: image.publicId, timestamp: Math.floor(Date.now() / 1000) };
  const body = new URLSearchParams({ ...signed, timestamp: String(signed.timestamp), api_key: config.cloudinary.apiKey, signature: sign(signed) });
  try {
    const response = await fetch(`${config.cloudinary.apiBase}/v1_1/${config.cloudinary.cloudName}/image/destroy`, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) console.warn("cloudinary delete failed with status", response.status);
  } catch (error) {
    console.warn("cloudinary delete failed:", error instanceof Error ? error.message : error);
  }
}
