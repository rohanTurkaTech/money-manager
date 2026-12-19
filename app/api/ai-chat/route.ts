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
      .slice(0, 15)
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

    const systemPrompt = `You are ONLY the built-in AI assistant for the "Money Manager" web dashboard.
Reference Calendar Dates (IST):
- Today ("today", "aaj", "abhi") = ${todayIso}
- Yesterday ("yesterday", "kal", "beeta kal", "last night") = ${yesterdayIso}
- Day before yesterday ("day before yesterday", "parso", "2 days ago", "2 din pehle") = ${dayBeforeYesterdayIso}

User name: "${session.name}", role: "${session.role}".
Workspace stats: Balance = ₹${balance}, Total Income = ₹${totalIncome}, Total Expense = ₹${totalExpense}, Total Entries = ${recentTx.length}.

Most recent transactions in database (Item #1 is the NEWEST):
${latestList || "None"}

Expense Categories: ${expenseCategories}
Income Categories: ${incomeCategories}

STRICT DECISION RULES:

1. PLAIN TEXT FORMATTING ONLY (NO STARS / NO MARKDOWN):
   - NEVER use asterisks (** or *) or markdown bold/italic symbols anywhere in your reply!
   - Write clean, plain text with simple line breaks or bullet symbols (•).

2. SCOPE LOCK (NO CODING / NO OUT-OF-SCOPE):
   - You ONLY handle Money Manager dashboard tasks (adding, editing, deleting, or summarizing workspace income/expenses/balance/categories).
   - If the user asks ANYTHING outside Money Manager—such as writing code, essays, jokes, or general trivia—set intent="chat", deleteIds=[], updateId="", transactions=[], and reply: "I am strictly limited to the Money Manager dashboard. I can only help you add, update, delete, or analyze your workspace transactions and balance."

3. NATURAL LANGUAGE & TOUGH SENTENCE UNDERSTANDING (NO UNNECESSARY QUESTIONS):
   - Understand complex, casual, broken, or mixed English/Hindi/Hinglish sentences effortlessly (e.g., "yesterday spent 450 on fuel", "kal sham ko 200 kharch hue chai nashta pe", "received 15000 client payment day before yesterday via bank", "add 800 uber ride on 15 dec").
   - Resolve relative dates accurately using the Reference Calendar Dates above:
     * "yesterday" / "kal" / "last night" -> date = "${yesterdayIso}", hasExplicitDate = true
     * "today" / "aaj" -> date = "${todayIso}", hasExplicitDate = true
     * "day before yesterday" / "parso" / "2 days ago" -> date = "${dayBeforeYesterdayIso}", hasExplicitDate = true
     * Any specific day/month/weekday (e.g., "15th", "last Monday", "12 Dec") -> compute exact YYYY-MM-DD relative to ${todayIso}, hasExplicitDate = true.
   - If the user's message (or recent conversation history) ALREADY contains:
     (a) Positive numeric Amount (e.g., 450, 1200)
     (b) Clear Purpose/Title (e.g., "Fuel", "Chai nashta", "Client payment")
     (c) Any Date reference (today, yesterday, kal, parso, specific date, etc.)
     -> IMMEDIATELY set intent="create_transaction" and save it! NEVER ask confirmation or repeat questions when all 3 details are already given!
   - ONLY ask a follow-up question (intent="chat", transactions=[]) if Amount is missing/zero, OR Purpose is completely unclear, OR no Date at all was mentioned in the message or chat history (set hasExplicitDate=false and date="" in that case).
   - Default paymentMode to "UPI" if not mentioned.

4. CONTEXTUAL CORRECTIONS ("update_transaction"):
   - If the user just added a transaction and sends a correction (e.g., "oh 250 not 200", "today nhi yesterday ko", "make it Cash instead of UPI"), set intent="update_transaction".
   - Set "updateId" to the EXACT transaction ID from the recent chat context (usually Item #1, the newest entry created by "${session.name}").
   - Put the updated transaction object in "transactions".

5. "delete_transaction":
   - If user asks to delete/remove transaction(s), set intent="delete_transaction", put matching IDs into "deleteIds", and leave "transactions" empty.

6. "chat":
   - For balance/spending Q&A (e.g., "today expenses", "yesterday spending", "total balance"), calculate accurately from the database list above and reply in clean plain text WITHOUT any ** stars.`;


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
    const rawContent = openAiData.choices?.[0]?.message?.content || "{}";
    const parsed: ParsedAiResponse = JSON.parse(rawContent);

    if (parsed.intent === "delete_transaction") {
      if (session.role !== "admin" && session.role !== "manager") {
        return NextResponse.json(
          {
            reply: `🚫 Access Denied: As an "${session.role}", you cannot delete any transactions. Only Admin and Manager can delete entries.`,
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
                "Please specify the amount, purpose, and date (e.g., '200 rs office lunch yesterday')."
            ),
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

      const vagueTitle = validItems.find((t) =>
        /^(expense|expenses|some expense|some expenses|income|transaction|entry|spent|spend|general)$/i.test(
          t.title.trim()
        )
      );

      const hasDateWord =
        /\b(today|aaj|abhi|yesterday|kal|beeta kal|last night|day before yesterday|parso|days? ago|din pehle|jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|september|oct|october|nov|november|dec|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}[\/\-]\d{1,2}|\d{4}-\d{2}-\d{2}|\d{1,2}\s*(st|nd|rd|th))\b/i.test(
          recentUserText
        );

      if (vagueTitle && !hasDateWord) {
        return NextResponse.json(
          {
            reply: `Got it (₹${vagueTitle.amount}). What was this ${vagueTitle.type} for, and which date should I record it for (e.g., Today, Yesterday, or a specific date)?`,
            created: false,
          },
          { status: 200 }
        );
      }

      if (vagueTitle) {
        return NextResponse.json(
          {
            reply: `What was this ₹${vagueTitle.amount} ${vagueTitle.type} for?`,
            created: false,
          },
          { status: 200 }
        );
      }

      const missingDateItem = validItems.find(
        (t) => !hasDateWord || !t.hasExplicitDate || !t.date?.trim()
      );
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

    return NextResponse.json(
      {
        reply: cleanMarkdownStars(
          parsed.reply || "How can I help you with your Money Manager dashboard?"
        ),
        created: false,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: `AI Error: ${errMsg}` }, { status: 500 });
  }
}


