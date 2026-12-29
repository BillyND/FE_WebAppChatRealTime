import { expect, test as base } from "@playwright/test";
import { deflateSync } from "node:zlib";

export const PASSWORD = "correct horse battery";
let counter = 0;
const unique = () => `${Date.now().toString(36).slice(-5)}${counter++}`;

const PHONE = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true };
const DESKTOP = { viewport: { width: 1280, height: 800 } };

/** A real PNG of the given size, so compression and upload run as for a photo. */
export function picture(width = 2400, height = 1600, name = "photo.png") {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buffer) => (buffer.reduce((c, byte) => crcTable[(c ^ byte) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.alloc(width * 3 + 1);
  for (let x = 0; x < width; x++) row.set([x % 255, 120, 200], 1 + x * 3);
  const pixels = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  const buffer = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", pixels), chunk("IEND", Buffer.alloc(0))]);
  return { name, mimeType: "image/png", buffer };
}

export const test = base.extend({
  /**
   * `person("alice", { phone: true })` registers an account and opens its own browser, signed in.
   * Any console error or uncaught exception in any of them fails the test.
   */
  person: async ({ browser, baseURL, channel }, use) => {
    const contexts = [];
    const problems = [];
    await use(async (name, { phone = false, signedIn = true } = {}) => {
      const context = await browser.newContext({ baseURL, ...(phone ? PHONE : DESKTOP) });
      contexts.push(context);
      const id = unique();
      const account = { username: `${name}_${id}`.slice(0, 15), email: `${name}-${id}@example.com` };
      const headers = { "x-requested-with": "connectify" };
      const registered = await context.request.post("/api/auth/register", { headers, data: { ...account, password: PASSWORD } });
      expect(registered.status()).toBe(201);
      if (signedIn) {
        const login = await context.request.post("/api/auth/login", { headers, data: { email: account.email, password: PASSWORD } });
        account.id = (await login.json()).user.id;
      }
      const page = await context.newPage();
      const watch = (target) => {
        target.on("pageerror", (error) => problems.push(`${name}: ${error.message}`));
        target.on("console", (message) => {
          if (message.type() === "error" && !/net::ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(message.text())) problems.push(`${name}: ${message.text()}`);
        });
        target.on("response", (response) => response.status() >= 500 && problems.push(`${name}: ${response.status()} ${response.url()}`));
      };
      watch(page);
      context.on("page", watch);
      const api = async (method, path, data) => {
        const response = await context.request.fetch(`/api${path}`, { method, headers, data });
        return response.json();
      };
      return { ...account, context, page, api };
    });
    await Promise.all(contexts.map((context) => context.close()));
    expect(problems).toEqual([]);
  },
});

export { expect };
export const uid = () => `e2e-${unique()}`;
