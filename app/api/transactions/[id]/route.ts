import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";
import { getAuthSession } from "@/lib/auth";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (session.role === "guest") {
      return NextResponse.json(
        { error: "Forbidden: Guests have read-only access and cannot edit entries." },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await req.json();
    await connectDB();

        const updated = await TransactionModel.findOneAndUpdate(
      { _id: id, userId: { $in: [session.workspaceId, session.userId] } },
      {
        title: body.title,
        description: body.title,
        amount: Number(body.amount),
        type: body.type,
        category: body.category,
        subCategory: typeof body.subCategory === "string" ? body.subCategory.trim() : "",
        subSubCategory: typeof body.subSubCategory === "string" ? body.subSubCategory.trim() : "",
        paymentMode: typeof body.paymentMode === "string" && body.paymentMode.trim() ? body.paymentMode.trim() : "UPI",
        date: body.date ? new Date(body.date) : new Date(),
        updatedByName: session.name,
        updatedByRole: session.role,
      },
      { new: true }
    );


    if (!updated) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error("UPDATE TRANSACTION ERROR:", error);
    return NextResponse.json({ error: "Failed to update transaction" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (session.role !== "admin" && session.role !== "manager") {
      return NextResponse.json(
        { error: "Forbidden: Only Admin and Manager can delete entries." },
        { status: 403 }
      );
    }

    const { id } = await params;
    await connectDB();

    const deleted = await TransactionModel.findOneAndDelete({
      _id: id,
      userId: { $in: [session.workspaceId, session.userId] },
    });

    if (!deleted) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Deleted successfully" }, { status: 200 });
  } catch (error) {
    console.error("DELETE TRANSACTION ERROR:", error);
    return NextResponse.json({ error: "Failed to delete transaction" }, { status: 500 });
  }
}
