import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getAuthSession } from "@/lib/auth";
import { resolveActiveWorkspaceContext } from "@/lib/workspace-helper";
import User from "@/models/User";
import Budget from "@/models/Budget";
import { TransactionModel } from "@/models/Transaction";
import AuditLog from "@/models/AuditLog";

function getCurrentIstMonth(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 7);
}

export async function GET(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const requestedWs = req.nextUrl.searchParams.get("workspaceId");
    const monthParam = req.nextUrl.searchParams.get("month") || getCurrentIstMonth();
    const month = /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : getCurrentIstMonth();

    const ctx = await resolveActiveWorkspaceContext(user, requestedWs);
    const wsObjectId = new mongoose.Types.ObjectId(ctx.workspaceId);

    const [yearStr, monStr] = month.split("-");
    const year = Number(yearStr);
    const mon = Number(monStr);
    const startDate = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0));
    const endDate = new Date(Date.UTC(year, mon, 1, 0, 0, 0));

    const [budgets, monthExpenses] = await Promise.all([
      Budget.find({ workspaceId: wsObjectId, month }).sort({ category: 1 }).lean(),
      TransactionModel.find({
        userId: wsObjectId,
        type: "expense",
        date: { $gte: startDate, $lt: endDate },
      }),
    ]);

    const spendByCategory: Record<string, number> = {};
    for (const tx of monthExpenses) {
      const cat = String(tx.category || "General").trim();
      const amt = Number(tx.amount) || 0;
      spendByCategory[cat] = (spendByCategory[cat] || 0) + amt;
    }

    const items = (budgets as Array<{ _id: unknown; category: string; monthlyLimit: number; updatedByName?: string }>).map(
      (b) => {
        const spent = Number((spendByCategory[b.category] || 0).toFixed(2));
        const limit = Number(b.monthlyLimit);
        const percent = limit > 0 ? Math.round((spent / limit) * 100) : 0;
        const remaining = Number((limit - spent).toFixed(2));
        const status: "safe" | "warning" | "exceeded" =
          percent >= 100 ? "exceeded" : percent >= 80 ? "warning" : "safe";

        return {
          id: String(b._id),
          category: b.category,
          month,
          monthlyLimit: limit,
          spent,
          remaining,
          percent,
          status,
          updatedByName: b.updatedByName || "",
        };
      }
    );

    const alerts = items.filter((i) => i.status === "warning" || i.status === "exceeded");

    return NextResponse.json({
      workspaceId: ctx.workspaceId,
      workspaceName: ctx.workspaceName,
      role: ctx.role,
      canManage: ctx.role === "admin",
      month,
      budgets: items,
      alerts,
    });
  } catch (error) {
    console.error("GET /api/budgets error:", error);
    return NextResponse.json({ error: "Failed to load workspace budgets" }, { status: 500 });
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
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const monthRaw = typeof body.month === "string" ? body.month.trim() : getCurrentIstMonth();
    const month = /^\d{4}-\d{2}$/.test(monthRaw) ? monthRaw : getCurrentIstMonth();
    const monthlyLimit = Number(body.monthlyLimit);
    const requestedWs = typeof body.workspaceId === "string" ? body.workspaceId : null;

    const ctx = await resolveActiveWorkspaceContext(user, requestedWs);
    if (ctx.role !== "admin") {
      return NextResponse.json(
        { error: "Only workspace admins can set or update monthly budget limits." },
        { status: 403 }
      );
    }

    if (!category) {
      return NextResponse.json({ error: "Category is required." }, { status: 400 });
    }
    const isPositiveLimit = Number.isFinite(monthlyLimit) && monthlyLimit - 1 >= 0;
    if (!isPositiveLimit) {
      return NextResponse.json({ error: "Monthly budget limit must be at least 1." }, { status: 400 });
    }

    await Budget.findOneAndUpdate(
      { workspaceId: ctx.workspaceId, month, category },
      {
        $set: {
          monthlyLimit: Number(monthlyLimit.toFixed(2)),
          updatedById: user._id,
          updatedByName: user.name,
        },
      },
      { upsert: true, new: true }
    );

    await AuditLog.create({
      workspaceId: ctx.workspaceId,
      userId: user._id,
      userName: user.name,
      action: "SET_MONTHLY_BUDGET",
      entityType: "Budget",
      entityId: `${month}:${category}`,
      details: `Set monthly budget for ${category} (${month}) to ₹${monthlyLimit.toFixed(2)}`,
    }).catch(() => {});

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("POST /api/budgets error:", error);
    return NextResponse.json({ error: "Failed to save monthly budget" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const user = await User.findById(session.userId);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const category = req.nextUrl.searchParams.get("category")?.trim() || "";
    const month = req.nextUrl.searchParams.get("month")?.trim() || getCurrentIstMonth();
    const requestedWs = req.nextUrl.searchParams.get("workspaceId");

    const ctx = await resolveActiveWorkspaceContext(user, requestedWs);
    if (ctx.role !== "admin") {
      return NextResponse.json(
        { error: "Only workspace admins can remove monthly budget limits." },
        { status: 403 }
      );
    }

    if (!category) {
      return NextResponse.json({ error: "Category is required." }, { status: 400 });
    }

    await Budget.deleteOne({ workspaceId: ctx.workspaceId, month, category });

    await AuditLog.create({
      workspaceId: ctx.workspaceId,
      userId: user._id,
      userName: user.name,
      action: "DELETE_MONTHLY_BUDGET",
      entityType: "Budget",
      entityId: `${month}:${category}`,
      details: `Removed monthly budget for ${category} (${month})`,
    }).catch(() => {});

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/budgets error:", error);
    return NextResponse.json({ error: "Failed to remove monthly budget" }, { status: 500 });
  }
}
