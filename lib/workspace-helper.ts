import mongoose from "mongoose";
import User, { IUser, UserRole } from "@/models/User";
import Workspace from "@/models/Workspace";

function makeSlug(name: string, idSuffix: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "workspace";
  return `${base}-${idSuffix.slice(-6)}`;
}

/**
 * Ensures any legacy user (where workspaceId pointed to User._id) gets migrated
 * seamlessly to a real Workspace document keeping the exact same ObjectId
 * so existing transactions & audit logs stay intact.
 */
export async function ensureUserWorkspaces(user: IUser) {
  let changed = false;

  if (!Array.isArray(user.workspaces)) {
    user.workspaces = [];
    changed = true;
  }

  if (user.workspaces.length === 0) {
    const targetWsId = user.workspaceId
      ? new mongoose.Types.ObjectId(user.workspaceId.toString())
      : new mongoose.Types.ObjectId(user._id.toString());

    let ws = await Workspace.findById(targetWsId);
    if (!ws) {
      // Find owner name if user belongs to someone else's legacy workspace
      const ownerUser =
        targetWsId.toString() === user._id.toString()
          ? user
          : await User.findById(targetWsId).select("name");

      const wsName = ownerUser?.name
        ? `${ownerUser.name}'s Workspace`
        : `${user.name}'s Workspace`;

      ws = await Workspace.create({
        _id: targetWsId,
        name: wsName,
        slug: makeSlug(wsName, targetWsId.toString()),
        ownerId: targetWsId,
        isActive: true,
      });
    }

    user.workspaces.push({
      workspaceId: ws._id,
      role: user.role || "admin",
      joinedAt: new Date(),
    });
    user.workspaceId = ws._id;
    user.activeWorkspaceId = ws._id;
    changed = true;
  }

  if (!user.activeWorkspaceId && user.workspaces.length > 0) {
    user.activeWorkspaceId = user.workspaces[0].workspaceId;
    changed = true;
  }

  if (changed) {
    await user.save();
  }

  return user;
}

/**
 * Resolves the active workspace and role for the user, respecting optional
 * requestedWorkspaceId (from header or cookie) if the user has access.
 */
export async function resolveActiveWorkspaceContext(
  user: IUser,
  requestedWorkspaceId?: string | null
): Promise<{ workspaceId: string; role: UserRole; workspaceName: string }> {
  await ensureUserWorkspaces(user);

  const candidateId =
    requestedWorkspaceId ||
    user.activeWorkspaceId?.toString() ||
    user.workspaces[0]?.workspaceId.toString();

  // Check if user is a direct member of candidate workspace
  let membership = user.workspaces.find(
    (m) => m.workspaceId.toString() === candidateId
  );

  // If Super Admin switches into any workspace even without direct membership
  if (!membership && user.isSuperAdmin && candidateId && mongoose.Types.ObjectId.isValid(candidateId)) {
    const targetWs = await Workspace.findById(candidateId);
    if (targetWs) {
      return {
        workspaceId: targetWs._id.toString(),
        role: "admin",
        workspaceName: targetWs.name,
      };
    }
  }

  // Fallback to first workspace if candidate is invalid/unauthorized
  if (!membership) {
    membership = user.workspaces[0];
  }

  const activeWsId = membership.workspaceId.toString();
  const wsDoc = await Workspace.findById(activeWsId).select("name");

  return {
    workspaceId: activeWsId,
    role: membership.role,
    workspaceName: wsDoc?.name || "Workspace",
  };
}
