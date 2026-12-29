// Fixed at build time. "password" brings back the built-in form if Clerk cannot be used.
export const USES_CLERK = import.meta.env.VITE_AUTH_PROVIDER !== "password";
export const CLERK_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || "";
