export {};

const apiUrl = process.env.MAILFLARE_API_URL || "https://mailflare.dev";
const apiKey = process.env.MAILFLARE_API_KEY;
const to = process.env.DEPLOY_NOTIFY_EMAIL || "noreply@turka.tech";
const from = process.env.MAILFLARE_FROM_EMAIL || "noreply@turka.tech";

if (!apiKey) {
  console.log("Deploy succeeded! (Set MAILFLARE_API_KEY in .env to enable email alerts)");
  process.exit(0);
}

await fetch(apiUrl, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  },
  body: JSON.stringify({
    from,
    to,
    subject: "Money Manager Deployed to Cloudflare Workers",
    html: `<p><strong>Money Manager</strong> was successfully deployed to <code>https://workers.dev</code> at ${new Date().toISOString()}.</p>`,
  }),
}).catch((e) => console.warn("Deploy email alert skipped:", e));

console.log(`Deployment notification sent to ${to}`);
