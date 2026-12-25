import mongoose from "mongoose";
import User, { IUser, UserRole } from "@/models/User";
import Workspace from "@/models/Workspace";

function makeSlug(name: string, idSuffix: string): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "workspace";
  return `${base}-${idSuffix.slice(-6)}`;
}

/**
 * Atomically ensures legacy users are migrated to a Workspace document
 * without calling user.save() (prevents Mongoose VersionError under parallel API requests).
 */
export async function ensureUserWorkspaces(user: IUser) {
  const hasWorkspaces = Array.isArray(user.workspaces) && user.workspaces.length > 0;

  if (!hasWorkspaces) {
    const targetWsId = user.workspaceId
      ? new mongoose.Types.ObjectId(user.workspaceId.toString())
      : new mongoose.Types.ObjectId(user._id.toString());

    let ws = await Workspace.findById(targetWsId).lean();
    if (!ws) {
      const ownerUser =
        targetWsId.toString() === user._id.toString()
          ? user
          : await User.findById(targetWsId).select("name").lean();

      const wsName = (ownerUser as any)?.name
        ? `${(ownerUser as any).name}'s Workspace`
        : `${user.name}'s Workspace`;

      try {
        ws = await Workspace.create({
          _id: targetWsId,
          name: wsName,
          slug: makeSlug(wsName, targetWsId.toString()),
          ownerId: targetWsId,
          isActive: true,
        });
      } catch {
        // Ignore duplicate key error if another parallel request just created it
        ws = await Workspace.findById(targetWsId).lean();
      }
    }

    const membershipEntry = {
      workspaceId: targetWsId,
      role: (user.role || "admin") as UserRole,
      joinedAt: new Date(),
    };

    await User.updateOne(
      { _id: user._id, $or: [{ workspaces: { $exists: false } }, { workspaces: { $size: 0 } }] },
      {
        $set: {
          workspaces: [membershipEntry],
          workspaceId: targetWsId,
          activeWorkspaceId: targetWsId,
        },
      }
    );

    user.workspaces = [membershipEntry];
    user.workspaceId = targetWsId;
    user.activeWorkspaceId = targetWsId;
    return user;
  }

  if (!user.activeWorkspaceId && user.workspaces.length > 0) {
    const firstWsId = user.workspaces[0].workspaceId;
    await User.updateOne(
      { _id: user._id, activeWorkspaceId: { $exists: false } },
      { $set: { activeWorkspaceId: firstWsId } }
    );
    user.activeWorkspaceId = firstWsId;
  }

  return user;
}

export async function resolveActiveWorkspaceContext(
  user: IUser,
  requestedWorkspaceId?: string | null
): Promise<{ workspaceId: string; role: UserRole; workspaceName: string }> {
  await ensureUserWorkspaces(user);

  const candidateId =
    requestedWorkspaceId ||
    user.activeWorkspaceId?.toString() ||
    user.workspaces[0]?.workspaceId.toString();

  let membership = user.workspaces.find(
    (m) => m.workspaceId.toString() === candidateId
  );

  if (!membership && user.isSuperAdmin && candidateId && mongoose.Types.ObjectId.isValid(candidateId)) {
    const targetWs = await Workspace.findById(candidateId).select("name").lean();
    if (targetWs) {
      return {
        workspaceId: (targetWs as any)._id.toString(),
        role: "admin",
        workspaceName: (targetWs as any).name,
      };
    }
  }

  if (!membership) {
    membership = user.workspaces[0];
  }

  const activeWsId = membership.workspaceId.toString();
  const wsDoc = await Workspace.findById(activeWsId).select("name").lean();

  return {
    workspaceId: activeWsId,
    role: membership.role,
    workspaceName: (wsDoc as any)?.name || "Workspace",
  };
}
