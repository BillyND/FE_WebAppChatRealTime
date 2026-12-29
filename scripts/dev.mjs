// `npm run dev`: web app, API and - unless .env says otherwise - a throwaway database, a fake
// Cloudinary and the built-in sign-in form. Nothing here needs real keys.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { startFakeCloudinary } from "./fake-cloudinary.mjs";
import { startMongo } from "./mongo.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
const env = { ...process.env };
const stops = [];

if (!env.MONGODB_URI) {
  const mongo = await startMongo();
  stops.push(mongo.stop);
  env.MONGODB_URI = mongo.uri;
  console.log("Using a throwaway database (data is lost on exit).");
}
if (!env.CLOUDINARY_API_SECRET) {
  const cloud = await startFakeCloudinary();
  stops.push(cloud.stop);
  Object.assign(env, cloud.env);
  console.log("Using a fake Cloudinary.");
}
if (!env.CLERK_SECRET_KEY || !env.VITE_CLERK_PUBLISHABLE_KEY) {
  env.VITE_AUTH_PROVIDER = "password";
  console.log("No Clerk keys: using the built-in e-mail and password form.");
}

const run = (command, args) => spawn(command, args, { stdio: "inherit", env });
const children = [run("npx", ["tsx", "watch", "server/dev.ts"]), run("npx", ["vite"])];

let closing = false;
async function close(code = 0) {
  if (closing) return;
  closing = true;
  children.forEach((child) => child.kill("SIGTERM"));
  await Promise.all(stops.map((stop) => stop()));
  process.exit(code);
}
children.forEach((child) => child.on("exit", (code) => close(code ?? 0)));
process.on("SIGINT", () => close());
process.on("SIGTERM", () => close());
