"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import VoiceTransactionButton, { type VoiceExtractedData } from "@/components/VoiceTransactionButton";

interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  text: string;
}

interface VoiceStatus {
  phase: string;
  error: string;
}

interface AiExpenseChatbotProps {
  darkMode: boolean;
  onTransactionAdded: () => void;
  onVoiceExtracted: (transcript: string, data: VoiceExtractedData) => void;
  onVoiceConfirmSave: () => void;
  showTrigger?: boolean;
}

export default function AiExpenseChatbot({
  darkMode,
  onTransactionAdded,
  onVoiceExtracted,
  onVoiceConfirmSave,
  showTrigger = true,
}: AiExpenseChatbotProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      sender: "ai",
      text: "Namaste! Aap expense ya income bata sakte hain, ya balance aur spending ke baare mein pooch sakte hain.",
    },
  ]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const messagesRef = useRef(messages);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const speakWithBrowser = (text: string) => {
    if (!("speechSynthesis" in window)) return;
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-IN";
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    } catch {
      // The text reply remains visible if browser speech is unavailable.
    }
  };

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
        audio.play().catch(() => speakWithBrowser(replyText));
      } else {
        speakWithBrowser(replyText);
      }
    } catch {
      speakWithBrowser(replyText);
    }
  };

  const sendMessage = async (messageText: string) => {
    const trimmed = messageText.trim();
    if (!trimmed || sending) return;
    setMessages((prev) => [...prev, { id: Date.now().toString(), sender: "user", text: trimmed }]);
    setInput("");
    setSending(true);
    try {
      const res = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          history: messagesRef.current.slice(-8).map((message) => ({
            role: message.sender === "user" ? "user" : "assistant",
            content: message.text,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errorText = `⚠️ ${data.error || "Something went wrong."}`;
        setMessages((prev) => [...prev, { id: `${Date.now()}-err`, sender: "ai", text: errorText }]);
        void speakReply(errorText);
        return;
      }
      const replyText = data.reply || "Done!";
      setMessages((prev) => [...prev, { id: `${Date.now()}-ai`, sender: "ai", text: replyText }]);
      void speakReply(replyText);
      if (data.created) onTransactionAdded();
      if (data.navigateTo) setTimeout(() => router.push(data.navigateTo), 700);
    } catch {
      const errorText = "⚠️ Network error while contacting AI assistant.";
      setMessages((prev) => [...prev, { id: `${Date.now()}-net`, sender: "ai", text: errorText }]);
      void speakReply(errorText);
    } finally {
      setSending(false);
    }
  };

  const handleVoiceConversation = useCallback((turn: { userText?: string; assistantText?: string }) => {
    const nextMessages: ChatMessage[] = [];
    if (turn.userText?.trim()) nextMessages.push({ id: `${Date.now()}-voice-user`, sender: "user", text: turn.userText.trim() });
    if (turn.assistantText?.trim()) nextMessages.push({ id: `${Date.now()}-voice-ai`, sender: "ai", text: turn.assistantText.trim() });
    if (nextMessages.length) setMessages((prev) => [...prev, ...nextMessages]);
  }, []);

  const handleVoiceStatus = useCallback((status: { text: string; error: string; phase: string } | null) => {
    setVoiceStatus(status ? { phase: status.phase, error: status.error } : null);
    if (status) setOpen(true);
  }, []);

  const closeAssistant = useCallback(() => {
    window.dispatchEvent(new Event("mm:stop-voice-assistant"));
    window.speechSynthesis?.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setOpen(false);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
    if (open) setTimeout(() => inputRef.current?.focus(), 60);
  }, [messages, open]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || navigator.userAgent;
    setIsMac(/mac|iphone|ipad|ipod/i.test(platform));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.code === "KeyK" || event.key.toLowerCase() === "k")) {
        event.preventDefault();
        setOpen((prev) => {
          if (prev) {
            window.dispatchEvent(new Event("mm:stop-voice-assistant"));
            window.speechSynthesis?.cancel();
            if (audioRef.current) {
              audioRef.current.pause();
              audioRef.current = null;
            }
          }
          return !prev;
        });
      } else if (event.key === "Escape" && open) {
        event.preventDefault();
        event.stopPropagation();
        closeAssistant();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [closeAssistant, open]);

  useEffect(() => {
    const openFromHeader = () => setOpen(true);
    const closeFromVoice = () => closeAssistant();
    window.addEventListener("mm:open-ai-assistant", openFromHeader);
    window.addEventListener("mm:voice-assistant-closed", closeFromVoice);
    return () => {
      window.removeEventListener("mm:open-ai-assistant", openFromHeader);
      window.removeEventListener("mm:voice-assistant-closed", closeFromVoice);
    };
  }, [closeAssistant]);

  useEffect(() => () => {
    audioRef.current?.pause();
    window.speechSynthesis?.cancel();
  }, []);

  const handleSend = (event: React.FormEvent) => {
    event.preventDefault();
    void sendMessage(input);
  };

  const voiceStatusText = voiceStatus?.error
    ? voiceStatus.error
    : voiceStatus?.phase === "listening"
      ? "Listening… boliye"
      : voiceStatus?.phase === "processing"
        ? "Thinking…"
        : voiceStatus?.phase === "speaking"
          ? "Speaking…"
          : "";

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end">
      <div
        className={(open ? "flex " : "hidden ") + "mb-3 w-80 sm:w-96 rounded-2xl border shadow-xl overflow-hidden flex-col " + (darkMode ? "bg-slate-900 border-slate-700 text-slate-100" : "bg-white border-stone-200 text-stone-800")}
      >
        <div className="px-4 py-3 bg-teal-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-base">🤖</span>
            <div>
              <p className="text-xs font-bold leading-none">Money Manager AI</p>
              <p className="text-[10px] text-teal-100 mt-0.5">{isMac ? "Option+K" : "Alt+K"} toggle · {isMac ? "Option+V" : "Alt+V"} voice · Esc close</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              title={voiceEnabled ? "Mute typed chat replies" : "Unmute typed chat replies"}
              onClick={() => {
                const next = !voiceEnabled;
                setVoiceEnabled(next);
                if (!next) {
                  window.speechSynthesis?.cancel();
                  if (audioRef.current) {
                    audioRef.current.pause();
                    audioRef.current = null;
                  }
                }
              }}
              className="text-xs font-semibold px-2 py-1 rounded-lg bg-teal-800/70 hover:bg-teal-800 cursor-pointer"
            >
              {voiceEnabled ? "🔊" : "🔇"}
            </button>
            <button type="button" onClick={closeAssistant} aria-label="Close AI Assistant" className="text-xs font-bold px-2 py-1 rounded-lg hover:bg-teal-800 cursor-pointer">✕</button>
          </div>
        </div>

        <div className="p-3.5 h-72 overflow-y-auto space-y-2.5 text-xs">
          {messages.map((message) => (
            <div key={message.id} className={`flex ${message.sender === "user" ? "justify-end" : "justify-start"}`}>
              <div className={"max-w-[85%] px-3 py-2 rounded-2xl leading-relaxed whitespace-pre-line " + (message.sender === "user" ? "bg-teal-700 text-white rounded-br-xs" : darkMode ? "bg-slate-800 text-slate-200 border border-slate-700 rounded-bl-xs" : "bg-white text-stone-700 border border-stone-200/80 rounded-bl-xs")}>
                {message.text}
              </div>
            </div>
          ))}
          {sending && <div className="flex justify-start"><div className={"px-3 py-2 rounded-2xl text-[11px] italic " + (darkMode ? "bg-slate-800 text-slate-400" : "bg-stone-200/70 text-stone-500")}>Thinking...</div></div>}
          <div ref={endRef} />
        </div>

        <form onSubmit={handleSend} className={"p-2.5 border-t " + (darkMode ? "border-slate-800 bg-slate-900" : "border-stone-200 bg-white")}>
          {voiceStatusText && <p role="status" className={"mb-2 px-1 text-[10px] " + (voiceStatus?.error ? "text-rose-500" : "text-teal-600")}>{voiceStatusText}</p>}
          <div className="flex items-center gap-2">
            <VoiceTransactionButton
              darkMode={darkMode}
              appearance="mic"
              onExtracted={onVoiceExtracted}
              onConfirmSave={onVoiceConfirmSave}
              onConversationMessage={handleVoiceConversation}
              onStatusChange={handleVoiceStatus}
            />
            <input
              ref={inputRef}
              type="text"
              placeholder="Type or use the microphone…"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              className={"min-w-0 flex-1 px-3 py-2 rounded-xl text-xs border focus:outline-none focus:border-teal-600 " + (darkMode ? "bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-500" : "bg-stone-100 border-stone-200 text-stone-800 placeholder:text-stone-400")}
            />
            <button type="submit" disabled={sending || !input.trim()} className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl disabled:opacity-50 cursor-pointer">Send</button>
          </div>
        </form>
      </div>

      {showTrigger && <button
        type="button"
        data-shortcut-target="open-ai"
        onClick={() => open ? closeAssistant() : setOpen(true)}
        title={`AI Assistant · ${isMac ? "Option+K" : "Alt+K"} · Voice: ${isMac ? "Option+V" : "Alt+V"}`}
        className="px-4 py-3 rounded-full bg-gradient-to-r from-[#0F6E61] to-[#138574] hover:from-[#0B5D52] hover:to-[#0F6E61] text-white text-xs font-bold shadow-[0_10px_28px_rgba(15,110,97,0.32)] flex items-center gap-2 transition hover:-translate-y-0.5 cursor-pointer"
      >
        <span>🤖</span>
        <span>{open ? "Close AI" : "AI Assistant"}</span>
      </button>}
    </div>
  );
}
