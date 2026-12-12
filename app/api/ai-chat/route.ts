import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";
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
        { error: "OPENAI_API_KEY is missing in .env (restart server after adding)." },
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
    }).sort({ date: -1, createdAt: -1 });

    const totalIncome = recentTx
      .filter((t) => t.type === "income")
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalExpense = recentTx
      .filter((t) => t.type === "expense")
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const balance = totalIncome - totalExpense;

    const expenseCategories = Object.keys(DEFAULT_CATEGORY_TREE.expense).join(", ");
    const incomeCategories = Object.keys(DEFAULT_CATEGORY_TREE.income).join(", ");
    const todayIso = new Date().toISOString().split("T")[0];

    const systemPrompt = `You are a Money Manager AI assistant. Respond ONLY with a valid JSON object.
Current date: ${todayIso}.
Workspace stats: Balance = ₹${balance}, Total Income = ₹${totalIncome}, Total Expense = ₹${totalExpense}, Entries = ${recentTx.length}.
Expense Categories: ${expenseCategories}
Income Categories: ${incomeCategories}

Return JSON strictly in this format:
{
  "intent": "create_transaction" | "chat",
  "reply": "short helpful message",
  "transaction": {
    "type": "expense" | "income",
    "amount": number,
    "title": "clean item description",
    "category": "best matching category from list",
    "subCategory": "sub-category if mentioned else empty string",
    "paymentMode": "UPI | Cash | Card | Bank Transfer | Cheque | custom",
    "date": "YYYY-MM-DD"
  }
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
        temperature: 0.2,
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
      console.error("OPENAI API ERROR:", errMsg);
      return NextResponse.json({ error: `OpenAI Error: ${errMsg}` }, { status: 502 });
    }

    const openAiData = await openAiRes.json();
    const content = openAiData.choices?.[0]?.message?.content || "{}";
    const parsed = JSON.parse(content);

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

      const tx = parsed.transaction;
      if (!tx || !tx.amount || Number(tx.amount) <= 0) {
        return NextResponse.json(
          {
            reply: "Please mention a valid amount, e.g. '20 rs spent on electronics via UPI'.",
            created: false,
          },
          { status: 200 }
        );
      }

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

      return NextResponse.json(
        {
          reply: `✅ Added ${saved.type}: ${saved.title} — ₹${saved.amount.toLocaleString("en-IN")} (${saved.category}${saved.subCategory ? ` › ${saved.subCategory}` : ""} • ${saved.paymentMode})`,
          created: true,
          transaction: saved,
        },
        { status: 201 }
      );
    }

    return NextResponse.json({ reply: parsed.reply || "How can I help?", created: false }, { status: 200 });
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Unknown error";
    console.error("AI CHAT ROUTE ERROR:", errMsg);
    return NextResponse.json({ error: `AI Error: ${errMsg}` }, { status: 500 });
  }
}
