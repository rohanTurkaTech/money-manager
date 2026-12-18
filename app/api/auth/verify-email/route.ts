import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { isStrongPassword } from "@/lib/validators";

export async function POST(req: Request) {
  try {
    const { token, password } = await req.json();
    if (!token) {
      return NextResponse.json({ error: "Verification token is missing." }, { status: 400 });
    }

    await connectDB();
    const user = await User.findOne({ verificationToken: token });

    if (!user) {
      return NextResponse.json(
        { error: "Invalid or already used verification link." },
        { status: 400 }
      );
    }

    if (!user.verificationTokenExpiry || new Date() > new Date(user.verificationTokenExpiry)) {
      return NextResponse.json(
        { error: "This verification link has expired. Please request a new link." },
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
