import { cookies, headers } from "next/headers";
import jwt from "jsonwebtoken";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { connectDB } from "@/lib/mongodb";
import User, { UserRole } from "@/models/User";
import WorkspaceInvite from "@/models/WorkspaceInvite";
import { findClerkUserByEmail, isClerkConfigured, updateClerkUserRole } from "@/lib/clerk-sync";
import { resolveActiveWorkspaceContext } from "@/lib/workspace-helper";

export interface AuthSession {
  userId: string;
  clerkId?: string;
  role: UserRole;
  workspaceId: string;
  workspaceName: string;
  isSuperAdmin: boolean;
  name: string;
  email: string;
}

async function getRequestedWorkspaceId(): Promise<string | null> {
  try {
    const hdrs = await headers();
    const fromHeader = hdrs.get("x-workspace-id");
    if (fromHeader && fromHeader.trim()) return fromHeader.trim();
  } catch {}

  try {
    const cookieStore = await cookies();
    const fromCookie = cookieStore.get("active_workspace_id")?.value;
    if (fromCookie && fromCookie.trim()) return fromCookie.trim();
  } catch {}

  return null;
}

export async function getAuthSession(): Promise<AuthSession | null> {
  try {
    const requestedWorkspaceId = await getRequestedWorkspaceId();

    if (isClerkConfigured()) {
      const authState = await auth();
      const clerkUserId = authState?.userId;

      if (clerkUserId) {
        const client = await clerkClient();
        const clerkProfile = await client.users.getUser(clerkUserId);

        if (clerkProfile.banned || clerkProfile.locked) {
          return null;
        }

        await connectDB();
        const primaryEmailRecord =
          clerkProfile.emailAddresses.find((entry) => entry.id === clerkProfile.primaryEmailAddressId) ||
          clerkProfile.emailAddresses[0];
        const primaryEmail = primaryEmailRecord?.emailAddress.toLowerCase().trim() || "";

        let dbUser = await User.findOne({ clerkId: clerkUserId });
        if (!dbUser && primaryEmail) {
          const escapedEmail = primaryEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          dbUser = await User.findOne({ email: { $regex: `^${escapedEmail}$`, $options: "i" } });
        }

        const metaRole = (clerkProfile.publicMetadata?.role as UserRole) || undefined;
        const metaWorkspace = (clerkProfile.publicMetadata?.workspaceId as string) || undefined;

        if (dbUser) {
          let needsSave = false;
          if (dbUser.clerkId !== clerkUserId) {
            dbUser.clerkId = clerkUserId;
            needsSave = true;
          }
          if (!dbUser.isVerified) {
            dbUser.isVerified = true;
            needsSave = true;
          }
          if (needsSave) await User.updateOne({ _id: dbUser._id }, { $set: { clerkId: dbUser.clerkId, isVerified: true } });
        } else if (primaryEmail) {
          const pendingInvite = await WorkspaceInvite.findOne({
            email: primaryEmail,
            status: "pending",
          }).sort({ createdAt: -1 });

          const displayName =
            [clerkProfile.firstName, clerkProfile.lastName].filter(Boolean).join(" ").trim() ||
            clerkProfile.username ||
            primaryEmail.split("@")[0];

          if (pendingInvite) {
            dbUser = await User.create({
              clerkId: clerkUserId,
              name: pendingInvite.name || displayName,
              email: primaryEmail,
              password: "",
              role: pendingInvite.role,
              workspaceId: pendingInvite.workspaceId,
              activeWorkspaceId: pendingInvite.workspaceId,
              workspaces: [{ workspaceId: pendingInvite.workspaceId, role: pendingInvite.role, joinedAt: new Date() }],
              isVerified: true,
            });
            pendingInvite.status = "accepted";
            await pendingInvite.save();
          } else {
            dbUser = await User.create({
              clerkId: clerkUserId,
              name: displayName,
              email: primaryEmail,
              password: "",
              role: metaRole && ["admin", "manager", "employee", "guest"].includes(metaRole) ? metaRole : "admin",
              workspaceId: metaWorkspace || undefined,
              isVerified: true,
            });
          }
        }

        if (dbUser) {
          const ctx = await resolveActiveWorkspaceContext(dbUser, requestedWorkspaceId);
          if (metaRole !== ctx.role || metaWorkspace !== ctx.workspaceId) {
            await updateClerkUserRole(clerkUserId, ctx.role, ctx.workspaceId);
          }
          return {
            userId: dbUser._id.toString(),
            clerkId: clerkUserId,
            role: ctx.role,
            workspaceId: ctx.workspaceId,
            workspaceName: ctx.workspaceName,
            isSuperAdmin: Boolean(dbUser.isSuperAdmin),
            name: dbUser.name,
            email: dbUser.email,
          };
        }
      }
    }

    // Email/password JWT session (cookie or mobile Bearer header)
    const cookieStore = await cookies();
    let token = cookieStore.get("token")?.value;
    if (!token) {
      try {
        const hdrs = await headers();
        const authHeader = hdrs.get("authorization") || hdrs.get("Authorization") || "";
        if (authHeader.startsWith("Bearer ")) {
          token = authHeader.slice(7).trim();
        }
      } catch {}
    }
    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET!) as { userId: string };
      await connectDB();

      const user = await User.findById(decoded.userId);
      if (user) {
        if (isClerkConfigured()) {
          const clerkUser = await findClerkUserByEmail(user.email);
          if (clerkUser && (clerkUser.banned || clerkUser.locked)) {
            return null;
          }
        }
        const ctx = await resolveActiveWorkspaceContext(user, requestedWorkspaceId);
        return {
          userId: user._id.toString(),
          clerkId: user.clerkId,
          role: ctx.role,
          workspaceId: ctx.workspaceId,
          workspaceName: ctx.workspaceName,
          isSuperAdmin: Boolean(user.isSuperAdmin),
          name: user.name,
          email: user.email,
        };
      }
    }

    return null;
  } catch (err) {
    console.error("getAuthSession error:", err);
    return null;
  }
}
