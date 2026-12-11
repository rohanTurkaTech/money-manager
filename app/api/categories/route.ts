import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Category from "@/models/Category";
import { getAuthSession } from "@/lib/auth";
import { mergeCategoryTrees } from "@/lib/categories";

export async function GET() {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await connectDB();
  const custom = await Category.find({ workspaceId: session.workspaceId }).sort({ createdAt: 1 });
  const tree = mergeCategoryTrees(custom);

  return NextResponse.json({ tree }, { status: 200 });
}

export async function POST(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Guest read-only hai; Admin, Manager, aur Employee teeno create kar sakte hain
  if (session.role === "guest") {
    return NextResponse.json(
      { error: "Forbidden: Guests cannot create categories." },
      { status: 403 }
    );
  }

  const body = await req.json();
  const type: "expense" | "income" = body.type === "income" ? "income" : "expense";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const subCategory = typeof body.subCategory === "string" ? body.subCategory.trim() : "";
  const subSubCategory = typeof body.subSubCategory === "string" ? body.subSubCategory.trim() : "";

  if (name.length < 2) {
    return NextResponse.json({ error: "Category name must be at least 2 characters." }, { status: 400 });
  }

  await connectDB();

  let doc = await Category.findOne({
    workspaceId: session.workspaceId,
    type,
    name: { $regex: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
  });

  if (!doc) {
    const nestedMap: Record<string, string[]> = {};
    if (subCategory) {
      nestedMap[subCategory] = subSubCategory ? [subSubCategory] : [];
    }
    await Category.create({
      workspaceId: session.workspaceId,
      type,
      name,
      subCategories: subCategory ? [subCategory] : [],
      nestedMap,
      createdBy: session.userId,
    });
    return NextResponse.json({ message: "Created successfully" }, { status: 201 });
  }

  if (subCategory) {
    if (!doc.subCategories.some((s: string) => s.toLowerCase() === subCategory.toLowerCase())) {
      doc.subCategories.push(subCategory);
    }
    const currentMap = doc.nestedMap || {};
    const existingList = Array.isArray(currentMap[subCategory]) ? currentMap[subCategory] : [];
    if (subSubCategory && !existingList.some((x: string) => x.toLowerCase() === subSubCategory.toLowerCase())) {
      currentMap[subCategory] = [...existingList, subSubCategory];
    } else if (!currentMap[subCategory]) {
      currentMap[subCategory] = [];
    }
    doc.nestedMap = currentMap;
    doc.markModified("nestedMap");
  }

  await doc.save();
  return NextResponse.json({ message: "Updated successfully" }, { status: 200 });
}

export async function DELETE(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Only Admin and Manager can delete categories/sub-categories
  if (session.role !== "admin" && session.role !== "manager") {
    return NextResponse.json(
      { error: "Forbidden: Only Admin and Manager can delete categories." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") === "income" ? "income" : "expense";
  const name = (searchParams.get("name") || "").trim();
  const subCategory = (searchParams.get("subCategory") || "").trim();
  const subSubCategory = (searchParams.get("subSubCategory") || "").trim();

  if (!name) return NextResponse.json({ error: "Category name required" }, { status: 400 });

  await connectDB();
  const doc = await Category.findOne({ workspaceId: session.workspaceId, type, name });
  if (!doc) {
    return NextResponse.json(
      { error: "Built-in default categories cannot be deleted, only custom ones can be removed." },
      { status: 400 }
    );
  }

  if (subSubCategory && subCategory && doc.nestedMap?.[subCategory]) {
    doc.nestedMap[subCategory] = doc.nestedMap[subCategory].filter(
      (item: string) => item.toLowerCase() !== subSubCategory.toLowerCase()
    );
    doc.markModified("nestedMap");
    await doc.save();
  } else if (subCategory) {
    doc.subCategories = doc.subCategories.filter(
      (s: string) => s.toLowerCase() !== subCategory.toLowerCase()
    );
    if (doc.nestedMap) {
      delete doc.nestedMap[subCategory];
      doc.markModified("nestedMap");
    }
    await doc.save();
  } else {
    await Category.deleteOne({ _id: doc._id });
  }

  return NextResponse.json({ message: "Deleted successfully" }, { status: 200 });
}
