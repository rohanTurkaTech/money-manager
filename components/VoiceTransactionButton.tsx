"use client";

import { useState, useRef, useEffect } from "react";

export interface VoiceExtractedData {
  type: "expense" | "income";
  amount: number;
  date: string;
  category: string;
  subCategory: string;
  description: string;
  paymentMode: string;
  missingFields: string[];
}

interface VoiceTransactionButtonProps {
  darkMode: boolean;
  disabled?: boolean;
  onExtracted: (transcript: string, data: VoiceExtractedData) => void;
}

export default function VoiceTransactionButton({
  darkMode,
  disabled = false,
  onExtracted,
}: VoiceTransactionButtonProps) {
  const [status, setStatus] = useState<"idle" | "recording" | "processing">("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (status !== "recording") {
      setSeconds(0);
      return;
    }
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [status]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const startRecording = async () => {
    setError("");
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "Microphone access is blocked on insecure HTTP or unsupported in this browser. Use localhost/HTTPS or enter manually."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const audioBlob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        if (audioBlob.size < 500) {
          setError("Recording was too short. Please hold/speak clearly and try again.");
          setStatus("idle");
          return;
        }

        setStatus("processing");
        try {
          const fd = new FormData();
          fd.append("audio", audioBlob, "voice-entry.webm");

          const res = await fetch("/api/voice-entry", {
            method: "POST",
            body: fd,
          });
          const json = await res.json();

          if (!res.ok) {
            setError(json.error || "Could not process audio. Please retry.");
          } else {
            onExtracted(json.transcript, json.extracted);
          }
        } catch {
          setError("Network error while sending audio. Please try again.");
        } finally {
          setStatus("idle");
        }
      };

      recorder.start();
      setStatus("recording");
    } catch {
      setError(
        "Microphone permission denied. Please allow mic access in browser settings or fill manually."
      );
      setStatus("idle");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const formattedTime = `0:${seconds < 10 ? `0${seconds}` : seconds}`;

  return (
    <div className="relative inline-flex items-center">
      {status === "idle" && (
        <button
          type="button"
          disabled={disabled}
          onClick={startRecording}
          title="Record voice to auto-fill transaction form"
          className={
            "px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-50 " +
            (darkMode
              ? "bg-slate-800 hover:bg-slate-700 text-teal-300 border-slate-700"
              : "bg-teal-50 hover:bg-teal-100 text-teal-800 border-teal-200")
          }
        >
          <span>🎙️</span>
          <span>Voice Fill</span>
        </button>
      )}

      {status === "recording" && (
        <button
          type="button"
          onClick={stopRecording}
          className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-2 shadow-sm animate-pulse cursor-pointer"
        >
          <span className="w-2 h-2 rounded-full bg-white" />
          <span>Stop ({formattedTime})</span>
        </button>
      )}

      {status === "processing" && (
        <span
          className={
            "px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 border " +
            (darkMode
              ? "bg-slate-800 text-amber-300 border-slate-700"
              : "bg-amber-50 text-amber-800 border-amber-200")
          }
        >
          <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
          <span>Processing...</span>
        </span>
      )}

      {error && (
        <div className="absolute right-0 top-full mt-2 z-30 w-64 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-medium shadow-md leading-snug">
          <div className="flex items-start justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} className="font-bold opacity-70 hover:opacity-100 cursor-pointer">✕</button>
          </div>
        </div>
      )}
    </div>
  );
}
