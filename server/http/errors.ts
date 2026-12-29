/** An error whose message is safe to show to the user. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (message: string) => new HttpError(400, "BAD_REQUEST", message);
export const unauthorized = () => new HttpError(401, "UNAUTHORIZED", "Please sign in.");
export const forbidden = () => new HttpError(403, "FORBIDDEN", "You're not allowed to do that.");
export const notFound = (what = "Item") => new HttpError(404, "NOT_FOUND", `${what} not found.`);

export const isDuplicate = (error: unknown) => (error as { code?: number })?.code === 11000;
