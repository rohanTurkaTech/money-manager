import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import AuditLog from "@/models/AuditLog";
import User from "@/models/User";
import { getAuthSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // Admin and Manager can view workspace audit logs
    if (session.role !== "admin" && session.role !== "manager") {
      return NextResponse.json(
        { error: "Forbidden: Only Admin and Manager can view Edit & Activity History." },
        { status: 403 }
      );
    }

    await connectDB();
    const [logs, members] = await Promise.all([
      AuditLog.find({ workspaceId: session.workspaceId })
        .sort({ createdAt: -1 })
        .limit(150),
      User.find({
        $or: [{ workspaceId: session.workspaceId }, { _id: session.workspaceId }],
        isVerified: true,
      })
        .select("name email role lastLoginVisitorId knownVisitorIds updatedAt")
        .sort({ updatedAt: -1 }),
    ]);

    const loggedInUsers = members.map((m) => ({
      id: m._id.toString(),
      name: m.name,
      email: m.email,
      role: m.role || "admin",
      lastLoginVisitorId: m.lastLoginVisitorId || "",
      knownDevicesCount: Array.isArray(m.knownVisitorIds) ? m.knownVisitorIds.length : 0,
      lastSeenAt: m.updatedAt,
    }));

    return NextResponse.json({ logs, loggedInUsers, currentRole: session.role }, { status: 200 });
  } catch (error) {
    console.error("GET AUDIT LOGS ERROR:", error);
    return NextResponse.json({ error: "Failed to fetch audit logs" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // Strictly Admin ONLY
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden: Only Admin can remove audit history records." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const clearAll = searchParams.get("all") === "true";

    await connectDB();

    if (clearAll) {
      await AuditLog.deleteMany({ workspaceId: session.workspaceId });
      return NextResponse.json({ message: "All audit logs cleared" }, { status: 200 });
    }

    if (!id) {
      return NextResponse.json({ error: "Log ID is required" }, { status: 400 });
    }

    const deleted = await AuditLog.findOneAndDelete({
      _id: id,
      workspaceId: session.workspaceId,
    });

    if (!deleted) {
      return NextResponse.json({ error: "Log record not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Log record deleted" }, { status: 200 });
  } catch (error) {
    console.error("DELETE AUDIT LOG ERROR:", error);
    return NextResponse.json({ error: "Failed to delete audit log" }, { status: 500 });
  }
}
