// Tests talk to real server processes over HTTP, the same way a browser does.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { MongoClient } from "mongodb";
import { inject } from "vitest";

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

export const newDbName = () => `test-${randomBytes(6).toString("hex")}`;

export interface Server {
  url: string;
  output: () => string;
  stop: () => Promise<void>;
}

export async function startServer(dbName: string, env: Record<string, string> = {}): Promise<Server> {
  const port = await freePort();
  const child = spawn(process.execPath, ["--import", "tsx", "server/dev.ts"], {
    env: {
      PATH: process.env.PATH!,
      MONGODB_URI: inject("mongoUri"),
      MONGODB_DB: dbName,
      API_PORT: String(port),
      RATE_LIMIT_FACTOR: "1000",
      // Most tests sign in with the built-in form; the Clerk tests switch it.
      VITE_AUTH_PROVIDER: "password",
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  const keep = (chunk: Buffer) => (output = (output + chunk).slice(-20_000));
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw new Error("server exited:\n" + output);
    if (await fetch(`${url}/api/health`).then((r) => r.ok, () => false)) {
      return {
        url,
        output: () => output,
        stop: () =>
          new Promise<void>((resolve) => {
            if (child.exitCode !== null) return resolve();
            child.once("exit", () => resolve());
            child.kill("SIGTERM");
          }),
      };
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill("SIGKILL");
  throw new Error("server did not start:\n" + output);
}

export async function withDb<T>(dbName: string, work: (db: import("mongodb").Db) => Promise<T>) {
  const client = await new MongoClient(inject("mongoUri")).connect();
  try {
    return await work(client.db(dbName));
  } finally {
    await client.close();
  }
}

function parseBody(text: string): any {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

export class Client {
  cookie = "";
  id = "";
  username = "";
  email = "";

  constructor(public base: string) {}

  async request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(this.base + path, {
      method,
      headers: {
        "x-requested-with": "connectify",
        ...(body !== undefined && { "content-type": "application/json" }),
        ...(this.cookie && { cookie: this.cookie }),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const set = response.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0]!.endsWith("=") ? "" : set.split(";")[0]!;
    const text = await response.text();
    return { status: response.status, body: parseBody(text), headers: response.headers };
  }

  get = (path: string) => this.request("GET", path);
  post = (path: string, body: unknown = {}) => this.request("POST", path, body);
  put = (path: string, body: unknown = {}) => this.request("PUT", path, body);
  patch = (path: string, body: unknown) => this.request("PATCH", path, body);
  del = (path: string) => this.request("DELETE", path);

  /** Same person, another server instance. */
  on(base: string) {
    const copy = new Client(base);
    Object.assign(copy, { cookie: this.cookie, id: this.id, username: this.username, email: this.email });
    return copy;
  }
}

export async function signUp(base: string, name: string) {
  const client = new Client(base);
  const suffix = randomBytes(3).toString("hex");
  client.username = `${name}_${suffix}`.slice(0, 15);
  client.email = `${name}-${suffix}@example.com`;
  const password = "correct horse battery";
  const registered = await client.post("/api/auth/register", { email: client.email, username: client.username, password });
  if (registered.status !== 201) throw new Error("register failed " + JSON.stringify(registered.body));
  const login = await client.post("/api/auth/login", { email: client.email, password });
  client.id = login.body.user.id;
  return client;
}

export interface SseEvent {
  event: string;
  id?: string;
  data: any;
}

/** Reads a server-sent event stream until closed. */
export async function openStream(client: Client, query = "", headers: Record<string, string> = {}) {
  const abort = new AbortController();
  const response = await fetch(`${client.base}/api/events${query}`, { headers: { cookie: client.cookie, ...headers }, signal: abort.signal });
  const events: SseEvent[] = [];
  let ended = false;
  let lastId = "";
  const listeners = new Set<() => void>();
  const done = (async () => {
    if (!response.ok) return;
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true });
        let cut: number;
        while ((cut = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          const fields: Record<string, string> = {};
          for (const line of block.split("\n")) {
            const at = line.indexOf(": ");
            if (at > 0) fields[line.slice(0, at)] = line.slice(at + 2);
          }
          if (fields.id) lastId = fields.id;
          if (fields.event) events.push({ event: fields.event, id: fields.id, data: JSON.parse(fields.data!) });
          listeners.forEach((notify) => notify());
        }
      }
    } catch {
      // aborted by close()
    } finally {
      ended = true;
      listeners.forEach((notify) => notify());
    }
  })();

  const waitFor = (match: (event: SseEvent) => boolean, ms = 8_000) =>
    new Promise<SseEvent>((resolve, reject) => {
      const check = () => {
        const found = events.find(match);
        if (found) finish(() => resolve(found));
      };
      const finish = (settle: () => void) => {
        clearTimeout(timer);
        listeners.delete(check);
        settle();
      };
      const timer = setTimeout(() => finish(() => reject(new Error("no matching event; got " + JSON.stringify(events.map((e) => e.data.type ?? e.event))))), ms);
      listeners.add(check);
      check();
    });

  return {
    status: response.status,
    events,
    waitFor,
    update: (type: string, ms?: number) => waitFor((e) => e.event === "update" && e.data.type === type, ms),
    updates: () => events.filter((e) => e.event === "update").map((e) => e.data),
    lastId: () => lastId,
    ended: () => ended,
    done,
    close: async () => {
      abort.abort();
      await done;
    },
  };
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export const uid = () => randomBytes(8).toString("hex");
export const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
