import { NextResponse } from "next/server";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import Workspace from "@/models/Workspace";
import WorkspaceInvite from "@/models/WorkspaceInvite";
import AuditLog from "@/models/AuditLog";
import { isStrongPassword } from "@/lib/validators";
import { sendVerificationEmail, sendMemberInviteEmail } from "@/lib/email";
import { hashPassword } from "@/lib/password";
import { ensureUserWorkspaces } from "@/lib/workspace-helper";

export async function POST(req: Request) {
  try {
    const { token, email, password } = await req.json();
    if (!token && !email) {
      return NextResponse.json({ error: "Verification token is missing." }, { status: 400 });
    }

    await connectDB();

    // 1. Check if this token belongs to a Cross-Workspace Invite (for an existing user)
    const crossInvite = token
      ? await WorkspaceInvite.findOne({ token, status: "pending" })
      : email
      ? await WorkspaceInvite.findOne({ email: String(email).toLowerCase().trim(), status: "pending" })
      : null;

    if (crossInvite) {
      if (new Date() > new Date(crossInvite.expiresAt)) {
        return NextResponse.json(
          { error: "This workspace invitation link has expired. Ask your Admin to resend it." },
          { status: 410 }
        );
      }

      const existingUser = await User.findOne({ email: crossInvite.email });
      if (existingUser) {
        await ensureUserWorkspaces(existingUser);

        const alreadyMember = existingUser.workspaces.some(
          (w: any) => w.workspaceId.toString() === crossInvite.workspaceId.toString()
        );

        if (!alreadyMember) {
          existingUser.workspaces.push({
            workspaceId: crossInvite.workspaceId,
            role: crossInvite.role,
            joinedAt: new Date(),
          });
        }

        // Automatically switch active workspace to the newly joined workspace
        existingUser.activeWorkspaceId = crossInvite.workspaceId;
        existingUser.workspaceId = crossInvite.workspaceId;
        existingUser.role = crossInvite.role;
        existingUser.isVerified = true;
        await existingUser.save();

        crossInvite.status = "accepted";
        await crossInvite.save();

        const wsDoc = await Workspace.findById(crossInvite.workspaceId).select("name");

        const authJwt = jwt.sign(
          {
            userId: existingUser._id,
            role: crossInvite.role,
            workspaceId: crossInvite.workspaceId,
          },
          process.env.JWT_SECRET!,
          { expiresIn: "7d" }
        );

        const response = NextResponse.json(
          {
            message: `Joined "${wsDoc?.name || "New Workspace"}" successfully! You can now switch between workspaces anytime.`,
            autoLogin: true,
          },
          { status: 200 }
        );

        response.cookies.set("token", authJwt, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          maxAge: 60 * 60 * 24 * 7,
        });
        response.cookies.set("active_workspace_id", crossInvite.workspaceId.toString(), {
          path: "/",
          httpOnly: false,
          sameSite: "lax",
          maxAge: 60 * 60 * 24 * 365,
        });

        return response;
      }
    }

    // 2. Standard verification / new member onboarding flow
    let user = token ? await User.findOne({ verificationToken: token }) : null;

    if (!user && email) {
      user = await User.findOne({
        email: String(email).toLowerCase().trim(),
        isVerified: false,
      });
    }

    if (!user) {
      const cleanEmail = email ? String(email).toLowerCase().trim() : "";
      const removedLog = cleanEmail
        ? await AuditLog.findOne({
            action: "DELETE",
            summary: { $regex: cleanEmail, $options: "i" },
          }).sort({ createdAt: -1 })
        : null;

      return NextResponse.json(
        {
          removedByAdmin: Boolean(removedLog),
          error: removedLog
            ? "Your invitation was removed by the workspace Admin before you completed registration. Please contact your Admin for a new invite."
            : "Your invitation or verification link is no longer valid—it may have been removed by the Admin or already used.",
        },
        { status: 410 }
      );
    }

    const tokenMismatch = token && user.verificationToken !== token;
    const isExpired =
      tokenMismatch ||
      !user.verificationTokenExpiry ||
      new Date() > new Date(user.verificationTokenExpiry);

    if (isExpired) {
      const newToken = crypto.randomBytes(32).toString("hex");
      user.verificationToken = newToken;
      user.verificationTokenExpiry = new Date(Date.now() + 10 * 60 * 1000);
      await user.save();

      const url = new URL(req.url);
      const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
      const forwardedProto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
      const origin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : url.origin;

      const isInvitedMember =
        Boolean(user.workspaceId) && user.workspaceId.toString() !== user._id.toString();

      try {
        if (isInvitedMember) {
          await sendMemberInviteEmail(user.email, user.name, user.role, newToken, origin);
        } else {
          await sendVerificationEmail(user.email, user.name, newToken, origin);
        }
      } catch (mailErr) {
        console.error("VERIFY RESEND EMAIL ERROR:", mailErr);
        return NextResponse.json(
          { error: "Verification link expired, but failed to send new email." },
          { status: 500 }
        );
      }

      return NextResponse.json(
        {
          error:
            "Your verification link expired (10m limit). A fresh verification link has been sent to your email!",
        },
        { status: 410 }
      );
    }

    if (typeof password === "string" && password.length > 0) {
      if (!isStrongPassword(password)) {
        return NextResponse.json(
          { error: "Password must be 6+ chars with at least 1 letter, 1 number & 1 special character." },
          { status: 400 }
        );
      }
      user.password = await hashPassword(password);
    }

    user.isVerified = true;
    user.verificationToken = undefined;
    user.verificationTokenExpiry = undefined;
    await user.save();
    await ensureUserWorkspaces(user);

    if (password) {
      const authJwt = jwt.sign(
        { userId: user._id, role: user.role || "admin", workspaceId: user.workspaceId || user._id },
        process.env.JWT_SECRET!,
        { expiresIn: "7d" }
      );
      const response = NextResponse.json({
        message: "Email verified & password set successfully! Signing you in...",
        autoLogin: true,
      });
      response.cookies.set("token", authJwt, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
      response.cookies.set("active_workspace_id", (user.activeWorkspaceId || user.workspaceId || user._id).toString(), {
        path: "/",
        httpOnly: false,
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 365,
      });
      return response;
    }
    return NextResponse.json(
      {
        message: "Email verified successfully! You can now sign in.",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("VERIFY EMAIL ERROR:", error);
    return NextResponse.json({ error: "Server error during email verification" }, { status: 500 });
  }
}
