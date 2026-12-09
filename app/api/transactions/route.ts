import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";

export async function GET() {
  try {
    await connectDB();
    const transactions = await TransactionModel.find().sort({ createdAt: -1 });
    return NextResponse.json(transactions, { status: 200 });
  } catch (error) {
    console.error("GET TRANSACTIONS ERROR:", error);
    return NextResponse.json({ error: "Failed to fetch transactions" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await connectDB();
    const body = await req.json();

    const transaction = await TransactionModel.create({
      title: body.title || body.description,
      description: body.description || body.title,
      amount: Number(body.amount),
      type: body.type,
      category: body.category || "General",
      paymentMode: body.paymentMode || "UPI",
    });

    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    console.error("POST TRANSACTION ERROR:", error);
    return NextResponse.json({ error: "Failed to create transaction" }, { status: 500 });
  }
}
