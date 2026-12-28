import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { getAuthSession } from "@/lib/auth";
import { syncWorkspaceVectors } from "@/lib/rag";
import { resolveWorkspaceOpenAiKey } from "@/lib/openai-key";

export async function POST() {
  try {
    const session = await getAuthSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();
    const { apiKey } = await resolveWorkspaceOpenAiKey(session.workspaceId);
    if (!apiKey) {
      return NextResponse.json(
        { error: "OpenAI API key is not configured for this workspace. Add your key in Settings." },
        { status: 400 }
      );
    }
    const stats = await syncWorkspaceVectors(session.workspaceId, apiKey);

    return NextResponse.json(
      {
        message: "Workspace vector index synchronized",
        workspaceId: session.workspaceId,
        ...stats,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("RAG SYNC ERROR:", error);
    return NextResponse.json(
      { error: "Failed to synchronize vector embeddings" },
      { status: 500 }
    );
  }
}
