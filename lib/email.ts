interface EmailPayload {
  to: string;
  subject: string;
  html: string;
}

export async function sendTransactionalEmail({ to, subject, html }: EmailPayload) {
  const mailflareUrl = process.env.MAILFLARE_API_URL;
  const mailflareKey = process.env.MAILFLARE_API_KEY;
  const fromEmail = process.env.MAILFLARE_FROM_EMAIL || "noreply@turka.tech";
  const fromName = process.env.MAILFLARE_FROM_NAME || "Money Manager";

  // Primary: Mailflare HTTP API (Edge/Cloudflare Workers compatible, no TCP SMTP)
  if (mailflareUrl && mailflareKey) {
    const response = await fetch(mailflareUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${mailflareKey}`,
        "X-API-Key": mailflareKey,
      },
      body: JSON.stringify({
        from: `${fromName} <${fromEmail}>`,
        from_email: fromEmail,
        from_name: fromName,
        to,
        subject,
        html,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown Mailflare error");
      throw new Error(`Mailflare API error (${response.status}): ${errorText}`);
    }
    return;
  }

  // Skip raw TCP SMTP on Cloudflare Workers runtime (not supported in edge isolates)
  if (process.env.APP_ENV === "cloudflare-production") {
    throw new Error("Email delivery paused on Cloudflare Workers until Mailflare API keys are configured.");
  }

  // Fallback: Local Gmail SMTP (for local Node.js development only)
  if (!process.env.SMTP_EMAIL || !process.env.SMTP_PASS) {
    throw new Error("Email transport not configured: set MAILFLARE_API_URL & MAILFLARE_API_KEY.");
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
    from: `"${fromName}" <${process.env.SMTP_EMAIL}>`,
    to,
    subject,
    html,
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
        <p style="color: #4b5563; line-height: 1.5;">
          Click the button below to open Money Manager, confirm your email, and set your password to sign in:
        </p>
        <a href="${inviteLink}" style="display: inline-block; margin: 16px 0; padding: 12px 24px; background-color: #0f766e; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold;">
          Set Password & Join Workspace
        </a>
        <p style="color: #6b7280; font-size: 12px;">
          Or paste this link in your browser:<br/>
          <a href="${inviteLink}">${inviteLink}</a>
        </p>
      </div>
    `,
  });
}
