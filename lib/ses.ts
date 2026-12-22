import { sendTransactionalEmail } from "@/lib/email";

export async function sendOtpEmail(toEmail: string, otp: string) {
  await sendTransactionalEmail({
    to: toEmail,
    subject: "Money Manager - Password Reset OTP",
    html: `
      <div style="font-family: Arial, sans-serif; padding: 20px; background: #111827; color: #ffffff; border-radius: 10px;">
        <h2 style="color: #34d399;">Money Manager Password Reset</h2>
        <p>Aapka 6-digit OTP niche diya gaya hai (yeh 10 minutes tak valid hai):</p>
        <h1 style="letter-spacing: 6px; background: #1f2937; padding: 12px 20px; display: inline-block; border-radius: 8px; color: #34d399;">
          ${otp}
        </h1>
        <p style="color: #9ca3af; font-size: 12px; margin-top: 20px;">Agar aapne yeh request nahi ki hai, toh is email ko ignore karein.</p>
      </div>
    `,
  });
}
