import { Router } from "express";
import { z } from "zod";
import { auth, requireAuth } from "../auth/session.js";
import { config } from "../config.js";
import { database } from "../db.js";
import { rateLimit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import { uploadTicket } from "../services/cloudinary.js";

export const uploads = Router();
uploads.post("/sign", requireAuth, async (req, res) => {
  const userId = String(auth(res).userId);
  await rateLimit(res, "upload", userId, 60, 600);
  const { kind } = parse(z.object({ kind: z.enum(["post", "avatar", "message"]) }), req.body);
  res.json(uploadTicket(kind, userId));
});

export const reports = Router();
reports.post("/", requireAuth, async (req, res) => {
  const { userId } = auth(res);
  await rateLimit(res, "report", String(userId), 5, 600);
  const input = parse(z.object({ detail: z.string().trim().min(1, "Detail problem cannot be left blank!").max(4000) }), req.body);
  const { c } = await database();
  await c.reports.insertOne({ userId, detail: input.detail, createdAt: new Date() });
  // The report is already saved; forwarding it is a bonus that must not fail the request.
  if (config.reportWebhookUrl) {
    const user = await c.users.findOne({ _id: userId }, { projection: { email: 1 } });
    try {
      const response = await fetch(config.reportWebhookUrl, {
        method: "POST",
        body: JSON.stringify({ detailProblem: input.detail, userEmail: user?.email }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) console.warn("report webhook answered", response.status);
    } catch (error) {
      console.warn("report webhook failed:", error instanceof Error ? error.message : error);
    }
  }
  res.status(201).json({ message: "Thanks for your information!" });
});
