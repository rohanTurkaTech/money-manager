import { NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import AuditLog from "@/models/AuditLog";
import { isStrongPassword } from "@/lib/validators";
import { sendVerificationEmail, sendMemberInviteEmail } from "@/lib/email";

export async function POST(req: Request) {
  try {
    const { token, email, password } = await req.json();
    if (!token && !email) {
      return NextResponse.json({ error: "Verification token is missing." }, { status: 400 });
    }

    await connectDB();
    let user = token ? await User.findOne({ verificationToken: token }) : null;

    // Fallback: if user clicked an older expired link in browser, find unverified user by email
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
      user.password = await bcrypt.hash(password, 10);
    }

    user.isVerified = true;
    user.verificationToken = undefined;
    user.verificationTokenExpiry = undefined;
    await user.save();

    return NextResponse.json(
      {
        message: password
          ? "Email verified & password set successfully! You can now sign in."
          : "Email verified successfully! You can now sign in.",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("VERIFY EMAIL ERROR:", error);
    return NextResponse.json({ error: "Server error during email verification" }, { status: 500 });
  }
}
