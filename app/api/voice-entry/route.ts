import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TransactionModel } from "@/models/Transaction";
import AuditLog from "@/models/AuditLog";
import { getAuthSession } from "@/lib/auth";
import { DEFAULT_CATEGORY_TREE } from "@/lib/categories";

function getIstDateString(offsetDays = 0): string {
  const now = new Date();
  const istTime = new Date(
    now.getTime() + 5.5 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000
  );
  return istTime.toISOString().split("T")[0];
}

async function generateOpenAiSpeechBase64(apiKey: string, text: string): Promise<string> {
  try {
    const host = ["api", "openai", "com"].join(".");
    const res = await fetch(`https://${host}/v1/audio/speech`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "tts-1-hd",
        voice: "shimmer",
        input: text,
      }),
    });
    if (!res.ok) return "";
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:audio/mpeg;base64,${buf.toString("base64")}`;
  } catch {
    return "";
  }
}

export async function POST(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({ error: "OPENAI_API_KEY is missing." }, { status: 500 });
    }

    const host = ["api", "openai", "com"].join(".");
    const body = await req.json();
    const speakOnly = String(body?.speakOnly || "").trim();

    if (speakOnly) {
      const audioBase64 = await generateOpenAiSpeechBase64(apiKey, speakOnly);
      return NextResponse.json({ audioBase64 }, { status: 200 });
    }

    const audioBase64Input = String(body?.audioBase64 || "").trim();
    const mimeType = String(body?.mimeType || "audio/webm").trim();
    const previousDraft = String(body?.previousDraft || "").trim();
    const pendingDeleteId = String(body?.pendingDeleteId || "").trim();
    const isConfirming = Boolean(body?.isConfirming);
    const history = Array.isArray(body?.history) ? body.history.slice(-6) : [];

    if (!audioBase64Input || audioBase64Input.length < 200) {
      const msg = "Main aapki baat nahi samajh pa rahi hoon, kripya dobara aur spasht bataiye.";
      const audioBase64 = await generateOpenAiSpeechBase64(apiKey, msg);
      return NextResponse.json({ error: msg, audioBase64 }, { status: 400 });
    }

    const pureBase64 = audioBase64Input.includes(",")
      ? audioBase64Input.split(",")[1]
      : audioBase64Input;
    const audioBuffer = Buffer.from(pureBase64, "base64");
    const fileForOpenAi = new File([audioBuffer], "voice-entry.webm", { type: mimeType });

    const whisperForm = new FormData();
    whisperForm.append("file", fileForOpenAi);
    whisperForm.append("model", "whisper-1");
    whisperForm.append("language", "en");
    whisperForm.append(
      "prompt",
      "Haan, yes tum add kar do, delete kar do, edit kar do, nahi, burger, noodles, chai, lunch, marketing, rupaye, expense, income, aaj, kal, parso, UPI, cash, card."
    );

    const whisperRes = await fetch(`https://${host}/v1/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: whisperForm,
    });

    if (!whisperRes.ok) {
      return NextResponse.json({ error: `Whisper HTTP ${whisperRes.status}` }, { status: 502 });
    }

    const whisperData = await whisperRes.json();
    const transcript = (whisperData?.text || "").trim();

    if (!transcript || transcript.length < 2) {
      const msg = "Main aapki baat nahi samajh pa rahi hoon, kripya dobara aur spasht bataiye.";
      const audioBase64 = await generateOpenAiSpeechBase64(apiKey, msg);
      return NextResponse.json({ error: msg, audioBase64 }, { status: 400 });
    }

    await connectDB();
    const allTx = await TransactionModel.find({
      userId: { $in: [session.workspaceId, session.userId] },
    }).sort({ createdAt: -1, date: -1 });

    const todayIso = getIstDateString(0);
    const yesterdayIso = getIstDateString(-1);
    const dayBeforeYesterdayIso = getIstDateString(-2);

    const totalIncome = allTx.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalExpense = allTx.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount || 0), 0);
    const balance = totalIncome - totalExpense;

    const recentSummary = allTx
      .slice(0, 40)
      .map(
        (t, idx) =>
          `${idx + 1}. id="${t._id}" | ${t.type} | "${t.title}" | ₹${t.amount} | cat="${t.category}" | mode="${t.paymentMode}" | date="${new Date(t.date).toISOString().split("T")[0]}" | by="${t.createdByName || "Unknown"}" (ownerId="${t.createdById || ""}")`
      )
      .join("\n");

    const expenseTree = JSON.stringify(DEFAULT_CATEGORY_TREE.expense);
    const incomeTree = JSON.stringify(DEFAULT_CATEGORY_TREE.income);

    const historyText = history.length
      ? history.map((h: { role: string; text: string }) => `${h.role}: ${h.text}`).join("\n")
      : "None";

    const prompt = `You are "MM", an intelligent, polite female personal financial voice assistant ("karti hoon / sakti hoon") for Money Manager.
Current User: "${session.name}" | User ID: "${session.userId}" | Role: "${session.role}"

STRICT ROLE PERMISSIONS (ENFORCE HONESTLY):
- "admin" & "manager": Full access to add, edit any entry, delete any entry, view analytics, audit logs, and members.
- "employee": Can ONLY add entries and edit entries where ownerId=="${session.userId}" or by=="${session.name}". CANNOT delete ANY transaction (even their own!) and CANNOT open /audit-logs or /members. If an Employee asks to delete, set action="answer" and politely say: "Sorry sir, aap Employee role mein hain aur Employees ko transactions delete karne ki permission nahi hai. Sirf Admin ya Manager hi delete kar sakte hain."
- "guest": READ-ONLY. CANNOT add, edit, or delete anything. Politely refuse any write/delete request.

IST Calendar:
- Today ("aaj", "today") = ${todayIso}
- Yesterday ("kal", "yesterday") = ${yesterdayIso}
- Day before yesterday ("parso") = ${dayBeforeYesterdayIso}

Workspace Live Stats:
- Net Balance: ₹${balance} | Total Income: ₹${totalIncome} | Total Expense: ₹${totalExpense}
Recent Entries (Item #1 is newest):
${recentSummary || "None"}

Valid Expense Categories: ${expenseTree}
Valid Income Categories: ${incomeTree}

Conversation Context:
${historyText}
Current Unsaved Form Draft: ${previousDraft || "None"}
Pending Delete Target ID: ${pendingDeleteId || "None"}
CONFIRMATION STAGE ACTIVE: ${isConfirming}
Latest User Speech: "${transcript}"

INSTRUCTIONS:
1. Language Mirroring: Always write "spokenReply" in clean Roman Hinglish (if user spoke Hinglish/Hindi) or clean English (if user spoke English). Never use Urdu or Devanagari script.
2. When CONFIRMATION STAGE ACTIVE is true:
   - If Pending Delete Target ID is present:
     * If user agrees ("haan", "yes", "delete kar do", "kar do", "confirm") -> set confirmDecision="yes", action="delete_now", targetId="${pendingDeleteId}", and set spokenReply="Ji sir! Transaction delete kar diya hai."
     * If user refuses ("no", "nahi", "cancel") -> set confirmDecision="no", action="answer", spokenReply="Thik hai sir, delete cancel kar diya hai."
   - If Current Unsaved Form Draft is present:
     * If user agrees ("haan", "yes", "add kar do", "save", "bilkul", "kar do", "theek hai") -> set confirmDecision="yes", action="save_now", copy all fields from Current Unsaved Form Draft, and set spokenReply="Ji sir! [amount] rupaye [description] add kar diya hai. Dhanyavaad!"
     * If user refuses ("no", "nahi", "cancel") -> set confirmDecision="no", action="answer", spokenReply="Thik hai sir, cancel kar diya hai."
     * If user modifies something ("nahi burger nahi noodles ke") -> set confirmDecision="modify", action="fill_form", merge with Current Unsaved Form Draft, and ask confirmation again.
3. When CONFIRMATION STAGE ACTIVE is false (set confirmDecision="none"):
   - "confirm_delete": User wants to delete an entry. First check Role! If role is "employee" or "guest", set action="answer" and politely explain they do NOT have delete permission! If role is "admin" or "manager", find matching entry id in Recent Entries, set action="confirm_delete", targetId, and ask: "Kya aap sach mein [amount] rupaye wali [title] entry delete karna chahte hain? Haan ya Nahi bolein."
   - "edit_existing": User wants to edit an ALREADY SAVED entry. Check Role & Ownership! If employee tries to edit someone else's entry, refuse politely. Otherwise set action="edit_existing", targetId, updated fields, and confirm update.
   - "fill_form": User wants to add a new entry (or is pointing out they did not give a date/mode).
     * NEVER default or guess date or paymentMode! If date is not explicitly given yet, set date="" and add "date" to missingFields. If paymentMode is not explicitly given yet, set paymentMode="" and add "paymentMode" to missingFields. If amount <= 0, set amount=0 and add "amount" to missingFields. If description is unclear, set description="" and add "description" to missingFields.
     * ONLY when missingFields is completely empty (all 4: amount, description, date, paymentMode are explicitly provided): ask final confirmation ("Thik hai sir, maine [amount] rupaye [description] ([paymentMode], [date]) form mein bhar diya hai. Kya main ise save kar doon? Haan ya Nahi bolein.").
   - "navigate": User wants to open a page ("/", "/members", "/analytics", "/audit-logs"). Enforce role access!
   - "answer": User asks a financial Q&A ("aaj ke expense kitne hue", "balance kya hai") or casual chat. Calculate accurately and speak the exact answer.`;

    const gptRes = await fetch(`https://${host}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o",
        temperature: 0.2,
        messages: [{ role: "user", content: prompt }],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "voice_agent_pro",
            strict: true,
            schema: {
              type: "object",
              properties: {
                confirmDecision: { type: "string", enum: ["yes", "no", "modify", "none"] },
                action: {
                  type: "string",
                  enum: ["fill_form", "save_now", "edit_existing", "confirm_delete", "delete_now", "navigate", "answer"],
                },
                targetId: { type: "string" },
                navigateTo: { type: "string" },
                type: { type: "string", enum: ["expense", "income"] },
                amount: { type: "number" },
                date: { type: "string" },
                category: { type: "string" },
                subCategory: { type: "string" },
                description: { type: "string" },
                paymentMode: { type: "string" },
                missingFields: { type: "array", items: { type: "string" } },
                spokenReply: { type: "string" },
              },
              required: [
                "confirmDecision",
                "action",
                "targetId",
                "navigateTo",
                "type",
                "amount",
                "date",
                "category",
                "subCategory",
                "description",
                "paymentMode",
                "missingFields",
                "spokenReply",
              ],
              additionalProperties: false,
            },
          },
        },
      }),
    });

    if (!gptRes.ok) {
      return NextResponse.json({ error: `GPT HTTP ${gptRes.status}` }, { status: 502 });
    }

    const gptData = await gptRes.json();
    const result = JSON.parse(gptData.choices[0].message.content);
    let dbChanged = false;

    if (result.confirmDecision === "yes" && result.action === "save_now" && (!result.date || !result.paymentMode || result.amount <= 0 || !result.description)) {
      result.confirmDecision = "modify";
      result.action = "fill_form";
      result.spokenReply = "Sorry sir, abhi saari details poori nahi hui hain. Kripya date aur payment mode (UPI, Cash, ya Card) bhi bataiye.";
    } else if (result.confirmDecision === "yes" && result.action === "save_now" && result.amount > 0 && result.description) {
      if (session.role === "guest") {
        result.spokenReply = "Sorry sir, Guest role mein entry add karne ki permission nahi hai.";
      } else {
        const cleanDate = (result.date || todayIso).trim();
        const txDateObj = /^\d{4}-\d{2}-\d{2}$/.test(cleanDate)
          ? new Date(`${cleanDate}T12:00:00.000Z`)
          : new Date();

        const created = await TransactionModel.create({
          userId: session.workspaceId,
          title: result.description.trim(),
          description: result.description.trim(),
          amount: Number(result.amount),
          type: result.type === "income" ? "income" : "expense",
          category: result.category?.trim() || "General",
          subCategory: result.subCategory?.trim() || "",
          subSubCategory: "",
          paymentMode: result.paymentMode?.trim() || "UPI",
          date: isNaN(txDateObj.getTime()) ? new Date() : txDateObj,
          createdById: session.userId,
          createdByName: session.name,
          createdByRole: session.role,
        });

        await AuditLog.create({
          workspaceId: session.workspaceId,
          action: "CREATE",
          summary: `Added ${created.type}: "${created.title}" (₹${created.amount}) via Hey MM Voice`,
          afterData: `${created.title} • ₹${created.amount} • ${created.category} • ${created.paymentMode}`,
          actorName: session.name,
          actorRole: session.role,
        });
        dbChanged = true;
      }
    }

    if (result.action === "delete_now" && result.targetId) {
      if (session.role !== "admin" && session.role !== "manager") {
        result.spokenReply =
          "Sorry sir, aap Employee role mein hain aur Employees ko transactions delete karne ki permission nahi hai.";
      } else {
        const toDel = await TransactionModel.findOne({
          _id: result.targetId,
          userId: { $in: [session.workspaceId, session.userId] },
        });
        if (toDel) {
          await TransactionModel.deleteOne({ _id: toDel._id });
          await AuditLog.create({
            workspaceId: session.workspaceId,
            action: "DELETE",
            summary: `Deleted ${toDel.type}: "${toDel.title}" (₹${toDel.amount}) via Hey MM Voice`,
            beforeData: `${toDel.title} • ₹${toDel.amount} • ${toDel.category} • ${toDel.paymentMode}`,
            actorName: session.name,
            actorRole: session.role,
          });
          dbChanged = true;
        } else {
          result.spokenReply = "Sorry sir, woh transaction database mein nahi mili.";
        }
      }
    }

    if (result.action === "edit_existing" && result.targetId) {
      if (session.role === "guest") {
        result.spokenReply = "Sorry sir, Guest role mein entries edit karne ki permission nahi hai.";
      } else {
        const existing = await TransactionModel.findOne({
          _id: result.targetId,
          userId: { $in: [session.workspaceId, session.userId] },
        });
        if (existing) {
          const isOwner =
            existing.createdById?.toString() === session.userId ||
            existing.createdByName === session.name;
          if (session.role === "employee" && !isOwner) {
            result.spokenReply = `Sorry sir, yeh entry ${existing.createdByName || "kisi aur member"} ne add ki hai. Employee sirf apni entry hi edit kar sakta hai.`;
          } else {
            const beforeSnap = `${existing.title} • ₹${existing.amount} • ${existing.category} • ${existing.paymentMode}`;
            if (result.description) {
              existing.title = result.description;
              existing.description = result.description;
            }
            if (result.amount > 0) existing.amount = result.amount;
            if (result.type === "income" || result.type === "expense") existing.type = result.type;
            if (result.category) existing.category = result.category;
            if (result.subCategory) existing.subCategory = result.subCategory;
            if (result.paymentMode) existing.paymentMode = result.paymentMode;
            if (result.date && /^\d{4}-\d{2}-\d{2}$/.test(result.date)) {
              existing.date = new Date(`${result.date}T12:00:00.000Z`);
            }
            existing.updatedByName = session.name;
            existing.updatedByRole = session.role;
            await existing.save();

            await AuditLog.create({
              workspaceId: session.workspaceId,
              action: "UPDATE",
              summary: `Edited ${existing.type}: "${existing.title}" via Hey MM Voice`,
              beforeData: beforeSnap,
              afterData: `${existing.title} • ₹${existing.amount} • ${existing.category} • ${existing.paymentMode}`,
              actorName: session.name,
              actorRole: session.role,
            });
            dbChanged = true;
          }
        }
      }
    }

    const audioBase64 = await generateOpenAiSpeechBase64(apiKey, result.spokenReply);
    return NextResponse.json(
      { transcript, extracted: result, dbChanged, audioBase64 },
      { status: 200 }
    );
  } catch (error) {
    console.error("VOICE ENTRY ERROR:", error);
    return NextResponse.json(
      { error: "Server error while processing voice input." },
      { status: 500 }
    );
  }
}
