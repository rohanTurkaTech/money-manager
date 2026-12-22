import { NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import AuditLog from "@/models/AuditLog";
import { isValidEmail, isStrongPassword, EMAIL_VALIDATION_ERROR } from "@/lib/validators";
import { sendVerificationEmail, sendMemberInviteEmail } from "@/lib/email";

export async function POST(req: Request) {
  try {
    const { email, password, visitorId } = await req.json();
    const cleanVisitorId = typeof visitorId === "string" && visitorId.trim() ? visitorId.trim().slice(0, 128) : "unavailable";

    if (!email || !isValidEmail(email)) {
      return NextResponse.json({ error: EMAIL_VALIDATION_ERROR }, { status: 400 });
    }

    await connectDB();
    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return NextResponse.json(
        { error: "Account does not exist with this email. Please register first." },
        { status: 404 }
      );
    }

    if (user.isVerified === false) {
      const isExpired =
        !user.verificationTokenExpiry || new Date() > new Date(user.verificationTokenExpiry);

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
          console.error("RESEND VERIFICATION MAIL ERROR:", mailErr);
          return NextResponse.json(
            { error: "Verification link expired, but failed to send new email. Check SMTP settings." },
            { status: 500 }
          );
        }

        return NextResponse.json(
          {
            error:
              "Your verification link expired (10m limit). A fresh verification link has been sent to your email!",
          },
          { status: 403 }
        );
      }

      return NextResponse.json(
        {
          error:
            "Your email is under verification. Please check your mailbox for verification.",
        },
        { status: 403 }
      );
    }

    if (!password || !isStrongPassword(password)) {
      return NextResponse.json(
        { error: "Password must be 6+ chars with a letter, number & special character." },
        { status: 400 }
      );
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return NextResponse.json(
        { error: "Incorrect password. Please check and try again." },
        { status: 401 }
      );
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

    const token = jwt.sign(
      { userId: user._id, role: user.role || "admin", workspaceId: user.workspaceId || user._id },
      process.env.JWT_SECRET!,
      { expiresIn: "7d" }
    );

    const response = NextResponse.json({ message: "Login successful" }, { status: 200 });
    response.cookies.set("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    console.error("LOGIN ERROR:", error);
    return NextResponse.json({ error: "Server error during login" }, { status: 500 });
  }
}
