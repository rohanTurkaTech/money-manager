"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";

interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  text: string;
}

interface AiExpenseChatbotProps {
  darkMode: boolean;
  onTransactionAdded: () => void;
}

export default function AiExpenseChatbot({
  darkMode,
  onTransactionAdded,
}: AiExpenseChatbotProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const speakReply = async (replyText: string) => {
    if (!voiceEnabled || !replyText.trim()) return;
    try {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      const res = await fetch("/api/voice-entry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ speakOnly: replyText.slice(0, 450) }),
      });
      const json = await res.json();
      if (json?.audioBase64) {
        const audio = new Audio(json.audioBase64);
        audioRef.current = audio;
        audio.play().catch(() => {});
      }
    } catch {}
  };
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      sender: "ai",
      text: "Hi! Tell me any expense or income in natural language, or ask about your balance & spending—I'll handle it for you.",
    },
  ]);

  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
    if (open) setTimeout(() => inputRef.current?.focus(), 60);
  }, [messages, open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey || e.altKey) && (e.code === "KeyK" || e.key.toLowerCase() === "k" || e.key === "˚")) {
        e.preventDefault();
        setOpen(true);
        setTimeout(() => inputRef.current?.focus(), 60);
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = { id: Date.now().toString(), sender: "user", text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          history: messages.slice(-8).map((m) => ({
            role: m.sender === "user" ? "user" : "assistant",
            content: m.text,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [...prev, { id: `${Date.now()}-err`, sender: "ai", text: `⚠️ ${data.error || "Something went wrong."}` }]);
        return;
      }
      const replyText = data.reply || "Done!";
      setMessages((prev) => [...prev, { id: `${Date.now()}-ai`, sender: "ai", text: replyText }]);
      speakReply(replyText);
      if (data.created) onTransactionAdded();
      if (data.navigateTo) setTimeout(() => router.push(data.navigateTo), 700);
    } catch {
      setMessages((prev) => [...prev, { id: `${Date.now()}-net`, sender: "ai", text: "⚠️ Network error while contacting AI assistant." }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end">
      {open && (
        <div
          className={
            "mb-3 w-80 sm:w-96 rounded-2xl border shadow-xl overflow-hidden flex flex-col " +
            (darkMode ? "bg-slate-900 border-slate-700 text-slate-100" : "bg-[#FAF9F6] border-stone-200 text-stone-800")
          }
        >
          <div className="px-4 py-3 bg-teal-700 text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-base">🤖</span>
              <div>
                <p className="text-xs font-bold leading-none">Money Manager AI</p>
                <p className="text-[10px] text-teal-100 mt-0.5">Opt/Alt+K or Cmd/Ctrl+K • Esc to close</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                title={voiceEnabled ? "Mute AI voice replies" : "Unmute AI voice replies"}
                onClick={() => {
                  const next = !voiceEnabled;
                  setVoiceEnabled(next);
                  if (!next && audioRef.current) {
                    audioRef.current.pause();
                    audioRef.current = null;
                  }
                }}
                className="text-xs font-semibold px-2 py-1 rounded-lg bg-teal-800/70 hover:bg-teal-800 cursor-pointer"
              >
                {voiceEnabled ? "🔊" : "🔇"}
              </button>
              <button type="button" onClick={() => setOpen(false)} className="text-xs font-bold px-2 py-1 rounded-lg hover:bg-teal-800 cursor-pointer">
                ✕
              </button>
            </div>
          </div>

          <div className="p-3.5 h-72 overflow-y-auto space-y-2.5 text-xs">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.sender === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={
                    "max-w-[85%] px-3 py-2 rounded-2xl leading-relaxed whitespace-pre-line " +
                    (m.sender === "user"
                      ? "bg-teal-700 text-white rounded-br-xs"
                      : darkMode
                      ? "bg-slate-800 text-slate-200 border border-slate-700 rounded-bl-xs"
                      : "bg-white text-stone-700 border border-stone-200/80 rounded-bl-xs")
                  }
                >
                  {m.text}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className={"px-3 py-2 rounded-2xl text-[11px] italic " + (darkMode ? "bg-slate-800 text-slate-400" : "bg-stone-200/70 text-stone-500")}>
                  Thinking...
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={handleSend}
            className={"p-2.5 border-t flex items-center gap-2 " + (darkMode ? "border-slate-800 bg-slate-900" : "border-stone-200 bg-white")}
          >
            <input
              ref={inputRef}
              type="text"
              placeholder="Type expense or ask balance..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className={
                "flex-1 px-3 py-2 rounded-xl text-xs border focus:outline-none focus:border-teal-600 " +
                (darkMode ? "bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-500" : "bg-stone-100 border-stone-200 text-stone-800 placeholder:text-stone-400")
              }
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl disabled:opacity-50 cursor-pointer"
            >
              Send
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Shortcut: Opt/Alt+K or Cmd/Ctrl+K"
        className="px-4 py-3 rounded-full bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold shadow-lg flex items-center gap-2 transition cursor-pointer"
      >
        <span>🤖</span>
        <span>{open ? "Close AI" : "AI Assistant"}</span>
      </button>
    </div>
  );
}
