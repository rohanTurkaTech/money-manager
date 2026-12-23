import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { getAuthSession } from "@/lib/auth";
import { banClerkUser, updateClerkUserRole } from "@/lib/clerk-sync";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getAuthSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden: Only Admin can change member roles." }, { status: 403 });
  }

  const { id } = await params;
  const { role } = await req.json();
  if (!["admin", "manager", "employee", "guest"].includes(role)) {
    return NextResponse.json({ error: "Invalid role." }, { status: 400 });
  }

  await connectDB();
  const targetMember = await User.findById(id);
  if (!targetMember) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  // Protect primary Admin / workspace owner from role downgrade
  if (targetMember.role === "admin" && role !== "admin") {
    return NextResponse.json(
      { error: "Primary Admin role cannot be downgraded." },
      { status: 403 }
    );
  }

  targetMember.role = role;
  await targetMember.save();
  await updateClerkUserRole(targetMember.clerkId, role, (targetMember.workspaceId || targetMember._id).toString());
  return NextResponse.json({ member: targetMember }, { status: 200 });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getAuthSession();
  if (!session || (session.role !== "admin" && session.role !== "manager")) {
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
  const targetMember = await User.findOne({
    _id: id,
    $or: [{ workspaceId: session.workspaceId }, { _id: session.workspaceId }],
  });

  if (!targetMember) {
    return NextResponse.json({ error: "Member not found in this workspace." }, { status: 404 });
  }

  // Strictly block deleting any Admin account
  if (targetMember.role === "admin") {
    return NextResponse.json(
      { error: "Admin account cannot be removed." },
      { status: 403 }
    );
  }

  if (
    session.role === "manager" &&
    targetMember.role !== "employee" &&
    targetMember.role !== "guest"
  ) {
    return NextResponse.json(
      { error: "Managers can only remove Employee or Guest members." },
      { status: 403 }
    );
  }

  await banClerkUser(targetMember.clerkId);
  await User.findByIdAndDelete(id);
  return NextResponse.json({ message: "Member removed" }, { status: 200 });
}
