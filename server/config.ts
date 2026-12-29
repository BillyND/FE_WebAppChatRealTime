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
  reportWebhookUrl: env.REPORT_WEBHOOK_URL || "",
  /** Who checks passwords: Clerk, or ("password") the built-in form as a fallback. The browser build reads the same variable. */
  authProvider: env.VITE_AUTH_PROVIDER === "password" ? ("password" as const) : ("clerk" as const),
  clerk: {
    secretKey: env.CLERK_SECRET_KEY || "",
    apiUrl: localOnly(env.CLERK_API_URL),
  },
  /** Public addresses of the site besides the one a request came to. */
  appUrls: [env.APP_URL, env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_BRANCH_URL, env.VERCEL_URL]
    .filter((value) => value !== undefined && value !== "")
    .map((value) => new URL(value!.includes("://") ? value! : `https://${value}`).origin),
  realtime: {
    /** A stream is closed cleanly before the platform limit (Hobby: 300 s) and the browser reconnects. */
    lifetimeMs: Number(localOnly(env.SSE_LIFETIME_MS)) || 270_000,
    heartbeatMs: Number(localOnly(env.SSE_HEARTBEAT_MS)) || 15_000,
    presenceMs: Number(localOnly(env.PRESENCE_MS)) || 15_000,
    forcePolling: env.REALTIME_MODE === "poll",
  },
};
