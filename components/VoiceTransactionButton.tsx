"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";

export interface VoiceExtractedData {
  confirmDecision?: "yes" | "no" | "modify" | "none";
  action?: "fill_form" | "save_now" | "edit_existing" | "confirm_delete" | "delete_now" | "navigate" | "answer";
  targetId?: string;
  navigateTo?: string;
  type: "expense" | "income";
  amount: number;
  date: string;
  category: string;
  subCategory: string;
  description: string;
  paymentMode: string;
  missingFields: string[];
  draftItems?: any[];
  spokenReply?: string;
}

interface VoiceTransactionButtonProps {
  darkMode: boolean;
  disabled?: boolean;
  appearance?: "pill" | "mic";
  onExtracted: (transcript: string, data: VoiceExtractedData) => void;
  onConfirmSave?: () => void;
  onConversationMessage?: (turn: { userText?: string; assistantText?: string }) => void;
  onStatusChange?: (
    info: { text: string; error: string; phase: string; micLevel: number; draftItems?: any[]; onStop: () => void } | null
  ) => void;
}

const GREETING_TEXT = "Ji sir, bataiye! Aaj main aapki kya help kar sakti hoon?";

export default function VoiceTransactionButton({
  darkMode,
  disabled = false,
  appearance = "pill",
  onExtracted,
  onConfirmSave,
  onConversationMessage,
  onStatusChange,
}: VoiceTransactionButtonProps) {
  const router = useRouter();
  const [active, setActive] = useState(false);
  const [wakeStandby, setWakeStandby] = useState(false);
  const [phase, setPhase] = useState<"idle" | "listening" | "processing" | "speaking">("idle");
  const [statusBanner, setStatusBanner] = useState("");
  const [micLevel, setMicLevel] = useState(0);
  const [draftItems, setDraftItems] = useState<any[]>([]);
  const [error, setError] = useState("");

  const activeRef = useRef(false);
  const wakeStandbyRef = useRef(false);
  const stageRef = useRef<"entry" | "confirm">("entry");
  const lastDraftRef = useRef<any[]>([]);
  const pendingDeleteIdRef = useRef<string>("");
  const historyRef = useRef<{ role: string; text: string }[]>([]);
  const batchedTranscriptRef = useRef<string>("");
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const greetingCacheRef = useRef<string>("");
  const wakeRecRef = useRef<any>(null);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    wakeStandbyRef.current = wakeStandby;
  }, [wakeStandby]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/voice-entry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ speakOnly: GREETING_TEXT }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d?.audioBase64) greetingCacheRef.current = d.audioBase64;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const safeCloseAudioCtx = (ctx: AudioContext | null) => {
    if (!ctx) return;
    try {
      if (ctx.state !== "closed") ctx.close().catch(() => {});
    } catch {}
  };

  const stopAll = useCallback(() => {
    setActive(false);
    activeRef.current = false;
    setPhase("idle");
    setStatusBanner("");
    setMicLevel(0);
    stageRef.current = "entry";
    lastDraftRef.current = [];
    setDraftItems([]);
    pendingDeleteIdRef.current = "";
    historyRef.current = [];
    batchedTranscriptRef.current = "";
    try {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.onended = null;
        audioPlayerRef.current.onerror = null;
        audioPlayerRef.current.pause();
        audioPlayerRef.current.currentTime = 0;
      }
    } catch {}
    try {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
    } catch {}
    recorderRef.current = null;
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {}
    streamRef.current = null;
    safeCloseAudioCtx(audioCtxRef.current);
    audioCtxRef.current = null;
  }, []);

  useEffect(() => {
    if (!error && !statusBanner) {
      onStatusChange?.(null);
    } else {
      onStatusChange?.({ text: statusBanner, error, phase, micLevel, draftItems, onStop: stopAll });
    }
  }, [statusBanner, error, phase, micLevel, draftItems, stopAll, onStatusChange]);

  useEffect(() => {
    return () => stopAll();
  }, [stopAll]);

  useEffect(() => {
    const stopVoiceSession = () => stopAll();
    window.addEventListener("mm:stop-voice-assistant", stopVoiceSession);
    return () => window.removeEventListener("mm:stop-voice-assistant", stopVoiceSession);
  }, [stopAll]);

  const playAudioAndThen = useCallback(
    async (text: string, preloadedBase64?: string, nextAction?: () => void) => {
      setStatusBanner(text);
      setPhase("speaking");
      let proceeded = false;
      const proceed = () => {
        if (proceeded) return;
        proceeded = true;
        if (nextAction && activeRef.current) nextAction();
        else if (!activeRef.current) setPhase("idle");
      };

      const isGreeting = text === GREETING_TEXT;
      const hasPreloadedAudio = preloadedBase64 !== undefined;
      let audioSrc = preloadedBase64 || (isGreeting ? greetingCacheRef.current : "");
      if (!audioSrc && !hasPreloadedAudio && isGreeting) {
        try {
          const res = await fetch("/api/voice-entry", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ speakOnly: text }),
          });
          const data = await res.json();
          if (data?.audioBase64) {
            audioSrc = data.audioBase64;
            if (isGreeting) greetingCacheRef.current = data.audioBase64;
          }
        } catch {}
      }

      if (!activeRef.current) return;

      if (audioSrc) {
        const audio = audioPlayerRef.current || new Audio();
        audioPlayerRef.current = audio;
        audio.src = audioSrc;
        audio.volume = 1;
        audio.onended = proceed;
        audio.onerror = proceed;
        try {
          await audio.play();
          return;
        } catch {
          proceed();
          return;
        }
      }

      proceed();
    },
    []
  );

  const listenWithAutoStop = useCallback(async () => {
    if (!activeRef.current) return;
    setError("");

    try {
      const stream =
        streamRef.current && streamRef.current.active
          ? streamRef.current
          : await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true },
            });

      if (!activeRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === "suspended") await audioCtx.resume().catch(() => {});

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);

      const timeData = new Uint8Array(analyser.fftSize);
      let hasSpoken = false;
      let silenceStart = Date.now();
      const recordStart = Date.now();

      const checkSilence = () => {
        if (!activeRef.current || recorder.state !== "recording") return;
        analyser.getByteTimeDomainData(timeData);

        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const d = (timeData[i] - 128) / 128;
          sumSq += d * d;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        setMicLevel(Math.min(100, Math.round(rms * 500)));

        if (rms > 0.012) {
          hasSpoken = true;
          silenceStart = Date.now();
        }

        const elapsed = Date.now() - recordStart;
        const silentFor = Date.now() - silenceStart;

        // If user has been speaking continuously for 20s, flush this 20s batch and keep listening seamlessly
        if (hasSpoken && elapsed >= 20000 && silentFor <= 5000) {
          (recorder as any)._isBatchFlush = true;
          recorder.stop();
          return;
        }

        // Wait a full 5 seconds of silence before ending turn so long pauses never cut the user off
        if ((hasSpoken && silentFor > 5000) || elapsed > 60000) {
          (recorder as any)._isBatchFlush = false;
          recorder.stop();
          return;
        }
        requestAnimationFrame(checkSilence);
      };

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        setMicLevel(0);
        safeCloseAudioCtx(audioCtx);
        audioCtxRef.current = null;

        if (!activeRef.current) return;

        if (!hasSpoken && !batchedTranscriptRef.current) {
          playAudioAndThen(
            "Main aapki baat nahi samajh pa rahi hoon, kripya dobara aur spasht bataiye.",
            undefined,
            listenWithAutoStop
          );
          return;
        }

        const isBatchFlush = Boolean((recorder as any)._isBatchFlush);
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });

        if (isBatchFlush) {
          setStatusBanner("Sun rahi hoon... Aage boliye (20s batch saved)");
          try {
            const audioBase64: string = await new Promise((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(String(reader.result || ""));
              reader.readAsDataURL(blob);
            });
            const bRes = await fetch("/api/voice-entry", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                audioBase64,
                mimeType: blob.type || "audio/webm",
                transcribeOnly: true,
              }),
            });
            const bJson = await bRes.json().catch(() => ({}));
            if (bJson?.transcript) {
              batchedTranscriptRef.current = [batchedTranscriptRef.current, bJson.transcript]
                .filter(Boolean)
                .join(" ");
            }
          } catch {}
          if (activeRef.current) listenWithAutoStop();
          return;
        }

        setPhase("processing");
        setStatusBanner("Samajh rahi hoon...");

        try {
          const audioBase64: string = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ""));
            reader.readAsDataURL(blob);
          });

          const priorText = batchedTranscriptRef.current;
          batchedTranscriptRef.current = "";

          const res = await fetch("/api/voice-entry", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64: hasSpoken ? audioBase64 : "",
              preTranscribedText: priorText,
              combineWithAudio: Boolean(priorText && hasSpoken),
              mimeType: blob.type || "audio/webm",
              previousDraft: lastDraftRef.current && lastDraftRef.current.length > 0 ? JSON.stringify(lastDraftRef.current) : "[]",
              pendingDeleteId: pendingDeleteIdRef.current,
              isConfirming: stageRef.current === "confirm",
              history: historyRef.current,
            }),
          });

          const raw = await res.text();
          let json: any = {};
          try {
            json = JSON.parse(raw);
          } catch {
            json = { error: "Server error (" + res.status + ")" };
          }

          if (!activeRef.current) return;

          if (!res.ok || !json.extracted) {
            const retryMsg =
              json.error ||
              "Main aapki baat nahi samajh pa rahi hoon, kripya dobara aur spasht bataiye.";
            onConversationMessage?.({
              userText: String(json.transcript || priorText || "").trim(),
              assistantText: retryMsg,
            });
            playAudioAndThen(retryMsg, json.audioBase64, listenWithAutoStop);
            return;
          }

          const spokenText = String(json.transcript || "").trim();
          const ext: VoiceExtractedData = json.extracted;
          const replyVoice = ext.spokenReply || "Done!";
          onConversationMessage?.({ userText: spokenText, assistantText: replyVoice });

          historyRef.current = [
            ...historyRef.current.slice(-4),
            { role: "User", text: spokenText },
            { role: "Assistant", text: replyVoice },
          ];

          if (json.dbChanged) {
            onConfirmSave?.();
          }

          if (
            json.dbChanged &&
            (ext.confirmDecision === "yes" || ext.action === "save_now" || ext.action === "delete_now")
          ) {
            lastDraftRef.current = [];
            setDraftItems([]);
            pendingDeleteIdRef.current = "";
            stageRef.current = "entry";
            playAudioAndThen(replyVoice, json.audioBase64, stopAll);
            return;
          }

          if (stageRef.current === "confirm" && ext.confirmDecision === "no") {
            lastDraftRef.current = [];
            setDraftItems([]);
            pendingDeleteIdRef.current = "";
            stageRef.current = "entry";
            playAudioAndThen(replyVoice, json.audioBase64, listenWithAutoStop);
            return;
          }

          if (ext.action === "confirm_delete" && ext.targetId) {
            pendingDeleteIdRef.current = ext.targetId;
            stageRef.current = "confirm";
            playAudioAndThen(replyVoice, json.audioBase64, listenWithAutoStop);
            return;
          }

          if (ext.action === "edit_existing") {
            stageRef.current = "entry";
            playAudioAndThen(replyVoice, json.audioBase64, listenWithAutoStop);
            return;
          }

          if (ext.action === "navigate" && ext.navigateTo) {
            playAudioAndThen(replyVoice, json.audioBase64, () => {
              stopAll();
              router.push(ext.navigateTo!);
            });
            return;
          }

          if (ext.action === "answer") {
            stageRef.current = "entry";
            playAudioAndThen(replyVoice, json.audioBase64, listenWithAutoStop);
            return;
          }

          const itemsList = Array.isArray(ext.draftItems) && ext.draftItems.length > 0 ? ext.draftItems : [ext];
          lastDraftRef.current = itemsList;
          setDraftItems(itemsList);
          if (itemsList[0]) {
            onExtracted(spokenText, itemsList[0]);
          }

          const hasAnyMissing = itemsList.some(
            (it: any) =>
              !it.date ||
              !it.paymentMode ||
              Number(it.amount) <= 0 ||
              !it.description ||
              (Array.isArray(it.missingFields) && it.missingFields.length > 0)
          );

          if (hasAnyMissing) {
            stageRef.current = "entry";
            playAudioAndThen(replyVoice, json.audioBase64, listenWithAutoStop);
          } else {
            stageRef.current = "confirm";
            playAudioAndThen(replyVoice, json.audioBase64, listenWithAutoStop);
          }
        } catch {
          setError("Network error while processing voice.");
          stopAll();
        }
      };

      setPhase("listening");
      setStatusBanner("Sun rahi hoon... Boliye");
      recorder.start();
      requestAnimationFrame(checkSilence);
    } catch {
      setError("Microphone permission denied! Allow Microphone in browser settings.");
      stopAll();
    }
  }, [onConversationMessage, onExtracted, onConfirmSave, playAudioAndThen, router, stopAll]);

  const startAssistantSession = useCallback(async () => {
    if (disabled || activeRef.current) return;
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Microphone requires localhost or HTTPS.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
    } catch {
      setError("Microphone permission denied! Please allow Microphone in Chrome.");
      return;
    }

    try {
      const audio = audioPlayerRef.current || new Audio();
      audioPlayerRef.current = audio;
      audio.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      await audio.play().catch(() => {});
    } catch {}

    setError("");
    setActive(true);
    activeRef.current = true;
    stageRef.current = "entry";
    lastDraftRef.current = [];
    setDraftItems([]);
    pendingDeleteIdRef.current = "";
    historyRef.current = [];
    onConversationMessage?.({ assistantText: GREETING_TEXT });
    playAudioAndThen(GREETING_TEXT, undefined, listenWithAutoStop);
  }, [disabled, onConversationMessage, playAudioAndThen, listenWithAutoStop]);

  const handleToggleAssistant = () => {
    if (active) stopAll();
    else startAssistantSession();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (typing) return;

      const isAltV = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.code === "KeyV" || e.key.toLowerCase() === "v" || e.key === "√");
      const isCtrlShiftV = (e.ctrlKey || e.metaKey) && e.shiftKey && (e.code === "KeyV" || e.key.toLowerCase() === "v");
      if (isAltV || isCtrlShiftV) {
        e.preventDefault();
        if (activeRef.current) {
          stopAll();
          window.dispatchEvent(new Event("mm:voice-assistant-closed"));
        } else {
          startAssistantSession();
        }
      }
    };
    const toggleVoiceSession = () => {
      if (activeRef.current) {
        stopAll();
        window.dispatchEvent(new Event("mm:voice-assistant-closed"));
      } else {
        startAssistantSession();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mm:toggle-voice-assistant", toggleVoiceSession);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mm:toggle-voice-assistant", toggleVoiceSession);
    };
  }, [stopAll, startAssistantSession]);

  useEffect(() => {
    if (!wakeStandby || active) {
      try {
        wakeRecRef.current?.stop();
      } catch {}
      return;
    }

    const SpeechRec =
      typeof window !== "undefined"
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-IN";
    wakeRecRef.current = rec;

    rec.onresult = (event: any) => {
      if (activeRef.current) return;
      const last = event.results[event.results.length - 1];
      const spoken = String(last?.[0]?.transcript || "").trim().toLowerCase();
      if (!spoken) return;

      if (spoken.includes("hey mm") || spoken.includes("hey em") || spoken.includes("hey money manager")) {
        try {
          rec.stop();
        } catch {}
        startAssistantSession();
      }
    };

    rec.onend = () => {
      if (wakeStandbyRef.current && !activeRef.current) {
        try {
          rec.start();
        } catch {}
      }
    };

    try {
      rec.start();
    } catch {}

    return () => {
      try {
        rec.stop();
      } catch {}
    };
  }, [wakeStandby, active, startAssistantSession]);

  return (
    <button
        type="button"
        data-shortcut-target="toggle-voice"
        disabled={disabled}
        onClick={handleToggleAssistant}
        title={active ? "Stop voice conversation" : "Talk to Money Manager AI · Option+V"}
        aria-label={active ? "Stop voice conversation" : "Start voice conversation"}
        className={appearance === "mic"
          ? "grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 " +
            (active
              ? "border-rose-500 bg-rose-50 text-rose-600 ring-2 ring-rose-500/20"
              : darkMode
                ? "border-slate-700 bg-slate-800 text-teal-300 hover:bg-slate-700"
                : "border-stone-200 bg-stone-100 text-teal-700 hover:bg-teal-50")
          : "shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 transition-all duration-200 cursor-pointer disabled:opacity-50 " +
            (active
              ? "bg-gradient-to-r from-rose-600 to-pink-600 text-white ring-2 ring-rose-500/40 shadow-md shadow-rose-500/30"
              : "bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white shadow-md shadow-teal-600/25 hover:shadow-lg")}
      >
        {appearance === "mic" ? (
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="3" width="6" height="12" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8" />
          </svg>
        ) : (
          <>
            <span className="relative flex h-2 w-2">
              <span className={"animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 " + (active ? "bg-white" : "bg-emerald-200")} />
              <span className={"relative inline-flex rounded-full h-2 w-2 " + (active ? "bg-white" : "bg-emerald-200")} />
            </span>
            <span>{!active ? "🎙️ Voice Assistant" : phase === "listening" ? "Listening..." : phase === "processing" ? "Thinking..." : phase === "speaking" ? "Speaking..." : "Stop"}</span>
          </>
        )}
      </button>
  );
}
