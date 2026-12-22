import { cookies } from "next/headers";
import jwt from "jsonwebtoken";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { connectDB } from "@/lib/mongodb";
import User, { UserRole } from "@/models/User";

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
    // Prefer Clerk when both session types exist so a stale password cookie
    // cannot override the Google identity or its invited workspace permissions.
    if (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY) {
      const authState = await auth();
      const clerkUserId = authState?.userId;

      if (clerkUserId) {
        await connectDB();

        const client = await clerkClient();
        const clerkProfile = await client.users.getUser(clerkUserId);
        const primaryEmailRecord =
          clerkProfile.emailAddresses.find((entry) => entry.id === clerkProfile.primaryEmailAddressId) ||
          clerkProfile.emailAddresses[0];
        const primaryEmail = primaryEmailRecord?.emailAddress.toLowerCase().trim() || "";

        let dbUser = await User.findOne({ clerkId: clerkUserId });
        if (!dbUser && primaryEmail) {
          const escapedEmail = primaryEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          dbUser = await User.findOne({ email: { $regex: `^${escapedEmail}$`, $options: "i" } });
        }

        if (dbUser) {
          // Keep invited workspace and role; Google only verifies and links the existing account.
          dbUser.clerkId = clerkUserId;
          dbUser.isVerified = true;
          if (!dbUser.workspaceId) dbUser.workspaceId = dbUser._id;
          await dbUser.save();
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
            role: "admin",
            isVerified: true,
          });
          dbUser.workspaceId = dbUser._id;
          await dbUser.save();
        }

        if (dbUser) {
          const role: UserRole = dbUser.role || "admin";
          const workspaceId = (dbUser.workspaceId || dbUser._id).toString();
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

    // Email/password session fallback.
    const cookieStore = await cookies();
    const token = cookieStore.get("token")?.value;
    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET!) as { userId: string };
      await connectDB();

      const user = await User.findById(decoded.userId).select("name email role workspaceId");
      if (user) {
        return {
          userId: user._id.toString(),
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
