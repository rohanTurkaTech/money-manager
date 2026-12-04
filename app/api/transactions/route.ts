import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";

export async function GET() {
  try {
    await connectDB();
    const items = await TransactionModel.find().sort({ date: -1, createdAt: -1 });
    return NextResponse.json(items);
  } catch (error) {
    console.error("API ERROR:", error);
    return NextResponse.json({ error: "Failed to load transactions" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await connectDB();
    const body = await req.json();
    const created = await TransactionModel.create({
      title: body.title,
      amount: Number(body.amount),
      type: body.type,
      category: body.category,
      date: body.date,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("POST ERROR:", error);
    return NextResponse.json({ error: "Failed to create transaction" }, { status: 400 });
  }
}
