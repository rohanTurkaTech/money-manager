import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";

export async function POST(req: Request) {
  try {
    const { token } = await req.json();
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
        { error: "This verification link has expired (10 minutes limit). Try logging in to receive a new link." },
        { status: 410 }
      );
    }

    user.isVerified = true;
    user.verificationToken = undefined;
    user.verificationTokenExpiry = undefined;
    await user.save();

    return NextResponse.json({ message: "Email verified successfully! You can now sign in." }, { status: 200 });
  } catch (error) {
    console.error("VERIFY EMAIL ERROR:", error);
    return NextResponse.json({ error: "Server error during email verification" }, { status: 500 });
  }
}
