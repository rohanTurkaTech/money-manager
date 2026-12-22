import { NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import User, { UserRole } from "@/models/User";
import { getAuthSession } from "@/lib/auth";
import { isValidEmail, isValidName, EMAIL_VALIDATION_ERROR } from "@/lib/validators";
import { sendMemberInviteEmail } from "@/lib/email";

export async function GET(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (session.role !== "admin" && session.role !== "manager") {
    return NextResponse.json(
      { error: "Forbidden: You do not have permission to view team members." },
      { status: 403 }
    );
  }

  const url = new URL(req.url);
  const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const forwardedProto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const baseUrl = forwardedHost ? `${forwardedProto}://${forwardedHost}` : url.origin;

  await connectDB();
  const rawMembers = await User.find({
    $or: [{ workspaceId: session.workspaceId }, { _id: session.workspaceId }],
  })
    .select("name email role isVerified verificationToken verificationTokenExpiry createdAt")
    .sort({ createdAt: 1 });

  const members = await Promise.all(
    rawMembers.map(async (m) => {
      if (
        m.isVerified === false &&
        (!m.verificationToken ||
          !m.verificationTokenExpiry ||
          new Date() > new Date(m.verificationTokenExpiry))
      ) {
        m.verificationToken = crypto.randomBytes(32).toString("hex");
        m.verificationTokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await m.save();
      }
      return {
    _id: m._id,
    name: m.name,
    email: m.email,
    role: m.role,
    isVerified: m.isVerified,
    inviteLink:
      m.isVerified === false && m.verificationToken
        ? `${baseUrl}/verify-email?token=${m.verificationToken}&invite=1&email=${encodeURIComponent(m.email)}`
        : undefined,
      };
    })
  );

  return NextResponse.json({ members, currentRole: session.role }, { status: 200 });
}

export async function POST(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (session.role !== "admin" && session.role !== "manager") {
    return NextResponse.json(
      { error: "Forbidden: Only Admin and Manager can add team members." },
      { status: 403 }
    );
  }

  const { name, email, role } = await req.json();

  if (!name || !isValidName(name)) {
    return NextResponse.json({ error: "Valid name required (min 3 letters)." }, { status: 400 });
  }
  if (!email || !isValidEmail(email)) {
    return NextResponse.json({ error: EMAIL_VALIDATION_ERROR }, { status: 400 });
  }

  const allowedRoles: UserRole[] =
    session.role === "admin" ? ["admin", "manager", "employee", "guest"] : ["employee", "guest"];

  if (!allowedRoles.includes(role)) {
    return NextResponse.json(
      { error: `As ${session.role}, you can only assign: ${allowedRoles.join(", ")}.` },
      { status: 403 }
    );
  }

  await connectDB();
  const cleanEmail = email.toLowerCase().trim();
  const exists = await User.findOne({ email: cleanEmail });
  if (exists) {
    return NextResponse.json({ error: "A user with this email already exists." }, { status: 409 });
  }

  const verificationToken = crypto.randomBytes(32).toString("hex");
  const verificationTokenExpiry = new Date(Date.now() + 10 * 60 * 1000);
  const tempPasswordHash = await bcrypt.hash(crypto.randomBytes(16).toString("hex"), 10);

  const member = await User.create({
    name: name.trim(),
    email: cleanEmail,
    password: tempPasswordHash,
    role,
    workspaceId: session.workspaceId,
    isVerified: false,
    verificationToken,
    verificationTokenExpiry,
  });

  const url = new URL(req.url);
  const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const forwardedProto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const baseUrl = forwardedHost ? `${forwardedProto}://${forwardedHost}` : url.origin;
  const inviteLink = `${baseUrl}/verify-email?token=${verificationToken}&invite=1&email=${encodeURIComponent(cleanEmail)}`;

  let emailSent = true;
  try {
    await sendMemberInviteEmail(cleanEmail, name.trim(), role, verificationToken, baseUrl);
  } catch (mailErr) {
    emailSent = false;
    console.warn("Invite email skipped on Workers:", mailErr);
  }

  return NextResponse.json(
    {
      message: emailSent ? `Invitation email sent to ${cleanEmail} (valid for 10 minutes)!` : `Member added! Email delivery is currently paused—share the invite link below with ${cleanEmail}.`,
      inviteLink,
      member: {
        _id: member._id,
        name: member.name,
        email: member.email,
        role: member.role,
        isVerified: false,
        inviteLink,
      },
    },
    { status: 201 }
  );
}
