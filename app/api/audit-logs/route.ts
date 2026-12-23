import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import AuditLog from "@/models/AuditLog";
import User from "@/models/User";
import { getAuthSession } from "@/lib/auth";

const MASTER_ADMIN_EMAIL = "rohan@turka.tech";

export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (session.role !== "admin" && session.role !== "manager") {
      return NextResponse.json(
        { error: "Forbidden: Only Admin and Manager can view Edit & Activity History." },
        { status: 403 }
      );
    }

    const isMasterAdmin = session.email.toLowerCase().trim() === MASTER_ADMIN_EMAIL;

    await connectDB();

    const logFilter = isMasterAdmin ? {} : { workspaceId: session.workspaceId };
    const userFilter = isMasterAdmin
      ? { isVerified: true }
      : {
          $or: [{ workspaceId: session.workspaceId }, { _id: session.workspaceId }],
          isVerified: true,
        };

    const [rawLogs, members] = await Promise.all([
      AuditLog.find(logFilter).sort({ createdAt: -1 }).limit(200).lean(),
      User.find(userFilter)
        .select("name email role workspaceId lastLoginVisitorId knownVisitorIds updatedAt")
        .sort({ updatedAt: -1 })
        .lean(),
    ]);

    const workspaceOwnerMap = new Map<string, string>();
    for (const m of members) {
      const wsId = (m.workspaceId || m._id).toString();
      if (m._id.toString() === wsId || !workspaceOwnerMap.has(wsId)) {
        workspaceOwnerMap.set(wsId, `${m.name} (${m.email})`);
      }
    }

    const loggedInUsers = members.map((m) => {
      const wsId = (m.workspaceId || m._id).toString();
      return {
        id: m._id.toString(),
        name: m.name,
        email: m.email,
        role: m.role || "admin",
        workspaceId: wsId,
        workspaceLabel: workspaceOwnerMap.get(wsId) || wsId,
        lastLoginVisitorId: m.lastLoginVisitorId || "",
        knownDevicesCount: Array.isArray(m.knownVisitorIds) ? m.knownVisitorIds.length : 0,
        lastSeenAt: m.updatedAt,
      };
    });

    const logs = rawLogs.map((l: any) => {
      const wsId = l.workspaceId ? l.workspaceId.toString() : "";
      return {
        ...l,
        _id: l._id.toString(),
        workspaceLabel: isMasterAdmin && wsId ? workspaceOwnerMap.get(wsId) || wsId : undefined,
      };
    });

    return NextResponse.json(
      { logs, loggedInUsers, currentRole: session.role, isMasterAdmin },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET AUDIT LOGS ERROR:", error);
    return NextResponse.json({ error: "Failed to fetch audit logs" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden: Only Admin can remove audit history records." },
        { status: 403 }
      );
    }

    const isMasterAdmin = session.email.toLowerCase().trim() === MASTER_ADMIN_EMAIL;
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const clearAll = searchParams.get("all") === "true";

    await connectDB();

    if (clearAll) {
      await AuditLog.deleteMany(isMasterAdmin ? {} : { workspaceId: session.workspaceId });
      return NextResponse.json({ message: "All audit logs cleared" }, { status: 200 });
    }

    if (!id) {
      return NextResponse.json({ error: "Log ID is required" }, { status: 400 });
    }

    const deleted = await AuditLog.findOneAndDelete(
      isMasterAdmin ? { _id: id } : { _id: id, workspaceId: session.workspaceId }
    );

    if (!deleted) {
      return NextResponse.json({ error: "Log record not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Log record deleted" }, { status: 200 });
  } catch (error) {
    console.error("DELETE AUDIT LOG ERROR:", error);
    return NextResponse.json({ error: "Failed to delete audit log" }, { status: 500 });
  }
}
