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

    const { message, history } = await req.json();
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

    const systemPrompt = `You are ONLY the built-in AI assistant for the "Money Manager" web dashboard. Respond ONLY with a valid JSON object.
Current date: ${todayIso}. User name: "${session.name}", role: "${session.role}".
Workspace stats: Balance = ₹${balance}, Total Income = ₹${totalIncome}, Total Expense = ₹${totalExpense}, Total Entries = ${recentTx.length}.

Most recent transactions in database (Item #1 is the NEWEST):
${latestList || "None"}

Expense Categories: ${expenseCategories}
Income Categories: ${incomeCategories}

STRICT RULES (FOLLOW IN EXACT ORDER):

1. SCOPE LOCK (NO CODING / NO OUT-OF-SCOPE):
   - You ONLY handle Money Manager dashboard tasks (adding, editing, deleting, or summarizing workspace income/expenses/balance/categories).
   - If the user asks ANYTHING outside Money Manager—such as writing code (JavaScript, Python, HTML, Hello World, editing files), essays, jokes, or general trivia—NEVER fulfill it and NEVER create/edit any transaction!
   - Set intent="chat" and reply: "I am strictly limited to the Money Manager dashboard. I can only help you add, update, delete, or analyze your workspace transactions and balance."

2. INCOMPLETE / VAGUE ENTRY CHECK (MANDATORY CLARIFICATION):
   - Before setting intent="create_transaction", verify that the user has clearly provided ALL THREE:
     (a) Amount (e.g., 200)
     (b) Direction/Type (whether it was spent/expense OR received/income)
     (c) Clear Purpose/Title (what it was for, e.g., Lunch, Travel, Client payment, Salary)
   - If ANY of these is missing or vague (for example: "200 add krdo", "add 500", "kharch ho gaye", "entry dal do", "lunch kiya"), DO NOT guess or invent a title/type!
   - Instead, set intent="chat" and ask a brief, friendly clarification question in the user's language (e.g., "Please clarify briefly: is ₹200 an Expense or Income, and what is it for (e.g., Lunch, Travel, Client Payment)?").
   - If the user was asked a clarification question in the previous turn and is now answering it (e.g., AI asked "Expense or Income and for what?" and user replies "Expense for Lunch"), combine both messages from history and proceed with intent="create_transaction"!

3. CONTEXTUAL CORRECTIONS ("update_transaction"):
   - Read the conversation history carefully! If the user just added a transaction and sends a correction (e.g., "oh 250 not 200", "sorry 250 tha", "make it Cash instead of UPI"), set intent="update_transaction".
   - Match "updateId" ONLY to the exact transaction discussed in the recent chat history (usually Item #1, the newest entry created by "${session.name}" matching the previous chat message). NEVER guess or touch an unrelated older transaction! If no matching recent transaction is found in chat history, set intent="chat" and ask which specific entry they want to edit.
   - Keep unchanged fields (title, category, type, paymentMode) from that matched transaction and ONLY update the corrected field(s).

4. "delete_transaction":
   - If user asks to delete/remove transaction(s), set intent="delete_transaction" and return matching IDs in "deleteIds". Never create a transaction on delete requests.

5. "create_transaction":
   - ONLY when Amount + Type (Income/Expense) + Purpose/Title are all clear. Extract every item into "transactions".

6. "chat":
   - For balance/spending questions, greetings, clarification questions, or out-of-scope refusals.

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

    const chatHistory = Array.isArray(history)
      ? history
          .slice(-8)
          .filter((m: { role?: string; content?: string }) => m.role && m.content)
          .map((m: { role: string; content: string }) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: String(m.content),
          }))
      : [];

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
          ...chatHistory,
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

    // 3. CREATE INTENT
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

      const validItems = txList.filter(
        (t: { amount?: number; title?: string }) =>
          t && Number(t.amount) > 0 && t.title && t.title.trim().length > 0
      );

      if (validItems.length === 0) {
        return NextResponse.json(
          {
            reply: "Please clarify briefly: is this an Expense or Income, and what is it for?",
            created: false,
          },
          { status: 200 }
        );
      }

      const createdLines: string[] = [];

      for (const tx of validItems) {
        const saved = await TransactionModel.create({
          userId: session.workspaceId,
          title: tx.title.trim(),
          description: tx.title.trim(),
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

    // 4. CHAT / Q&A / CLARIFICATION / OUT-OF-SCOPE REFUSAL
    return NextResponse.json(
      { reply: parsed.reply || "How can I help with your Money Manager dashboard?", created: false },
      { status: 200 }
    );
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: `AI Error: ${errMsg}` }, { status: 500 });
  }
}
