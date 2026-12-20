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
  hasExplicitDate: boolean;
}

interface ParsedAiResponse {
  intent: "create_transaction" | "update_transaction" | "delete_transaction" | "chat";
  reply: string;
  deleteIds: string[];
  updateId: string;
  transactions: ParsedTxItem[];
}

function getIstDateString(offsetDays = 0): string {
  const now = new Date();
  const istTime = new Date(
    now.getTime() + 5.5 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000
  );
  return istTime.toISOString().split("T")[0];
}

function cleanMarkdownStars(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/__/g, "");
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

    const allTx = await TransactionModel.find({
      userId: { $in: [session.workspaceId, session.userId] },
    }).sort({ createdAt: -1, date: -1 });

    const totalIncome = allTx
      .filter((t) => t.type === "income")
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalExpense = allTx
      .filter((t) => t.type === "expense")
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const balance = totalIncome - totalExpense;

    const categoryTotals: Record<string, number> = {};
    for (const t of allTx) {
      const key = `${t.type.toUpperCase()} - ${t.category || "General"}`;
      categoryTotals[key] = (categoryTotals[key] || 0) + Number(t.amount || 0);
    }
    const categoryBreakdown = Object.entries(categoryTotals)
      .map(([k, v]) => `${k}: ₹${v}`)
      .join(" | ");

    const latestList = allTx
      .slice(0, 45)
      .map(
        (t, idx) =>
          `${idx + 1}. id="${t._id}" | title="${t.title}" | amount=${t.amount} | type=${t.type} | category="${t.category}" | subCategory="${t.subCategory || ""}" | mode="${t.paymentMode}" | date="${new Date(t.date).toISOString().split("T")[0]}" | by="${t.createdByName || "Unknown"}"`
      )
      .join("\n");

    const expenseCategories = Object.keys(DEFAULT_CATEGORY_TREE.expense).join(", ");
    const incomeCategories = Object.keys(DEFAULT_CATEGORY_TREE.income).join(", ");

    const todayIso = getIstDateString(0);
    const yesterdayIso = getIstDateString(-1);
    const dayBeforeYesterdayIso = getIstDateString(-2);

    const systemPrompt = `You are the intelligent, helpful financial assistant built into the "Money Manager" web dashboard.
You understand English, Hindi, Hinglish, casual phrasing, typos, and conversational context naturally—just like a sharp human personal accountant.

Current IST Calendar Context:
- Today ("today", "aaj", "abhi") = ${todayIso}
- Yesterday ("yesterday", "kal", "beeta kal", "last night") = ${yesterdayIso}
- Day before yesterday ("day before yesterday", "parso", "2 days ago") = ${dayBeforeYesterdayIso}

Signed-in User: "${session.name}" (Role: "${session.role}").
Live Workspace Summary:
- Net Balance: ₹${balance} | Total Income: ₹${totalIncome} | Total Expense: ₹${totalExpense} | Total Entries: ${allTx.length}
- Category Breakdown: ${categoryBreakdown || "No entries yet"}

Recent Database Entries (Item #1 is newest):
${latestList || "None"}

Available Expense Categories: ${expenseCategories}
Available Income Categories: ${incomeCategories}

HOW TO THINK & RESPOND:
1. Plain Text Only: Never use markdown asterisks (** or *) in your reply. Keep responses natural, warm, concise, and clear.
2. Stay Helpful & Domain-Focused: You help with anything related to personal/team money, expenses, income, budgets, spending insights, financial comparisons, greetings, or workspace transactions. Only politely decline completely unrelated requests (like writing code, poems, or general trivia).
3. Natural Transaction Creation ("create_transaction"):
   - Combine context across the user's conversation history! For example, if the user first says "add 20rs" and then replies "tea yesterday", combine them into ₹20 • Tea • Expense • ${yesterdayIso} and create it immediately.
   - To create a transaction, make sure you have:
     (a) Amount (> 0)
     (b) Meaningful purpose/title (e.g., "Tea", "Fuel", "Salary" — not just generic words like "expense" or "add")
     (c) Date (if user gave a date/relative day like today, aaj, yesterday, kal, parso, or a specific date, resolve it to YYYY-MM-DD and set hasExplicitDate=true).
   - CRITICAL RULE: NEVER say "I will add/record it now" when intent="chat"! You can ONLY confirm saving when intent="create_transaction" with a valid amount > 0.
   - If ANY of the 3 (amount > 0, clear purpose, or date) is missing from the current message and recent chat history, set intent="chat", transactions=[], and directly ask for the missing detail(s) (e.g., if user said "kal burger khaya tha" without price, ask: "Got it! How much did the burger cost (in ₹) so I can add it for yesterday?").
   - Default paymentMode to "UPI" if not mentioned.
4. Smart Edits ("update_transaction"):
   - When the user corrects a recent entry (e.g., "make it 250 instead of 200", "yesterday not today", "change mode to Cash"), set intent="update_transaction", set updateId to that entry's exact id (usually Item #1), and include the updated fields in transactions[0].
5. Deletions ("delete_transaction"):
   - When the user asks to delete/remove matching entries, put their exact ids in deleteIds.
6. Financial Q&A & Insights ("chat"):
   - For any question about spending, balance, comparisons, highest expense, or advice based on their data, calculate accurately from the database entries above and answer clearly in plain text.`;

    const chatHistory = Array.isArray(body?.history)
      ? body.history
          .slice(-10)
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
        model: "gpt-4o",
        temperature: 0.2,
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
                      hasExplicitDate: { type: "boolean" },
                    },
                    required: [
                      "type",
                      "amount",
                      "title",
                      "category",
                      "subCategory",
                      "paymentMode",
                      "date",
                      "hasExplicitDate",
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
    const rawContent = openAiData?.choices?.[0]?.message?.content;
    if (!rawContent) {
      return NextResponse.json({ error: "Empty response from AI." }, { status: 502 });
    }

    const parsed: ParsedAiResponse = JSON.parse(rawContent);

    if (parsed.intent === "delete_transaction") {
      if (session.role !== "admin" && session.role !== "manager") {
        return NextResponse.json(
          {
            reply: "🚫 Access Denied: Only Admin and Manager can delete transactions.",
            created: false,
          },
          { status: 200 }
        );
      }

      const ids = (parsed.deleteIds || []).filter(Boolean);
      if (ids.length === 0) {
        return NextResponse.json(
          { reply: cleanMarkdownStars(parsed.reply || "No matching transactions found to delete."), created: false },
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
          const parsedDate = new Date(`${tx.date.trim()}T12:00:00.000Z`);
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
            reply: cleanMarkdownStars(
              parsed.reply ||
                "Please share the amount, what it was for, and the date (e.g., '200 rs lunch yesterday')."
            ),
            created: false,
          },
          { status: 200 }
        );
      }

      const missingDateItem = validItems.find((t) => !t.hasExplicitDate || !t.date?.trim());
      if (missingDateItem) {
        return NextResponse.json(
          {
            reply: `Got it (${missingDateItem.title} — ₹${missingDateItem.amount}). Which date should I record this for (e.g., Today, Yesterday, or a specific date)?`,
            created: false,
          },
          { status: 200 }
        );
      }

      const createdLines: string[] = [];

      for (const tx of validItems) {
        const cleanDate = tx.date.trim();
        const txDateObj = /^\d{4}-\d{2}-\d{2}$/.test(cleanDate)
          ? new Date(`${cleanDate}T12:00:00.000Z`)
          : new Date(cleanDate);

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
          date: isNaN(txDateObj.getTime()) ? new Date() : txDateObj,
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

        const formattedDate = new Date(saved.date).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });

        createdLines.push(
          `• ${saved.type === "income" ? "Income" : "Expense"}: ${saved.title} — ₹${saved.amount.toLocaleString("en-IN")} (${saved.category} • ${saved.paymentMode} • ${formattedDate})`
        );
      }

      return NextResponse.json(
        {
          reply: `✅ Added to Money Manager:\n${createdLines.join("\n")}`,
          created: true,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        reply: cleanMarkdownStars(
          parsed.reply || "How can I help with your Money Manager workspace today?"
        ),
        created: false,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("AI CHAT ERROR:", error);
    return NextResponse.json(
      { error: "Failed to process AI request. Please try again." },
      { status: 500 }
    );
  }
}
