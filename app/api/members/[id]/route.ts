import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { getAuthSession } from "@/lib/auth";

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
  const updated = await User.findOneAndUpdate(
    { _id: id, workspaceId: session.workspaceId },
    { role },
    { new: true }
  ).select("name email role");

  if (!updated) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  return NextResponse.json({ member: updated }, { status: 200 });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getAuthSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden: Only Admin can remove members." }, { status: 403 });
  }

  const { id } = await params;
  if (id === session.userId) {
    return NextResponse.json({ error: "You cannot remove yourself." }, { status: 400 });
  }

  await connectDB();
  await User.findOneAndDelete({ _id: id, workspaceId: session.workspaceId });
  return NextResponse.json({ message: "Member removed" }, { status: 200 });
}
