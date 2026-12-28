import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import jwt from "jsonwebtoken";
import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import AuditLog from "@/models/AuditLog";
import { getWebAuthnConfig } from "@/lib/webauthn";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const email = (url.searchParams.get("email") || "").toLowerCase().trim();
    const { rpID } = getWebAuthnConfig(req);

    await connectDB();
    let allowCredentials: Array<{ id: string; transports?: any[] }> | undefined = undefined;

    if (email) {
      const user = await User.collection.findOne({ email });
      if (!user || !Array.isArray((user as any).passkeys) || (user as any).passkeys.length === 0) {
        return NextResponse.json(
          { error: "No passkey found for this email. Sign in with password first and add a passkey in Profile." },
          { status: 404 }
        );
      }
      allowCredentials = (user as any).passkeys.map((pk: any) => ({
        id: pk.credentialID,
        transports: pk.transports || [],
      }));
    }

    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: "preferred",
      allowCredentials,
    });

    const challengeJwt = jwt.sign(
      { challenge: options.challenge },
      process.env.JWT_SECRET!,
      { expiresIn: "5m" }
    );

    const res = NextResponse.json({ options });
    res.cookies.set("mm_pk_auth_challenge", challengeJwt, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 300,
    });
    return res;
  } catch (err: any) {
    console.error("PASSKEY AUTH OPTIONS ERROR:", err);
    return NextResponse.json({ error: err?.message || "Failed to initialize passkey login" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const challengeToken = cookieStore.get("mm_pk_auth_challenge")?.value;
    if (!challengeToken) {
      return NextResponse.json({ error: "Passkey login session expired. Try again." }, { status: 400 });
    }

    const decoded = jwt.verify(challengeToken, process.env.JWT_SECRET!) as { challenge: string };
    const { credential } = await req.json();
    if (!credential?.id) {
      return NextResponse.json({ error: "Invalid passkey response." }, { status: 400 });
    }

    await connectDB();
    const rawId = String(credential.id || "").replace(/=+$/, "");
    const userDoc = await User.collection.findOne({
      "passkeys.credentialID": { $in: [credential.id, rawId] },
    });
    if (!userDoc) {
      return NextResponse.json(
        { error: `Passkey ID (${rawId.slice(0, 8)}...) not found in DB. Please remove old localhost passkeys in Chrome Password Manager or add a fresh passkey in Profile.` },
        { status: 404 }
      );
    }

    const user = await User.findById(userDoc._id);
    if (!user) {
      return NextResponse.json({ error: "User account not found." }, { status: 404 });
    }

    const storedPk = (userDoc.passkeys || []).find(
      (pk: any) => pk.credentialID === credential.id || pk.credentialID === rawId
    );
    if (!storedPk) {
      return NextResponse.json({ error: "Passkey credential not found." }, { status: 404 });
    }

    const { rpID, origin } = getWebAuthnConfig(req);
    const verification = await verifyAuthenticationResponse({
      response: credential,
      expectedChallenge: decoded.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: storedPk.credentialID,
        publicKey: new Uint8Array(Buffer.from(storedPk.publicKey, "base64")),
        counter: storedPk.counter || 0,
        transports: storedPk.transports || [],
      },
      requireUserVerification: false,
    });

    if (!verification.verified) {
      return NextResponse.json({ error: "Passkey verification failed." }, { status: 401 });
    }

    await User.updateOne(
      { _id: user._id, "passkeys.credentialID": storedPk.credentialID },
      {
        $set: {
          "passkeys.$.counter": verification.authenticationInfo.newCounter,
          isVerified: true,
        },
      },
      { strict: false }
    );

    const resolvedWsId = (user.activeWorkspaceId || user.workspaceId || user._id).toString();

    await AuditLog.create({
      workspaceId: resolvedWsId,
      action: "AUTH",
      summary: `User signed in with Passkey (${storedPk.deviceName || "Biometric"})`,
      actorName: user.name,
      actorRole: user.role || "admin",
    });

    const token = jwt.sign(
      { userId: user._id, role: user.role || "admin", workspaceId: resolvedWsId },
      process.env.JWT_SECRET!,
      { expiresIn: "7d" }
    );

    const res = NextResponse.json({ message: "Signed in with Passkey!" });
    res.cookies.set("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    res.cookies.set("active_workspace_id", resolvedWsId, {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });
    res.cookies.set("mm_pk_auth_challenge", "", { path: "/", maxAge: 0 });
    return res;
  } catch (err: any) {
    console.error("PASSKEY LOGIN ERROR:", err);
    return NextResponse.json({ error: err?.message || "Passkey login failed" }, { status: 500 });
  }
}
