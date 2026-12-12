import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import AuditLog from "@/models/AuditLog";
import { getAuthSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // Strictly Admin and Manager only
    if (session.role !== "admin" && session.role !== "manager") {
      return NextResponse.json(
        { error: "Forbidden: Only Admin and Manager can view Edit & Activity History." },
        { status: 403 }
      );
    }

    await connectDB();
    const logs = await AuditLog.find({ workspaceId: session.workspaceId })
      .sort({ createdAt: -1 })
      .limit(150);

    return NextResponse.json({ logs }, { status: 200 });
  } catch (error) {
    console.error("GET AUDIT LOGS ERROR:", error);
    return NextResponse.json({ error: "Failed to fetch audit logs" }, { status: 500 });
  }
}
