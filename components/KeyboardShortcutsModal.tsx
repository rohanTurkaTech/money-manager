"use client";

import { useEffect, useState } from "react";

interface ShortcutItem {
  keys: string[];
  description: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "General & AI Assistants",
    items: [
      { keys: ["S"], description: "Open / close this Keyboard Shortcuts guide" },
      { keys: ["Cmd / Ctrl", "K"], description: "Open Money Manager AI Chat Assistant (also Opt/Alt + K)" },
      { keys: ["Opt / Alt", "V"], description: "Start / stop Hey MM Voice Assistant" },
      { keys: ["Esc"], description: "Dismiss active dialog, modal, or AI chat" },
    ],
  },
  {
    title: "Dashboard & Transactions",
    items: [
      { keys: ["Opt / Alt", "U"], description: "Open Import CSV modal" },
      { keys: ["Opt / Alt", "E"], description: "Switch transaction form to Expense" },
      { keys: ["Opt / Alt", "I"], description: "Switch transaction form to Income" },
      { keys: ["↑", "↓"], description: "Navigate through Recent Transactions list" },
      { keys: ["Enter"], description: "Edit currently highlighted transaction" },
      { keys: ["Del"], description: "Delete currently highlighted transaction" },
    ],
  },
  {
    title: "Navigation & Team Management",
    items: [
      { keys: ["Opt / Alt", "B"], description: "Back to Dashboard (from Members, Analytics, or Audit Logs)" },
      { keys: ["Opt / Alt", "R"], description: "Change member role (Members page) / Go to Register (Login page)" },
      { keys: ["Opt / Alt", "L"], description: "Switch to Login page (from Register page)" },
    ],
  },
];

function isTypingInField(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  if (target.closest("[contenteditable='true'], [role='textbox']")) return true;
  return false;
}

export default function KeyboardShortcutsModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (isTypingInField(e.target)) return;

      if (e.key.toLowerCase() === "s" || e.code === "KeyS") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-title"
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl bg-[#FAF9F6] border border-stone-200 shadow-2xl overflow-hidden text-stone-800"
      >
        <div className="px-5 py-4 bg-teal-700 text-white flex items-center justify-between">
          <div>
            <h2 id="keyboard-shortcuts-title" className="text-base font-bold leading-tight">
              Keyboard Shortcuts
            </h2>
            <p className="text-xs text-teal-100 mt-0.5">
              Press <kbd className="px-1.5 py-0.5 rounded bg-teal-800 font-mono text-[11px]">S</kbd> anytime outside text fields to toggle this guide
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close keyboard shortcuts dialog"
            className="w-8 h-8 rounded-lg bg-teal-800/70 hover:bg-teal-800 flex items-center justify-center text-sm font-bold cursor-pointer transition"
          >
            ✕
          </button>
        </div>

        <div className="p-5 max-h-[70vh] overflow-y-auto space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-2">
                {group.title}
              </h3>
              <div className="bg-white border border-stone-200/80 rounded-xl divide-y divide-stone-100">
                {group.items.map((item) => (
                  <div
                    key={item.description}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <span className="text-stone-700 font-medium">{item.description}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <span key={`${item.description}-${k}`} className="flex items-center gap-1">
                          {idx > 0 && <span className="text-stone-400 text-[10px]">+</span>}
                          <kbd className="px-2 py-0.5 rounded-md bg-stone-100 border border-stone-300/80 text-stone-700 font-mono text-[11px] font-semibold shadow-2xs">
                            {k}
                          </kbd>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 bg-stone-100/80 border-t border-stone-200/80 flex items-center justify-between text-xs text-stone-500">
          <span>Disabled automatically while typing in inputs &amp; search fields</span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-900 text-white font-semibold cursor-pointer transition"
          >
            Close (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}
