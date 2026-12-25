import { NextResponse } from "next/server";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import Workspace from "@/models/Workspace";
import AuditLog from "@/models/AuditLog";
import { isValidEmail, isValidName, isStrongPassword } from "@/lib/validators";
import { sendVerificationEmail } from "@/lib/email";
import { ensureClerkUser } from "@/lib/clerk-sync";
import { hashPassword } from "@/lib/password";

function generateHexToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function POST(req: Request) {
  try {
    const { name, email, password, visitorId } = await req.json();
    const cleanVisitorId =
      typeof visitorId === "string" && visitorId.trim() ? visitorId.trim().slice(0, 128) : "unavailable";
    const attemptedEmail = typeof email === "string" ? email.toLowerCase().trim() : "unknown";

    if (!name || !isValidName(name)) {
      return NextResponse.json(
        { error: "Name must contain only letters and be at least 3 characters long." },
        { status: 400 }
      );
    }

    if (!email || !isValidEmail(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address with domain (e.g. .com, .in)." },
        { status: 400 }
      );
    }

    if (!password || !isStrongPassword(password)) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters with letters, numbers & special character." },
        { status: 400 }
      );
    }

    await connectDB();
    const cleanEmail = email.toLowerCase().trim();
    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return NextResponse.json(
        { error: "An account with this email already exists. Please login." },
        { status: 409 }
      );
    }

    const hashedPassword = await hashPassword(password);
    const verificationToken = generateHexToken();
    const verificationTokenExpiry = new Date(Date.now() + 10 * 60 * 1000);

    const newUserId = new mongoose.Types.ObjectId();
    const cleanName = name.trim();
    const wsName = `${cleanName}'s Workspace`;
    const slug = `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "ws"}-${newUserId.toString().slice(-6)}`;

    await Workspace.create({
      _id: newUserId,
      name: wsName,
      slug,
      ownerId: newUserId,
      isActive: true,
    });

    const newUser = await User.create({
      _id: newUserId,
      name: cleanName,
      email: cleanEmail,
      password: hashedPassword,
      role: "admin",
      workspaceId: newUserId,
      activeWorkspaceId: newUserId,
      workspaces: [{ workspaceId: newUserId, role: "admin", joinedAt: new Date() }],
      isSuperAdmin: false,
      isVerified: false,
      verificationToken,
      verificationTokenExpiry,
      registrationVisitorId: cleanVisitorId,
      knownVisitorIds: cleanVisitorId !== "unavailable" ? [cleanVisitorId] : [],
    });

    const clerkCreated = await ensureClerkUser({
      email: cleanEmail,
      name: newUser.name,
      password,
      role: "admin",
      workspaceId: newUserId.toString(),
    });
    if (clerkCreated) {
      await User.updateOne({ _id: newUserId }, { $set: { clerkId: clerkCreated.id } });
    }

    await AuditLog.create({
      workspaceId: newUserId,
      action: "AUTH",
      summary: `Independent workspace registered (${cleanEmail})`,
      actorName: newUser.name,
      actorRole: "admin",
      visitorId: cleanVisitorId,
    });

    const url = new URL(req.url);
    const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const forwardedProto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
    const origin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : url.origin;

    let emailSent = true;
    try {
      await sendVerificationEmail(cleanEmail, newUser.name, verificationToken, origin);
    } catch {
      emailSent = false;
    }

    if (!emailSent) {
      await User.updateOne(
        { _id: newUserId },
        { $set: { isVerified: true, verificationToken: "" } }
      );

      const token = jwt.sign(
        { userId: newUserId, role: "admin", workspaceId: newUserId },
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
      response.cookies.set("active_workspace_id", newUserId.toString(), {
        path: "/",
        httpOnly: false,
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 365,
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
