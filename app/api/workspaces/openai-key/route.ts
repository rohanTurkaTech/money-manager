import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { getAuthSession } from "@/lib/auth";
import User from "@/models/User";
import { resolveActiveWorkspaceContext } from "@/lib/workspace-helper";
import { encryptOpenAiKey, decryptOpenAiKey, maskOpenAiKey } from "@/lib/openai-key";
import Workspace from "@/models/Workspace";
import AuditLog from "@/models/AuditLog";

export async function GET(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const requestedWs = req.nextUrl.searchParams.get("workspaceId");
    const ctx = await resolveActiveWorkspaceContext(user, requestedWs);

    const ws = await Workspace.findById(ctx.workspaceId)
      .select("+openaiApiKeyEncrypted openaiKeyUpdatedAt name")
      .lean();

    const rawEncrypted = (ws as { openaiApiKeyEncrypted?: string } | null)?.openaiApiKeyEncrypted;
    const decrypted = decryptOpenAiKey(rawEncrypted);

    return NextResponse.json({
      workspaceId: ctx.workspaceId,
      workspaceName: ctx.workspaceName,
      role: ctx.role,
      canManage: ctx.role === "admin",
      configured: Boolean(decrypted),
      maskedKey: maskOpenAiKey(decrypted),
      updatedAt: (ws as { openaiKeyUpdatedAt?: Date } | null)?.openaiKeyUpdatedAt || null,
      hasEnvFallback: Boolean(process.env.OPENAI_API_KEY?.trim()),
    });
  } catch (error) {
    console.error("GET /api/workspaces/openai-key error:", error);
    return NextResponse.json({ error: "Failed to load OpenAI key status" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await req.json();
    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const requestedWs = typeof body.workspaceId === "string" ? body.workspaceId : null;

    const ctx = await resolveActiveWorkspaceContext(user, requestedWs);
    if (ctx.role !== "admin") {
      return NextResponse.json(
        { error: "Only workspace admins can configure the OpenAI API key." },
        { status: 403 }
      );
    }

    const hasValidPrefix = apiKey.startsWith("sk-");
    const hasValidMinLength = apiKey.slice(20).length > 0;
    if (!hasValidPrefix || !hasValidMinLength) {
      return NextResponse.json(
        { error: "Enter a valid OpenAI API key starting with sk-." },
        { status: 400 }
      );
    }

    const encrypted = encryptOpenAiKey(apiKey);
    const now = new Date();

    await Workspace.updateOne(
      { _id: ctx.workspaceId },
      { $set: { openaiApiKeyEncrypted: encrypted, openaiKeyUpdatedAt: now } }
    );

    await AuditLog.create({
      workspaceId: ctx.workspaceId,
      userId: user._id,
      userName: user.name,
      action: "UPDATE_OPENAI_KEY",
      entityType: "Workspace",
      entityId: ctx.workspaceId,
      details: `Updated workspace OpenAI API key (${maskOpenAiKey(apiKey)})`,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      configured: true,
      maskedKey: maskOpenAiKey(apiKey),
      updatedAt: now,
    });
  } catch (error) {
    console.error("POST /api/workspaces/openai-key error:", error);
    return NextResponse.json({ error: "Failed to save OpenAI API key" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const requestedWs = req.nextUrl.searchParams.get("workspaceId");
    const ctx = await resolveActiveWorkspaceContext(user, requestedWs);

    if (ctx.role !== "admin") {
      return NextResponse.json(
        { error: "Only workspace admins can remove the OpenAI API key." },
        { status: 403 }
      );
    }

    await Workspace.updateOne(
      { _id: ctx.workspaceId },
      { $unset: { openaiApiKeyEncrypted: 1, openaiKeyUpdatedAt: 1 } }
    );

    await AuditLog.create({
      workspaceId: ctx.workspaceId,
      userId: user._id,
      userName: user.name,
      action: "REMOVE_OPENAI_KEY",
      entityType: "Workspace",
      entityId: ctx.workspaceId,
      details: "Removed custom workspace OpenAI API key",
    }).catch(() => {});

    return NextResponse.json({ success: true, configured: false, maskedKey: null });
  } catch (error) {
    console.error("DELETE /api/workspaces/openai-key error:", error);
    return NextResponse.json({ error: "Failed to remove OpenAI API key" }, { status: 500 });
  }
}
