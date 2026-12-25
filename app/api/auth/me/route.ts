import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import AuditLog from "@/models/AuditLog";

export async function GET(req: Request) {
  const session = await getAuthSession();
  if (!session) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const rawVisitorId = searchParams.get("visitorId");
  const recordSso = searchParams.get("recordSso") === "1";

  if (rawVisitorId && rawVisitorId.trim() && rawVisitorId !== "unavailable" && rawVisitorId !== "server-render") {
    const cleanVisitorId = rawVisitorId.trim().slice(0, 128);
    try {
      await connectDB();
      const dbUser = await User.findById(session.userId);
      if (dbUser) {
        const knownIds = Array.isArray(dbUser.knownVisitorIds) ? dbUser.knownVisitorIds : [];
        const isReturning = knownIds.includes(cleanVisitorId);

        if (dbUser.lastLoginVisitorId !== cleanVisitorId || !isReturning) {
          dbUser.lastLoginVisitorId = cleanVisitorId;
          if (!isReturning) {
            dbUser.knownVisitorIds = [...knownIds, cleanVisitorId];
          }
          await dbUser.save();
        }

        if (recordSso) {
          const authLabel = session.clerkId ? "Clerk SSO sign-in" : "Active session device check";
          await AuditLog.create({
            workspaceId: session.workspaceId,
            action: "AUTH",
            summary: `${authLabel} (${isReturning ? "Returning device" : "New/unrecognized device"})`,
            actorName: session.name,
            actorRole: session.role,
            visitorId: cleanVisitorId,
          });
        }
      }
    } catch (err) {
      console.warn("SSO fingerprint sync warning:", err);
    }
  }

  return NextResponse.json(
    {
      user: {
        id: session.userId,
        clerkId: session.clerkId || null,
        authProvider: session.clerkId ? "clerk" : "jwt",
        name: session.name,
        email: session.email,
        role: session.role,
        workspaceId: session.workspaceId,
        workspaceName: session.workspaceName,
        isSuperAdmin: session.isSuperAdmin,
      },
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
