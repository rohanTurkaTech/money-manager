import { cookies } from "next/headers";
import jwt from "jsonwebtoken";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { connectDB } from "@/lib/mongodb";
import User, { UserRole } from "@/models/User";
import { findClerkUserByEmail, isClerkConfigured, updateClerkUserRole } from "@/lib/clerk-sync";

export interface AuthSession {
  userId: string;
  clerkId?: string;
  role: UserRole;
  workspaceId: string;
  name: string;
  email: string;
}

export async function getAuthSession(): Promise<AuthSession | null> {
  try {
    if (isClerkConfigured()) {
      const authState = await auth();
      const clerkUserId = authState?.userId;

      if (clerkUserId) {
        const client = await clerkClient();
        const clerkProfile = await client.users.getUser(clerkUserId);

        // Immediately block banned or locked Clerk users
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
          if (metaRole && ["admin", "manager", "employee", "guest"].includes(metaRole)) {
            if (dbUser.role !== metaRole) {
              dbUser.role = metaRole;
              needsSave = true;
            }
          }
          if (!dbUser.workspaceId) {
            dbUser.workspaceId = (metaWorkspace as any) || dbUser._id;
            needsSave = true;
          }
          if (needsSave) await dbUser.save();
        } else if (primaryEmail) {
          const displayName =
            [clerkProfile.firstName, clerkProfile.lastName].filter(Boolean).join(" ").trim() ||
            clerkProfile.username ||
            primaryEmail.split("@")[0];

          dbUser = await User.create({
            clerkId: clerkUserId,
            name: displayName,
            email: primaryEmail,
            password: "",
            role: metaRole && ["admin", "manager", "employee", "guest"].includes(metaRole) ? metaRole : "admin",
            isVerified: true,
          });
          dbUser.workspaceId = (metaWorkspace as any) || dbUser._id;
          await dbUser.save();
        }

        if (dbUser) {
          const role: UserRole = dbUser.role || "admin";
          const workspaceId = (dbUser.workspaceId || dbUser._id).toString();
          if (metaRole !== role || metaWorkspace !== workspaceId) {
            await updateClerkUserRole(clerkUserId, role, workspaceId);
          }
          return {
            userId: dbUser._id.toString(),
            clerkId: clerkUserId,
            role,
            workspaceId,
            name: dbUser.name,
            email: dbUser.email,
          };
        }
      }
    }

    // Email/password JWT session (also verified against Clerk ban status)
    const cookieStore = await cookies();
    const token = cookieStore.get("token")?.value;
    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET!) as { userId: string };
      await connectDB();

      const user = await User.findById(decoded.userId).select("name email role workspaceId clerkId");
      if (user) {
        if (isClerkConfigured()) {
          const clerkUser = await findClerkUserByEmail(user.email);
          if (clerkUser && (clerkUser.banned || clerkUser.locked)) {
            return null;
          }
        }
        return {
          userId: user._id.toString(),
          clerkId: user.clerkId,
          role: user.role || "admin",
          workspaceId: (user.workspaceId || user._id).toString(),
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
