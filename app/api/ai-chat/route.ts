import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";
import AuditLog from "@/models/AuditLog";
import { getAuthSession } from "@/lib/auth";
import { DEFAULT_CATEGORY_TREE } from "@/lib/categories";

interface ParsedTxItem {
  type: "expense" | "income";
  amount: number;
  title: string;
  category: string;
  subCategory: string;
  paymentMode: string;
  date: string;
}

interface ParsedAiResponse {
  intent: "create_transaction" | "update_transaction" | "delete_transaction" | "chat";
  reply: string;
  deleteIds: string[];
  updateId: string;
  transactions: ParsedTxItem[];
}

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

    const body = await req.json();
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (!message) {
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
          `${idx + 1}. id="${t._id}" | title="${t.title}" | amount=${t.amount} | type=${t.type} | category="${t.category}" | subCategory="${t.subCategory || ""}" | mode="${t.paymentMode}" | date="${new Date(t.date).toISOString().split("T")[0]}" | by="${t.createdByName || "Unknown"}"`
      )
      .join("\n");

    const expenseCategories = Object.keys(DEFAULT_CATEGORY_TREE.expense).join(", ");
    const incomeCategories = Object.keys(DEFAULT_CATEGORY_TREE.income).join(", ");
    const todayIso = new Date().toISOString().split("T")[0];

    const systemPrompt = `You are ONLY the built-in AI assistant for the "Money Manager" web dashboard.
Current date: ${todayIso}. User name: "${session.name}", role: "${session.role}".
Workspace stats: Balance = ₹${balance}, Total Income = ₹${totalIncome}, Total Expense = ₹${totalExpense}, Total Entries = ${recentTx.length}.

Most recent transactions in database (Item #1 is the NEWEST):
${latestList || "None"}

Expense Categories: ${expenseCategories}
Income Categories: ${incomeCategories}

STRICT DECISION RULES:

1. SCOPE LOCK (NO CODING / NO OUT-OF-SCOPE):
   - You ONLY handle Money Manager dashboard tasks (adding, editing, deleting, or summarizing workspace income/expenses/balance/categories).
   - If the user asks ANYTHING outside Money Manager—such as writing code (JavaScript, Python, HTML, Hello World, editing files), essays, jokes, or general trivia—NEVER fulfill it and NEVER create/edit any transaction!
   - Set intent="chat", deleteIds=[], updateId="", transactions=[], and reply: "I am strictly limited to the Money Manager dashboard. I can only help you add, update, delete, or analyze your workspace transactions and balance."

2. VAGUE / INCOMPLETE REQUESTS (AMOUNT, PURPOSE, AND DATE ALL REQUIRED):
   - NEVER guess, estimate, or invent an amount! If the user did not explicitly state a numeric amount (e.g., "Add a cup of tea" without any number), you MUST set amount=0, intent="chat", and ask for the missing amount (and date if also missing).
   - NEVER default date to "${todayIso}" unless the user explicitly said "today", "aaj", "yesterday", "kal", or a specific calendar date in the conversation!
   - Before setting intent="create_transaction", verify ALL THREE are explicitly present in the current message or recent conversation history:
     (a) Positive numeric Amount (e.g., 20, 200)
     (b) Clear Purpose/Title (e.g., "Cup of tea", "Office lunch", "Client payment")
     (c) Explicit Date (e.g., "today", "aaj", "yesterday", "kal", or a specific date)
   - If ANY of (a), (b), or (c) is missing, set intent="chat", transactions=[], and ask a short question for the missing detail(s).
   - Once the user answers the missing detail(s), combine the conversation history and set intent="create_transaction".

3. CONTEXTUAL CORRECTIONS ("update_transaction"):
   - Read the conversation history carefully! If the user just added a transaction and sends a correction (e.g., "oh 250 not 200", "today nhi yesterday ko", "make it Cash instead of UPI"), set intent="update_transaction".
   - Set "updateId" to the EXACT transaction ID from the recent chat context (usually Item #1, the newest entry created by "${session.name}" matching the previous message). NEVER guess an unrelated older transaction!
   - Put the updated transaction object in "transactions" (keeping unchanged fields intact, and updating date if user said "yesterday" / "kal" / specific date).

4. "delete_transaction":
   - If user asks to delete/remove transaction(s), set intent="delete_transaction", put matching IDs into "deleteIds", and leave "transactions" empty. Never create a transaction on delete requests.

5. "create_transaction":
   - Extract EVERY valid expense/income mentioned in the message into the "transactions" array (supports 1 or multiple entries in one sentence). Set deleteIds=[] and updateId="".

6. "chat":
   - For balance/spending Q&A, greetings, clarification questions, or out-of-scope refusals. Set deleteIds=[], updateId="", transactions=[].`;

    const chatHistory = Array.isArray(body?.history)
      ? body.history
          .slice(-8)
          .filter((m: { role?: string; content?: string }) => m?.role && m?.content)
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
        messages: [
          { role: "system", content: systemPrompt },
          ...chatHistory,
          { role: "user", content: message },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "money_manager_response",
            strict: true,
            schema: {
              type: "object",
              properties: {
                intent: {
                  type: "string",
                  enum: ["create_transaction", "update_transaction", "delete_transaction", "chat"],
                },
                reply: { type: "string" },
                deleteIds: { type: "array", items: { type: "string" } },
                updateId: { type: "string" },
                transactions: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      type: { type: "string", enum: ["expense", "income"] },
                      amount: { type: "number" },
                      title: { type: "string" },
                      category: { type: "string" },
                      subCategory: { type: "string" },
                      paymentMode: { type: "string" },
                      date: { type: "string" },
                    },
                    required: [
                      "type",
                      "amount",
                      "title",
                      "category",
                      "subCategory",
                      "paymentMode",
                      "date",
                    ],
                    additionalProperties: false,
                  },
                },
              },
              required: ["intent", "reply", "deleteIds", "updateId", "transactions"],
              additionalProperties: false,
            },
          },
        },
      }),
    });

    if (!openAiRes.ok) {
      const errData = await openAiRes.json().catch(() => ({}));
      const errMsg = errData?.error?.message || `OpenAI HTTP ${openAiRes.status}`;
      return NextResponse.json({ error: `OpenAI Error: ${errMsg}` }, { status: 502 });
    }

    const openAiData = await openAiRes.json();
    const rawContent = openAiData.choices?.[0]?.message?.content || "{}";
    const parsed: ParsedAiResponse = JSON.parse(rawContent);

    // 1. DELETE INTENT (Strictly Admin & Manager only)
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

      const ids = Array.isArray(parsed.deleteIds) ? parsed.deleteIds.filter(Boolean) : [];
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

      const targetId = parsed.updateId?.trim();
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
      const tx = parsed.transactions?.[0];

      if (tx) {
        if (tx.title && tx.title.trim()) {
          existing.title = tx.title.trim();
          existing.description = tx.title.trim();
        }
        if (tx.amount && Number(tx.amount) > 0) existing.amount = Number(tx.amount);
        if (tx.type === "income" || tx.type === "expense") existing.type = tx.type;
        if (tx.category && tx.category.trim()) existing.category = tx.category.trim();
        if (typeof tx.subCategory === "string" && tx.subCategory.trim()) {
          existing.subCategory = tx.subCategory.trim();
        }
        if (tx.paymentMode && tx.paymentMode.trim()) {
          existing.paymentMode = tx.paymentMode.trim();
        }
        if (tx.date && tx.date.trim()) {
          const parsedDate = new Date(tx.date.trim());
          if (!isNaN(parsedDate.getTime())) {
            existing.date = parsedDate;
          }
        }
      }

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

      const formattedDate = new Date(existing.date).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });

      return NextResponse.json(
        {
          reply: `✏️ Updated ${existing.type}: ${existing.title} — ₹${existing.amount.toLocaleString("en-IN")} (${existing.paymentMode} • ${formattedDate})`,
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

      const validItems = (parsed.transactions || []).filter(
        (t) => t && Number(t.amount) > 0 && String(t.title || "").trim().length > 0
      );

      if (validItems.length === 0) {
        return NextResponse.json(
          {
            reply:
              parsed.reply ||
              "Please specify the amount, purpose, and date (e.g., '200 rs office lunch today').",
            created: false,
          },
          { status: 200 }
        );
      }

      const recentUserText = [
                ...chatHistory
          .filter((m: { role: string; content: string }) => m.role === "user")
          .slice(-2)
          .map((m: { role: string; content: string }) => m.content),

        message,
      ].join(" ");

      // Guard 1: User must explicitly write a numeric amount (prevent AI price guessing)
      if (!/\d+/.test(recentUserText)) {
        const first = validItems[0];
        return NextResponse.json(
          {
            reply: `How much did "${first.title}" cost (in ₹), and for which date?`,
            created: false,
          },
          { status: 200 }
        );
      }

      // Guard 2: User must explicitly mention a date
      const hasExplicitDate =
        /\b(today|aaj|yesterday|kal|tomorrow|parso|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2}[\/\-]\d{1,2}|\d{4}-\d{2}-\d{2}|\d{1,2}\s*(st|nd|rd|th)?)\b/i.test(
          recentUserText.toLowerCase()
        );

      if (!hasExplicitDate) {
        const first = validItems[0];
        return NextResponse.json(
          {
            reply: `Got it (${first.title} — ₹${first.amount}). Which date should I record this for (e.g., Today, Yesterday, or a specific date)?`,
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
          category: tx.category?.trim() || "General",
          subCategory: tx.subCategory?.trim() || "",
          subSubCategory: "",
          paymentMode: tx.paymentMode?.trim() || "UPI",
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

        const savedDateStr = new Date(saved.date).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });

        createdLines.push(
          `• ${saved.title} — ₹${saved.amount.toLocaleString("en-IN")} (${saved.category} • ${saved.paymentMode} • ${savedDateStr})`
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
      {
        reply: parsed.reply || "How can I help you with your Money Manager dashboard?",
        created: false,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: `AI Error: ${errMsg}` }, { status: 500 });
  }
}
