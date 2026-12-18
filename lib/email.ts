import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";

const ses = new SESClient({
  region: process.env.AWS_REGION!,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

export async function sendVerificationEmail(toEmail: string, name: string, token: string, baseUrl: string) {
  const verifyLink = `${baseUrl}/verify-email?token=${token}`;

  const command = new SendEmailCommand({
    Source: process.env.SES_FROM_EMAIL!,
    Destination: { ToAddresses: [toEmail] },
    Message: {
      Subject: { Data: "Verify your Money Manager Email (Valid for 10 Minutes)" },
      Body: {
        Html: {
          Data: `
            <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
              <h2 style="color: #111827;">Welcome to Money Manager, ${name}!</h2>
              <p style="color: #4b5563; line-height: 1.5;">
                Please verify your email address by clicking the button below. This verification link will expire in <strong>10 minutes</strong>.
              </p>
              <a href="${verifyLink}" style="display: inline-block; margin: 16px 0; padding: 12px 24px; background-color: #2563eb; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold;">
                Verify Email Address
              </a>
              <p style="color: #6b7280; font-size: 13px;">
                Or copy and paste this link into your browser:<br/>
                <a href="${verifyLink}">${verifyLink}</a>
              </p>
            </div>
          `,
        },
        Text: {
          Data: `Hi ${name}, verify your Money Manager email using this link (valid for 10 minutes): ${verifyLink}`,
        },
      },
    },
  });

  await ses.send(command);
}

export async function sendMemberInviteEmail(
  toEmail: string,
  name: string,
  role: string,
  token: string,
  baseUrl: string
) {
  const inviteLink = `${baseUrl}/verify-email?token=${token}&invite=1`;

  const command = new SendEmailCommand({
    Source: process.env.SES_FROM_EMAIL!,
    Destination: { ToAddresses: [toEmail] },
    Message: {
      Subject: { Data: "You're Invited to Money Manager — Verify & Set Password" },
      Body: {
        Html: {
          Data: `
            <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
              <h2 style="color: #111827;">Welcome to Money Manager, ${name}!</h2>
              <p style="color: #4b5563; line-height: 1.5;">
                You have been added to the workspace as <strong style="text-transform: uppercase;">${role}</strong>.
                Click the button below to verify your email and set your account password (valid for 24 hours).
              </p>
              <a href="${inviteLink}" style="display: inline-block; margin: 16px 0; padding: 12px 24px; background-color: #0f766e; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold;">
                Verify & Set Password
              </a>
              <p style="color: #6b7280; font-size: 13px;">
                Or copy and paste this link into your browser:<br/>
                <a href="${inviteLink}">${inviteLink}</a>
              </p>
            </div>
          `,
        },
        Text: {
          Data: `Hi ${name}, you have been invited to Money Manager as ${role}. Verify your email and set your password here: ${inviteLink}`,
        },
      },
    },
  });

  await ses.send(command);
}
