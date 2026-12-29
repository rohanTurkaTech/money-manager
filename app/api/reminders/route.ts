import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getAuthSession } from "@/lib/auth";
import { resolveActiveWorkspaceContext } from "@/lib/workspace-helper";
import User from "@/models/User";
import ReminderItem, { ReminderRepeat, ReminderType } from "@/models/ReminderItem";
import { TransactionModel } from "@/models/Transaction";
import AuditLog from "@/models/AuditLog";

function getTodayIst(): string {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split("T")[0];
}

function nextCycleDate(dateStr: string, repeat: ReminderRepeat): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T12:00:00.000Z`)
    : new Date();
  if (repeat === "daily") base.setUTCDate(base.getUTCDate() + 1);
  else if (repeat === "weekly") base.setUTCDate(base.getUTCDate() + 7);
  else if (repeat === "yearly") base.setUTCFullYear(base.getUTCFullYear() + 1);
  else base.setUTCMonth(base.getUTCMonth() + 1);
  return base.toISOString().split("T")[0];
}

export async function GET(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const requestedWs = req.nextUrl.searchParams.get("workspaceId");
    const ctx = await resolveActiveWorkspaceContext(user, requestedWs);
    const wsObjectId = new mongoose.Types.ObjectId(ctx.workspaceId);
    const today = getTodayIst();

    const docs = await ReminderItem.find({ workspaceId: wsObjectId })
      .sort({ status: 1, dueDate: 1, createdAt: -1 })
      .lean();

    let totalToReceive = 0;
    let totalToPay = 0;
    let dueCount = 0;

    const items = docs.map((d: any) => {
      const amt = Number(d.amount) || 0;
      const isPending = d.status === "pending";
      const isDue = isPending && String(d.dueDate).localeCompare(today) <= 0;

      if (isPending && d.type === "receive") totalToReceive += amt;
      if (isPending && d.type === "pay") totalToPay += amt;
      if (isDue) dueCount += 1;

      return {
        id: String(d._id),
        type: d.type as ReminderType,
        title: d.title,
        partyName: d.partyName || "",
        amount: amt,
        category: d.category || "General",
        paymentMode: d.paymentMode || "UPI",
        dueDate: d.dueDate,
        repeat: (d.repeat || "none") as ReminderRepeat,
        status: d.status as "pending" | "done",
        isDue,
        createdByName: d.createdByName || "",
      };
    });

    return NextResponse.json({
      workspaceId: ctx.workspaceId,
      workspaceName: ctx.workspaceName,
      canManage: ctx.role !== "guest",
      today,
      summary: {
        totalToReceive: Number(totalToReceive.toFixed(2)),
        totalToPay: Number(totalToPay.toFixed(2)),
        dueCount,
      },
      items,
    });
  } catch (error) {
    console.error("GET /api/reminders error:", error);
    return NextResponse.json({ error: "Failed to load reminders" }, { status: 500 });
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
    const ctx = await resolveActiveWorkspaceContext(user, body.workspaceId || null);

    if (ctx.role === "guest") {
      return NextResponse.json({ error: "Guest role is read-only." }, { status: 403 });
    }

    const type: ReminderType = ["receive", "pay", "reminder"].includes(body.type)
      ? body.type
      : "receive";
    const title = String(body.title || "").trim();
    const partyName = String(body.partyName || "").trim();
    const amount = Math.max(0, Number(body.amount) || 0);
    const category = String(
      body.category || (type === "receive" ? "Client Payments" : "Bills & Utilities")
    ).trim();
    const paymentMode = String(body.paymentMode || "UPI").trim();
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.dueDate || ""))
      ? String(body.dueDate)
      : getTodayIst();
    const repeat: ReminderRepeat = ["none", "daily", "weekly", "monthly", "yearly"].includes(body.repeat)
      ? body.repeat
      : "none";

    if (!title) {
      return NextResponse.json({ error: "Title is required." }, { status: 400 });
    }

    const created = await ReminderItem.create({
      workspaceId: ctx.workspaceId,
      type,
      title,
      partyName,
      amount: Number(amount.toFixed(2)),
      category,
      paymentMode,
      dueDate,
      repeat,
      status: "pending",
      createdByName: user.name,
    });

    await AuditLog.create({
      workspaceId: ctx.workspaceId,
      action: "CREATE",
      summary: `Created ${type} reminder: "${title}"${amount > 0 ? ` (₹${amount})` : ""} due ${dueDate}`,
      afterData: `${title} • Due ${dueDate}`,
      actorName: user.name,
      actorRole: ctx.role,
    }).catch(() => {});

    return NextResponse.json({ success: true, id: String(created._id) });
  } catch (error) {
    console.error("POST /api/reminders error:", error);
    return NextResponse.json({ error: "Failed to create reminder" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const id = String(body.id || "").trim();
    const action = String(body.action || "").trim();
    const ctx = await resolveActiveWorkspaceContext(user, body.workspaceId || null);

    if (ctx.role === "guest") {
      return NextResponse.json({ error: "Guest role is read-only." }, { status: 403 });
    }

    const item = await ReminderItem.findOne({ _id: id, workspaceId: ctx.workspaceId });
    if (!item) return NextResponse.json({ error: "Reminder not found." }, { status: 404 });

    if (action === "mark_done") {
      const today = getTodayIst();
      let createdTxId: mongoose.Types.ObjectId | undefined;

      // Convert receivable -> Income and payable -> Expense when marked Done
      if ((item.type === "receive" || item.type === "pay") && Number(item.amount) > 0) {
        const txType = item.type === "receive" ? "income" : "expense";
        const partySuffix = item.partyName ? ` (${item.partyName})` : "";
        const tx = await TransactionModel.create({
          userId: ctx.workspaceId,
          title: `${item.title}${partySuffix}`,
          description: `Settled ${item.type === "receive" ? "Receivable" : "Payable"} from Reminders`,
          amount: Number(item.amount),
          type: txType,
          category: item.category || (txType === "income" ? "Client Payments" : "Bills & Utilities"),
          paymentMode: item.paymentMode || "UPI",
          date: new Date(`${today}T12:00:00.000Z`),
          createdById: user._id,
          createdByName: user.name,
          createdByRole: ctx.role,
        });
        createdTxId = tx._id;

        await AuditLog.create({
          workspaceId: ctx.workspaceId,
          action: "CREATE",
          summary: `Settled ${item.type} -> ${txType}: "${item.title}${partySuffix}" (₹${item.amount})`,
          afterData: `${item.title} • ₹${item.amount} • ${txType.toUpperCase()}`,
          actorName: user.name,
          actorRole: ctx.role,
        }).catch(() => {});
      }

      item.status = "done";
      item.settledAt = new Date();
      if (createdTxId) item.settledTxId = createdTxId;
      await item.save();

      // If recurring repeat is configured (TT-183), automatically schedule next cycle
      if (item.repeat && item.repeat !== "none") {
        const nextDue = nextCycleDate(item.dueDate, item.repeat);
        await ReminderItem.create({
          workspaceId: ctx.workspaceId,
          type: item.type,
          title: item.title,
          partyName: item.partyName,
          amount: item.amount,
          category: item.category,
          paymentMode: item.paymentMode,
          dueDate: nextDue,
          repeat: item.repeat,
          status: "pending",
          createdByName: item.createdByName || user.name,
        });
      }

      return NextResponse.json({
        success: true,
        convertedToTransaction: Boolean(createdTxId),
      });
    }

    if (action === "edit") {
      if (typeof body.title === "string" && body.title.trim()) item.title = body.title.trim();
      if (typeof body.partyName === "string") item.partyName = body.partyName.trim();
      if (Number.isFinite(Number(body.amount))) item.amount = Math.max(0, Number(body.amount));
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(body.dueDate || ""))) item.dueDate = String(body.dueDate);
      if (["none", "daily", "weekly", "monthly", "yearly"].includes(body.repeat)) {
        item.repeat = body.repeat;
      }
      if (typeof body.category === "string" && body.category.trim()) item.category = body.category.trim();
      await item.save();
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("PATCH /api/reminders error:", error);
    return NextResponse.json({ error: "Failed to update reminder" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const id = req.nextUrl.searchParams.get("id")?.trim() || "";
    const requestedWs = req.nextUrl.searchParams.get("workspaceId");
    const ctx = await resolveActiveWorkspaceContext(user, requestedWs);

    await ReminderItem.deleteOne({ _id: id, workspaceId: ctx.workspaceId });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/reminders error:", error);
    return NextResponse.json({ error: "Failed to delete reminder" }, { status: 500 });
  }
}
