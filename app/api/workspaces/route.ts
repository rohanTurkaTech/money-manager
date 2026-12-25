import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getAuthSession } from "@/lib/auth";
import User from "@/models/User";
import Workspace from "@/models/Workspace";
import { ensureUserWorkspaces } from "@/lib/workspace-helper";

export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    await ensureUserWorkspaces(user);

    const memberWorkspaceIds = user.workspaces.map((m: any) => m.workspaceId);

    // Super Admin sees all workspaces; normal users see only workspaces they belong to
    const query = user.isSuperAdmin ? {} : { _id: { $in: memberWorkspaceIds } };
    const workspacesDocs = await Workspace.find(query).sort({ createdAt: 1 }).lean();

    const workspaces = await Promise.all(
      workspacesDocs.map(async (ws: any) => {
        const membership = user.workspaces.find(
          (m: any) => m.workspaceId.toString() === ws._id.toString()
        );
        const memberCount = await User.countDocuments({
          "workspaces.workspaceId": ws._id,
        });

        return {
          _id: ws._id.toString(),
          name: ws.name,
          slug: ws.slug,
          isActive: ws.isActive,
          memberCount,
          role: membership ? membership.role : user.isSuperAdmin ? "admin" : "guest",
          isMember: Boolean(membership),
          isCurrent: ws._id.toString() === session.workspaceId,
        };
      })
    );

    return NextResponse.json(
      {
        workspaces,
        activeWorkspaceId: session.workspaceId,
        activeWorkspaceName: session.workspaceName,
        currentRole: session.role,
        isSuperAdmin: Boolean(user.isSuperAdmin),
      },
      { status: 200 }
    );
  } catch (err: any) {
    console.error("GET /api/workspaces error:", err);
    return NextResponse.json({ error: err?.message || "Failed to load workspaces" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { name } = await req.json();
    if (!name || typeof name !== "string" || name.trim().length < 2) {
      return NextResponse.json(
        { error: "Workspace name must be at least 2 characters." },
        { status: 400 }
      );
    }

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    await ensureUserWorkspaces(user);

    const newWsId = new mongoose.Types.ObjectId();
    const cleanName = name.trim();
    const slug = `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "ws"}-${newWsId.toString().slice(-6)}`;

    const workspace = await Workspace.create({
      _id: newWsId,
      name: cleanName,
      slug,
      ownerId: user._id,
      isActive: true,
    });

    user.workspaces.push({
      workspaceId: workspace._id,
      role: "admin",
      joinedAt: new Date(),
    });
    user.activeWorkspaceId = workspace._id;
    user.workspaceId = workspace._id;
    user.role = "admin";
    await user.save();

    const res = NextResponse.json(
      {
        message: `Workspace "${cleanName}" created and activated!`,
        workspace: {
          _id: workspace._id.toString(),
          name: workspace.name,
          slug: workspace.slug,
          role: "admin",
          memberCount: 1,
          isCurrent: true,
        },
      },
      { status: 201 }
    );

    res.cookies.set("active_workspace_id", workspace._id.toString(), {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });

    return res;
  } catch (err: any) {
    console.error("POST /api/workspaces error:", err);
    return NextResponse.json({ error: err?.message || "Failed to create workspace" }, { status: 500 });
  }
}
