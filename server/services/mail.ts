import nodemailer from "nodemailer";
import { config } from "../config.js";

export const mailEnabled = () => Boolean(config.smtpUrl && config.mailFrom);

export async function sendMail(to: string, subject: string, text: string) {
  const transport = nodemailer.createTransport({ url: config.smtpUrl, connectionTimeout: 8_000, socketTimeout: 8_000 });
  await transport.sendMail({ from: config.mailFrom, to, subject, text });
}
