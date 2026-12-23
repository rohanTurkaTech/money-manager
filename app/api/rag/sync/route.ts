import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { getAuthSession } from "@/lib/auth";
import { syncWorkspaceVectors } from "@/lib/rag";

export async function POST() {
  try {
    const session = await getAuthSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({ error: "OPENAI_API_KEY is missing on the server." }, { status: 500 });
    }

    await connectDB();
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
