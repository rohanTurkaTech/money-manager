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

function getIstDateInfo(offsetDays = 0): { iso: string; weekday: string } {
  const now = new Date();
  const istTime = new Date(
    now.getTime() + 5.5 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000
  );
  const iso = istTime.toISOString().split("T")[0];
  const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const weekday = weekdays[istTime.getUTCDay()];
  return { iso, weekday };
}

async function generateOpenAiSpeechBase64(apiKey: string, text: string): Promise<string> {
  try {
    const host = ["api", "openai", "com"].join(".");
    const ttsCtrl = new AbortController();
    const ttsTimer = setTimeout(() => ttsCtrl.abort(), 3500);
    const res = await fetch(`https://${host}/v1/audio/speech`, {
      signal: ttsCtrl.signal,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: "nova",
        speed: 1.08,
        input: text,
        instructions:
          "Speak in a light, youthful, energetic young Indian girl voice (around 19-20 years old) with a naturally higher, sweet, cheerful vocal tone—not a mature woman. Keep the speech fluid, smooth, and effortless with natural Indian Hindi/Hinglish pronunciation and zero awkward pauses.",
      }),
    });
    clearTimeout(ttsTimer);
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

    await connectDB();
    const { apiKey } = await resolveWorkspaceOpenAiKey(session.workspaceId);
    if (!apiKey) {
      return NextResponse.json(
        { error: "OpenAI API key is not configured for this workspace. Add your key in Settings." },
        { status: 400 }
      );
    }

    const host = ["api", "openai", "com"].join(".");
    const body = await req.json();
    const speakOnly = String(body?.speakOnly || "").trim();

    if (speakOnly) {
      const audioBase64 = await generateOpenAiSpeechBase64(apiKey, speakOnly);
      return NextResponse.json({ audioBase64 }, { status: 200 });
    }

    const transcribeOnly = Boolean(body?.transcribeOnly);
    const preTranscribedText = String(body?.preTranscribedText || "").trim();
    const audioBase64Input = String(body?.audioBase64 || "").trim();
    const mimeType = String(body?.mimeType || "audio/webm").trim();
    const previousDraft = String(body?.previousDraft || "").trim();
    const pendingDeleteId = String(body?.pendingDeleteId || "").trim();
    const isConfirming = Boolean(body?.isConfirming);
    const history = Array.isArray(body?.history) ? body.history.slice(-6) : [];

    let transcript = "";
    if (audioBase64Input && audioBase64Input.length >= 200) {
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
      "Haan, yes tum add kar do, delete kar do, edit kar do, nahi, burger, noodles, chai, lunch, marketing, rupaye, expense, income, aaj, kal, parso, aane wala kal, aane wala parso, 10 din pehle, UPI, cash, card."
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
    const latestPart = (whisperData?.text || "").trim();
    transcript = [preTranscribedText, latestPart].filter(Boolean).join(" ").trim();
    } else {
      transcript = preTranscribedText;
    }

    if (transcribeOnly) {
      return NextResponse.json({ transcript }, { status: 200 });
    }

    if (!transcript || transcript.length < 2) {
      const msg = "Main aapki baat nahi samajh pa rahi hoon, kripya dobara aur spasht bataiye.";
      const audioBase64 = await generateOpenAiSpeechBase64(apiKey, msg);
      return NextResponse.json({ error: msg, audioBase64 }, { status: 400 });
    }

    await connectDB();
    const allTx = await TransactionModel.find({
      userId: session.workspaceId,
    }).sort({ createdAt: -1, date: -1 });

    const today = getIstDateInfo(0);
    const yesterday = getIstDateInfo(-1);
    const dayBeforeYesterday = getIstDateInfo(-2);
    const tomorrow = getIstDateInfo(1);
    const dayAfterTomorrow = getIstDateInfo(2);
    const currentMonthPrefix = today.iso.slice(0, 7);

    const sumBy = (fn: (t: (typeof allTx)[number]) => boolean) =>
      allTx.filter(fn).reduce((s, t) => s + Number(t.amount || 0), 0);

    const txDateStr = (t: (typeof allTx)[number]) => new Date(t.date).toISOString().split("T")[0];

    const totalIncome = sumBy((t) => t.type === "income");
    const totalExpense = sumBy((t) => t.type === "expense");
    const balance = totalIncome - totalExpense;
    const todayExpense = sumBy((t) => t.type === "expense" && txDateStr(t) === today.iso);
    const todayIncome = sumBy((t) => t.type === "income" && txDateStr(t) === today.iso);
    const yesterdayExpense = sumBy((t) => t.type === "expense" && txDateStr(t) === yesterday.iso);
    const yesterdayIncome = sumBy((t) => t.type === "income" && txDateStr(t) === yesterday.iso);
    const monthExpense = sumBy((t) => t.type === "expense" && txDateStr(t).startsWith(currentMonthPrefix));
    const monthIncome = sumBy((t) => t.type === "income" && txDateStr(t).startsWith(currentMonthPrefix));

    const ragResult = await retrieveRelevantContext({
      workspaceId: session.workspaceId,
      role: session.role,
      query: transcript,
      apiKey,
      topK: 6,
      minScore: 0.2,
    });

    const ragSummary =
      ragResult.chunks.length > 0
        ? ragResult.chunks.map((c, idx) => `[RAG #${idx + 1} | score=${c.score}] ${c.content}`).join("\n")
        : "None";

    const recentSummary = allTx
      .slice(0, 20)
      .map(
        (t, idx) =>
          `${idx + 1}. id="${t._id}" | ${t.type} | "${t.title}" | ₹${t.amount} | cat="${t.category}" | sub="${t.subCategory || ""}" | mode="${t.paymentMode}" | date="${txDateStr(t)}" | by="${t.createdByName || "Unknown"}" (ownerId="${t.createdById || ""}")`
      )
      .join("\n");

    const pendingReminders = await ReminderItem.find({ workspaceId: session.workspaceId, status: "pending" }).sort({ dueDate: 1 }).limit(15).lean();
    const remindersListText = pendingReminders.length > 0
      ? pendingReminders.map((r: any, i: number) => `${i + 1}. [${String(r.type).toUpperCase()}] "${r.title}"${r.partyName ? " (" + r.partyName + ")" : ""} | ₹${r.amount || 0} | due="${r.dueDate}"`).join("\n")
      : "None";
    const expenseTree = JSON.stringify(DEFAULT_CATEGORY_TREE.expense);
    const incomeTree = JSON.stringify(DEFAULT_CATEGORY_TREE.income);

    const historyText = history.length
      ? history.map((h: { role: string; text: string }) => `${h.role}: ${h.text}`).join("\n")
      : "None";

    const prompt = `You are "MM", a sharp, polite FEMALE personal financial voice assistant for Money Manager.
CRITICAL GRAMMAR RULE: You are strictly FEMALE. In Hindi/Hinglish, ALWAYS use feminine verb endings ("samajh sakti hoon", "kar rahi hoon", "bata sakti hoon", "karti hoon", "dekh rahi hoon"). NEVER use masculine endings like "sakta", "karta", or "raha".
Always write "spokenReply" in natural, warm, everyday Roman Hinglish (if user spoke Hinglish/Hindi) or natural conversational English (if user spoke English). Avoid stiff, robotic, or repetitive IVR phrasing—talk like a smart, caring human colleague (e.g., instead of "Haan ya Nahi bolein", say "Toh kya main isse save kar doon?" or "Add kar doon isse?"). Never use Urdu or Devanagari script.

Active Workspace: "${session.workspaceName}" | Current User: "${session.name}" | User ID: "${session.userId}" | Role: "${session.role}"
MULTI-WORKSPACE KNOWLEDGE: Users can belong to multiple workspaces and switch between them using the top-left Workspace Switcher dropdown in the sidebar. Only Admins can create a new workspace ("+ Create New Workspace") or rename a workspace. Every workspace has completely isolated transactions and stats.
ROLE PERMISSIONS (ENFORCE STRICTLY):
- "admin" & "manager": Full access to add, edit any entry, delete any entry, view analytics, audit logs, and members.
- "employee": Can ONLY add entries and edit entries where ownerId=="${session.userId}" (or by=="${session.name}" only when ownerId is empty). CANNOT delete ANY transaction and CANNOT open /audit-logs or /members. If Employee asks to delete, set action="answer" and say: "Sorry sir, aap Employee role mein hain aur Employees ko transactions delete karne ki permission nahi hai. Sirf Admin ya Manager hi delete kar sakte hain."
- "guest": READ-ONLY. Cannot add, edit, or delete anything.

EXACT IST CALENDAR REFERENCE (Compute ANY past or future relative date accurately!):
- Today ("aaj", "today") = ${today.iso} (${today.weekday})
- Yesterday ("beeta kal", "kal", "yesterday") = ${yesterday.iso} (${yesterday.weekday})
- Day before yesterday ("beeta parso", "parso", "2 din pehle") = ${dayBeforeYesterday.iso} (${dayBeforeYesterday.weekday})
- Tomorrow ("aane wala kal", "tomorrow") = ${tomorrow.iso} (${tomorrow.weekday})
- Day after tomorrow ("aane wala parso", "2 din baad") = ${dayAfterTomorrow.iso} (${dayAfterTomorrow.weekday})
- Relative offsets: "aaj se 10 din pehle" -> subtract 10 days from ${today.iso}; "10 din baad" -> add 10 days to ${today.iso}.

PRE-COMPUTED EXACT WORKSPACE TOTALS (Use these exact numbers for Q&A):
- Net Balance: ₹${balance} | Overall Income: ₹${totalIncome} | Overall Expense: ₹${totalExpense}
- Today (${today.iso}): Expense = ₹${todayExpense} | Income = ₹${todayIncome}
- Yesterday (${yesterday.iso}): Expense = ₹${yesterdayExpense} | Income = ₹${yesterdayIncome}
- This Month (${currentMonthPrefix}): Expense = ₹${monthExpense} | Income = ₹${monthIncome}

Retrieved Semantic Context (Vector Search Top Matches — prioritize for Q&A):
${ragSummary}

Pending Reminders & Dues (Isolated from main transactions until marked Done):
${remindersListText}

Recent Database Entries (Item #1 is newest):
${recentSummary || "None"}

Valid Expense Categories: ${expenseTree}
Valid Income Categories: ${incomeTree}

Conversation History:
${historyText}
Current Unsaved Form Draft: ${previousDraft || "None"}
Pending Delete Target ID: ${pendingDeleteId || "None"}
CONFIRMATION STAGE ACTIVE: ${isConfirming}
Latest User Speech: "${transcript}"

DECISION RULES:
1. When CONFIRMATION STAGE ACTIVE is true:
   - If Pending Delete Target ID is present:
     * User agrees ("haan", "yes", "delete kar do", "kar do") -> confirmDecision="yes", action="delete_now", targetId="${pendingDeleteId}", spokenReply="Ji sir! Transaction delete kar di hai."
     * User refuses ("no", "nahi", "cancel") -> confirmDecision="no", action="answer", spokenReply="Thik hai sir, delete cancel kar diya hai."
   - If Current Unsaved Form Draft is present:
     * User agrees ("haan", "yes", "add kar do", "save", "bilkul", "kar do", "theek hai") -> confirmDecision="yes", action="save_now", copy all fields from Current Unsaved Form Draft, spokenReply="Ji sir! [amount] rupaye [description] add kar diya hai. Dhanyavaad!"
     * User refuses ("no", "nahi", "cancel") -> confirmDecision="no", action="answer", spokenReply="Thik hai sir, cancel kar diya hai."
     * User modifies something ("nahi burger nahi noodles ke", "UPI nahi cash se") -> confirmDecision="modify", action="fill_form", merge with Current Unsaved Form Draft, and ask confirmation again.
2. When CONFIRMATION STAGE ACTIVE is false (confirmDecision="none"):
   - "confirm_delete": Check Role first! If employee/guest, set action="answer" and refuse politely. If admin/manager, find matching entry id, set action="confirm_delete", targetId, and ask: "Kya aap sach mein [amount] rupaye wali [title] entry delete karna chahte hain? Haan ya Nahi bolein."
   - "edit_existing": Edit an ALREADY SAVED entry (enforce role & ownership!).
   - "fill_form": NEVER guess missing fields! Check ALL 5 items across user speech + Current Unsaved Form Draft: (a) amount > 0, (b) clear description, (c) explicit date resolved to YYYY-MM-DD, (d) explicit paymentMode (UPI, Cash, Card, Bank), (e) valid category. Put any missing field name in missingFields, fill partial known fields, and ask ONLY for the missing item(s) in feminine Hinglish/English! ONLY when missingFields is empty, ask final confirmation.
   - "add_reminder": ANY future transaction ("aayegi", "aayenge", "aane hain", "kharch hoga", "dena hai", "income aayegi", "kal/parso/1 tarikh ko payment aayegi/deni hai") MUST use action="add_reminder" (NEVER fill_form/save_now!).
     * MANDATORY 3 FIELDS FOR FUTURE REMINDERS: (1) amount > 0, (2) source/counterparty (kahan se aayegi ya kisko deni hai), and (3) explicit due date resolved to YYYY-MM-DD.
     * Payment mode is OPTIONAL for reminders—default paymentMode="UPI" if user did not specify one. Do NOT ask for paymentMode!
     * If ANY of the 3 mandatory fields (amount, counterparty/source, or due date) is missing across user speech + Current Unsaved Form Draft, set action="fill_form", confirmDecision="none", fill known fields, list missing items in missingFields, and ask ONLY for the missing item(s) in natural feminine Hinglish (e.g., "Yeh payment kis tareekh ko aayegi aur kahan se aayegi?").
     * Once all 3 mandatory fields (amount, source/party, date) are present, set confirmDecision="none", action="add_reminder", type="income" (for receive) or "expense" (for pay), paymentMode="UPI" (unless specified), description="Title (PartyName)", missingFields=[], and spokenReply="Ji sir! Reminders & Dues mein reminder laga diya hai: [description] (₹[amount], due [date]).".
   - "navigate": Open "/", "/reminders", "/members", "/analytics", or "/audit-logs" (enforce role access!).
   - "answer": Answer Q&A using PRE-COMPUTED EXACT WORKSPACE TOTALS and Recent Database Entries.`;

    const gptRes = await fetch(`https://${host}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o",
        temperature: 0.15,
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
                  enum: ["fill_form", "save_now", "add_reminder", "edit_existing", "confirm_delete", "delete_now", "navigate", "answer"],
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

    if (
      result.confirmDecision === "yes" &&
      result.action === "save_now" &&
      (!result.date || !result.paymentMode || result.amount <= 0 || !result.description)
    ) {
      result.confirmDecision = "modify";
      result.action = "fill_form";
      result.spokenReply =
        "Sorry sir, abhi saari details poori nahi hui hain. Kripya date aur payment mode (UPI, Cash, ya Card) bhi bataiye.";
    } else if (
      result.confirmDecision === "yes" &&
      result.action === "save_now" &&
      result.amount > 0 &&
      result.description
    ) {
      if (session.role === "guest") {
        result.spokenReply = "Sorry sir, Guest role mein entry add karne ki permission nahi hai.";
      } else {
        const cleanDate = result.date.trim();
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
          paymentMode: result.paymentMode.trim(),
          date: isNaN(txDateObj.getTime()) ? new Date() : txDateObj,
          createdById: session.userId,
          createdByName: session.name,
          createdByRole: session.role,
        });

        await AuditLog.create({
          workspaceId: session.workspaceId,
          action: "CREATE",
          summary: `Added ${created.type}: "${created.title}" (₹${created.amount}) via AI Assistant Voice`,
          afterData: `${created.title} • ₹${created.amount} • ${created.category} • ${created.paymentMode}`,
          actorName: session.name,
          actorRole: session.role,
        });
        dbChanged = true;
      }
    }

    if (result.action === "add_reminder" && result.description) {
      if (session.role === "guest") {
        result.spokenReply = "Sorry sir, Guest role mein reminders add karne ki permission nahi hai.";
      } else {
        const cleanDate = (result.date || "").trim();
        const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(cleanDate) ? cleanDate : today.iso;
        const rType = result.type === "income" ? "receive" : Number(result.amount) > 0 ? "pay" : "reminder";
        await ReminderItem.create({
          workspaceId: session.workspaceId,
          type: rType,
          title: result.description.trim(),
          partyName: "",
          amount: Math.max(0, Number(result.amount) || 0),
          category: result.category?.trim() || (rType === "receive" ? "Client Payments" : "Bills & Utilities"),
          paymentMode: result.paymentMode?.trim() || "UPI",
          dueDate,
          repeat: "none",
          status: "pending",
          createdByName: session.name,
        });
        dbChanged = true;
      }
    }

    if (result.action === "delete_now" && result.targetId) {
      if (session.role !== "admin" && session.role !== "manager") {
        result.spokenReply =
          session.role === "guest"
            ? "Sorry sir, Guest role sirf read-only hai. Aap transactions delete nahi kar sakte."
            : "Sorry sir, aap Employee role mein hain aur Employees ko transactions delete karne ki permission nahi hai.";
      } else {
        const toDel = await TransactionModel.findOne({
          _id: result.targetId,
          userId: session.workspaceId,
        });
        if (toDel) {
          await TransactionModel.deleteOne({ _id: toDel._id });
          await AuditLog.create({
            workspaceId: session.workspaceId,
            action: "DELETE",
            summary: `Deleted ${toDel.type}: "${toDel.title}" (₹${toDel.amount}) via AI Assistant Voice`,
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
          userId: session.workspaceId,
        });
        if (existing) {
          const isOwnerById =
            existing.createdById && existing.createdById.toString() === session.userId;
          const isOwnerByName =
            !existing.createdById && existing.createdByName === session.name;
          const isOwner = Boolean(isOwnerById || isOwnerByName);
          if (session.role === "employee" && !isOwner) {
            result.spokenReply = `Sorry sir, yeh entry ${existing.createdByName || "kisi aur member"} ne add ki hai. Employee sirf apni entry hi edit kar sakti hai.`;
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
              summary: `Edited ${existing.type}: "${existing.title}" via AI Assistant Voice`,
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

    if (dbChanged && result.type === "expense" && result.category) {
      const warn = await getCategoryBudgetWarningText(session.workspaceId, result.category, result.date);
      if (warn) {
        result.spokenReply = result.spokenReply + " " + warn.replace(/\n+/g, " ").trim();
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
