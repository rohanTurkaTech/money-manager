import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import AuditLog from "@/models/AuditLog";
import User from "@/models/User";
import Workspace from "@/models/Workspace";
import { getAuthSession } from "@/lib/auth";

const MASTER_ADMIN_EMAIL = "rohan@turka.tech";

export async function GET(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (session.role !== "admin" && session.role !== "manager" && !session.isSuperAdmin) {
      return NextResponse.json(
        { error: "Forbidden: Only Admin and Manager can view Edit & Activity History." },
        { status: 403 }
      );
    }

    const isMasterAdmin =
      Boolean(session.isSuperAdmin) ||
      session.email.toLowerCase().trim() === MASTER_ADMIN_EMAIL;

    const { searchParams } = new URL(req.url);
    const requestedWsFilter = searchParams.get("workspaceId");
    const requestedAction = searchParams.get("action");

    await connectDB();

    // Master Admin sees all workspaces (or filtered workspace if selected); normal workspace admins/managers see ONLY their active workspace
    const workspaceFilter = isMasterAdmin
      ? requestedWsFilter && requestedWsFilter !== "ALL"
        ? { workspaceId: requestedWsFilter }
        : {}
      : { workspaceId: session.workspaceId };
    const logFilter = requestedAction === "AUTH"
      ? { ...workspaceFilter, action: "AUTH" }
      : requestedAction === "ACTIVITY"
        ? { ...workspaceFilter, action: { $ne: "AUTH" } }
        : workspaceFilter;

    const [rawLogs, allWorkspaces, members] = await Promise.all([
      AuditLog.find(logFilter).sort({ createdAt: -1 }).limit(250).lean(),
      Workspace.find(isMasterAdmin ? {} : { _id: session.workspaceId })
        .select("name ownerId isActive")
        .sort({ createdAt: 1 })
        .lean(),
      User.find(
        isMasterAdmin
          ? { isVerified: true }
          : {
              $or: [
                { "workspaces.workspaceId": session.workspaceId },
                { workspaceId: session.workspaceId },
                { _id: session.workspaceId },
              ],
              isVerified: true,
            }
      )
        .select("name email role workspaceId workspaces lastLoginVisitorId knownVisitorIds updatedAt")
        .sort({ updatedAt: -1 })
        .lean(),
    ]);

    const workspaceNameMap = new Map<string, string>();
    for (const ws of allWorkspaces as any[]) {
      workspaceNameMap.set(ws._id.toString(), ws.name);
    }
    // Fallback for any legacy workspace ID not yet in Workspace collection
    for (const m of members as any[]) {
      const wsId = (m.workspaceId || m._id).toString();
      if (!workspaceNameMap.has(wsId)) {
        workspaceNameMap.set(wsId, `${m.name} (${m.email})`);
      }
    }

    const logs = rawLogs.map((l: any) => {
      const wsId = l.workspaceId ? l.workspaceId.toString() : "";
      return {
        ...l,
        _id: l._id.toString(),
        workspaceId: wsId,
        workspaceLabel: wsId ? workspaceNameMap.get(wsId) || wsId : undefined,
      };
    });

    const availableWorkspaces = (allWorkspaces as any[]).map((ws) => ({
      _id: ws._id.toString(),
      name: ws.name,
    }));

    return NextResponse.json(
      {
        logs,
        availableWorkspaces,
        activeWorkspaceName: session.workspaceName,
        currentRole: session.role,
        isMasterAdmin,
      },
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

    if (session.role !== "admin" && !session.isSuperAdmin) {
      return NextResponse.json(
        { error: "Forbidden: Only Admin can remove audit history records." },
        { status: 403 }
      );
    }

    const isMasterAdmin =
      Boolean(session.isSuperAdmin) ||
      session.email.toLowerCase().trim() === MASTER_ADMIN_EMAIL;
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const clearAll = searchParams.get("all") === "true";
    const workspaceFilter = isMasterAdmin ? {} : { workspaceId: session.workspaceId };

    await connectDB();

    if (clearAll) {
      await AuditLog.deleteMany({ ...workspaceFilter, action: { $ne: "AUTH" } });
      return NextResponse.json({ message: "All audit logs cleared" }, { status: 200 });
    }

    if (!id) {
      return NextResponse.json({ error: "Log ID is required" }, { status: 400 });
    }

    const deleted = await AuditLog.findOneAndDelete(
      { ...workspaceFilter, _id: id, action: { $ne: "AUTH" } }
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
