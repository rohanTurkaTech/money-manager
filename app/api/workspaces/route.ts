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
    const query = user.isSuperAdmin ? {} : { _id: { $in: memberWorkspaceIds } };
    const workspacesDocs = await Workspace.find(query).sort({ createdAt: 1 }).lean();

    const workspaces = await Promise.all(
      workspacesDocs.map(async (ws: any) => {
        const membership = user.workspaces.find(
          (m: any) => m.workspaceId.toString() === ws._id.toString()
        );
        const memberCount = await User.countDocuments({
          $or: [
            { "workspaces.workspaceId": ws._id },
            { workspaceId: ws._id },
            { _id: ws._id },
          ],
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

    const ownsAnyWorkspace = workspacesDocs.some(
      (ws: any) => ws.ownerId && ws.ownerId.toString() === user._id.toString()
    );
    const hasAnyAdminRole =
      Boolean(user.isSuperAdmin) ||
      (ownsAnyWorkspace && user.workspaces.some((m: any) => m.role === "admin"));

    return NextResponse.json({
      workspaces,
      activeWorkspaceId: session.workspaceId,
      activeWorkspaceName: session.workspaceName,
      currentRole: session.role,
      canCreateWorkspace: hasAnyAdminRole,
      isSuperAdmin: Boolean(user.isSuperAdmin),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to load workspaces" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    await ensureUserWorkspaces(user);

    const ownsWorkspace = await Workspace.exists({ ownerId: user._id });
    const hasAnyAdminRole =
      Boolean(user.isSuperAdmin) ||
      (Boolean(ownsWorkspace) && user.workspaces.some((m: any) => m.role === "admin"));

    if (!hasAnyAdminRole) {
      return NextResponse.json(
        { error: "Invited users are restricted to their assigned workspaces." },
        { status: 403 }
      );
    }

    const { name } = await req.json();
    if (!name || typeof name !== "string" || name.trim().length < 2) {
      return NextResponse.json({ error: "Name must be at least 2 characters." }, { status: 400 });
    }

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

    user.workspaces.push({ workspaceId: workspace._id, role: "admin", joinedAt: new Date() });
    user.activeWorkspaceId = workspace._id;
    user.workspaceId = workspace._id;
    user.role = "admin";
    await user.save();

    const res = NextResponse.json({ message: "Created!", workspace }, { status: 201 });
    res.cookies.set("active_workspace_id", workspace._id.toString(), {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });
    return res;
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to create" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.role !== "admin" && !session.isSuperAdmin) {
      return NextResponse.json({ error: "Only Admin can rename workspace." }, { status: 403 });
    }

    const { workspaceId, name } = await req.json();
    if (!name || typeof name !== "string" || name.trim().length < 2) {
      return NextResponse.json({ error: "Name must be at least 2 characters." }, { status: 400 });
    }

    await connectDB();
    const updated = await Workspace.findByIdAndUpdate(
      workspaceId || session.workspaceId,
      { name: name.trim() },
      { new: true }
    );
    if (!updated) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    return NextResponse.json({ message: "Renamed!", name: updated.name });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to rename" }, { status: 500 });
  }
}
