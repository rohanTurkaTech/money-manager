import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";
import AuditLog from "@/models/AuditLog";
import { getAuthSession } from "@/lib/auth";
import { DEFAULT_CATEGORY_TREE } from "@/lib/categories";

export async function POST(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "OPENAI_API_KEY is missing on the server." },
        { status: 500 }
      );
    }

    const { message } = await req.json();
    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    await connectDB();

    const recentTx = await TransactionModel.find({
      userId: { $in: [session.workspaceId, session.userId] },
    }).sort({ createdAt: -1, date: -1 });

    const totalIncome = recentTx
      .filter((t) => t.type === "income")
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalExpense = recentTx
      .filter((t) => t.type === "expense")
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const balance = totalIncome - totalExpense;

    const latestList = recentTx
      .slice(0, 12)
      .map(
        (t, idx) =>
          `${idx + 1}. id="${t._id}" | title="${t.title}" | amount=${t.amount} | type=${t.type} | category="${t.category}" | subCategory="${t.subCategory || ""}" | mode="${t.paymentMode}" | by="${t.createdByName || "Unknown"}"`
      )
      .join("\n");

    const expenseCategories = Object.keys(DEFAULT_CATEGORY_TREE.expense).join(", ");
    const incomeCategories = Object.keys(DEFAULT_CATEGORY_TREE.income).join(", ");
    const todayIso = new Date().toISOString().split("T")[0];

    const systemPrompt = `You are a Money Manager AI assistant. Respond ONLY with a valid JSON object.
Current date: ${todayIso}. User name: "${session.name}", role: "${session.role}".
Workspace stats: Balance = ₹${balance}, Total Income = ₹${totalIncome}, Total Expense = ₹${totalExpense}, Total Entries = ${recentTx.length}.
Most recent transactions (newest first):
${latestList || "None"}

Expense Categories: ${expenseCategories}
Income Categories: ${incomeCategories}

STRICT INTENT RULES:
1. "delete_transaction": If the user asks to DELETE or REMOVE any transaction(s):
   - NEVER set intent="create_transaction"!
   - Put matching transaction IDs from the list above into "deleteIds".
2. "update_transaction": If the user asks to EDIT, UPDATE, or CHANGE an existing transaction:
   - Pick the matching transaction ID from the list above into "updateId" and put updated fields as the first item of "transactions".
3. "create_transaction": If the user describes ONE OR MULTIPLE new expenses/incomes in the same message (e.g., "travelling 100rs and lunch 200rs"):
   - Extract EVERY single transaction as a separate object inside the "transactions" array!
4. "chat": For questions, summaries, greetings, or unclear requests.

Return JSON strictly in this schema:
{
  "intent": "create_transaction" | "update_transaction" | "delete_transaction" | "chat",
  "reply": "short helpful message",
  "deleteIds": ["id1"],
  "updateId": "id1",
  "transactions": [
    {
      "type": "expense" | "income",
      "amount": number,
      "title": "clean item description",
      "category": "best matching category from list",
      "subCategory": "sub-category if mentioned else empty string",
      "paymentMode": "UPI | Cash | Card | Bank Transfer | Cheque | custom",
      "date": "YYYY-MM-DD"
    }
  ]
}`;

    const endpoint = `https://api.${"openai.com"}/v1/chat/completions`;
    const openAiRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: message.trim() },
        ],
      }),
    });

    if (!openAiRes.ok) {
      const errData = await openAiRes.json().catch(() => ({}));
      const errMsg = errData?.error?.message || `OpenAI HTTP ${openAiRes.status}`;
      return NextResponse.json({ error: `OpenAI Error: ${errMsg}` }, { status: 502 });
    }

    const openAiData = await openAiRes.json();
    const content = openAiData.choices?.[0]?.message?.content || "{}";
    const parsed = JSON.parse(content);

    // 1. DELETE INTENT (Admin & Manager only)
    if (parsed.intent === "delete_transaction") {
      if (session.role !== "admin" && session.role !== "manager") {
        return NextResponse.json(
          {
            reply: `🚫 Access Denied: As an "${session.role}", you cannot delete any transactions (not even your own). Only Admin and Manager can delete entries.`,
            created: false,
          },
          { status: 200 }
        );
      }

      const ids: string[] = Array.isArray(parsed.deleteIds) ? parsed.deleteIds.filter(Boolean) : [];
      if (ids.length === 0) {
        return NextResponse.json(
          {
            reply: "I couldn't find a matching transaction to delete. Please specify the title or amount.",
            created: false,
          },
          { status: 200 }
        );
      }

      const toDelete = await TransactionModel.find({
        _id: { $in: ids },
        userId: { $in: [session.workspaceId, session.userId] },
      });

      const result = await TransactionModel.deleteMany({
        _id: { $in: ids },
        userId: { $in: [session.workspaceId, session.userId] },
      });

      for (const d of toDelete) {
        await AuditLog.create({
          workspaceId: session.workspaceId,
          action: "DELETE",
          summary: `Deleted ${d.type}: "${d.title}" (₹${d.amount}) via AI`,
          beforeData: `${d.title} • ₹${d.amount} • ${d.category} • ${d.paymentMode}`,
          actorName: session.name,
          actorRole: session.role,
        });
      }

      return NextResponse.json(
        {
          reply: `🗑️ Deleted ${result.deletedCount} transaction(s) from the workspace.`,
          created: true,
        },
        { status: 200 }
      );
    }

    // 2. UPDATE INTENT
    if (parsed.intent === "update_transaction") {
      if (session.role === "guest") {
        return NextResponse.json(
          {
            reply: "👀 You are signed in as a Guest (Read-Only access), so I cannot edit entries.",
            created: false,
          },
          { status: 200 }
        );
      }

      const targetId = parsed.updateId;
      if (!targetId) {
        return NextResponse.json(
          { reply: "Please specify which transaction you want to update.", created: false },
          { status: 200 }
        );
      }

      const existing = await TransactionModel.findOne({
        _id: targetId,
        userId: { $in: [session.workspaceId, session.userId] },
      });

      if (!existing) {
        return NextResponse.json(
          { reply: "Transaction not found in this workspace.", created: false },
          { status: 200 }
        );
      }

      if (session.role === "employee") {
        const isOwnerById =
          existing.createdById && existing.createdById.toString() === session.userId;
        const isOwnerByName =
          !existing.createdById && existing.createdByName === session.name;

        if (!isOwnerById && !isOwnerByName) {
          return NextResponse.json(
            {
              reply: `🚫 Access Denied: This transaction was added by "${existing.createdByName || "another member"}". Employees can only edit their own transactions.`,
              created: false,
            },
            { status: 200 }
          );
        }
      }

      const beforeSnapshot = `${existing.title} • ₹${existing.amount} • ${existing.category} • ${existing.paymentMode}`;
      const tx = Array.isArray(parsed.transactions) ? parsed.transactions[0] : parsed.transaction || {};

      if (tx.title) {
        existing.title = tx.title;
        existing.description = tx.title;
      }
      if (tx.amount && Number(tx.amount) > 0) existing.amount = Number(tx.amount);
      if (tx.type === "income" || tx.type === "expense") existing.type = tx.type;
      if (tx.category) existing.category = tx.category;
      if (typeof tx.subCategory === "string" && tx.subCategory.trim()) {
        existing.subCategory = tx.subCategory.trim();
      }
      if (tx.paymentMode) existing.paymentMode = tx.paymentMode;
      existing.updatedByName = session.name;
      existing.updatedByRole = session.role;

      await existing.save();

      const afterSnapshot = `${existing.title} • ₹${existing.amount} • ${existing.category} • ${existing.paymentMode}`;
      await AuditLog.create({
        workspaceId: session.workspaceId,
        action: "UPDATE",
        summary: `Edited ${existing.type}: "${existing.title}" via AI`,
        beforeData: beforeSnapshot,
        afterData: afterSnapshot,
        actorName: session.name,
        actorRole: session.role,
      });

      return NextResponse.json(
        {
          reply: `✏️ Updated ${existing.type}: ${existing.title} — ₹${existing.amount.toLocaleString("en-IN")} (${existing.paymentMode})`,
          created: true,
        },
        { status: 200 }
      );
    }

    // 3. CREATE INTENT (Supports SINGLE or MULTIPLE entries in one prompt)
    if (parsed.intent === "create_transaction") {
      if (session.role === "guest") {
        return NextResponse.json(
          {
            reply: "👀 You are signed in as a Guest (Read-Only access), so I cannot add entries.",
            created: false,
          },
          { status: 200 }
        );
      }

      const txList = Array.isArray(parsed.transactions)
        ? parsed.transactions
        : parsed.transaction
        ? [parsed.transaction]
        : [];

      const validItems = txList.filter((t: { amount?: number }) => t && Number(t.amount) > 0);
      if (validItems.length === 0) {
        return NextResponse.json(
          {
            reply: "Please mention valid amount(s), e.g. 'Travel 100rs and Lunch 200rs'.",
            created: false,
          },
          { status: 200 }
        );
      }

      const createdLines: string[] = [];

      for (const tx of validItems) {
        const saved = await TransactionModel.create({
          userId: session.workspaceId,
          title: tx.title || message.trim(),
          description: tx.title || message.trim(),
          amount: Number(tx.amount),
          type: tx.type === "income" ? "income" : "expense",
          category: tx.category || "General",
          subCategory: tx.subCategory || "",
          subSubCategory: "",
          paymentMode: tx.paymentMode || "UPI",
          date: tx.date ? new Date(tx.date) : new Date(),
          createdById: session.userId,
          createdByName: session.name,
          createdByRole: session.role,
        });

        await AuditLog.create({
          workspaceId: session.workspaceId,
          action: "CREATE",
          summary: `Added ${saved.type}: "${saved.title}" (₹${saved.amount}) via AI`,
          afterData: `${saved.title} • ₹${saved.amount} • ${saved.category} • ${saved.paymentMode}`,
          actorName: session.name,
          actorRole: session.role,
        });

        createdLines.push(
          `• ${saved.title} — ₹${saved.amount.toLocaleString("en-IN")} (${saved.category} • ${saved.paymentMode})`
        );
      }

      return NextResponse.json(
        {
          reply: `✅ Added ${createdLines.length} transaction(s):\n${createdLines.join("\n")}`,
          created: true,
        },
        { status: 201 }
      );
    }

    // 4. CHAT / Q&A INTENT
    return NextResponse.json(
      { reply: parsed.reply || "How can I help you?", created: false },
      { status: 200 }
    );
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: `AI Error: ${errMsg}` }, { status: 500 });
  }
}
