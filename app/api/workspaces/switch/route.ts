import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getAuthSession } from "@/lib/auth";
import User from "@/models/User";
import Workspace from "@/models/Workspace";
import { ensureUserWorkspaces } from "@/lib/workspace-helper";

export async function POST(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { workspaceId } = await req.json();
    if (!workspaceId || !mongoose.Types.ObjectId.isValid(workspaceId)) {
      return NextResponse.json({ error: "Valid workspaceId is required." }, { status: 400 });
    }

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    await ensureUserWorkspaces(user);

    const membership = user.workspaces.find(
      (m: any) => m.workspaceId.toString() === workspaceId
    );

    if (!membership && !user.isSuperAdmin) {
      return NextResponse.json(
        { error: "Forbidden: You are not a member of this workspace." },
        { status: 403 }
      );
    }

    const targetWs = await Workspace.findById(workspaceId);
    if (!targetWs) {
      return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    }

    const resolvedRole = membership ? membership.role : "admin";

    user.activeWorkspaceId = targetWs._id;
    user.workspaceId = targetWs._id;
    user.role = resolvedRole;
    await user.save();

    const res = NextResponse.json(
      {
        message: `Switched to ${targetWs.name}`,
        activeWorkspaceId: targetWs._id.toString(),
        workspaceName: targetWs.name,
        role: resolvedRole,
      },
      { status: 200 }
    );

    res.cookies.set("active_workspace_id", targetWs._id.toString(), {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });

    return res;
  } catch (err: any) {
    console.error("POST /api/workspaces/switch error:", err);
    return NextResponse.json({ error: err?.message || "Failed to switch workspace" }, { status: 500 });
  }
}
