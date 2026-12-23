import { clerkClient } from "@clerk/nextjs/server";

export function isClerkConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
  );
}

export async function findClerkUserByEmail(email: string) {
  if (!isClerkConfigured() || !email) return null;
  try {
    const client = await clerkClient();
    const list = await client.users.getUserList({
      emailAddress: [email.toLowerCase().trim()],
      limit: 1,
    });
    return list.data?.[0] || null;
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
    const client = await clerkClient();
    const cleanEmail = params.email.toLowerCase().trim();
    const existing = await findClerkUserByEmail(cleanEmail);

    if (existing) {
      await client.users.updateUserMetadata(existing.id, {
        publicMetadata: {
          role: params.role,
          workspaceId: params.workspaceId,
        },
      });
      return existing;
    }

    const parts = params.name.trim().split(/\s+/);
    const firstName = parts[0] || cleanEmail.split("@")[0];
    const lastName = parts.slice(1).join(" ") || undefined;

    const created = await client.users.createUser({
      emailAddress: [cleanEmail],
      firstName,
      lastName,
      password: params.password || undefined,
      skipPasswordChecks: true,
      skipPasswordRequirement: !params.password,
      publicMetadata: {
        role: params.role,
        workspaceId: params.workspaceId,
      },
    });
    return created;
  } catch (err) {
    console.warn("ensureClerkUser warning:", err);
    return null;
  }
}

export async function updateClerkUserRole(clerkId: string | undefined, role: string, workspaceId: string) {
  if (!isClerkConfigured() || !clerkId) return;
  try {
    const client = await clerkClient();
    await client.users.updateUserMetadata(clerkId, {
      publicMetadata: { role, workspaceId },
    });
  } catch (err) {
    console.warn("updateClerkUserRole warning:", err);
  }
}

export async function banClerkUser(clerkId: string | undefined) {
  if (!isClerkConfigured() || !clerkId) return;
  try {
    const client = await clerkClient();
    await client.users.banUser(clerkId);
  } catch (err) {
    console.warn("banClerkUser warning:", err);
  }
}
