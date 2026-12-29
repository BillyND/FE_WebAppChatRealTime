export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let unauthorized = async () => false;
/** The handler may renew the session; answering true repeats the request once. */
export const onUnauthorized = (handler) => (unauthorized = handler);

/** Every call goes to the same origin; the session travels in an HttpOnly cookie. */
export async function api(path, { method = "GET", body, timeout = 20_000, retried = false } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        "x-requested-with": "connectify",
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new ApiError(0, "OFFLINE", "Network error. Check your connection and try again.");
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    if (response.status === 401 && !path.startsWith("/auth/") && (await unauthorized()) && !retried) {
      return api(path, { method, body, timeout, retried: true });
    }
    throw new ApiError(response.status, data?.error?.code, data?.error?.message || "Server error!");
  }
  return data;
}

export const query = (params) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => value && search.set(key, value));
  const text = search.toString();
  return text ? `?${text}` : "";
};

export const newClientId = () => crypto.randomUUID();
