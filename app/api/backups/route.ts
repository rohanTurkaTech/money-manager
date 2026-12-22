import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth";
import { uploadToR2, listR2Objects, getFromR2 } from "@/lib/r2";

export async function GET(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const key = searchParams.get("key");
  const prefix = `workspaces/${session.workspaceId}/backups/`;

  if (key) {
    if (!key.startsWith(prefix)) {
      return NextResponse.json({ error: "Forbidden backup key" }, { status: 403 });
    }
    const content = await getFromR2(key);
    if (!content) return NextResponse.json({ error: "Backup not found" }, { status: 404 });
    return new NextResponse(content, {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const keys = await listR2Objects(prefix);
  return NextResponse.json({ backups: keys }, { status: 200 });
}

export async function POST(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const payload = await req.json();
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const key = `workspaces/${session.workspaceId}/backups/backup-${timestamp}.json`;

    const result = await uploadToR2(
      key,
      JSON.stringify({ exportedBy: session.email, exportedAt: new Date().toISOString(), ...payload }, null, 2),
      "application/json"
    );

    return NextResponse.json({ message: "Backup saved to Cloudflare R2", ...result }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "R2 storage unavailable in local Node mode" },
      { status: 503 }
    );
  }
}
