import { sendTransactionalEmail } from "../lib/email";

const recipient = process.argv[2] || process.env.TEST_EMAIL;
if (!recipient) {
  console.error("Usage: bun run scripts/test-mailflare.ts <recipient@email.com>");
  process.exit(1);
}

async function main() {
  console.log(`Sending test email from ${process.env.MAILFLARE_FROM_EMAIL || "noreply@turka.tech"} to ${recipient}...`);
  await sendTransactionalEmail({
    to: recipient!,
    subject: "Money Manager — Mailflare Live Verification Test",
    html: `
      <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #e5e7eb; border-radius: 10px;">
        <h2 style="color: #0f766e;">Mailflare + Cloudflare Integration Verified!</h2>
        <p>This test email was sent from <strong>${process.env.MAILFLARE_FROM_EMAIL || "noreply@turka.tech"}</strong> via Mailflare HTTPS API.</p>
      </div>
    `,
  });
  console.log("✅ Test email sent successfully!");
}

main().catch((err) => {
  console.error("❌ Mailflare test failed:", err);
  process.exit(1);
});
