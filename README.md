# Social Connectify

A small social network with chat: posts with a picture, comments, likes, follows, people search and
real-time messages. One Vercel project serves the React app and the API from the same origin.

## How it fits together

| Part | Where | Notes |
| --- | --- | --- |
| Web app | `src/` | Vite, React, antd, styled-components, zustand |
| API | `server/`, entry `api/index.ts` | Express 5 in one Vercel Function, region `hkg1` |
| Database | MongoDB | change streams need a replica set (every Atlas cluster is one) |
| Sign-in | Clerk | exchanged for an HttpOnly session cookie by `POST /api/auth/clerk` |
| Pictures | Cloudinary | uploaded straight from the browser with a signature from the API |
| Live updates | Server-Sent Events | `GET /api/events` |

### Live updates

Every change that others should see is written to the `events` collection (kept for one hour). Each
function instance runs **one** change stream over it, shared by all its connected browsers, and falls
back to polling the collection if the stream is refused. A connection is closed by the server after
270 s (the Hobby limit is 300 s); the browser reconnects with `Last-Event-ID` and receives what it
missed. In the browser only one tab holds the connection and passes events to the others; it
disconnects when every tab has been hidden for a minute or nothing was touched for ten, and asks
every 20 s if streaming keeps failing.

### Sign-in

The browser signs in with Clerk, then trades the Clerk session token for a `sid` cookie that lasts
five minutes and is renewed every two minutes, so a session revoked at Clerk stops working within
five. An account from the old app is linked the first time someone signs in with the same **verified**
e-mail. Nothing is imported into Clerk in advance.

Clerk dashboard settings in use:

- Email address: required, verify at sign-up with an e-mail code, sign in with an e-mail code.
- Password: off. With no passwords there is nothing to forget, so no "Forgot password" is offered.
- Google: on.

`vercel.json` allows Clerk's Frontend API host in the Content Security Policy. Change it there when
moving to another Clerk instance (for example from development to production).

### Files, routes and new deployments

`vercel.json` uses `routes` because the headers depend on whether a file exists:

- A real file under `/assets/` is served with `immutable`.
- A missing file (anything under `/assets/`, or a path ending in an extension) is a 404 with `no-store`.
- Every other path is a route of the app and gets `index.html`.

A deployment removes the previous build's files. A tab still running it reloads itself once when a
lazily loaded part fails (`src/lib/stale-build.js`); offline it stays as it is and says so.
`tests/e2e/vercel-routes.ts` applies the same `routes` in the browser scenarios.

## Running it

Node 24.

```bash
npm install
npm run dev        # http://localhost:3006
```

Without a `.env` file this starts a throwaway database, a fake Cloudinary and the built-in sign-in
form, so no keys are needed. To use real services, copy `.env.example` to `.env` and fill it in.

## Checks

```bash
npm run lint
npm run typecheck                                  # server code
npx vitest run tests/server/auth.test.ts           # API tests, one area at a time
npx playwright test tests/e2e/chat.spec.js         # browser scenarios (uses the installed Chrome)
```

The server tests start real server processes against a temporary MongoDB replica set; the browser
scenarios run the built app with fake Cloudinary and Clerk.

## Deploying

Push a branch for a preview, merge to `main` for production. Set the variables of `.env.example` in
the Vercel project and keep **Fluid compute** enabled. `GET /api/health` reports the database
(`application/health+json`, no token, writes at most every 30 s).

## Moving data from the old app

The old database (`social-dtb`) is only read.

```bash
npm run migrate -- --dry-run     # counts only
npm run migrate                  # copy into MONGODB_DB
```

It can be run again: nothing is doubled, things deleted in the new app stay deleted, and data added
to the old app since the last run is brought over. Run it into production **before** people start
signing in there, otherwise someone who signs in first gets a new, empty account.
