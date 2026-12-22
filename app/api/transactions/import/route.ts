import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";
import AuditLog from "@/models/AuditLog";
import { getAuthSession } from "@/lib/auth";
import { buildDuplicateFingerprint, normalizeDateString } from "@/lib/csvImport";

interface IncomingImportRow {
  rowNumber?: number;
  title: string;
  description?: string;
  amount: number;
  type: "income" | "expense";
  category?: string;
  subCategory?: string;
  paymentMode?: string;
  date?: string;
}

export async function POST(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.role === "guest") {
      return NextResponse.json(
        { error: "Forbidden: Guests have read-only access and cannot import transactions." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const rows: IncomingImportRow[] = Array.isArray(body?.rows) ? body.rows : [];
    const skipDuplicates = body?.skipDuplicates !== false;

    if (rows.length === 0) {
      return NextResponse.json({ error: "No rows provided for import." }, { status: 400 });
    }

    if (rows.length > 500) {
      return NextResponse.json(
        { error: "Maximum 500 rows can be imported at once. Please split larger files." },
        { status: 400 }
      );
    }

    await connectDB();

    const existingDocs = await TransactionModel.find({
      userId: { $in: [session.workspaceId, session.userId] },
    })
      .select("title amount type date")
      .lean();

    const existingSignatures = new Set<string>();
    for (const doc of existingDocs) {
      const dateStr = doc.date ? new Date(doc.date).toISOString().slice(0, 10) : "";
      if (doc.title && doc.amount && doc.type && dateStr) {
        existingSignatures.add(
          buildDuplicateFingerprint({
            title: String(doc.title),
            amount: Number(doc.amount),
            type: String(doc.type),
            date: dateStr,
          })
        );
      }
    }

    const seenBatchSignatures = new Set<string>();
    const toInsert: Record<string, unknown>[] = [];
    const invalidRows: Array<{ rowNumber: number; reason: string }> = [];
    let skippedDuplicateCount = 0;

    rows.forEach((row, idx) => {
      const rowNum = typeof row.rowNumber === "number" ? row.rowNumber : idx + 2;
      const title = typeof row.title === "string" ? row.title.trim() : "";
      const amount = Number(row.amount);
      const type = row.type === "income" || row.type === "expense" ? row.type : null;
      const normalizedDate = normalizeDateString(typeof row.date === "string" ? row.date : "");

      if (!title) {
        invalidRows.push({ rowNumber: rowNum, reason: "Missing Note/Title" });
        return;
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        invalidRows.push({ rowNumber: rowNum, reason: "INR/Amount must be greater than 0" });
        return;
      }
      if (!type) {
        invalidRows.push({ rowNumber: rowNum, reason: "Income/Expense must be income or expense" });
        return;
      }
      if (!normalizedDate) {
        invalidRows.push({ rowNumber: rowNum, reason: "Invalid Period/Date format" });
        return;
      }

      const sig = buildDuplicateFingerprint({ title, amount, type, date: normalizedDate });
      const isDup = existingSignatures.has(sig) || seenBatchSignatures.has(sig);

      if (isDup && skipDuplicates) {
        skippedDuplicateCount++;
        return;
      }

      seenBatchSignatures.add(sig);

      toInsert.push({
        userId: session.workspaceId,
        title,
        description:
          typeof row.description === "string" && row.description.trim()
            ? row.description.trim()
            : title,
        amount,
        type,
        category:
          typeof row.category === "string" && row.category.trim()
            ? row.category.trim()
            : "General",
        subCategory: typeof row.subCategory === "string" ? row.subCategory.trim() : "",
        subSubCategory: "",
        paymentMode:
          typeof row.paymentMode === "string" && row.paymentMode.trim()
            ? row.paymentMode.trim()
            : "UPI",
        date: new Date(`${normalizedDate}T12:00:00.000Z`),
        createdById: session.userId,
        createdByName: session.name,
        createdByRole: session.role,
      });
    });

    if (toInsert.length > 0) {
      await TransactionModel.insertMany(toInsert);

      await AuditLog.create({
        workspaceId: session.workspaceId,
        action: "CREATE",
        summary: `Imported ${toInsert.length} transaction${toInsert.length === 1 ? "" : "s"} via CSV`,
        afterData: `Imported: ${toInsert.length} • Skipped duplicates: ${skippedDuplicateCount} • Invalid: ${invalidRows.length}`,
        actorName: session.name,
        actorRole: session.role,
      });
    }

    return NextResponse.json(
      {
        importedCount: toInsert.length,
        skippedDuplicateCount,
        invalidCount: invalidRows.length,
        invalidRows,
        message:
          toInsert.length > 0
            ? `Successfully imported ${toInsert.length} transaction${toInsert.length === 1 ? "" : "s"}!`
            : "No new valid transactions were imported.",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("CSV IMPORT ERROR:", error);
    return NextResponse.json(
      { error: "Failed to import CSV transactions. Please verify file format." },
      { status: 500 }
    );
  }
}
