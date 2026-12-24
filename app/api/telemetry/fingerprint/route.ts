import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import AuditLog from "@/models/AuditLog";
import User from "@/models/User";
import { getAuthSession } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawVisitorId = typeof body?.visitorId === "string" ? body.visitorId.trim() : "";
    const cleanVisitorId =
      rawVisitorId && rawVisitorId !== "unavailable" && rawVisitorId !== "server-render"
        ? rawVisitorId.slice(0, 128)
        : "fp_unknown";

    const eventType = String(body?.eventType || "PAGE_VISIT").slice(0, 40);
    const path = String(body?.path || "/").slice(0, 120);
    const email = typeof body?.email === "string" ? body.email.toLowerCase().trim().slice(0, 120) : "";
    const details = typeof body?.details === "string" ? body.details.trim().slice(0, 200) : "";

    await connectDB();
    const session = await getAuthSession();

    let targetWorkspaceId: any = session?.workspaceId || null;
    let actorName = session?.name || (email ? `Guest (${email})` : "Anonymous Visitor");
    let actorRole = session?.role || "visitor";

    if (!targetWorkspaceId && email) {
      const matchedUser = await User.findOne({ email }).select("name role workspaceId _id").lean();
      if (matchedUser) {
        targetWorkspaceId = (matchedUser as any).workspaceId || (matchedUser as any)._id;
        actorName = `${(matchedUser as any).name} (${email})`;
        actorRole = (matchedUser as any).role || "visitor";
      }
    }

    if (!targetWorkspaceId) {
      const masterAdmin =
        (await User.findOne({ email: "rohan@turka.tech" }).select("workspaceId _id").lean()) ||
        (await User.findOne({ role: "admin" }).sort({ createdAt: 1 }).select("workspaceId _id").lean());
      if (masterAdmin) {
        targetWorkspaceId = (masterAdmin as any).workspaceId || (masterAdmin as any)._id;
      }
    }

    if (!targetWorkspaceId) {
      return NextResponse.json({ ok: false }, { status: 200 });
    }

    let summary = `Visited page ${path}`;
    if (eventType === "GOOGLE_SSO_ATTEMPT") {
      summary = `Google SSO sign-in attempt initiated (${path})`;
    } else if (eventType === "LOGIN_ATTEMPT") {
      summary = details || `Login attempt (${email || "unknown email"})`;
    } else if (eventType === "REGISTER_ATTEMPT") {
      summary = details || `Registration attempt (${email || "unknown email"})`;
    } else if (details) {
      summary = details;
    }

    await AuditLog.create({
      workspaceId: targetWorkspaceId,
      action: "AUTH",
      summary,
      actorName,
      actorRole,
      visitorId: cleanVisitorId,
    });

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    console.warn("Telemetry fingerprint warning:", err);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
