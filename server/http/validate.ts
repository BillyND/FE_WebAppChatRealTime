import { ObjectId } from "mongodb";
import { z } from "zod";
import { badRequest, notFound } from "./errors.js";

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw badRequest(issue ? `${issue.path.join(".") || "request"}: ${issue.message}` : "Invalid request.");
}

const HEX_ID = /^[a-f0-9]{24}$/i;

export function objectId(value: unknown, what = "Item"): ObjectId {
  if (typeof value !== "string" || !HEX_ID.test(value)) throw notFound(what);
  return new ObjectId(value);
}

export const email = z.string().trim().toLowerCase().max(100).pipe(z.email("Please enter a valid email address."));
export const password = z.string().min(8, "Password must be at least 8 characters.").max(128);
/** Chosen by the browser so that retrying a send cannot create a duplicate. */
export const clientId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
export const pageLimit = (max: number, fallback: number) => z.coerce.number().int().min(1).max(max).catch(fallback);

export const imageRef = z.object({
  publicId: z.string().max(200),
  version: z.number().int().positive(),
  signature: z.string().regex(/^[a-f0-9]{40}$/),
  format: z.enum(["jpg", "jpeg", "png", "webp", "gif"]),
  width: z.number().int().min(1).max(8000),
  height: z.number().int().min(1).max(8000),
});
export type ImageRef = z.output<typeof imageRef>;
