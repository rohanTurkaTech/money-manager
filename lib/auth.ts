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
    // 1. Check explicit custom JWT session cookie first (manual email/password login)
    const cookieStore = await cookies();
    const token = cookieStore.get("token")?.value;
    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET!) as { userId: string };
      await connectDB();

      const user = await User.findById(decoded.userId).select("name email role workspaceId");
      if (user) {
        const role: UserRole = user.role || "guest";
        const workspaceId = (user.workspaceId || user._id).toString();

        return {
          userId: user._id.toString(),
          role,
          workspaceId,
          name: user.name,
          email: user.email,
        };
      }
    }

    // 2. Check Clerk SSO session
    if (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY) {
      const authState = await auth();
      const clerkUserId = authState?.userId;

      if (clerkUserId) {
        await connectDB();

        let dbUser = await User.findOne({ clerkId: clerkUserId });

        if (!dbUser) {
          const client = await clerkClient();
          const clerkProfile = await client.users.getUser(clerkUserId);
          const primaryEmail =
            clerkProfile?.emailAddresses?.[0]?.emailAddress?.toLowerCase().trim() || "";

          if (primaryEmail) {
            dbUser = await User.findOne({ email: primaryEmail });

            const displayName =
              [clerkProfile?.firstName, clerkProfile?.lastName].filter(Boolean).join(" ").trim() ||
              clerkProfile?.username ||
              primaryEmail.split("@")[0];

            if (dbUser) {
              // Existing team member: preserve exact assigned role & workspaceId
              dbUser.clerkId = clerkUserId;
              dbUser.isVerified = true;
              if (!dbUser.workspaceId) dbUser.workspaceId = dbUser._id;
              await dbUser.save();
            } else {
              // Brand new email not in Team & Member Roles -> assign read-only "guest" in primary workspace
              const primaryAdmin = await User.findOne({ role: "admin" }).sort({ createdAt: 1 });
              const targetWorkspaceId = primaryAdmin?.workspaceId || primaryAdmin?._id;

              dbUser = await User.create({
                clerkId: clerkUserId,
                name: displayName,
                email: primaryEmail,
                password: "",
                role: "guest",
                ...(targetWorkspaceId ? { workspaceId: targetWorkspaceId } : {}),
                isVerified: true,
              });
              if (!dbUser.workspaceId) {
                dbUser.workspaceId = dbUser._id;
                await dbUser.save();
              }
            }
          }
        }

        if (dbUser) {
          const role: UserRole = dbUser.role || "guest";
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

    return null;
  } catch (err) {
    console.error("getAuthSession error:", err);
    return null;
  }
}
