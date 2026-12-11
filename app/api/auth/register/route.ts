import { NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { isValidEmail, isValidName, isStrongPassword } from "@/lib/validators";
import { sendVerificationEmail } from "@/lib/email";

export async function POST(req: Request) {
  try {
    const { name, email, password } = await req.json();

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

    const hashedPassword = await bcrypt.hash(password, 10);
    const verificationToken = crypto.randomBytes(32).toString("hex");
    const verificationTokenExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    const newUser = await User.create({
      name: name.trim(),
      email: cleanEmail,
      password: hashedPassword,
      role: "admin",
      isVerified: false,
      verificationToken,
      verificationTokenExpiry,
    });

    newUser.workspaceId = newUser._id;
    await newUser.save();

    const origin = req.headers.get("origin") || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    await sendVerificationEmail(cleanEmail, newUser.name, verificationToken, origin);

    return NextResponse.json(
      { message: "Registration successful! Verification link sent to your email (valid for 10 minutes)." },
      { status: 201 }
    );
  } catch (error) {
    console.error("REGISTER ERROR:", error);
    return NextResponse.json({ error: "Server error during registration" }, { status: 500 });
  }
}
