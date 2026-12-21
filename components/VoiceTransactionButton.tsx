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
  spokenReply?: string;
}

interface VoiceTransactionButtonProps {
  darkMode: boolean;
  disabled?: boolean;
  onExtracted: (transcript: string, data: VoiceExtractedData) => void;
  onConfirmSave?: () => void;
  onStatusChange?: (
    info: { text: string; error: string; phase: string; micLevel: number; onStop: () => void } | null
  ) => void;
}

const GREETING_TEXT = "Ji sir, bataiye! Aaj main aapki kya help kar sakti hoon?";

export default function VoiceTransactionButton({
  darkMode,
  disabled = false,
  onExtracted,
  onConfirmSave,
  onStatusChange,
}: VoiceTransactionButtonProps) {
  const router = useRouter();
  const [active, setActive] = useState(false);
  const [wakeStandby, setWakeStandby] = useState(false);
  const [phase, setPhase] = useState<"idle" | "listening" | "processing" | "speaking">("idle");
  const [statusBanner, setStatusBanner] = useState("");
  const [micLevel, setMicLevel] = useState(0);
  const [error, setError] = useState("");

  const activeRef = useRef(false);
  const wakeStandbyRef = useRef(false);
  const stageRef = useRef<"entry" | "confirm">("entry");
  const lastDraftRef = useRef<VoiceExtractedData | null>(null);
  const pendingDeleteIdRef = useRef<string>("");
  const historyRef = useRef<{ role: string; text: string }[]>([]);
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
    lastDraftRef.current = null;
    pendingDeleteIdRef.current = "";
    historyRef.current = [];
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
      onStatusChange?.({ text: statusBanner, error, phase, micLevel, onStop: stopAll });
    }
  }, [statusBanner, error, phase, micLevel, stopAll, onStatusChange]);

  useEffect(() => {
    return () => stopAll();
  }, [stopAll]);

  const playAudioAndThen = useCallback(
    async (text: string, preloadedBase64?: string, nextAction?: () => void) => {
      setStatusBanner(text);
      setPhase("speaking");
      const proceed = () => {
        if (nextAction && activeRef.current) nextAction();
        else if (!activeRef.current) setPhase("idle");
      };

      const isGreeting = text === GREETING_TEXT;
      let audioSrc = preloadedBase64 || (isGreeting ? greetingCacheRef.current : "");
      if (!audioSrc) {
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
        audio.onerror = () => setTimeout(proceed, 1800);
        try {
          await audio.play();
          return;
        } catch {}
      }

      setTimeout(proceed, 2000);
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

        if ((hasSpoken && silentFor > 2000) || elapsed > 18000) {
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

        if (!hasSpoken) {
          playAudioAndThen(
            "Main aapki baat nahi samajh pa rahi hoon, kripya dobara aur spasht bataiye.",
            undefined,
            listenWithAutoStop
          );
          return;
        }

        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        setPhase("processing");
        setStatusBanner("Samajh rahi hoon...");

        try {
          const audioBase64: string = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ""));
            reader.readAsDataURL(blob);
          });

          const res = await fetch("/api/voice-entry", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || "audio/webm",
              previousDraft: lastDraftRef.current ? JSON.stringify(lastDraftRef.current) : "",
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
            playAudioAndThen(retryMsg, json.audioBase64, listenWithAutoStop);
            return;
          }

          const spokenText = String(json.transcript || "").trim();
          const ext: VoiceExtractedData = json.extracted;
          const replyVoice = ext.spokenReply || "Done!";

          historyRef.current = [
            ...historyRef.current.slice(-4),
            { role: "User", text: spokenText },
            { role: "Assistant", text: replyVoice },
          ];

          if (json.dbChanged) {
            onConfirmSave?.();
          }

          if (
            stageRef.current === "confirm" &&
            (ext.confirmDecision === "yes" || ext.action === "save_now" || ext.action === "delete_now")
          ) {
            lastDraftRef.current = null;
            pendingDeleteIdRef.current = "";
            stageRef.current = "entry";
            playAudioAndThen(replyVoice, json.audioBase64, stopAll);
            return;
          }

          if (stageRef.current === "confirm" && ext.confirmDecision === "no") {
            lastDraftRef.current = null;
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

          lastDraftRef.current = ext;
          onExtracted(spokenText, ext);

          if (ext.missingFields && ext.missingFields.length > 0) {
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
  }, [onExtracted, onConfirmSave, playAudioAndThen, router, stopAll]);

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
    lastDraftRef.current = null;
    pendingDeleteIdRef.current = "";
    historyRef.current = [];
    playAudioAndThen(GREETING_TEXT, greetingCacheRef.current, listenWithAutoStop);
  }, [disabled, playAudioAndThen, listenWithAutoStop]);

  const handleToggleAssistant = () => {
    if (active) stopAll();
    else startAssistantSession();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isAltV = e.altKey && (e.code === "KeyV" || e.key.toLowerCase() === "v" || e.key === "√");
      const isCtrlShiftV = (e.ctrlKey || e.metaKey) && e.shiftKey && (e.code === "KeyV" || e.key.toLowerCase() === "v");
      if (isAltV || isCtrlShiftV) {
        e.preventDefault();
        if (activeRef.current) stopAll();
        else startAssistantSession();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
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
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setWakeStandby((w) => !w)}
        title={wakeStandby ? "Wake-word 'Hey MM' listening ON (click to turn off)" : "Enable hands-free 'Hey MM' wake-word"}
        className={
          "shrink-0 px-2 py-1 rounded-full text-[10px] font-bold border transition cursor-pointer " +
          (wakeStandby
            ? "bg-amber-500/15 text-amber-600 border-amber-500/40"
            : darkMode
            ? "bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200"
            : "bg-stone-100 text-stone-500 border-stone-200 hover:text-stone-700")
        }
      >
        {wakeStandby ? "👂 Auto" : "👂"}
      </button>

      <button
        type="button"
        disabled={disabled}
        onClick={handleToggleAssistant}
        title="Activate/Close Hey MM (Shortcut: Opt/Alt + V)"
        className={
          "shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 transition-all duration-200 cursor-pointer disabled:opacity-50 " +
          (active
            ? "bg-gradient-to-r from-rose-600 to-pink-600 text-white ring-2 ring-rose-500/40 shadow-md shadow-rose-500/30"
            : "bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white shadow-md shadow-teal-600/25 hover:shadow-lg")
        }
      >
        <span className="relative flex h-2 w-2">
          <span
            className={
              "animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 " +
              (active ? "bg-white" : "bg-emerald-200")
            }
          />
          <span
            className={
              "relative inline-flex rounded-full h-2 w-2 " +
              (active ? "bg-white" : "bg-emerald-200")
            }
          />
        </span>
        <span>
          {!active
            ? "🎙️ Hey MM"
            : phase === "listening"
            ? "Listening..."
            : phase === "processing"
            ? "Thinking..."
            : phase === "speaking"
            ? "Speaking..."
            : "Stop"}
        </span>
      </button>
    </div>
  );
}
