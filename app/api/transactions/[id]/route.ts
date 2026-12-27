import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";
import AuditLog from "@/models/AuditLog";
import { getAuthSession } from "@/lib/auth";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (
      session.role !== "admin" &&
      session.role !== "manager" &&
      session.role !== "employee"
    ) {
      return NextResponse.json(
        { error: "Forbidden: Guests have read-only access and cannot edit entries." },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await req.json();
    await connectDB();

    const existing = await TransactionModel.findOne({
      _id: id,
      userId: session.workspaceId,
    });

    if (!existing) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    // Employee sirf apni khud ki banayi hui transaction edit kar sakta hai
    if (session.role === "employee") {
      const isOwnerById =
        existing.createdById && existing.createdById.toString() === session.userId;
      const isOwnerByName =
        !existing.createdById && existing.createdByName === session.name;
      if (!isOwnerById && !isOwnerByName) {
        return NextResponse.json(
          { error: "Forbidden: Employees can only edit their own transactions." },
          { status: 403 }
        );
      }
    }

    const beforeSnapshot = `${existing.title} • ₹${existing.amount} • ${existing.category} • ${existing.paymentMode}`;

    existing.title = body.title;
    existing.description = body.title;
    existing.amount = Number(body.amount);
    existing.type = body.type;
    existing.category = body.category;
    existing.subCategory = typeof body.subCategory === "string" ? body.subCategory.trim() : "";
    existing.subSubCategory = typeof body.subSubCategory === "string" ? body.subSubCategory.trim() : "";
    existing.paymentMode =
      typeof body.paymentMode === "string" && body.paymentMode.trim()
        ? body.paymentMode.trim()
        : "UPI";
    existing.date = body.date ? new Date(body.date) : new Date();
    existing.updatedByName = session.name;
    existing.updatedByRole = session.role;

    await existing.save();

    const afterSnapshot = `${existing.title} • ₹${existing.amount} • ${existing.category} • ${existing.paymentMode}`;

    await AuditLog.create({
      workspaceId: session.workspaceId,
      action: "UPDATE",
      summary: `Edited ${existing.type}: "${existing.title}"`,
      beforeData: beforeSnapshot,
      afterData: afterSnapshot,
      actorName: session.name,
      actorRole: session.role,
    });

    return NextResponse.json(existing, { status: 200 });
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

    // Strictly Admin and Manager only (Employees cannot delete even their own entries)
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
      userId: session.workspaceId,
    });

    if (!deleted) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    await AuditLog.create({
      workspaceId: session.workspaceId,
      action: "DELETE",
      summary: `Deleted ${deleted.type}: "${deleted.title}" (₹${deleted.amount})`,
      beforeData: `${deleted.title} • ₹${deleted.amount} • ${deleted.category} • ${deleted.paymentMode}`,
      actorName: session.name,
      actorRole: session.role,
    });

    return NextResponse.json({ message: "Deleted successfully" }, { status: 200 });
  } catch (error) {
    console.error("DELETE TRANSACTION ERROR:", error);
    return NextResponse.json({ error: "Failed to delete transaction" }, { status: 500 });
  }
}
