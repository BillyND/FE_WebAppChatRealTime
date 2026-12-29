// A stand-in for Clerk's Backend API and token signing, for tests. It holds users and sessions in
// memory, publishes its public key like the real JWKS endpoint and signs real RS256 session tokens.
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { createServer } from "node:http";

const id = (prefix) => `${prefix}_${randomBytes(12).toString("hex")}`;
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

export async function startFakeClerk({ port = 0 } = {}) {
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const strangerKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = id("ins");
  const users = new Map();
  const sessions = new Map();

  const userJson = (user) => ({
    object: "user",
    id: user.id,
    username: user.username ?? null,
    first_name: user.firstName ?? null,
    last_name: user.lastName ?? null,
    image_url: user.imageUrl ?? "",
    has_image: Boolean(user.imageUrl),
    primary_email_address_id: user.emails[0]?.id ?? null,
    email_addresses: user.emails.map((address) => ({
      object: "email_address",
      id: address.id,
      email_address: address.email,
      verification: { status: address.verified ? "verified" : "unverified", strategy: "email_code" },
      linked_to: [],
    })),
    phone_numbers: [],
    web3_wallets: [],
    external_accounts: [],
    enterprise_accounts: [],
    saml_accounts: [],
    passkeys: [],
    public_metadata: {},
    private_metadata: {},
    unsafe_metadata: {},
  });

  const server = createServer((req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (!req.headers.authorization?.startsWith("Bearer sk_test_")) return reply(401, { errors: [{ code: "authentication_invalid" }] });
    if (req.url.startsWith("/v1/jwks")) return reply(200, { keys: [{ ...keys.publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" }] });
    const user = users.get(/^\/v1\/users\/([\w-]+)/.exec(req.url)?.[1]);
    return user ? reply(200, userJson(user)) : reply(404, { errors: [{ code: "resource_not_found", message: "not found" }] });
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));

  return {
    env: { CLERK_SECRET_KEY: "sk_test_fake_for_local_tests", CLERK_API_URL: `http://127.0.0.1:${server.address().port}` },
    users,
    sessions,
    addUser({ email, verified = true, emails, ...rest }) {
      const user = { id: id("user"), emails: (emails ?? [{ email, verified }]).map((e) => ({ id: id("idn"), ...e })), ...rest };
      users.set(user.id, user);
      return user;
    },
    createSession(userId) {
      const sessionId = id("sess");
      sessions.set(sessionId, { userId, revoked: false });
      return sessionId;
    },
    revoke(sessionId) {
      const session = sessions.get(sessionId);
      if (session) session.revoked = true;
    },
    /** A session token as the browser would get it; null once the session is revoked. */
    token(sessionId, { origin, expiresIn = 60, claims = {}, forged = false } = {}) {
      const session = sessions.get(sessionId);
      if (!session || session.revoked || !users.has(session.userId)) return null;
      const now = Math.floor(Date.now() / 1000);
      // `cat` marks a session token; the official library refuses anything else.
      const head = encode({ alg: "RS256", typ: "JWT", kid, cat: "cl_B7d4PD111AAA" });
      const body = encode({ iss: "https://fake.clerk.accounts.dev", sub: session.userId, sid: sessionId, azp: origin, iat: now - 1, nbf: now - 10, exp: now + expiresIn, ...claims });
      const signature = sign("RSA-SHA256", Buffer.from(`${head}.${body}`), (forged ? strangerKeys : keys).privateKey).toString("base64url");
      return `${head}.${body}.${signature}`;
    },
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}
