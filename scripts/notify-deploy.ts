export {};

const apiUrl = process.env.MAILFLARE_API_URL || "https://mailflare.dev";
const apiKey = process.env.MAILFLARE_API_KEY;
const to = process.env.DEPLOY_NOTIFY_EMAIL || "rohan@verify-staff.info";
const from = process.env.MAILFLARE_FROM_EMAIL || "noreply@verify-staff.info";

if (!apiKey) {
  console.log("Deploy succeeded! (Set MAILFLARE_API_KEY in .env to enable email alerts)");
  process.exit(0);
}

const res = await fetch(apiUrl, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  },
  body: JSON.stringify({
    mailboxId: process.env.MAILFLARE_MAILBOX_ID || "mbx_TFcs5hRr7Y_lak6_KO2nP",
    from,
    to,
    subject: "Money Manager Deployed to Cloudflare Workers",
    html: `<p><strong>Money Manager</strong> was successfully deployed to <code>https://workers.dev</code> at ${new Date().toISOString()}.</p>`,
  }),
}); console.log("Status:", res.status, await res.text());

console.log(`Deployment notification sent to ${to}`);
