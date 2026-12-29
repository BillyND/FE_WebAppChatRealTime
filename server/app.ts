import { readFileSync } from "node:fs";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { healthReport } from "./health.js";
import { HttpError } from "./http/errors.js";
import { MAX_BODY, csrfGuard, securityHeaders } from "./http/security.js";
import { authRoutes } from "./routes/auth.js";
import { conversations } from "./routes/conversations.js";
import { events } from "./routes/events.js";
import { reports, uploads } from "./routes/misc.js";
import { comments, posts } from "./routes/posts.js";
import { profile, users } from "./routes/users.js";

function readVersion(): string {
  try {
    return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
  } catch {
    return "unknown";
  }
}
const version = readVersion();

const health: RequestHandler = async (req, res) => {
  res.setHeader("Content-Type", "application/health+json; charset=utf-8");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return void res.status(405).send(JSON.stringify({ status: "fail", output: "Only GET is supported." }));
  }
  const report = await healthReport(version);
  res.status(report.status === "fail" ? 503 : 200).send(JSON.stringify(report));
};

const onError: ErrorRequestHandler = (error, req, res, _next) => {
  if (res.headersSent) return void res.end();
  // Errors raised by Express itself (bad JSON, body too large) carry a client status.
  const given = Number(error?.status ?? error?.statusCode);
  const status: number = error instanceof HttpError ? error.status : given >= 400 && given < 500 ? given : 500;
  if (status >= 500 && !(error instanceof HttpError)) console.error(`${req.method} ${req.path} failed:`, error);
  const body =
    error instanceof HttpError
      ? { code: error.code, message: error.message }
      : status < 500
        ? { code: "BAD_REQUEST", message: "Invalid request." }
        : { code: "SERVER_ERROR", message: "Something went wrong. Please try again." };
  res.status(status).json({ error: body });
};

const app = express();
app.disable("x-powered-by");
app.set("etag", false);
app.use(securityHeaders);
app.all("/api/health", health);
app.use("/api", csrfGuard, express.json({ limit: MAX_BODY }));
app.use("/api/auth", authRoutes);
app.use("/api/me", profile);
app.use("/api/users", users);
app.use("/api/posts", posts);
app.use("/api/comments", comments);
app.use("/api/conversations", conversations);
app.use("/api/uploads", uploads);
app.use("/api/reports", reports);
app.use("/api/events", events);
app.use("/api", () => {
  throw new HttpError(404, "NOT_FOUND", "Unknown API route.");
});
app.use(onError);

export default app;
