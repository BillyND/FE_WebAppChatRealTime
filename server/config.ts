// Every environment variable the server reads is listed here and in .env.example.
const env = process.env;

export const onVercel = Boolean(env.VERCEL);
/** Local-only overrides (fake services for tests) are never honoured on a Vercel deployment. */
const localOnly = (value: string | undefined) => (onVercel ? undefined : value);

export const config = {
  get mongoUri() {
    if (!env.MONGODB_URI) throw new Error("MONGODB_URI is not set");
    return env.MONGODB_URI;
  },
  mongoDb: env.MONGODB_DB || "connectify",
  cloudinary: {
    cloudName: env.CLOUDINARY_NAME || "",
    apiKey: env.CLOUDINARY_API_KEY || "",
    apiSecret: env.CLOUDINARY_API_SECRET || "",
    apiBase: localOnly(env.CLOUDINARY_API_BASE) || "https://api.cloudinary.com",
    deliveryBase: localOnly(env.CLOUDINARY_DELIVERY_BASE) || "https://res.cloudinary.com",
  },
  /** Raises every rate limit, for automated tests only. */
  rateFactor: Number(localOnly(env.RATE_LIMIT_FACTOR)) || 1,
  smtpUrl: env.SMTP_URL || "",
  mailFrom: env.MAIL_FROM || "",
  reportWebhookUrl: env.REPORT_WEBHOOK_URL || "",
  /** Public address used in e-mail links. Never taken from the request's Host header. */
  get appUrl() {
    const host = env.VERCEL_ENV === "production" ? env.VERCEL_PROJECT_PRODUCTION_URL : env.VERCEL_URL;
    return (env.APP_URL || (host ? `https://${host}` : "http://localhost:3006")).replace(/\/+$/, "");
  },
  realtime: {
    /** A stream is closed cleanly before the platform limit (Hobby: 300 s) and the browser reconnects. */
    lifetimeMs: Number(localOnly(env.SSE_LIFETIME_MS)) || 270_000,
    heartbeatMs: Number(localOnly(env.SSE_HEARTBEAT_MS)) || 15_000,
    presenceMs: Number(localOnly(env.PRESENCE_MS)) || 15_000,
    forcePolling: env.REALTIME_MODE === "poll",
  },
};
