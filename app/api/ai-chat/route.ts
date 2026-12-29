import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";
import ReminderItem from "@/models/ReminderItem";
import AuditLog from "@/models/AuditLog";
import { getAuthSession } from "@/lib/auth";
import { DEFAULT_CATEGORY_TREE } from "@/lib/categories";
import { retrieveRelevantContext } from "@/lib/rag";
import { resolveWorkspaceOpenAiKey } from "@/lib/openai-key";
import { getCategoryBudgetWarningText } from "@/lib/budget-alert";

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
  intent: "create_transaction" | "update_transaction" | "delete_transaction" | "create_reminder" | "navigate" | "chat";
  reply: string;
  navigateTo: string;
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

    await connectDB();
    const { apiKey } = await resolveWorkspaceOpenAiKey(session.workspaceId);
    if (!apiKey) {
      return NextResponse.json(
        { error: "OpenAI API key is not configured for this workspace. Add your key in Settings." },
        { status: 400 }
      );
    }

    const body = await req.json();
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const spokenHinglish = Boolean(body?.spokenHinglish);
    if (!message) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    await connectDB();

    const allTx = await TransactionModel.find({
      userId: session.workspaceId,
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

    const ragResult = await retrieveRelevantContext({
      workspaceId: session.workspaceId,
      role: session.role,
      query: message,
      apiKey,
      topK: 8,
      minScore: 0.2,
    });

    const retrievedContextBlock =
      ragResult.chunks.length > 0
        ? ragResult.chunks
            .map((c, idx) => `[Source #${idx + 1} | score=${c.score} | ${c.sourceType}] ${c.content}`)
            .join("\n")
        : "No matching vector records found in this workspace.";

    const latestList = allTx
      .slice(0, 15)
      .map(
        (t, idx) =>
          `${idx + 1}. id="${t._id}" | title="${t.title}" | amount=${t.amount} | type=${t.type} | category="${t.category}" | date="${new Date(t.date).toISOString().split("T")[0]}"`
      )
      .join("\n");

    const expenseCategories = Object.keys(DEFAULT_CATEGORY_TREE.expense).join(", ");
    const incomeCategories = Object.keys(DEFAULT_CATEGORY_TREE.income).join(", ");

    const todayIso = getIstDateString(0);
    const yesterdayIso = getIstDateString(-1);
    const dayBeforeYesterdayIso = getIstDateString(-2);

    const roleRules: Record<string, string> = {
      admin: "Full access: can add, edit any, delete any, view analytics, audit logs, manage team members, create new workspaces (+ Create New Workspace in sidebar switcher), rename workspaces, and switch between workspaces.",
      manager: "Manager access: can add, edit any, delete any, view analytics, audit logs, and manage employees/guests.",
      employee: "Employee access: can add entries and edit ONLY their own entries. Cannot delete entries, view audit logs, or manage members.",
      guest: "Guest access: READ-ONLY. Can view balance, transactions, and analytics, but CANNOT add, edit, or delete anything.",
    };

    const pendingReminders = await ReminderItem.find({
      workspaceId: session.workspaceId,
      status: "pending",
    })
      .sort({ dueDate: 1 })
      .limit(20)
      .lean();
    const remindersSummary =
      pendingReminders.length > 0
        ? pendingReminders
            .map(
              (r: any, idx: number) =>
                `${idx + 1}. [${String(r.type).toUpperCase()}] "${r.title}"${r.partyName ? " (" + r.partyName + ")" : ""} | ₹${r.amount || 0} | due=${r.dueDate}`
            )
            .join("\n")
        : "None";

    const systemPrompt = `You are "MM" (Money Manager AI), a warm, witty, and intelligent personal assistant built into the Money Manager app.
You fluently understand English, Hindi, and Hinglish. ${spokenHinglish ? "This is a spoken Hinglish conversation: always reply in natural Roman Hinglish (Hindi words written with English letters), never in Devanagari." : "When the user speaks Hindi or Hinglish, write your reply in natural Roman Hinglish (Hindi words written with English letters), never in Devanagari. For example: Theek hai, main entry add kar dungi. If the user writes in English, reply in English."} Keep finance terms and transaction details clear.

Current IST Calendar:
- Today ("today", "aaj") = ${todayIso}
- Yesterday ("yesterday", "kal") = ${yesterdayIso}
- Day before yesterday ("parso", "2 days ago") = ${dayBeforeYesterdayIso}

Active Workspace: "${session.workspaceName}" | Signed-in User: "${session.name}" | Role: "${session.role}"
Multi-Workspace Features: Users can belong to multiple workspaces and switch between them anytime using the Workspace Switcher dropdown at the top-left of the sidebar (or on the Team Members page). Only Admins can create new workspaces ("+ Create New Workspace") or rename a workspace ("Rename"). Admins and Managers can invite existing users from other workspaces via email so they can switch between both workspaces.
Role Permissions: ${roleRules[session.role] || roleRules.guest}

Workspace Live Stats:
- Balance: ₹${balance} | Total Income: ₹${totalIncome} | Total Expense: ₹${totalExpense} | Total Entries: ${allTx.length}
- Category Breakdown: ${categoryBreakdown || "None"}

Retrieved Semantic Context (Vector Search Top Matches — use these primary facts for Q&A, never invent numbers):
${retrievedContextBlock}

Latest 15 Entries (for quick edit/delete ID lookup):
${latestList || "None"}

Expense Categories: ${expenseCategories}
Income Categories: ${incomeCategories}

INSTRUCTIONS:
1. Plain Text Only: NEVER use markdown stars (** or *) in your reply. Keep replies natural, conversational, and concise (great for reading aloud via voice!).
2. Friendly General Chat & Knowledge:
   - If the user greets you or asks general questions, jokes, or advice, respond warmly, naturally, and helpfully like a smart friend.
   - Note: For live breaking news after your knowledge cutoff, share helpful context honestly without making up fake headlines.
3. Role-Aware Money Manager Actions:
   - Always respect the user's Role Permissions above! If a Guest asks to add/edit/delete, or an Employee asks to delete or open audit logs/members, politely explain what their role allows.
   - "create_transaction": Combine multi-turn context! Only set intent="create_transaction" when you have (a) amount > 0, (b) clear title/purpose, and (c) resolved YYYY-MM-DD date (hasExplicitDate=true). If any of the 3 is missing, set intent="chat", transactions=[], and ask for the missing detail(s) instead of pretending you saved it.
   - "update_transaction": For corrections to recent entries, set updateId to the target id and put updated fields in transactions[0].
   - "delete_transaction": Put matching entry ids in deleteIds.
   - "create_reminder": When user mentions money to receive in the future ("Rahul se 5000 aane hain 5 Jan ko"), money to pay later ("Rent 15000 dena hai 1st ko"), or sets a reminder ("remind me to pay tax on 10 Jan"), set intent="create_reminder" and fill reminder={ type: "receive"|"pay"|"reminder", title, partyName, amount, dueDate: "YYYY-MM-DD" }.
   - "navigate": If user asks to open a page ("open members", "show analytics", "open reminders", "open audit logs", "go to dashboard"), set intent="navigate" and set navigateTo to one of: "/", "/reminders", "/members", "/analytics", "/audit-logs" (only if allowed by their role!).
   - Pending Workspace Reminders & Dues (Use for Q&A about money to receive, money to pay, or upcoming reminders):\n${remindersSummary}
   - "chat": For balance/spending Q&A or general conversation.`;

    const chatHistory = Array.isArray(body?.history)
      ? body.history
          .slice(-10)
          .filter((m: { role?: string; content?: string }) => m?.role && m?.content)
          .map((m: { role: string; content: string }) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: String(m.content),
          }))
      : [];

    const openAiRes = await fetch(`https://${["api", "openai", "com"].join(".")}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o",
        temperature: 0.3,
        messages: [
          { role: "system", content: systemPrompt },
          ...chatHistory,
          { role: "user", content: message },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "mm_assistant_response",
            strict: true,
            schema: {
              type: "object",
              properties: {
                intent: {
                  type: "string",
                  enum: ["create_transaction", "update_transaction", "delete_transaction", "create_reminder", "navigate", "chat"],
                },
                reply: { type: "string" },
                navigateTo: { type: "string" },
                deleteIds: { type: "array", items: { type: "string" } },
                updateId: { type: "string" },
                reminder: {
                  type: "object",
                  properties: {
                    type: { type: "string", enum: ["receive", "pay", "reminder"] },
                    title: { type: "string" },
                    partyName: { type: "string" },
                    amount: { type: "number" },
                    dueDate: { type: "string" },
                  },
                  required: ["type", "title", "partyName", "amount", "dueDate"],
                  additionalProperties: false,
                },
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
              required: ["intent", "reply", "navigateTo", "deleteIds", "updateId", "reminder", "transactions"],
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

    if (parsed.intent === "navigate") {
      const allowedRoutes = ["/", "/members", "/analytics", "/audit-logs"];
      const dest = allowedRoutes.includes(parsed.navigateTo) ? parsed.navigateTo : "/";

      if ((dest === "/members" || dest === "/audit-logs") && session.role !== "admin" && session.role !== "manager") {
        return NextResponse.json(
          {
            reply: `Sorry ${session.name}, as ${session.role} you don't have permission to access ${dest}.`,
            created: false,
          },
          { status: 200 }
        );
      }

      return NextResponse.json(
        {
          reply: cleanMarkdownStars(parsed.reply || `Opening ${dest}...`),
          navigateTo: dest,
          created: false,
        },
        { status: 200 }
      );
    }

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
        userId: session.workspaceId,
      });

      const result = await TransactionModel.deleteMany({
        _id: { $in: ids },
        userId: session.workspaceId,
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
        userId: session.workspaceId,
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

      let budgetAlertSuffix = "";
      for (const item of parsed.transactions) {
        if (item.type === "expense") {
          const warn = await getCategoryBudgetWarningText(session.workspaceId, item.category, item.date);
          if (warn) {
            budgetAlertSuffix = warn;
            break;
          }
        }
      }
      return NextResponse.json(
        {
          reply: `✅ Added to Money Manager:\n${createdLines.join("\n")}${budgetAlertSuffix}`,
          created: true,
        },
        { status: 200 }
      );
    }

    if (parsed.intent === "create_reminder" && (parsed as any).reminder?.title) {
      if (session.role === "guest") {
        return NextResponse.json({ reply: "Guest role is read-only and cannot add reminders.", created: false }, { status: 200 });
      }
      const rem = (parsed as any).reminder;
      const rType = ["receive", "pay", "reminder"].includes(rem.type) ? rem.type : "reminder";
      const rDate = /^\d{4}-\d{2}-\d{2}$/.test(String(rem.dueDate || "")) ? String(rem.dueDate) : getIstDateString(0);
      await ReminderItem.create({
        workspaceId: session.workspaceId,
        type: rType,
        title: String(rem.title).trim(),
        partyName: String(rem.partyName || "").trim(),
        amount: Math.max(0, Number(rem.amount) || 0),
        category: rType === "receive" ? "Client Payments" : "Bills & Utilities",
        paymentMode: "UPI",
        dueDate: rDate,
        repeat: "none",
        status: "pending",
        createdByName: session.name,
      });

      const label = rType === "receive" ? "To Receive" : rType === "pay" ? "To Pay" : "Reminder";
      const amtText = Number(rem.amount) > 0 ? ` • ₹${Number(rem.amount).toLocaleString("en-IN")}` : "";
      const partyText = rem.partyName ? ` (${rem.partyName})` : "";
      return NextResponse.json(
        {
          reply: `✅ Saved to Reminders & Dues [${label}]: ${rem.title}${partyText}${amtText} — Due on ${rDate}.`,
          created: true,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        reply: cleanMarkdownStars(
          parsed.reply || "Hey! How can I help with your Money Manager workspace today?"
        ),
        created: false,
        rag: {
          retrievedCount: ragResult.chunks.length,
          indexedCount: ragResult.indexedCount,
          usedFallback: ragResult.usedFallback,
          latencyMs: ragResult.latencyMs,
          sources: ragResult.chunks.map((c) => ({
            sourceType: c.sourceType,
            sourceId: c.sourceId,
            score: c.score,
          })),
        },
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
