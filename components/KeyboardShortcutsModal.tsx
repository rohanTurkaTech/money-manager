"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface ShortcutItem {
  keys: string[];
  description: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

interface CommandAction {
  id: string;
  label: string;
  category: "Expense" | "Income" | "Transactions" | "Navigation";
  shortcutHint: string;
  keywords: string;
  buttonMatchText?: string;
  route?: string;
  altKeyCode?: string;
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "General & Command Search",
    items: [
      { keys: ["Ctrl / Cmd", "K"], description: "Open Command Search Bar (Income, Expense & Navigation)" },
      { keys: ["S"], description: "Open / close this searchable Keyboard Shortcuts guide" },
      { keys: ["Opt / Alt", "K"], description: "Open Money Manager AI Assistant" },
      { keys: ["Opt / Alt", "V"], description: "Start / stop continuous Hinglish voice chat with AI Assistant" },
      { keys: ["Esc"], description: "Dismiss active dialog, search bar, or modal" },
    ],
  },
  {
    title: "Income, Expense & Transactions",
    items: [
      { keys: ["Opt / Alt", "E"], description: "Switch transaction form to Expense & focus amount" },
      { keys: ["Opt / Alt", "I"], description: "Switch transaction form to Income & focus amount" },
      { keys: ["Opt / Alt", "U"], description: "Open Import CSV modal" },
      { keys: ["↑", "↓"], description: "Navigate through Recent Transactions list" },
      { keys: ["E"], description: "Edit currently highlighted transaction" },
      { keys: ["Del"], description: "Delete currently highlighted transaction" },
    ],
  },
  {
    title: "Navigation & Team Management",
    items: [
      { keys: ["Opt / Alt", "M"], description: "Go to Team Members page" },
      { keys: ["Opt / Alt", "H"], description: "Go to Edit & Activity History (Audit Logs)" },
      { keys: ["Opt / Alt", "D"], description: "Open Dashboard and focus its navigation link" },
      { keys: ["Opt / Alt", "T"], description: "Open transaction history" },
      { keys: ["Opt / Alt", "A"], description: "Open the Add Transaction page" },
      { keys: ["⌘ / Ctrl", "K"], description: "Focus the sidebar page search" },
      { keys: ["Opt / Alt", "P"], description: "Open your personal profile" },
      { keys: ["Opt / Alt", "1–9 / 0"], description: "Switch to workspaces 1 through 10" },
      { keys: ["Opt / Alt", "Shift", "1–9 / 0"], description: "Switch to workspaces 11 through 20" },
      { keys: ["Opt / Alt", "Shift", "L"], description: "Log out after confirmation" },
      { keys: ["Opt / Alt", "B"], description: "Back to Dashboard (from Members, Analytics, or Audit Logs)" },
      { keys: ["Opt / Alt", "S"], description: "Collapse / expand left sidebar" },
    ],
  },
];

const COMMAND_ACTIONS: CommandAction[] = [
  {
    id: "add-expense",
    label: "Add New Expense Entry",
    category: "Expense",
    shortcutHint: "Alt + E",
    keywords: "expense debit spend out add new expense form",
    buttonMatchText: "- Expense",
    altKeyCode: "KeyE",
  },
  {
    id: "add-income",
    label: "Add New Income Entry",
    category: "Income",
    shortcutHint: "Alt + I",
    keywords: "income credit earn salary add new income form",
    buttonMatchText: "+ Income",
    altKeyCode: "KeyI",
  },
  {
    id: "filter-expense",
    label: "Filter Recent Transactions: Expense Only",
    category: "Expense",
    shortcutHint: "Filter",
    keywords: "filter expense list show expenses debit transactions",
    buttonMatchText: "Expense",
  },
  {
    id: "filter-income",
    label: "Filter Recent Transactions: Income Only",
    category: "Income",
    shortcutHint: "Filter",
    keywords: "filter income list show income credit transactions",
    buttonMatchText: "Income",
  },
  {
    id: "filter-all",
    label: "Show All Recent Transactions",
    category: "Transactions",
    shortcutHint: "Filter",
    keywords: "all transactions reset filter list",
    buttonMatchText: "All",
  },
  {
    id: "import-csv",
    label: "Import Transactions from CSV",
    category: "Transactions",
    shortcutHint: "Alt + U",
    keywords: "import csv upload bulk file",
    buttonMatchText: "Import CSV",
  },
  {
    id: "nav-analytics",
    label: "Open Full Analytics & Charts",
    category: "Navigation",
    shortcutHint: "Analytics",
    keywords: "analytics charts graphs breakdown reports",
    buttonMatchText: "View Full Charts",
    route: "/analytics",
  },
  {
    id: "nav-members",
    label: "Manage Workspace Team Members",
    category: "Navigation",
    shortcutHint: "Alt + M",
    keywords: "members team invite roles admin manager",
    buttonMatchText: "Team Members",
    route: "/members",
  },
  {
    id: "nav-audit",
    label: "View Edit & Activity History (Audit Logs)",
    category: "Navigation",
    shortcutHint: "Alt + H",
    keywords: "audit logs history activity edits deletes",
    buttonMatchText: "Edit & Activity History",
    route: "/audit-logs",
  },
  {
    id: "nav-auth-system",
    label: "View Auth System & Device Fingerprints",
    category: "Navigation",
    shortcutHint: "Security",
    keywords: "auth security fingerprint device login sign in access history",
    route: "/auth-system",
  },
  {
    id: "nav-profile",
    label: "Open My Profile",
    category: "Navigation",
    shortcutHint: "Alt + P",
    keywords: "profile account name email details personal",
    buttonMatchText: "My profile",
    route: "/profile",
  },
  {
    id: "nav-export",
    label: "Export Workspace CSV",
    category: "Navigation",
    shortcutHint: "Export",
    keywords: "export download csv statement transactions",
    buttonMatchText: "Export CSV",
    route: "/export",
  },
  {
    id: "nav-settings",
    label: "Open Workspace Settings",
    category: "Navigation",
    shortcutHint: "Settings",
    keywords: "settings preferences theme dark mode shortcut",
    buttonMatchText: "Settings",
    route: "/settings",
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

function highlightMatchingButton(matchText?: string, shouldClick = false) {
  if (!matchText || typeof document === "undefined") return;
  const candidates = Array.from(document.querySelectorAll("button, a")) as HTMLElement[];
  const targetBtn =
    candidates.find((el) => el.textContent?.trim() === matchText) ||
    candidates.find((el) => el.textContent?.trim().includes(matchText));

  if (!targetBtn) return;

  targetBtn.scrollIntoView({ behavior: "smooth", block: "center" });
  const prevOutline = targetBtn.style.outline;
  const prevBoxShadow = targetBtn.style.boxShadow;
  const prevTransition = targetBtn.style.transition;

  targetBtn.style.transition = "all 0.25s ease";
  targetBtn.style.outline = "3px solid #0d9488";
  targetBtn.style.boxShadow = "0 0 0 6px rgba(13, 148, 136, 0.28)";
  targetBtn.focus({ preventScroll: true });

  if (shouldClick) {
    targetBtn.click();
  }

  setTimeout(() => {
    targetBtn.style.outline = prevOutline;
    targetBtn.style.boxShadow = prevBoxShadow;
    targetBtn.style.transition = prevTransition;
  }, 2600);
}

export default function KeyboardShortcutsModal() {
  const router = useRouter();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shortcutSearch, setShortcutSearch] = useState("");
  const shortcutSearchRef = useRef<HTMLInputElement | null>(null);

  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdSearch, setCmdSearch] = useState("");
  const [selectedCmdIdx, setSelectedCmdIdx] = useState(0);
  const cmdInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+K or Cmd+K -> Open Command Search Bar
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key.toLowerCase() === "k" || e.code === "KeyK")) {
        e.preventDefault();
        e.stopPropagation();
        setShortcutsOpen(false);
        setCmdOpen((prev) => {
          const next = !prev;
          if (next) {
            setCmdSearch("");
            setSelectedCmdIdx(0);
            setTimeout(() => cmdInputRef.current?.focus(), 40);
          }
          return next;
        });
        return;
      }

      if (e.key === "Escape") {
        if (cmdOpen) {
          e.preventDefault();
          e.stopPropagation();
          setCmdOpen(false);
          return;
        }
        if (shortcutsOpen) {
          e.preventDefault();
          e.stopPropagation();
          setShortcutsOpen(false);
          return;
        }
      }

      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (isTypingInField(e.target)) return;

      // S -> Open Shortcuts view with focused search bar
      if (e.key.toLowerCase() === "s" || e.code === "KeyS") {
        e.preventDefault();
        setCmdOpen(false);
        setShortcutsOpen((prev) => {
          const next = !prev;
          if (next) {
            setShortcutSearch("");
            setTimeout(() => shortcutSearchRef.current?.focus(), 40);
          }
          return next;
        });
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [cmdOpen, shortcutsOpen]);

  const filteredCommands = useMemo(() => {
    const q = cmdSearch.trim().toLowerCase();
    if (!q) return COMMAND_ACTIONS;
    return COMMAND_ACTIONS.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.keywords.toLowerCase().includes(q) ||
        c.shortcutHint.toLowerCase().includes(q)
    );
  }, [cmdSearch]);

  const filteredShortcutGroups = useMemo(() => {
    const q = shortcutSearch.trim().toLowerCase();
    if (!q) return SHORTCUT_GROUPS;
    return SHORTCUT_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.description.toLowerCase().includes(q) ||
          item.keys.some((k) => k.toLowerCase().includes(q)) ||
          group.title.toLowerCase().includes(q)
      ),
    })).filter((g) => g.items.length > 0);
  }, [shortcutSearch]);

  const executeCommand = (cmd: CommandAction) => {
    setCmdOpen(false);
    setTimeout(() => {
      if (cmd.altKeyCode) {
        window.dispatchEvent(
          new KeyboardEvent("keydown", { code: cmd.altKeyCode, altKey: true, bubbles: true })
        );
        highlightMatchingButton(cmd.buttonMatchText, false);
        return;
      }
      if (cmd.route) {
        highlightMatchingButton(cmd.buttonMatchText, false);
        setTimeout(() => router.push(cmd.route!), 280);
        return;
      }
      highlightMatchingButton(cmd.buttonMatchText, true);
    }, 60);
  };
  if (!cmdOpen && !shortcutsOpen) return null;

  return (
    <>
      {cmdOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Command Shortcut Search"
          onClick={() => setCmdOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-start justify-center pt-20 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl bg-white border border-stone-200 shadow-2xl overflow-hidden text-stone-800"
          >
            <div className="px-4 py-3 border-b border-stone-200 flex items-center gap-2.5 bg-white">
              <span className="text-teal-700 font-bold text-sm">⌘K</span>
              <input
                ref={cmdInputRef}
                type="text"
                value={cmdSearch}
                onChange={(e) => {
                  setCmdSearch(e.target.value);
                  setSelectedCmdIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSelectedCmdIdx((i) =>
                      filteredCommands.length ? (i + 1) % filteredCommands.length : 0
                    );
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSelectedCmdIdx((i) =>
                      filteredCommands.length
                        ? (i - 1 + filteredCommands.length) % filteredCommands.length
                        : 0
                    );
                  } else if (e.key === "Enter" && filteredCommands[selectedCmdIdx]) {
                    e.preventDefault();
                    executeCommand(filteredCommands[selectedCmdIdx]);
                  }
                }}
                placeholder="Search income, expense shortcuts, or jump to section..."
                className="flex-1 text-sm bg-transparent outline-none text-stone-800 placeholder:text-stone-400"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className="text-[11px] px-2 py-0.5 rounded bg-stone-100 text-stone-500 hover:text-stone-800 font-semibold cursor-pointer"
              >
                Esc
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-stone-100 p-2">
              {filteredCommands.length === 0 ? (
                <div className="py-8 text-center text-xs text-stone-400">
                  No matching shortcuts found for &ldquo;{cmdSearch}&rdquo;
                </div>
              ) : (
                filteredCommands.map((cmd, idx) => (
                  <button
                    key={cmd.id}
                    type="button"
                    onMouseEnter={() => setSelectedCmdIdx(idx)}
                    onClick={() => executeCommand(cmd)}
                    className={
                      "w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between gap-3 transition cursor-pointer " +
                      (idx === selectedCmdIdx
                        ? "bg-teal-700 text-white shadow-2xs"
                        : "hover:bg-stone-100 text-stone-800")
                    }
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{cmd.label}</div>
                      <div
                        className={
                          "text-[10px] mt-0.5 font-medium " +
                          (idx === selectedCmdIdx ? "text-teal-100" : "text-stone-400")
                        }
                      >
                        {cmd.category} • Highlights &amp; navigates directly
                      </div>
                    </div>
                    <kbd
                      className={
                        "px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold shrink-0 " +
                        (idx === selectedCmdIdx
                          ? "bg-teal-800 text-teal-100 border border-teal-600"
                          : "bg-stone-100 text-stone-600 border border-stone-200")
                      }
                    >
                      {cmd.shortcutHint}
                    </kbd>
                  </button>
                ))
              )}
            </div>

            <div className="px-4 py-2 bg-stone-100/80 border-t border-stone-200/80 flex items-center justify-between text-[11px] text-stone-500">
              <span>↑↓ Navigate • Enter Select &amp; Highlight Button</span>
              <span>Press S for full guide</span>
            </div>
          </div>
        </div>
      )}

      {shortcutsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="keyboard-shortcuts-title"
          onClick={() => setShortcutsOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-white border border-stone-200 shadow-2xl overflow-hidden text-stone-800"
          >
            <div className="px-5 py-4 bg-teal-700 text-white flex items-center justify-between gap-3">
              <div>
                <h2 id="keyboard-shortcuts-title" className="text-base font-bold leading-tight">
                  Keyboard Shortcuts
                </h2>
                <p className="text-xs text-teal-100 mt-0.5">
                  Search shortcuts below or press <kbd className="px-1.5 py-0.5 rounded bg-teal-800 font-mono text-[11px]">Ctrl+K</kbd> for quick command navigation
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close keyboard shortcuts dialog"
                className="w-8 h-8 rounded-lg bg-teal-800/70 hover:bg-teal-800 flex items-center justify-center text-sm font-bold cursor-pointer transition"
              >
                ✕
              </button>
            </div>

            <div className="px-5 pt-4">
              <input
                ref={shortcutSearchRef}
                type="text"
                value={shortcutSearch}
                onChange={(e) => setShortcutSearch(e.target.value)}
                placeholder="Search available shortcuts (e.g. expense, income, members, CSV)..."
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-white border border-stone-300 focus:border-teal-600 outline-none text-stone-800"
              />
            </div>

            <div className="p-5 max-h-[62vh] overflow-y-auto space-y-5">
              {filteredShortcutGroups.length === 0 ? (
                <p className="text-center text-xs text-stone-400 py-6">
                  No shortcuts match &ldquo;{shortcutSearch}&rdquo;
                </p>
              ) : (
                filteredShortcutGroups.map((group) => (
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
                ))
              )}
            </div>

            <div className="px-5 py-3 bg-stone-100/80 border-t border-stone-200/80 flex items-center justify-between text-xs text-stone-500">
              <span>Disabled automatically while typing in inputs &amp; search fields</span>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                className="px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-900 text-white font-semibold cursor-pointer transition"
              >
                Close (Esc)
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
