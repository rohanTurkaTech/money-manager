import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import Workspace from "@/models/Workspace";
import WorkspaceInvite from "@/models/WorkspaceInvite";
import { getAuthSession } from "@/lib/auth";
import { banClerkUser, updateClerkUserRole } from "@/lib/clerk-sync";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getAuthSession();
  if (!session || (session.role !== "admin" && !session.isSuperAdmin)) {
    return NextResponse.json({ error: "Forbidden: Only Admin can change member roles." }, { status: 403 });
  }

  const { id } = await params;
  const { role } = await req.json();
  if (!["admin", "manager", "employee", "guest"].includes(role)) {
    return NextResponse.json({ error: "Invalid role." }, { status: 400 });
  }

  await connectDB();

  // Handle pending cross-workspace invite role update
  if (id.startsWith("invite_")) {
    const inviteId = id.replace("invite_", "");
    const updatedInvite = await WorkspaceInvite.findOneAndUpdate(
      { _id: inviteId, workspaceId: session.workspaceId },
      { role },
      { new: true }
    );
    if (!updatedInvite) {
      return NextResponse.json({ error: "Pending invite not found" }, { status: 404 });
    }
    return NextResponse.json({ member: updatedInvite }, { status: 200 });
  }

  const targetMember = await User.findById(id);
  if (!targetMember) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const wsDoc = await Workspace.findById(session.workspaceId);
  if (wsDoc && wsDoc.ownerId.toString() === targetMember._id.toString() && role !== "admin") {
    return NextResponse.json(
      { error: "Workspace Owner role cannot be downgraded." },
      { status: 403 }
    );
  }

  // Update role strictly inside this workspace membership
  if (Array.isArray(targetMember.workspaces)) {
    const idx = targetMember.workspaces.findIndex(
      (w: any) => w.workspaceId.toString() === session.workspaceId
    );
    if (idx !== -1) {
      targetMember.workspaces[idx].role = role;
    } else {
      targetMember.workspaces.push({
        workspaceId: session.workspaceId as any,
        role,
        joinedAt: new Date(),
      });
    }
  }

  if (targetMember.activeWorkspaceId?.toString() === session.workspaceId) {
    targetMember.role = role;
  }

  await targetMember.save();
  await updateClerkUserRole(targetMember.clerkId, role, session.workspaceId);
  return NextResponse.json({ member: targetMember }, { status: 200 });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getAuthSession();
  if (!session || (session.role !== "admin" && session.role !== "manager" && !session.isSuperAdmin)) {
    return NextResponse.json(
      { error: "Forbidden: Only Admin and Manager can remove members." },
      { status: 403 }
    );
  }

  const { id } = await params;
  if (id === session.userId) {
    return NextResponse.json({ error: "You cannot remove yourself." }, { status: 400 });
  }

  await connectDB();

  // If removing a pending cross-workspace invite
  if (id.startsWith("invite_")) {
    const inviteId = id.replace("invite_", "");
    await WorkspaceInvite.findOneAndDelete({
      _id: inviteId,
      workspaceId: session.workspaceId,
    });
    return NextResponse.json({ message: "Pending invitation cancelled." }, { status: 200 });
  }

  const targetMember = await User.findOne({
    _id: id,
    $or: [
      { "workspaces.workspaceId": session.workspaceId },
      { workspaceId: session.workspaceId },
    ],
  });

  if (!targetMember) {
    return NextResponse.json({ error: "Member not found in this workspace." }, { status: 404 });
  }

  const wsDoc = await Workspace.findById(session.workspaceId);
  if (wsDoc && wsDoc.ownerId.toString() === targetMember._id.toString()) {
    return NextResponse.json(
      { error: "Workspace Owner cannot be removed." },
      { status: 403 }
    );
  }

  const membership = Array.isArray(targetMember.workspaces)
    ? targetMember.workspaces.find((w: any) => w.workspaceId.toString() === session.workspaceId)
    : null;
  const targetRole = membership ? membership.role : targetMember.role;

  if (targetRole === "admin" && !session.isSuperAdmin) {
    return NextResponse.json(
      { error: "Admin account cannot be removed." },
      { status: 403 }
    );
  }

  if (
    session.role === "manager" &&
    !session.isSuperAdmin &&
    targetRole !== "employee" &&
    targetRole !== "guest"
  ) {
    return NextResponse.json(
      { error: "Managers can only remove Employee or Guest members." },
      { status: 403 }
    );
  }

  // Remove membership ONLY from this workspace
  const remainingWorkspaces = Array.isArray(targetMember.workspaces)
    ? targetMember.workspaces.filter((w: any) => w.workspaceId.toString() !== session.workspaceId)
    : [];

  // If user belongs to other workspaces, keep their account intact and switch their active workspace
  if (remainingWorkspaces.length > 0) {
    targetMember.workspaces = remainingWorkspaces;
    if (targetMember.activeWorkspaceId?.toString() === session.workspaceId) {
      targetMember.activeWorkspaceId = remainingWorkspaces[0].workspaceId;
      targetMember.workspaceId = remainingWorkspaces[0].workspaceId;
      targetMember.role = remainingWorkspaces[0].role;
    }
    await targetMember.save();
    return NextResponse.json(
      { message: "Member removed from this workspace (other workspaces preserved)." },
      { status: 200 }
    );
  }

  // Otherwise delete unverified/single-workspace user completely
  await banClerkUser(targetMember.clerkId);
  await User.findByIdAndDelete(id);
  return NextResponse.json({ message: "Member removed" }, { status: 200 });
}
