// Stands in for Cloudinary in local development and tests. It checks upload signatures like the real
// service, keeps files in memory and never talks to the network.
import { createHash } from "node:crypto";
import { createServer } from "node:http";

export const FAKE_CLOUDINARY = { cloudName: "fake-cloud", apiKey: "fake-key", apiSecret: "fake-secret-for-local-tests" };

const sign = (params) =>
  createHash("sha1")
    .update(Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join("&") + FAKE_CLOUDINARY.apiSecret)
    .digest("hex");

function identify(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { format: "png", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let i = 2; i + 9 < bytes.length; ) {
      const marker = bytes[i + 1];
      if (marker >= 0xc0 && marker <= 0xc3) return { format: "jpg", height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
      i += 2 + bytes.readUInt16BE(i + 2);
    }
  }
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") {
    const kind = bytes.toString("ascii", 12, 16);
    if (kind === "VP8 ") return { format: "webp", width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
    if (kind === "VP8X") return { format: "webp", width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
    const bits = bytes.readUInt32LE(21);
    return { format: "webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return null;
}

export async function startFakeCloudinary({ port = 0 } = {}) {
  const files = new Map();
  const log = [];
  let version = 1_700_000_000;
  const server = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    const reply = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const url = new URL(req.url, "http://fake");
    if (req.method === "POST") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const form = await new Response(Buffer.concat(chunks), { headers: { "content-type": req.headers["content-type"] } }).formData();
      const fields = Object.fromEntries([...form].filter(([key]) => !["file", "api_key", "signature"].includes(key)));
      if (form.get("api_key") !== FAKE_CLOUDINARY.apiKey || form.get("signature") !== sign(fields)) return reply(401, { error: { message: "Invalid Signature" } });
      if (url.pathname.endsWith("/destroy")) {
        log.push({ action: "destroy", publicId: fields.public_id });
        files.delete(fields.public_id);
        return reply(200, { result: "ok" });
      }
      const bytes = Buffer.from(await form.get("file").arrayBuffer());
      const info = identify(bytes);
      if (!info) return reply(400, { error: { message: "Unsupported file" } });
      version += 1;
      files.set(fields.public_id, { bytes, format: info.format });
      log.push({ action: "upload", publicId: fields.public_id, bytes: bytes.length, ...info });
      return reply(200, { public_id: fields.public_id, version, ...info, bytes: bytes.length, signature: sign({ public_id: fields.public_id, version }) });
    }
    const match = /\/image\/upload\/(?:.*\/)?v\d+\/(.+)\.\w+$/.exec(url.pathname);
    const file = match && files.get(match[1]);
    if (!file) return reply(404, { error: { message: "Not found" } });
    res.writeHead(200, { "Content-Type": `image/${file.format === "jpg" ? "jpeg" : file.format}` });
    res.end(file.bytes);
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    files,
    log,
    env: {
      CLOUDINARY_NAME: FAKE_CLOUDINARY.cloudName,
      CLOUDINARY_API_KEY: FAKE_CLOUDINARY.apiKey,
      CLOUDINARY_API_SECRET: FAKE_CLOUDINARY.apiSecret,
      CLOUDINARY_API_BASE: base,
      CLOUDINARY_DELIVERY_BASE: base,
    },
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}
