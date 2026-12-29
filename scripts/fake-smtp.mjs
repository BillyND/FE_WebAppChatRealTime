// A mail server that keeps every message, for local development and tests of "forgot password".
import { SMTPServer } from "smtp-server";

export async function startFakeSmtp({ port = 0, onMessage } = {}) {
  const messages = [];
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ["STARTTLS", "AUTH"],
    onData(stream, session, done) {
      const chunks = [];
      stream.on("data", (chunk) => chunks.push(chunk));
      stream.on("end", () => {
        // Undo quoted-printable so links can be read back.
        const raw = Buffer.concat(chunks).toString("utf8").replace(/=\r?\n/g, "").replace(/=3D/g, "=");
        const message = { to: session.envelope.rcptTo.map((r) => r.address), raw };
        messages.push(message);
        onMessage?.(message);
        done();
      });
    },
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    messages,
    env: { SMTP_URL: `smtp://127.0.0.1:${server.server.address().port}`, MAIL_FROM: "Social Connectify <noreply@example.com>" },
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}
