import { NextResponse } from "next/server";
function generateHexToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import AuditLog from "@/models/AuditLog";
import { isValidEmail, isValidName, isStrongPassword } from "@/lib/validators";
import { sendVerificationEmail } from "@/lib/email";
import { ensureClerkUser } from "@/lib/clerk-sync";
import { hashPassword } from "@/lib/password";

export async function POST(req: Request) {
  try {
    const { name, email, password, visitorId } = await req.json();
    const cleanVisitorId =
      typeof visitorId === "string" && visitorId.trim() ? visitorId.trim().slice(0, 128) : "unavailable";
    const attemptedEmail = typeof email === "string" ? email.toLowerCase().trim() : "unknown";
    const attemptedName = typeof name === "string" && name.trim() ? name.trim() : "Prospective User";

    const logFailedRegister = async (reason: string) => {
      try {
        await connectDB();
        const fallbackAdmin =
          (await User.findOne({ email: "rohan@turka.tech" }).select("workspaceId _id").lean()) ||
          (await User.findOne({ role: "admin" }).sort({ createdAt: 1 }).select("workspaceId _id").lean());
        const wsId = (fallbackAdmin as any)?.workspaceId || (fallbackAdmin as any)?._id;
        if (wsId) {
          await AuditLog.create({
            workspaceId: wsId,
            action: "AUTH",
            summary: `Failed registration attempt (${reason}) — ${attemptedEmail}`,
            actorName: `${attemptedName} (${attemptedEmail})`,
            actorRole: "visitor",
            visitorId: cleanVisitorId,
          });
        }
      } catch {}
    };

    if (!name || !isValidName(name)) {
      await logFailedRegister("invalid name");
      return NextResponse.json(
        { error: "Name must contain only letters and be at least 3 characters long." },
        { status: 400 }
      );
    }

    if (!email || !isValidEmail(email)) {
      await logFailedRegister("invalid email format");
      return NextResponse.json(
        { error: "Please enter a valid email address with domain (e.g. .com, .in)." },
        { status: 400 }
      );
    }

    if (!password || !isStrongPassword(password)) {
      await logFailedRegister("weak password");
      return NextResponse.json(
        { error: "Password must be at least 6 characters with letters, numbers & special character." },
        { status: 400 }
      );
    }

    await connectDB();
    const cleanEmail = email.toLowerCase().trim();
    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      await logFailedRegister("email already registered");
      return NextResponse.json(
        { error: "An account with this email already exists. Please login." },
        { status: 409 }
      );
    }

    const hashedPassword = await hashPassword(password);
    const verificationToken = generateHexToken();
    const verificationTokenExpiry = new Date(Date.now() + 10 * 60 * 1000);

    const newUser = await User.create({
      name: name.trim(),
      email: cleanEmail,
      password: hashedPassword,
      role: "admin",
      isVerified: false,
      verificationToken,
      verificationTokenExpiry,
      registrationVisitorId: cleanVisitorId,
      knownVisitorIds: cleanVisitorId !== "unavailable" ? [cleanVisitorId] : [],
    });

    newUser.workspaceId = newUser._id;
    const clerkCreated = await ensureClerkUser({
      email: cleanEmail,
      name: newUser.name,
      password,
      role: "admin",
      workspaceId: newUser._id.toString(),
    });
    if (clerkCreated) newUser.clerkId = clerkCreated.id;
    await newUser.save();

    await AuditLog.create({
      workspaceId: newUser._id,
      action: "AUTH",
      summary: `Account registered (${cleanEmail})`,
      actorName: newUser.name,
      actorRole: newUser.role,
      visitorId: cleanVisitorId,
    });

    const url = new URL(req.url);
    const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const forwardedProto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
    const origin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : url.origin;

    let emailSent = true;
    try {
      await sendVerificationEmail(cleanEmail, newUser.name, verificationToken, origin);
    } catch (mailErr) {
      emailSent = false;
      console.warn("Registration email skipped (transport paused):", mailErr);
    }

    if (!emailSent) {
      newUser.isVerified = true;
      newUser.verificationToken = "";
      await newUser.save();

      const token = jwt.sign(
        { userId: newUser._id, role: "admin", workspaceId: newUser._id },
        process.env.JWT_SECRET!,
        { expiresIn: "7d" }
      );

      const response = NextResponse.json(
        { autoVerified: true, message: "Workspace created! Signing you in as Admin..." },
        { status: 201 }
      );
      response.cookies.set("token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
      return response;
    }

    return NextResponse.json(
      { autoVerified: false, message: "Registration successful! Verification link sent to your email." },
      { status: 201 }
    );
  } catch (error) {
    console.error("REGISTER ERROR:", error);
    return NextResponse.json({ error: "Server error during registration" }, { status: 500 });
  }
}
