import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { sendOtpEmail } from "@/lib/ses";

export async function POST(req: Request) {
  try {
    await connectDB();
    const { email } = await req.json();

    const user = await User.findOne({ email });
    if (!user) {
      return NextResponse.json({ error: "User not found with this email" }, { status: 404 });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    user.resetOtp = otp;
    user.resetOtpExpiry = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    // await sendOtpEmail(email, otp);
    // Send email via AWS SES
// await sendOtpEmail(email, otp);
console.log("====== YOUR OTP IS:", otp, "======");


    return NextResponse.json({ message: "OTP sent to your email" }, { status: 200 });
  } catch (error) {
    console.error("FORGOT PASSWORD ERROR:", error);
    return NextResponse.json({ error: "Failed to send OTP" }, { status: 500 });
  }
}
