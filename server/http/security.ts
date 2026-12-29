import type { NextFunction, Request, Response } from "express";
import { config } from "../config.js";
import { HttpError } from "./errors.js";

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  res.setHeader("Cache-Control", "no-store");
  next();
}

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
export const MAX_BODY = 64 * 1024;

/**
 * CSRF protection on top of the SameSite cookie. A foreign page cannot add a custom header
 * without a CORS preflight, which this API never allows; a mismatching Origin is refused too.
 */
export function csrfGuard(req: Request, _res: Response, next: NextFunction) {
  if (SAFE.has(req.method)) return next();
  // Checked here as well as by the JSON parser: on Vercel the body is already read before Express runs.
  if (Number(req.headers["content-length"] || 0) > MAX_BODY) return next(new HttpError(413, "TOO_LARGE", "Request is too large."));
  const refused = () => next(new HttpError(403, "CSRF", "Request refused."));
  if (req.headers["x-requested-with"] !== "connectify") return refused();
  const origin = req.headers.origin;
  if (origin && !sameOrigin(origin, req)) return refused();
  next();
}

/** Addresses a page of this app can be served from, for the request at hand. */
export const siteOrigins = (req: Request) => [`https://${req.headers.host}`, `http://${req.headers.host}`, ...config.appUrls];

const sameOrigin = (origin: string, req: Request) => siteOrigins(req).includes(origin);
