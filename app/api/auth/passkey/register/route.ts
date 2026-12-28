import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import jwt from "jsonwebtoken";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import AuditLog from "@/models/AuditLog";
import { getAuthSession } from "@/lib/auth";
import { getWebAuthnConfig } from "@/lib/webauthn";

export async function GET(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await connectDB();
  const user = await User.findById(session.userId);
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

  const rawUser = await User.collection.findOne({ _id: user._id });
  const { rpName, rpID } = getWebAuthnConfig(req);
  const existingPasskeys = Array.isArray(rawUser?.passkeys) ? rawUser.passkeys : [];

  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: user.email,
    userDisplayName: user.name,
    attestationType: "none",
    excludeCredentials: existingPasskeys.map((pk: any) => ({
      id: pk.credentialID,
      transports: pk.transports || [],
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  });

  const challengeJwt = jwt.sign(
    { challenge: options.challenge, userId: user._id.toString() },
    process.env.JWT_SECRET!,
    { expiresIn: "5m" }
  );

  const res = NextResponse.json({
    options,
    passkeys: existingPasskeys.map((pk: any) => ({
      credentialID: pk.credentialID,
      deviceName: pk.deviceName,
      createdAt: pk.createdAt,
    })),
  });

  res.cookies.set("mm_pk_reg_challenge", challengeJwt, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 300,
  });

  return res;
}

export async function POST(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const cookieStore = await cookies();
    const challengeToken = cookieStore.get("mm_pk_reg_challenge")?.value;
    if (!challengeToken) {
      return NextResponse.json({ error: "Passkey challenge expired. Please try again." }, { status: 400 });
    }

    const decoded = jwt.verify(challengeToken, process.env.JWT_SECRET!) as {
      challenge: string;
      userId: string;
    };
    if (decoded.userId !== session.userId) {
      return NextResponse.json({ error: "Invalid passkey session." }, { status: 403 });
    }

    const { credential, deviceName } = await req.json();
    const { rpID, origin } = getWebAuthnConfig(req);

    const verification = await verifyRegistrationResponse({
      response: credential,
      expectedChallenge: decoded.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: false,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json({ error: "Passkey verification failed." }, { status: 400 });
    }

    const { credential: regCred } = verification.registrationInfo;
    const publicKeyBase64 = Buffer.from(regCred.publicKey).toString("base64");

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const newPasskey = {
      credentialID: regCred.id,
      publicKey: publicKeyBase64,
      counter: regCred.counter,
      deviceName: (typeof deviceName === "string" && deviceName.trim()) || "MacBook Touch ID",
      transports: credential?.response?.transports || [],
      createdAt: new Date(),
    };
    await User.updateOne(
      { _id: user._id },
      { $push: { passkeys: newPasskey } },
      { strict: false }
    );
    const refreshedUser = await User.findById(user._id).lean();
    const updatedPasskeys = Array.isArray((refreshedUser as any)?.passkeys) ? (refreshedUser as any).passkeys : [newPasskey];

    await AuditLog.create({
      workspaceId: session.workspaceId,
      action: "AUTH",
      summary: `Registered new Passkey (${(typeof deviceName === "string" && deviceName.trim()) || "Device Passkey"})`,
      actorName: session.name,
      actorRole: session.role,
    });

    const res = NextResponse.json({
      message: "Passkey registered successfully!",
      passkeys: updatedPasskeys.map((pk: any) => ({
        credentialID: pk.credentialID,
        deviceName: pk.deviceName,
        createdAt: pk.createdAt,
      })),
    });
    res.cookies.set("mm_pk_reg_challenge", "", { path: "/", maxAge: 0 });
    return res;
  } catch (err: any) {
    console.error("PASSKEY REGISTER ERROR:", err);
    return NextResponse.json({ error: err?.message || "Failed to register passkey" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const credentialID = body?.credentialID;
    if (!credentialID) {
      return NextResponse.json({ error: "credentialID required" }, { status: 400 });
    }

    await connectDB();
    const user = await User.findById(session.userId).select("_id");
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    await User.collection.updateOne(
      { _id: user._id },
      { $pull: { passkeys: { credentialID: String(credentialID) } } as any }
    );

    return NextResponse.json({ message: "Passkey removed successfully." }, { status: 200 });
  } catch (err: any) {
    console.error("PASSKEY DELETE ERROR:", err);
    return NextResponse.json({ error: err?.message || "Failed to remove passkey" }, { status: 500 });
  }
}
