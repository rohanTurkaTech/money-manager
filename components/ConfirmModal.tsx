"use client";

import { useEffect, useRef } from "react";

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "primary";
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "primary",
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => confirmBtnRef.current?.focus(), 40);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        onConfirm();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onConfirm, onCancel]);

  if (!open) return null;

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white border border-stone-200 shadow-2xl p-5 space-y-4 text-stone-800"
      >
        <div className="flex items-start gap-3">
          <div
            className={
              "w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 " +
              (variant === "danger"
                ? "bg-rose-100 text-rose-600"
                : "bg-teal-100 text-teal-700")
            }
          >
            {variant === "danger" ? "⚠️" : "🛡️"}
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-stone-900">{title}</h3>
            <p className="text-xs text-stone-500 leading-relaxed">{message}</p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-stone-100 hover:bg-stone-200 text-stone-700 transition cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={onConfirm}
            className={
              "px-4 py-2 rounded-xl text-xs font-bold text-white shadow-sm transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-1 " +
              (variant === "danger"
                ? "bg-rose-600 hover:bg-rose-700 focus:ring-rose-500"
                : "bg-teal-700 hover:bg-teal-800 focus:ring-teal-600")
            }
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
