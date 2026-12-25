import { getCloudflareContext } from "@opennextjs/cloudflare";

interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export async function sendTransactionalEmail({ to, subject, html, text }: EmailPayload) {
  const fromEmail = process.env.MAILFLARE_FROM_EMAIL || "noreply@verify-staff.info";
  const fromName = process.env.MAILFLARE_FROM_NAME || "Money Manager";
  const plainText = text || stripHtml(html);

  // 1. Primary: Cloudflare Native Email Service Worker Binding (env.EMAIL.send)
  try {
    const cfCtx = await getCloudflareContext({ async: true });
    const emailBinding = (cfCtx?.env as any)?.EMAIL;
    if (false && emailBinding && typeof emailBinding.send === "function") {
      await emailBinding.send({
        to,
        from: `${fromName} <${fromEmail}>`,
        subject,
        html,
        text: plainText,
      });
      return;
    }
  } catch (cfErr) {
    if (process.env.APP_ENV === "cloudflare-production") {
      throw cfErr;
    }
  }

  // 2. Secondary: Mailflare HTTP API Relay (if MAILFLARE_API_URL & MAILFLARE_API_KEY are set)
  const mailflareUrl = process.env.MAILFLARE_API_URL;
  const mailflareKey = process.env.MAILFLARE_API_KEY;
  if (mailflareUrl && mailflareKey) {
    const response = await fetch(mailflareUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${mailflareKey}`,
        "X-API-Key": mailflareKey,
      },
      body: JSON.stringify({
        mailboxId: process.env.MAILFLARE_MAILBOX_ID || "mbx_TFcs5hRr7Y_lak6_KO2nP",
        from: `${fromName} <${fromEmail}>`,
        from_email: fromEmail,
        from_name: fromName,
        to,
        subject,
        html,
        text: plainText,
      }),
    });
    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown Mailflare error");
      throw new Error(`Mailflare API error (${response.status}): ${errorText}`);
    }
    return;
  }

  // 3. Local Development SMTP Fallback (never runs on Cloudflare Workers)
  if (process.env.APP_ENV === "cloudflare-production") {
    throw new Error("Cloudflare EMAIL binding is not available on this Worker.");
  }

  if (!process.env.SMTP_EMAIL || !process.env.SMTP_PASS) {
    throw new Error("Email transport not configured.");
  }

  const nodemailer = await import("nodemailer");
  const transporter = nodemailer.default.createTransport({
    service: "gmail",
    auth: {
      user: process.env.SMTP_EMAIL,
      pass: process.env.SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: `"${fromName}" <${fromEmail}>`,
    to,
    subject,
    html,
    text: plainText,
  });
}

export async function sendVerificationEmail(
  toEmail: string,
  name: string,
  token: string,
  baseUrl: string
) {
  const verifyLink = `${baseUrl}/verify-email?token=${token}`;
  await sendTransactionalEmail({
    to: toEmail,
    subject: "Verify your Money Manager Email (Valid for 10 Minutes)",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
        <h2 style="color: #111827;">Welcome to Money Manager, ${name}!</h2>
        <p style="color: #4b5563; line-height: 1.5;">
          Please verify your email address by clicking the button below. This link is valid for <strong>10 minutes</strong>.
        </p>
        <a href="${verifyLink}" style="display: inline-block; margin: 16px 0; padding: 12px 24px; background-color: #0f766e; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold;">
          Verify Email Address
        </a>
      </div>
    `,
  });
}

export async function sendMemberInviteEmail(
  toEmail: string,
  name: string,
  role: string,
  token: string,
  baseUrl: string
) {
  const inviteLink = `${baseUrl}/verify-email?token=${token}&invite=1&email=${encodeURIComponent(toEmail)}`;
  await sendTransactionalEmail({
    to: toEmail,
    subject: `You're Invited to Money Manager as ${role.toUpperCase()} — Set Your Password`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
        <h2 style="color: #111827;">Hello ${name},</h2>
        <p style="color: #4b5563; line-height: 1.5;">
          You have been added to the <strong>Money Manager</strong> workspace with the role of <strong style="text-transform: uppercase; color: #0f766e;">${role}</strong>.
        </p>
        <a href="${inviteLink}" style="display: inline-block; margin: 16px 0; padding: 12px 24px; background-color: #0f766e; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold;">
          Set Password & Join Workspace
        </a>
      </div>
    `,
  });
}

export async function sendOtpEmail(toEmail: string, otp: string) {
  await sendTransactionalEmail({
    to: toEmail,
    subject: "Money Manager — Password Reset OTP (Valid for 10 Minutes)",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
        <h2 style="color: #111827;">Password Reset Request</h2>
        <p style="color: #4b5563; line-height: 1.5;">
          Use the One-Time Password (OTP) below to reset your <strong>Money Manager</strong> password. This code is valid for <strong>10 minutes</strong>.
        </p>
        <div style="margin: 20px 0; padding: 14px 20px; background-color: #f0fdfa; border: 1px solid #99f6e4; border-radius: 8px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 6px; color: #0f766e;">
          ${otp}
        </div>
      </div>
    `,
  });
}
