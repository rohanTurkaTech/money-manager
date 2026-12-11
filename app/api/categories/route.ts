import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Category from "@/models/Category";
import { getAuthSession } from "@/lib/auth";

const DEFAULT_CATEGORIES = [
  "General",
  "Food & Dining",
  "Travel",
  "Bills & Rent",
  "Shopping",
  "Salary",
  "Freelance",
  "Others",
];

export async function GET() {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await connectDB();
  const custom = await Category.find({ workspaceId: session.workspaceId }).sort({ createdAt: 1 });
  const names = Array.from(new Set([...DEFAULT_CATEGORIES, ...custom.map((c) => c.name)]));
  return NextResponse.json({ categories: names }, { status: 200 });
}

export async function POST(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Only Admin and Manager can create multiple categories
  if (session.role !== "admin" && session.role !== "manager") {
    return NextResponse.json(
      { error: "Forbidden: Only Admin and Manager can create categories." },
      { status: 403 }
    );
  }

  const { name } = await req.json();
  if (!name || typeof name !== "string" || name.trim().length < 2) {
    return NextResponse.json({ error: "Category name must be at least 2 characters." }, { status: 400 });
  }

  await connectDB();
  const cleanName = name.trim();
  const exists = await Category.findOne({
    workspaceId: session.workspaceId,
    name: { $regex: new RegExp(`^${cleanName}$`, "i") },
  });
  if (exists || DEFAULT_CATEGORIES.some((c) => c.toLowerCase() === cleanName.toLowerCase())) {
    return NextResponse.json({ error: "Category already exists." }, { status: 409 });
  }

  await Category.create({
    workspaceId: session.workspaceId,
    name: cleanName,
    createdBy: session.userId,
  });

  return NextResponse.json({ message: "Category created successfully" }, { status: 201 });
}
