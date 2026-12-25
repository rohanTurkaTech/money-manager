import { NextResponse } from "next/server";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import Workspace from "@/models/Workspace";
import WorkspaceInvite from "@/models/WorkspaceInvite";
import AuditLog from "@/models/AuditLog";
import { isStrongPassword } from "@/lib/validators";
import { hashPassword } from "@/lib/password";
import { ensureUserWorkspaces } from "@/lib/workspace-helper";
import { ensureClerkUser } from "@/lib/clerk-sync";

export async function POST(req: Request) {
  try {
    const { token, email, password, checkOnly } = await req.json();
    if (!token && !email) {
      return NextResponse.json({ error: "Verification token is missing." }, { status: 400 });
    }

    await connectDB();

    // 1. Check WorkspaceInvite first (handles all workspace invitations)
    const invite = token
      ? await WorkspaceInvite.findOne({ token })
      : email
      ? await WorkspaceInvite.findOne({ email: String(email).toLowerCase().trim() }).sort({ createdAt: -1 })
      : null;

    if (invite) {
      const isExpired = invite.status !== "pending" || new Date() > new Date(invite.expiresAt);
      if (isExpired) {
        return NextResponse.json(
          {
            expiredOrRevoked: true,
            error:
              "This invitation link has expired (10-minute limit) or was revoked. Please ask your workspace Admin or Manager to re-invite you or share a new link.",
          },
          { status: 410 }
        );
      }

      const existingUser = await User.findOne({ email: invite.email });

      // Pre-check mode from UI so existing users skip Set Password form completely
      if (checkOnly) {
        const wsDoc = await Workspace.findById(invite.workspaceId).select("name").lean();
        return NextResponse.json({
          validInvite: true,
          isExistingUser: Boolean(existingUser),
          workspaceName: (wsDoc as any)?.name || "Workspace",
          role: invite.role,
          email: invite.email,
        });
      }

      // Existing user (either registered before invite OR registered independently after invite)
      if (existingUser) {
        await ensureUserWorkspaces(existingUser);

        const alreadyMember = existingUser.workspaces.some(
          (w: any) => w.workspaceId.toString() === invite.workspaceId.toString()
        );

        if (!alreadyMember) {
          existingUser.workspaces.push({
            workspaceId: invite.workspaceId,
            role: invite.role,
            joinedAt: new Date(),
          });
        }

        existingUser.activeWorkspaceId = invite.workspaceId;
        existingUser.workspaceId = invite.workspaceId;
        existingUser.role = invite.role;
        existingUser.isVerified = true;
        await existingUser.save();

        invite.status = "accepted";
        await invite.save();

        const wsDoc = await Workspace.findById(invite.workspaceId).select("name").lean();
        const wsName = (wsDoc as any)?.name || "Workspace";

        await AuditLog.create({
          workspaceId: invite.workspaceId,
          action: "AUTH",
          summary: `${existingUser.name} (${existingUser.email}) accepted invite and joined "${wsName}" as ${invite.role}`,
          actorName: existingUser.name,
          actorRole: invite.role,
        });

        const authJwt = jwt.sign(
          { userId: existingUser._id, role: invite.role, workspaceId: invite.workspaceId },
          process.env.JWT_SECRET!,
          { expiresIn: "7d" }
        );

        const response = NextResponse.json({
          message: `Joined "${wsName}" successfully! Redirecting to workspace...`,
          autoLogin: true,
        });
        response.cookies.set("token", authJwt, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          maxAge: 60 * 60 * 24 * 7,
        });
        response.cookies.set("active_workspace_id", invite.workspaceId.toString(), {
          path: "/",
          httpOnly: false,
          sameSite: "lax",
          maxAge: 60 * 60 * 24 * 365,
        });
        return response;
      }

      // Brand-new user accepting workspace invite -> require strong password
      if (!password || !isStrongPassword(password)) {
        return NextResponse.json(
          { error: "Password must be 6+ chars with at least 1 letter, 1 number & 1 special character." },
          { status: 400 }
        );
      }

      const hashedPassword = await hashPassword(password);
      const newUser = await User.create({
        name: invite.name,
        email: invite.email,
        password: hashedPassword,
        role: invite.role,
        workspaceId: invite.workspaceId,
        activeWorkspaceId: invite.workspaceId,
        workspaces: [{ workspaceId: invite.workspaceId, role: invite.role, joinedAt: new Date() }],
        isSuperAdmin: false,
        isVerified: true,
      });

      const clerkCreated = await ensureClerkUser({
        email: newUser.email,
        name: newUser.name,
        password,
        role: invite.role,
        workspaceId: invite.workspaceId.toString(),
      });
      if (clerkCreated) {
        await User.updateOne({ _id: newUser._id }, { $set: { clerkId: clerkCreated.id } });
      }

      invite.status = "accepted";
      await invite.save();

      const authJwt = jwt.sign(
        { userId: newUser._id, role: invite.role, workspaceId: invite.workspaceId },
        process.env.JWT_SECRET!,
        { expiresIn: "7d" }
      );

      const response = NextResponse.json({
        message: "Account activated & joined workspace! Signing you in...",
        autoLogin: true,
      });
      response.cookies.set("token", authJwt, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
      response.cookies.set("active_workspace_id", invite.workspaceId.toString(), {
        path: "/",
        httpOnly: false,
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 365,
      });
      return response;
    }

    // 2. Self-registered email verification link
    const user = token ? await User.findOne({ verificationToken: token }) : null;
    if (!user) {
      return NextResponse.json(
        {
          expiredOrRevoked: true,
          error:
            "This verification or invitation link is invalid, expired, or revoked. Please ask your workspace Admin/Manager to re-invite you or share a new link.",
        },
        { status: 410 }
      );
    }

    if (!user.verificationTokenExpiry || new Date() > new Date(user.verificationTokenExpiry)) {
      return NextResponse.json(
        {
          expiredOrRevoked: true,
          error:
            "Your verification link has expired (10-minute limit). Please ask your workspace Admin/Manager to re-invite you or sign in to request a fresh link.",
        },
        { status: 410 }
      );
    }

    if (checkOnly) {
      return NextResponse.json({ validSelfVerify: true, email: user.email });
    }

    user.isVerified = true;
    user.verificationToken = undefined;
    user.verificationTokenExpiry = undefined;
    await user.save();
    await ensureUserWorkspaces(user);

    return NextResponse.json({
      message: "Email verified successfully! You can now sign in.",
    });
  } catch (error) {
    console.error("VERIFY EMAIL ERROR:", error);
    return NextResponse.json({ error: "Server error during verification" }, { status: 500 });
  }
}
