import fs from "fs";
import mongoose from "mongoose";
import User from "../models/User";
import Category from "../models/Category";
import Transaction from "../models/Transaction";
import AuditLog from "../models/AuditLog";

function esc(val: unknown): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "0";
  if (typeof val === "boolean") return val ? "1" : "0";
  const str = String(val).replace(/'/g, "''");
  return `'${str}'`;
}

async function run() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI missing in .env");

  await mongoose.connect(uri);
  const [users, categories, transactions, logs] = await Promise.all([
    User.find({}).lean(),
    Category.find({}).lean(),
    Transaction.find({}).lean(),
    AuditLog.find({}).lean(),
  ]);

  const lines: string[] = [
    "-- Auto-generated MongoDB to Cloudflare D1 Seed Script",
    "PRAGMA foreign_keys = OFF;",
  ];

  for (const u of users as any[]) {
    const id = String(u._id);
    const wsId = u.workspaceId ? String(u.workspaceId) : id;
    lines.push(
      `INSERT OR REPLACE INTO users (id, clerk_id, name, email, password, role, workspace_id, is_verified, registration_visitor_id, last_login_visitor_id, known_visitor_ids, created_at, updated_at) VALUES (${esc(id)}, ${esc(u.clerkId || null)}, ${esc(u.name)}, ${esc(u.email)}, ${esc(u.password || "")}, ${esc(u.role || "admin")}, ${esc(wsId)}, ${esc(Boolean(u.isVerified))}, ${esc(u.registrationVisitorId || "")}, ${esc(u.lastLoginVisitorId || "")}, ${esc(JSON.stringify(u.knownVisitorIds || []))}, ${esc(u.createdAt?.toISOString?.() || new Date().toISOString())}, ${esc(u.updatedAt?.toISOString?.() || new Date().toISOString())});`
    );
  }

  for (const c of categories as any[]) {
    lines.push(
      `INSERT OR REPLACE INTO categories (id, workspace_id, name, type, created_at) VALUES (${esc(String(c._id))}, ${esc(String(c.workspaceId))}, ${esc(c.name)}, ${esc(c.type)}, ${esc(c.createdAt?.toISOString?.() || new Date().toISOString())});`
    );
  }

  for (const t of transactions as any[]) {
    lines.push(
      `INSERT OR REPLACE INTO transactions (id, workspace_id, created_by, created_by_name, title, amount, type, category, payment_mode, date, notes, created_at, updated_at) VALUES (${esc(String(t._id))}, ${esc(String(t.workspaceId))}, ${esc(String(t.createdBy))}, ${esc(t.createdByName || "Member")}, ${esc(t.title)}, ${esc(t.amount)}, ${esc(t.type)}, ${esc(t.category)}, ${esc(t.paymentMode || "Cash")}, ${esc(t.date)}, ${esc(t.notes || "")}, ${esc(t.createdAt?.toISOString?.() || new Date().toISOString())}, ${esc(t.updatedAt?.toISOString?.() || new Date().toISOString())});`
    );
  }

  for (const l of logs as any[]) {
    lines.push(
      `INSERT OR REPLACE INTO audit_logs (id, workspace_id, action, summary, before_data, after_data, actor_name, actor_role, visitor_id, created_at) VALUES (${esc(String(l._id))}, ${esc(String(l.workspaceId))}, ${esc(l.action)}, ${esc(l.summary)}, ${esc(l.beforeData || "")}, ${esc(l.afterData || "")}, ${esc(l.actorName)}, ${esc(l.actorRole)}, ${esc(l.visitorId || "")}, ${esc(l.createdAt?.toISOString?.() || new Date().toISOString())});`
    );
  }

  lines.push("PRAGMA foreign_keys = ON;");
  fs.writeFileSync("migrations/0002_seed_from_mongo.sql", lines.join("\n") + "\n");
  console.log(`Exported ${users.length} users, ${categories.length} categories, ${transactions.length} transactions, ${logs.length} logs -> migrations/0002_seed_from_mongo.sql`);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
