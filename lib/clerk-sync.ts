export function isClerkConfigured(): boolean {
  return Boolean(process.env.CLERK_SECRET_KEY);
}

function clerkHeaders(): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`,
  };
}

export async function findClerkUserByEmail(email: string) {
  if (!isClerkConfigured() || !email) return null;
  try {
    const res = await fetch(
      `https://api.clerk.com/v1/users?email_address=${encodeURIComponent(email.toLowerCase().trim())}&limit=1`,
      { headers: clerkHeaders() }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data[0] || null : null;
  } catch {
    return null;
  }
}

export async function ensureClerkUser(params: {
  email: string;
  name: string;
  password?: string;
  role: string;
  workspaceId: string;
}) {
  if (!isClerkConfigured()) return null;
  try {
    const cleanEmail = params.email.toLowerCase().trim();
    const existing = await findClerkUserByEmail(cleanEmail);

    if (existing) {
      await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(existing.id)}/metadata`, {
        method: "PATCH",
        headers: clerkHeaders(),
        body: JSON.stringify({
          public_metadata: {
            role: params.role,
            workspaceId: params.workspaceId,
          },
        }),
      });
      return existing;
    }

    const parts = params.name.trim().split(/\s+/);
    const first_name = parts[0] || cleanEmail.split("@")[0];
    const last_name = parts.slice(1).join(" ") || undefined;

    const createRes = await fetch("https://api.clerk.com/v1/users", {
      method: "POST",
      headers: clerkHeaders(),
      body: JSON.stringify({
        email_address: [cleanEmail],
        first_name,
        last_name,
        password: params.password || undefined,
        skip_password_checks: true,
        skip_password_requirement: !params.password,
        public_metadata: {
          role: params.role,
          workspaceId: params.workspaceId,
        },
      }),
    });
    if (!createRes.ok) return null;
    return await createRes.json();
  } catch {
    return null;
  }
}

export async function updateClerkUserRole(clerkId: string | undefined, role: string, workspaceId: string) {
  if (!isClerkConfigured() || !clerkId) return;
  try {
    await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkId)}/metadata`, {
      method: "PATCH",
      headers: clerkHeaders(),
      body: JSON.stringify({
        public_metadata: { role, workspaceId },
      }),
    });
  } catch {}
}

export async function banClerkUser(clerkId: string | undefined) {
  if (!isClerkConfigured() || !clerkId) return;
  try {
    await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkId)}/ban`, {
      method: "POST",
      headers: clerkHeaders(),
    });
  } catch {}
}
