import nodemailer from "nodemailer";
import path from "node:path";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

function createTransporter() {
  const host = requireEnv("SMTP_HOST");
  const port = Number(process.env.SMTP_PORT ?? "587");
  const user = requireEnv("SMTP_USER");
  const pass = requireEnv("SMTP_PASS");
  const secure = process.env.SMTP_SECURE === "true";

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
}

export async function sendInvoiceEmail(
  pdfPath: string,
  invoiceNumber: number,
): Promise<void> {
  const transporter = createTransporter();
  const from = requireEnv("BILLING_FROM_EMAIL");
  const to = requireEnv("BILLING_TO_EMAIL");
  const subject = `Invoice #${invoiceNumber}`;
  const text = `Hello,\n\nPlease find attached invoice #${invoiceNumber}.\n\nRegards`;

  await transporter.sendMail({
    from,
    to,
    subject,
    text,
    attachments: [
      {
        filename: path.basename(pdfPath),
        path: pdfPath,
      },
    ],
  });
}

export async function sendFailureAlert(message: string): Promise<void> {
  const alertTo = process.env.ALERT_EMAIL;
  if (!alertTo) return;

  try {
    const transporter = createTransporter();
    const from =
      process.env.BILLING_FROM_EMAIL ?? process.env.SMTP_USER ?? alertTo;
    await transporter.sendMail({
      from,
      to: alertTo,
      subject: "bora-bill failure alert",
      text: `${message}\n\nRetry with: bun run billing invoice:retry <invoiceNumber|issueDate>`,
    });
  } catch {}
}
