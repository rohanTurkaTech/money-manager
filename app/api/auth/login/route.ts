import { NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import AuditLog from "@/models/AuditLog";
import { isValidEmail, isStrongPassword, EMAIL_VALIDATION_ERROR } from "@/lib/validators";
import { hashPassword, isLegacyBcryptHash, verifyPassword } from "@/lib/password";
import { ensureClerkUser, findClerkUserByEmail } from "@/lib/clerk-sync";

export async function POST(req: Request) {
  try {
    const { email, password, visitorId } = await req.json();
    const cleanVisitorId =
      typeof visitorId === "string" && visitorId.trim() ? visitorId.trim().slice(0, 128) : "unavailable";
    const attemptedEmail = typeof email === "string" ? email.toLowerCase().trim() : "unknown";

    const logFailedLogin = async (reason: string, targetUser?: any) => {
      try {
        await connectDB();
        const fallbackAdmin = targetUser
          ? null
          : (await User.findOne({ email: "rohan@turka.tech" }).select("workspaceId _id").lean()) ||
            (await User.findOne({ role: "admin" }).sort({ createdAt: 1 }).select("workspaceId _id").lean());
        const wsId = targetUser
          ? targetUser.workspaceId || targetUser._id
          : (fallbackAdmin as any)?.workspaceId || (fallbackAdmin as any)?._id;
        if (wsId) {
          await AuditLog.create({
            workspaceId: wsId,
            action: "AUTH",
            summary: `Failed login attempt (${reason}) — ${attemptedEmail}`,
            actorName: targetUser ? targetUser.name : `Attempted (${attemptedEmail})`,
            actorRole: targetUser ? targetUser.role || "visitor" : "visitor",
            visitorId: cleanVisitorId,
          });
        }
      } catch {}
    };

    if (!email || !isValidEmail(email)) {
      await logFailedLogin("invalid email format");
      return NextResponse.json({ error: EMAIL_VALIDATION_ERROR }, { status: 400 });
    }

    if (!password || !isStrongPassword(password)) {
      await logFailedLogin("weak/invalid password format");
      return NextResponse.json(
        { error: "Password must be 6+ chars with a letter, number & special character." },
        { status: 400 }
      );
    }

    await connectDB();
    const cleanEmail = email.toLowerCase().trim();
    const clerkRecord = await findClerkUserByEmail(cleanEmail);
    if (clerkRecord && (clerkRecord.banned || clerkRecord.locked)) {
      await logFailedLogin("banned/suspended account blocked");
      return NextResponse.json(
        { error: "This account has been banned or suspended by the administrator." },
        { status: 403 }
      );
    }
    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      await logFailedLogin("unregistered email");
      return NextResponse.json(
        { error: "Account does not exist with this email. Please create a new workspace in Register." },
        { status: 404 }
      );
    }

    const isInvitedMember =
      Boolean(user.workspaceId) && user.workspaceId.toString() !== user._id.toString();

    if (user.isVerified === false) {
      if (isInvitedMember) {
        return NextResponse.json(
          {
            error:
              "Your workspace invite is pending setup. Check your inbox or ask the workspace manager to share the link or re-invite you.",
          },
          { status: 403 }
        );
      }

      const isMatchUnverified = await verifyPassword(password, user.password);
      if (!isMatchUnverified) {
        return NextResponse.json(
          { error: "Incorrect password. Please check and try again." },
          { status: 401 }
        );
      }

      // Self-registered users left unverified by a paused mail transport can sign in directly.
      user.isVerified = true;
      user.verificationToken = "";
      user.verificationTokenExpiry = undefined;
      if (!user.workspaceId) user.workspaceId = user._id;
      if (isLegacyBcryptHash(user.password)) user.password = await hashPassword(password);
      await user.save();
    } else {
      const isMatch = await verifyPassword(password, user.password);
      if (!isMatch) {
        await logFailedLogin("incorrect password", user);
        return NextResponse.json({ error: "Incorrect password. Please check and try again." }, { status: 401 });
      }
      if (isLegacyBcryptHash(user.password)) {
        user.password = await hashPassword(password);
        await user.save();
      }
    }

    const knownIds = Array.isArray(user.knownVisitorIds) ? user.knownVisitorIds : [];
    const isReturningDevice = cleanVisitorId !== "unavailable" && knownIds.includes(cleanVisitorId);
    if (cleanVisitorId !== "unavailable") {
      user.lastLoginVisitorId = cleanVisitorId;
      if (!isReturningDevice) {
        user.knownVisitorIds = [...knownIds, cleanVisitorId];
      }
      await user.save();
    }

    await AuditLog.create({
      workspaceId: user.workspaceId || user._id,
      action: "AUTH",
      summary: `User signed in (${isReturningDevice ? "Returning device" : "New/unrecognized device"})`,
      actorName: user.name,
      actorRole: user.role || "admin",
      visitorId: cleanVisitorId,
    });

    const syncedClerk = await ensureClerkUser({
      email: user.email,
      name: user.name,
      role: user.role || "admin",
      workspaceId: (user.workspaceId || user._id).toString(),
    });
    if (syncedClerk && user.clerkId !== syncedClerk.id) {
      user.clerkId = syncedClerk.id;
      await user.save();
    }

    const token = jwt.sign(
      { userId: user._id, role: user.role || "admin", workspaceId: user.workspaceId || user._id },
      process.env.JWT_SECRET!,
      { expiresIn: "7d" }
    );

    const resolvedWsId = (user.activeWorkspaceId || user.workspaceId || user._id).toString();
    const response = NextResponse.json(
      {
        message: "Login successful",
        token,
        workspaceId: resolvedWsId,
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          role: user.role || "admin",
        },
      },
      { status: 200 }
    );
    response.cookies.set("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    response.cookies.set("active_workspace_id", resolvedWsId, {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });

    return response;
  } catch (error) {
    console.error("LOGIN ERROR:", error);
    return NextResponse.json({ error: "Server error during login" }, { status: 500 });
  }
}
