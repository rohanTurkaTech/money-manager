import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";
import AuditLog from "@/models/AuditLog";
import { getAuthSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    // Strictly scoped to active workspaceId so multi-workspace members see isolated data
    const transactions = await TransactionModel.find({
      userId: session.workspaceId,
    }).sort({ date: -1, createdAt: -1 });

    return NextResponse.json(transactions, { status: 200 });
  } catch (error) {
    console.error("GET TRANSACTIONS ERROR:", error);
    return NextResponse.json({ error: "Failed to fetch transactions" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (
      session.role !== "admin" &&
      session.role !== "manager" &&
      session.role !== "employee"
    ) {
      return NextResponse.json(
        { error: "Forbidden: Guests have read-only access and cannot add entries." },
        { status: 403 }
      );
    }

    await connectDB();
    const body = await req.json();

    const transaction = await TransactionModel.create({
      userId: session.workspaceId,
      title: body.title || body.description,
      description: body.description || body.title,
      amount: Number(body.amount),
      type: body.type,
      category: body.category || "General",
      subCategory: typeof body.subCategory === "string" ? body.subCategory.trim() : "",
      subSubCategory: typeof body.subSubCategory === "string" ? body.subSubCategory.trim() : "",
      paymentMode:
        typeof body.paymentMode === "string" && body.paymentMode.trim()
          ? body.paymentMode.trim()
          : "UPI",
      date: body.date ? new Date(body.date) : new Date(),
      createdById: session.userId,
      createdByName: session.name,
      createdByRole: session.role,
    });

    await AuditLog.create({
      workspaceId: session.workspaceId,
      action: "CREATE",
      summary: `Added ${transaction.type}: "${transaction.title}" (₹${transaction.amount})`,
      afterData: `${transaction.title} • ₹${transaction.amount} • ${transaction.category} • ${transaction.paymentMode}`,
      actorName: session.name,
      actorRole: session.role,
    });

    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    console.error("POST TRANSACTION ERROR:", error);
    return NextResponse.json({ error: "Failed to create transaction" }, { status: 500 });
  }
}
