import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";

async function getUserIdFromCookie() {
  const cookieStore = await cookies();
  const token = cookieStore.get("token")?.value;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET!) as { userId: string };
    return decoded.userId;
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const userId = await getUserIdFromCookie();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();
    const transactions = await TransactionModel.find({ userId }).sort({
      date: -1,
      createdAt: -1,
    });
    return NextResponse.json(transactions, { status: 200 });
  } catch (error) {
    console.error("GET TRANSACTIONS ERROR:", error);
    return NextResponse.json({ error: "Failed to fetch transactions" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getUserIdFromCookie();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();
    const body = await req.json();

    const transaction = await TransactionModel.create({
      userId,
      title: body.title || body.description,
      description: body.description || body.title,
      amount: Number(body.amount),
      type: body.type,
      category: body.category || "General",
      paymentMode: body.paymentMode || "UPI",
      date: body.date ? new Date(body.date) : new Date(),
    });

    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    console.error("POST TRANSACTION ERROR:", error);
    return NextResponse.json({ error: "Failed to create transaction" }, { status: 500 });
  }
}
