import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User, { UserRole } from "@/models/User";
import WorkspaceInvite from "@/models/WorkspaceInvite";
import { getAuthSession } from "@/lib/auth";
import { isValidEmail, isValidName, EMAIL_VALIDATION_ERROR } from "@/lib/validators";
import { sendMemberInviteEmail } from "@/lib/email";

function generateHexToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function GET(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (session.role !== "admin" && session.role !== "manager" && !session.isSuperAdmin) {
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
      $or: [
        { "workspaces.workspaceId": session.workspaceId },
        { workspaceId: session.workspaceId },
        { _id: session.workspaceId },
      ],
    })
      .select("name email role workspaces isVerified verificationToken verificationTokenExpiry createdAt")
      .sort({ createdAt: 1 });

    const activeMembers = await Promise.all(
      rawMembers.map(async (m) => {
        const wsMembership = Array.isArray(m.workspaces)
          ? m.workspaces.find((w: any) => w.workspaceId.toString() === session.workspaceId)
          : null;
        const memberRole: UserRole = wsMembership ? wsMembership.role : m.role;

        return {
          _id: m._id.toString(),
          name: m.name,
          email: m.email,
          role: memberRole,
          isVerified: m.isVerified,
          inviteLink:
            m.isVerified === false && m.verificationToken
              ? `${baseUrl}/verify-email?token=${m.verificationToken}&invite=1&email=${encodeURIComponent(m.email)}`
              : undefined,
        };
      })
    );

    const pendingInvites = await WorkspaceInvite.find({
      workspaceId: session.workspaceId,
      status: "pending",
    }).sort({ createdAt: 1 });

    const inviteEntries = pendingInvites.map((inv) => ({
      _id: `invite_${inv._id.toString()}`,
      name: inv.name,
      email: inv.email,
      role: inv.role,
      isVerified: false,
      isExpired: new Date() > new Date(inv.expiresAt),
      isPendingCrossWorkspaceInvite: true,
      inviteLink: `${baseUrl}/verify-email?token=${inv.token}&invite=1&email=${encodeURIComponent(inv.email)}`,
    }));

    return NextResponse.json(
      {
        members: [...activeMembers, ...inviteEntries],
        currentRole: session.role,
        workspaceName: session.workspaceName,
      },
      { status: 200 }
    );
  } catch (err: any) {
    console.error("GET /api/members error:", err);
    return NextResponse.json({ error: err?.message || "Failed to load members" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (session.role !== "admin" && session.role !== "manager" && !session.isSuperAdmin) {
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
    session.role === "admin" || session.isSuperAdmin
      ? ["admin", "manager", "employee", "guest"]
      : ["employee", "guest"];

  if (!allowedRoles.includes(role)) {
    return NextResponse.json(
      { error: `As ${session.role}, you can only assign: ${allowedRoles.join(", ")}.` },
      { status: 403 }
    );
  }

  await connectDB();
  const cleanEmail = email.toLowerCase().trim();
  const existingUser = await User.findOne({ email: cleanEmail });

  if (existingUser) {
    const alreadyInThisWorkspace =
      (Array.isArray(existingUser.workspaces) &&
        existingUser.workspaces.some((w: any) => w.workspaceId.toString() === session.workspaceId)) ||
      existingUser.workspaceId?.toString() === session.workspaceId;

    if (alreadyInThisWorkspace) {
      return NextResponse.json(
        { error: "This user is already a member of the current workspace." },
        { status: 409 }
      );
    }
  }

  const url = new URL(req.url);
  const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const forwardedProto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const baseUrl = forwardedHost ? `${forwardedProto}://${forwardedHost}` : url.origin;

  const verificationToken = generateHexToken();
  const verificationTokenExpiry = new Date(Date.now() + 10 * 60 * 1000);

  const invite = await WorkspaceInvite.findOneAndUpdate(
    { workspaceId: session.workspaceId, email: cleanEmail },
    {
      workspaceId: session.workspaceId,
      invitedBy: session.userId,
      name: existingUser?.name || name.trim(),
      email: cleanEmail,
      role,
      token: verificationToken,
      status: "pending",
      expiresAt: verificationTokenExpiry,
    },
    { upsert: true, new: true }
  );

  const inviteLink = `${baseUrl}/verify-email?token=${verificationToken}&invite=1&email=${encodeURIComponent(cleanEmail)}`;

  let emailSent = true;
  let mailErrorReason = "";
  try {
    await sendMemberInviteEmail(
      cleanEmail,
      existingUser?.name || name.trim(),
      role,
      verificationToken,
      baseUrl
    );
  } catch (mailErr: any) {
    emailSent = false;
    mailErrorReason = mailErr?.message || "unverified destination";
  }

  return NextResponse.json(
    {
      message: emailSent
        ? `Invitation sent to ${cleanEmail}! Valid for 10 minutes.`
        : `Invite generated for ${cleanEmail}! Share the invite link below (${mailErrorReason}).`,
      inviteLink,
      member: {
        _id: `invite_${invite._id.toString()}`,
        name: invite.name,
        email: invite.email,
        role: invite.role,
        isVerified: false,
        isPendingCrossWorkspaceInvite: true,
        inviteLink,
      },
    },
    { status: 201 }
  );
}
