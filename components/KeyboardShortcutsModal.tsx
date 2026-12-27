"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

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
  description: string;
  category: "Quick Create" | "Navigation" | "AI & Voice" | "System";
  shortcutKeys: string[];
  keywords: string;
  privileged?: boolean;
  requiresWrite?: boolean;
  runType:
    | "route"
    | "new-expense"
    | "new-income"
    | "import-csv"
    | "open-ai"
    | "toggle-voice"
    | "toggle-sidebar"
    | "toggle-theme"
    | "go-back"
    | "open-shortcuts"
    | "logout";
  route?: string;
}

interface OverlayShortcut {
  code: string;
  label: string;
  description: string;
  shift?: boolean;
  privileged?: boolean;
}

interface GoChordOption {
  key: string;
  code: string;
  label: string;
  description: string;
  privileged?: boolean;
  route?: string;
  event?: string;
}

const OVERLAY_SHORTCUTS: OverlayShortcut[] = [
  { code: "KeyD", label: "D", description: "Dashboard" },
  { code: "KeyT", label: "T", description: "Transactions" },
  { code: "KeyA", label: "A", description: "New Transaction" },
  { code: "KeyP", label: "P", description: "Profile" },
  { code: "KeyE", label: "E", description: "Expense (Tx page)" },
  { code: "KeyI", label: "I", description: "Income (Tx page)" },
  { code: "KeyU", label: "U", description: "Import CSV (Tx only)" },
  { code: "KeyK", label: "K", description: "AI Assistant" },
  { code: "KeyV", label: "V", description: "Voice open / close" },
  { code: "KeyM", label: "M", description: "Members", privileged: true },
  { code: "KeyH", label: "H", description: "Activity History", privileged: true },
  { code: "KeyB", label: "B", description: "Go Back" },
  { code: "KeyS", label: "S", description: "Toggle Sidebar" },
  { code: "Digit1", label: "1–0", description: "Switch workspace" },
  { code: "KeyL", label: "⇧L", description: "Log out", shift: true },
];

const GO_CHORD_OPTIONS: GoChordOption[] = [
  { key: "D", code: "KeyD", label: "Dashboard", description: "Overview & cashflow", route: "/" },
  { key: "T", code: "KeyT", label: "Transactions", description: "Search & edit history", route: "/transactions" },
  { key: "N", code: "KeyN", label: "New Transaction", description: "Record income or expense", route: "/transactions/new" },
  { key: "A", code: "KeyA", label: "Analytics", description: "Charts & spending trends", route: "/analytics" },
  { key: "P", code: "KeyP", label: "Profile", description: "Account details", route: "/profile" },
  { key: "M", code: "KeyM", label: "Members", description: "Team & roles", route: "/members", privileged: true },
  { key: "H", code: "KeyH", label: "History", description: "Edit & activity logs", route: "/audit-logs", privileged: true },
  { key: "F", code: "KeyF", label: "Auth System", description: "Security & fingerprints", route: "/auth-system", privileged: true },
  { key: "L", code: "KeyL", label: "Log Out", description: "Sign out (asks confirm)", event: "mm:request-logout" },
];

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "Command Palette, Quick Go & Guide",
    items: [
      { keys: ["PRIMARY", "K"], description: "Open searchable Command Palette" },
      { keys: ["S"], description: "Open / close this Keyboard Shortcuts guide" },
      { keys: ["G"], description: "Open quick Go-to popup (D / T / N / A / P / M / H / F / L)" },
      { keys: ["ALT", "hold"], description: "Show live shortcut overlay (detects unrecognized keys)" },
      { keys: ["Esc"], description: "Close active modal, palette, popup, or overlay" },
    ],
  },
  {
    title: "Quick Go-To Menu (after pressing G)",
    items: [
      { keys: ["G", "D"], description: "Go to Dashboard" },
      { keys: ["G", "T"], description: "Go to Transactions" },
      { keys: ["G", "N"], description: "Go to New Transaction page" },
      { keys: ["G", "A"], description: "Go to Analytics" },
      { keys: ["G", "P"], description: "Go to Profile" },
      { keys: ["G", "M"], description: "Go to Members page (Admins & Managers)" },
      { keys: ["G", "H"], description: "Go to Edit & Activity History (Admins & Managers)" },
      { keys: ["G", "F"], description: "Go to Auth System & Fingerprints (Admins & Managers)" },
      { keys: ["G", "L"], description: "Log out (with confirmation dialog)" },
    ],
  },
  {
    title: "Transactions & Entry",
    items: [
      { keys: ["ALT", "E"], description: "New Expense & focus amount (Transactions / New Transaction)" },
      { keys: ["ALT", "I"], description: "New Income & focus amount (Transactions / New Transaction)" },
      { keys: ["ALT", "U"], description: "Open Import CSV modal (Transactions page only)" },
      { keys: ["↑", "↓"], description: "Navigate through Transactions list & filters" },
      { keys: ["E"], description: "Edit currently highlighted transaction" },
      { keys: ["Del"], description: "Delete currently highlighted transaction (Admins & Managers)" },
    ],
  },
  {
    title: "AI & Voice Assistant",
    items: [
      { keys: ["ALT", "K"], description: "Open / close Money Manager AI Assistant" },
      { keys: ["ALT", "V"], description: "Open / close Voice Assistant" },
      { keys: ["PRIMARY", "Shift", "V"], description: "Toggle Voice Assistant (alternate)" },
    ],
  },
  {
    title: "Global Navigation & Workspace",
    items: [
      { keys: ["ALT", "D"], description: "Open Dashboard" },
      { keys: ["ALT", "T"], description: "Open Transactions" },
      { keys: ["ALT", "A"], description: "Open New Transaction page" },
      { keys: ["ALT", "P"], description: "Open Profile" },
      { keys: ["ALT", "M"], description: "Open Members (Admins & Managers)" },
      { keys: ["ALT", "H"], description: "Open Edit & Activity History (Admins & Managers)" },
      { keys: ["ALT", "B"], description: "Go back to previous page" },
      { keys: ["ALT", "S"], description: "Collapse / expand sidebar" },
      { keys: ["ALT", "1–9 / 0"], description: "Switch to workspaces 1 through 10" },
      { keys: ["ALT", "Shift", "1–9 / 0"], description: "Switch to workspaces 11 through 20" },
      { keys: ["ALT", "Shift", "L"], description: "Log out after confirmation" },
    ],
  },
];

const COMMAND_ACTIONS: CommandAction[] = [
  {
    id: "new-transaction",
    label: "New Transaction",
    description: "Open the new transaction form",
    category: "Quick Create",
    shortcutKeys: ["G", "N"],
    keywords: "new add transaction create record entry",
    requiresWrite: true,
    runType: "route",
    route: "/transactions/new",
  },
  {
    id: "new-expense",
    label: "New Expense",
    description: "Start recording a new expense entry",
    category: "Quick Create",
    shortcutKeys: ["ALT", "E"],
    keywords: "expense debit spend out add new",
    requiresWrite: true,
    runType: "new-expense",
  },
  {
    id: "new-income",
    label: "New Income",
    description: "Start recording a new income entry",
    category: "Quick Create",
    shortcutKeys: ["ALT", "I"],
    keywords: "income credit earn salary add new",
    requiresWrite: true,
    runType: "new-income",
  },
  {
    id: "import-csv",
    label: "Import CSV",
    description: "Bulk import transactions on Transactions page",
    category: "Quick Create",
    shortcutKeys: ["ALT", "U"],
    keywords: "import csv upload bulk file sheet",
    requiresWrite: true,
    runType: "import-csv",
  },
  {
    id: "nav-dashboard",
    label: "Dashboard",
    description: "Workspace overview, cashflow & totals",
    category: "Navigation",
    shortcutKeys: ["ALT", "D"],
    keywords: "home overview dashboard stats summary",
    runType: "route",
    route: "/",
  },
  {
    id: "nav-transactions",
    label: "Transactions",
    description: "Search, filter, and edit transactions",
    category: "Navigation",
    shortcutKeys: ["ALT", "T"],
    keywords: "transactions history entries ledger list",
    runType: "route",
    route: "/transactions",
  },
  {
    id: "nav-analytics",
    label: "Analytics",
    description: "Charts, category trends & spending breakdown",
    category: "Navigation",
    shortcutKeys: [],
    keywords: "analytics charts graphs breakdown reports",
    runType: "route",
    route: "/analytics",
  },
  {
    id: "nav-members",
    label: "Members & Roles",
    description: "Manage workspace team members and permissions",
    category: "Navigation",
    shortcutKeys: ["ALT", "M"],
    keywords: "members team invite roles admin manager employee guest",
    privileged: true,
    runType: "route",
    route: "/members",
  },
  {
    id: "nav-audit",
    label: "Edit & Activity History",
    description: "Inspect workspace audit logs and changes",
    category: "Navigation",
    shortcutKeys: ["ALT", "H"],
    keywords: "audit logs history activity edits deletes",
    privileged: true,
    runType: "route",
    route: "/audit-logs",
  },
  {
    id: "nav-auth-system",
    label: "Auth System · Fingerprints",
    description: "Security events and login device history",
    category: "Navigation",
    shortcutKeys: [],
    keywords: "auth security fingerprint device login access",
    privileged: true,
    runType: "route",
    route: "/auth-system",
  },
  {
    id: "nav-export",
    label: "CSV Export",
    description: "Download workspace transactions statement",
    category: "Navigation",
    shortcutKeys: [],
    keywords: "export download csv statement backup",
    runType: "route",
    route: "/export",
  },
  {
    id: "nav-profile",
    label: "Profile",
    description: "View your personal account details",
    category: "Navigation",
    shortcutKeys: ["ALT", "P"],
    keywords: "profile account name email details",
    runType: "route",
    route: "/profile",
  },
  {
    id: "nav-settings",
    label: "Settings",
    description: "Appearance, theme & shortcut reference",
    category: "Navigation",
    shortcutKeys: [],
    keywords: "settings preferences theme dark light mode",
    runType: "route",
    route: "/settings",
  },
  {
    id: "go-back",
    label: "Go Back",
    description: "Return to the previous page",
    category: "Navigation",
    shortcutKeys: ["ALT", "B"],
    keywords: "back previous return history",
    runType: "go-back",
  },
  {
    id: "open-ai",
    label: "AI Assistant",
    description: "Open or close Money Manager AI chat",
    category: "AI & Voice",
    shortcutKeys: ["ALT", "K"],
    keywords: "ai assistant chat gpt ask money manager",
    runType: "open-ai",
  },
  {
    id: "toggle-voice",
    label: "Voice Assistant",
    description: "Start or stop hands-free voice assistant",
    category: "AI & Voice",
    shortcutKeys: ["ALT", "V"],
    keywords: "voice mic assistant speak listen",
    runType: "toggle-voice",
  },
  {
    id: "toggle-sidebar",
    label: "Toggle Sidebar",
    description: "Collapse or expand left navigation rail",
    category: "System",
    shortcutKeys: ["ALT", "S"],
    keywords: "sidebar collapse expand menu navigation",
    runType: "toggle-sidebar",
  },
  {
    id: "toggle-theme",
    label: "Toggle Dark / Light Theme",
    description: "Switch workspace color appearance",
    category: "System",
    shortcutKeys: [],
    keywords: "dark light mode theme appearance color",
    runType: "toggle-theme",
  },
  {
    id: "open-shortcuts",
    label: "Keyboard Shortcuts Guide",
    description: "View all keyboard shortcuts",
    category: "System",
    shortcutKeys: ["S"],
    keywords: "shortcuts hotkeys keys help guide",
    runType: "open-shortcuts",
  },
  {
    id: "logout",
    label: "Log Out",
    description: "Sign out of Money Manager",
    category: "System",
    shortcutKeys: ["ALT", "Shift", "L"],
    keywords: "logout sign out exit account",
    runType: "logout",
  },
];

function detectMacPlatform() {
  if (typeof navigator === "undefined") return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    navigator.userAgent;
  return /mac|iphone|ipad|ipod/i.test(platform);
}

function platformKey(key: string, isMac: boolean) {
  if (key === "PRIMARY") return isMac ? "⌘" : "Ctrl";
  if (key === "ALT") return isMac ? "Option" : "Alt";
  if (key === "Shift") return isMac ? "⇧" : "Shift";
  return key;
}

function readableCode(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return code.slice(6);
  return code;
}

function isTypingInField(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  if (target.closest("[contenteditable='true'], [role='textbox']")) return true;
  return false;
}

function getCachedRole(): { role: string; isSuperAdmin: boolean } {
  if (typeof window === "undefined") return { role: "guest", isSuperAdmin: false };
  try {
    const raw = sessionStorage.getItem("mm_cached_user");
    if (!raw) return { role: "guest", isSuperAdmin: false };
    const parsed = JSON.parse(raw);
    return {
      role: String(parsed?.role || "guest"),
      isSuperAdmin: Boolean(parsed?.isSuperAdmin),
    };
  } catch {
    return { role: "guest", isSuperAdmin: false };
  }
}

export default function KeyboardShortcutsModal() {
  const router = useRouter();
  const pathname = usePathname();
  const [isMac, setIsMac] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [userRole, setUserRole] = useState<string>("guest");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  const [modifierOpen, setModifierOpen] = useState(false);
  const [activeShortcutCode, setActiveShortcutCode] = useState<string | null>(null);
  const [unrecognizedMsg, setUnrecognizedMsg] = useState<string | null>(null);

  const [goOpen, setGoOpen] = useState(false);
  const [goFeedback, setGoFeedback] = useState<{ text: string; tone: "error" | "warn" } | null>(null);

  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shortcutSearch, setShortcutSearch] = useState("");
  const shortcutSearchRef = useRef<HTMLInputElement | null>(null);

  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdSearch, setCmdSearch] = useState("");
  const [selectedCmdIdx, setSelectedCmdIdx] = useState(0);
  const cmdInputRef = useRef<HTMLInputElement | null>(null);

  const refreshRole = useCallback(() => {
    const cached = getCachedRole();
    setUserRole(cached.role);
    setIsSuperAdmin(cached.isSuperAdmin);
  }, []);

  useEffect(() => {
    setIsMac(detectMacPlatform());
    const syncTheme = (event?: Event) => {
      const next =
        event instanceof CustomEvent
          ? Boolean(event.detail)
          : document.documentElement.dataset.theme === "dark" ||
            localStorage.getItem("mm_theme") === "dark";
      setDarkMode(next);
    };
    syncTheme();
    refreshRole();
    window.addEventListener("mm:theme-change", syncTheme);
    window.addEventListener("focus", refreshRole);
    return () => {
      window.removeEventListener("mm:theme-change", syncTheme);
      window.removeEventListener("focus", refreshRole);
    };
  }, [refreshRole, pathname]);

  const isPrivileged = isSuperAdmin || userRole === "admin" || userRole === "manager";
  const canWrite = isPrivileged || userRole === "employee";

  const flashUnrecognized = useCallback((msg: string) => {
    setUnrecognizedMsg(msg);
  }, []);

  const executeGoChord = useCallback(
    (opt: GoChordOption) => {
      const { role, isSuperAdmin: superAdmin } = getCachedRole();
      const allowed = !opt.privileged || superAdmin || role === "admin" || role === "manager";
      if (!allowed) {
        setGoFeedback({
          text: `${opt.label} is restricted to Admins & Managers.`,
          tone: "warn",
        });
        return;
      }
      setGoOpen(false);
      setGoFeedback(null);
      if (opt.event) {
        window.dispatchEvent(new Event(opt.event));
        return;
      }
      if (opt.route) {
        router.push(opt.route);
      }
    },
    [router]
  );

  const executeCommand = useCallback(
    (cmd: CommandAction) => {
      setCmdOpen(false);
      setModifierOpen(false);
      setGoOpen(false);
      setUnrecognizedMsg(null);

      switch (cmd.runType) {
        case "route":
          if (cmd.route) router.push(cmd.route);
          break;
        case "new-expense":
          if (pathname === "/transactions/new") {
            window.dispatchEvent(new CustomEvent("mm:set-tx-type", { detail: { type: "expense" } }));
          } else {
            try { sessionStorage.setItem("mm_new_tx_type", "expense"); } catch {}
            router.push("/transactions/new");
          }
          break;
        case "new-income":
          if (pathname === "/transactions/new") {
            window.dispatchEvent(new CustomEvent("mm:set-tx-type", { detail: { type: "income" } }));
          } else {
            try { sessionStorage.setItem("mm_new_tx_type", "income"); } catch {}
            router.push("/transactions/new");
          }
          break;
        case "import-csv":
          if (pathname === "/transactions") {
            window.dispatchEvent(new Event("mm:open-csv-import"));
          } else {
            try { sessionStorage.setItem("mm_open_csv_import", "1"); } catch {}
            router.push("/transactions");
          }
          break;
        case "open-ai":
          window.dispatchEvent(new Event("mm:open-ai-assistant"));
          break;
        case "toggle-voice":
          window.dispatchEvent(new Event("mm:toggle-voice-assistant"));
          break;
        case "toggle-sidebar":
          window.dispatchEvent(new Event("mm:toggle-sidebar"));
          break;
        case "toggle-theme":
          window.dispatchEvent(new Event("mm:toggle-theme"));
          break;
        case "go-back":
          if (window.history.length > 1) router.back();
          else router.push("/");
          break;
        case "open-shortcuts":
          setShortcutsOpen(true);
          setShortcutSearch("");
          setTimeout(() => shortcutSearchRef.current?.focus(), 40);
          break;
        case "logout":
          window.dispatchEvent(new Event("mm:request-logout"));
          break;
      }
    },
    [pathname, router]
  );

  useEffect(() => {
    const modName = isMac ? "Option" : "Alt";

    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd+K / Ctrl+K -> Command Palette (always works globally)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key.toLowerCase() === "k" || e.code === "KeyK")) {
        e.preventDefault();
        e.stopPropagation();
        refreshRole();
        setModifierOpen(false);
        setUnrecognizedMsg(null);
        setGoOpen(false);
        setGoFeedback(null);
        setShortcutsOpen(false);
        setCmdOpen((prev) => {
          const next = !prev;
          if (next) {
            setCmdSearch("");
            setSelectedCmdIdx(0);
            setTimeout(() => cmdInputRef.current?.focus(), 30);
          }
          return next;
        });
        return;
      }

      // Escape closes whatever overlay/dialog is open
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
        if (goOpen) {
          e.preventDefault();
          e.stopPropagation();
          setGoOpen(false);
          setGoFeedback(null);
          return;
        }
        if (modifierOpen) {
          setModifierOpen(false);
          setActiveShortcutCode(null);
          setUnrecognizedMsg(null);
          return;
        }
      }

      // Handle G chord popup keys immediately when open
      if (goOpen) {
        if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
        if (["Shift", "Control", "Alt", "Meta", "CapsLock", "Tab"].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        const match = GO_CHORD_OPTIONS.find(
          (opt) => opt.code === e.code || opt.key.toLowerCase() === e.key.toLowerCase()
        );
        if (match) {
          executeGoChord(match);
        } else {
          const label = e.key.length === 1 ? e.key.toUpperCase() : readableCode(e.code);
          const validKeys = GO_CHORD_OPTIONS.map((o) => o.key).join(", ");
          setGoFeedback({
            text: `Unrecognized key "${label}" — choose ${validKeys}`,
            tone: "error",
          });
        }
        return;
      }

      // Option / Alt hold overlay & unrecognized shortcut feedback
      if (e.key === "Alt" && !e.ctrlKey && !e.metaKey && !cmdOpen && !shortcutsOpen) {
        if (!isTypingInField(e.target)) {
          refreshRole();
          setUnrecognizedMsg(null);
          setModifierOpen(true);
        }
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && !cmdOpen && !shortcutsOpen) {
        if (isTypingInField(e.target)) return;
        if (["Alt", "Shift", "Control", "Meta"].includes(e.key)) return;
        setModifierOpen(true);
        const isWorkspaceDigit = e.code === "Digit0" || /^Digit[1-9]$/.test(e.code) || /^Numpad[0-9]$/.test(e.code);
        const shortcut =
          OVERLAY_SHORTCUTS.find(
            (item) => item.code === e.code && Boolean(item.shift) === e.shiftKey
          ) || (isWorkspaceDigit ? OVERLAY_SHORTCUTS.find((item) => item.code === "Digit1") : null);

        if (shortcut) {
          setActiveShortcutCode(shortcut.code === "Digit1" ? e.code : shortcut.code);
          setUnrecognizedMsg(null);
        } else {
          setActiveShortcutCode(null);
          const keyLabel = readableCode(e.code);
          const prefix = e.shiftKey ? `${modName}+Shift+` : `${modName}+`;
          flashUnrecognized(`Unrecognized shortcut: ${prefix}${keyLabel}`);
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (isTypingInField(e.target) || cmdOpen) return;

      // Single G -> Open Go-to popup
      if ((e.key.toLowerCase() === "g" || e.code === "KeyG") && !shortcutsOpen) {
        e.preventDefault();
        e.stopPropagation();
        refreshRole();
        setModifierOpen(false);
        setGoFeedback(null);
        setGoOpen(true);
        return;
      }

      // Single S -> Open Shortcuts guide
      if (e.key.toLowerCase() === "s" || e.code === "KeyS") {
        e.preventDefault();
        setCmdOpen(false);
        setGoOpen(false);
        refreshRole();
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

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Alt" || !e.altKey) {
        setModifierOpen(false);
        setActiveShortcutCode(null);
        setUnrecognizedMsg(null);
      }
    };

    const handleBlur = () => {
      setModifierOpen(false);
      setActiveShortcutCode(null);
      setUnrecognizedMsg(null);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("blur", handleBlur);
    };
  }, [cmdOpen, executeGoChord, flashUnrecognized, goOpen, isMac, modifierOpen, refreshRole, shortcutsOpen]);

  const availableCommands = useMemo(() => {
    return COMMAND_ACTIONS.filter((cmd) => {
      if (cmd.privileged && !isPrivileged) return false;
      if (cmd.requiresWrite && !canWrite) return false;
      return true;
    });
  }, [isPrivileged, canWrite]);

  const filteredCommands = useMemo(() => {
    const q = cmdSearch.trim().toLowerCase();
    if (!q) return availableCommands;
    return availableCommands.filter((c) => {
      const hint = c.shortcutKeys.map((k) => platformKey(k, isMac)).join("+").toLowerCase();
      return (
        c.label.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.keywords.toLowerCase().includes(q) ||
        hint.includes(q)
      );
    });
  }, [availableCommands, cmdSearch, isMac]);

  useEffect(() => {
    if (selectedCmdIdx >= filteredCommands.length) {
      setSelectedCmdIdx(0);
    }
  }, [filteredCommands.length, selectedCmdIdx]);

  const filteredShortcutGroups = useMemo(() => {
    const q = shortcutSearch.trim().toLowerCase();
    if (!q) return SHORTCUT_GROUPS;
    return SHORTCUT_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.description.toLowerCase().includes(q) ||
          item.keys.some(
            (k) => k.toLowerCase().includes(q) || platformKey(k, isMac).toLowerCase().includes(q)
          ) ||
          group.title.toLowerCase().includes(q)
      ),
    })).filter((g) => g.items.length > 0);
  }, [shortcutSearch, isMac]);

  const visibleOverlayShortcuts = useMemo(
    () => OVERLAY_SHORTCUTS.filter((item) => !item.privileged || isPrivileged),
    [isPrivileged]
  );

  if (!cmdOpen && !shortcutsOpen && !modifierOpen && !goOpen) return null;

  const modName = isMac ? "Option" : "Alt";
  const primaryLabel = isMac ? "⌘K" : "Ctrl+K";

  return (
    <>
      {/* 1. Premium Option / Alt Hold Overlay */}
      {modifierOpen && !cmdOpen && !shortcutsOpen && !goOpen && (
        <aside
          aria-label={`${modName} keyboard shortcuts`}
          className={
            "mm-pop-in fixed bottom-5 right-5 z-[60] w-[min(27rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border shadow-[0_24px_64px_rgba(2,6,23,0.32)] backdrop-blur-xl " +
            (darkMode
              ? "border-slate-700/80 bg-slate-900/92 text-slate-100"
              : "border-slate-200/90 bg-white/95 text-slate-900")
          }
        >
          <div
            className={
              "flex items-center justify-between border-b px-4 py-2.5 " +
              (darkMode ? "border-slate-800 bg-slate-950/60" : "border-slate-200/80 bg-slate-50/90")
            }
          >
            <div className="flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-gradient-to-br from-[#0F6E61] to-[#148F7D] text-[10px] font-bold text-white">
                {isMac ? "⌥" : "A"}
              </span>
              <span className="text-xs font-bold tracking-tight">{modName} Shortcuts</span>
            </div>
            <span className={"text-[10px] font-medium " + (darkMode ? "text-slate-400" : "text-slate-500")}>
              Release {modName} to hide
            </span>
          </div>

          {unrecognizedMsg && (
            <div
              role="status"
              className={
                "mm-shake mx-3 mt-2.5 flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px] font-semibold " +
                (darkMode
                  ? "border-rose-500/40 bg-rose-950/60 text-rose-300"
                  : "border-rose-200 bg-rose-50 text-rose-700")
              }
            >
              <span aria-hidden="true">⚠</span>
              <span>{unrecognizedMsg}</span>
            </div>
          )}

          <div className="grid max-h-[55vh] grid-cols-2 gap-1.5 overflow-y-auto p-3">
            {visibleOverlayShortcuts.map((shortcut) => {
              const isActive =
                activeShortcutCode === shortcut.code ||
                (shortcut.code === "Digit1" &&
                  /^(Digit|Numpad)[0-9]$/.test(activeShortcutCode || ""));
              return (
                <div
                  key={`${shortcut.code}-${shortcut.shift ? "shift" : "plain"}`}
                  className={
                    "flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-[11px] transition-all duration-100 " +
                    (isActive
                      ? "border-[#0F6E61] bg-gradient-to-r from-[#0F6E61] to-[#138574] text-white shadow-[0_6px_16px_rgba(15,110,97,0.28)]"
                      : darkMode
                      ? "border-slate-800 bg-slate-800/50 text-slate-300"
                      : "border-slate-200/70 bg-slate-50/70 text-slate-700")
                  }
                >
                  <kbd
                    className={
                      "inline-flex min-w-[26px] shrink-0 items-center justify-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold " +
                      (isActive
                        ? "border-white/25 bg-white/15 text-white"
                        : darkMode
                        ? "border-slate-700 bg-slate-900 text-teal-300"
                        : "border-slate-200 bg-white text-slate-800 shadow-2xs")
                    }
                  >
                    {shortcut.label}
                  </kbd>
                  <span className="truncate font-medium">{shortcut.description}</span>
                </div>
              );
            })}
          </div>
        </aside>
      )}

      {/* 2. G Chord Quick Go-To Popup */}
      {goOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quick Go To Menu"
          onClick={() => {
            setGoOpen(false);
            setGoFeedback(null);
          }}
          className="mm-fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[3px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={
              "mm-pop-in w-full max-w-lg overflow-hidden rounded-2xl border shadow-[0_28px_72px_rgba(2,6,23,0.32)] " +
              (darkMode
                ? "border-slate-700/80 bg-slate-900 text-slate-100"
                : "border-slate-200/90 bg-white text-slate-900")
            }
          >
            <div
              className={
                "flex items-center justify-between border-b px-4 py-3 " +
                (darkMode ? "border-slate-800 bg-slate-950/60" : "border-slate-100 bg-slate-50/80")
              }
            >
              <div className="flex items-center gap-2.5">
                <kbd className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-[#0F6E61] to-[#148F7D] font-mono text-xs font-bold text-white shadow-sm">
                  G
                </kbd>
                <div>
                  <h3 className="text-xs font-bold leading-none">Go to…</h3>
                  <p className={"mt-0.5 text-[10px] " + (darkMode ? "text-slate-400" : "text-slate-500")}>
                    Press a key below to jump instantly
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGoOpen(false);
                  setGoFeedback(null);
                }}
                className={
                  "rounded-lg border px-2 py-0.5 font-mono text-[10px] font-semibold cursor-pointer transition " +
                  (darkMode
                    ? "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
                    : "border-slate-200 bg-white text-slate-500 hover:text-slate-800")
                }
              >
                Esc
              </button>
            </div>

            {goFeedback && (
              <div
                role="status"
                className={
                  "mm-shake mx-3 mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px] font-semibold " +
                  (goFeedback.tone === "warn"
                    ? darkMode
                      ? "border-amber-500/40 bg-amber-950/50 text-amber-300"
                      : "border-amber-200 bg-amber-50 text-amber-800"
                    : darkMode
                    ? "border-rose-500/40 bg-rose-950/50 text-rose-300"
                    : "border-rose-200 bg-rose-50 text-rose-700")
                }
              >
                <span aria-hidden="true">⚠</span>
                <span>{goFeedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-1.5 p-3 sm:grid-cols-2">
              {GO_CHORD_OPTIONS.map((opt) => {
                const locked = Boolean(opt.privileged && !isPrivileged);
                const isDanger = opt.key === "L";
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => executeGoChord(opt)}
                    className={
                      "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition cursor-pointer " +
                      (locked
                        ? darkMode
                          ? "border-slate-800/60 bg-slate-900/40 text-slate-500 opacity-65"
                          : "border-slate-100 bg-slate-50/50 text-slate-400 opacity-70"
                        : isDanger
                        ? darkMode
                          ? "border-rose-900/60 bg-rose-950/25 hover:border-rose-500/60 hover:bg-rose-950/50"
                          : "border-rose-200/70 bg-rose-50/40 hover:border-rose-300 hover:bg-rose-50"
                        : darkMode
                        ? "border-slate-800 bg-slate-800/40 hover:border-teal-500/50 hover:bg-teal-950/40"
                        : "border-slate-200/70 bg-white hover:border-[#0F6E61]/40 hover:bg-[#EAF6F1]/70")
                    }
                  >
                    <kbd
                      className={
                        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold " +
                        (locked
                          ? darkMode
                            ? "border-slate-700 bg-slate-800 text-slate-500"
                            : "border-slate-200 bg-slate-100 text-slate-400"
                          : isDanger
                          ? darkMode
                            ? "border-rose-800 bg-rose-950 text-rose-300"
                            : "border-rose-200 bg-white text-rose-600"
                          : darkMode
                          ? "border-slate-700 bg-slate-900 text-teal-300"
                          : "border-slate-200 bg-slate-50 text-[#0F6E61]")
                      }
                    >
                      {opt.key}
                    </kbd>
                    <div className="min-w-0">
                      <div className={"truncate text-xs font-bold " + (isDanger && !locked ? (darkMode ? "text-rose-300" : "text-rose-700") : "")}>{opt.label}</div>
                      <div className={"truncate text-[10px] " + (darkMode ? "text-slate-400" : "text-slate-500")}>
                        {locked ? "Admins & Managers" : opt.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3. Premium Command Palette (Cmd+K / Ctrl+K) */}
      {cmdOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
          onClick={() => setCmdOpen(false)}
          className="mm-fade-in fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 px-4 pt-16 backdrop-blur-[4px] sm:pt-24"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={
              "mm-pop-in w-full max-w-xl overflow-hidden rounded-2xl border shadow-[0_32px_80px_rgba(2,6,23,0.42)] " +
              (darkMode
                ? "border-slate-700/80 bg-slate-900 text-slate-100"
                : "border-slate-200/90 bg-white text-slate-900")
            }
          >
            <div
              className={
                "flex items-center gap-3 border-b px-4 py-3.5 " +
                (darkMode ? "border-slate-800 bg-slate-900" : "border-slate-200/80 bg-white")
              }
            >
              <span className="inline-flex shrink-0 items-center rounded-md bg-[#EAF6F1] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0F6E61] dark:bg-teal-950 dark:text-teal-300">
                {primaryLabel}
              </span>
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
                placeholder="Type a command, page, or shortcut (e.g. New Transaction, CSV, Voice)…"
                className={
                  "flex-1 bg-transparent text-sm outline-none " +
                  (darkMode
                    ? "text-slate-100 placeholder:text-slate-500"
                    : "text-slate-900 placeholder:text-slate-400")
                }
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className={
                  "rounded-lg border px-2 py-0.5 font-mono text-[10px] font-semibold cursor-pointer transition " +
                  (darkMode
                    ? "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
                    : "border-slate-200 bg-slate-50 text-slate-500 hover:text-slate-800")
                }
              >
                Esc
              </button>
            </div>

            <div className="max-h-[340px] space-y-1 overflow-y-auto p-2">
              {filteredCommands.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <p className={"text-sm font-semibold " + (darkMode ? "text-slate-200" : "text-slate-700")}>
                    Unrecognized command
                  </p>
                  <p className={"mt-1 text-xs " + (darkMode ? "text-slate-400" : "text-slate-500")}>
                    No matching page or shortcut found for &ldquo;{cmdSearch}&rdquo;.
                  </p>
                </div>
              ) : (
                filteredCommands.map((cmd, idx) => {
                  const active = idx === selectedCmdIdx;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onMouseEnter={() => setSelectedCmdIdx(idx)}
                      onClick={() => executeCommand(cmd)}
                      className={
                        "flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition cursor-pointer " +
                        (active
                          ? "bg-gradient-to-r from-[#0F6E61] to-[#138574] text-white shadow-[0_6px_18px_rgba(15,110,97,0.22)]"
                          : darkMode
                          ? "text-slate-200 hover:bg-slate-800/80"
                          : "text-slate-800 hover:bg-slate-100/80")
                      }
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-bold">{cmd.label}</span>
                          <span
                            className={
                              "rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide " +
                              (active
                                ? "bg-white/20 text-white"
                                : darkMode
                                ? "bg-slate-800 text-slate-400"
                                : "bg-slate-100 text-slate-500")
                            }
                          >
                            {cmd.category}
                          </span>
                        </div>
                        <p
                          className={
                            "mt-0.5 truncate text-[11px] " +
                            (active ? "text-teal-50/90" : darkMode ? "text-slate-400" : "text-slate-500")
                          }
                        >
                          {cmd.description}
                        </p>
                      </div>

                      {cmd.shortcutKeys.length > 0 && (
                        <div className="flex shrink-0 items-center gap-1">
                          {cmd.shortcutKeys.map((k, kIdx) => (
                            <kbd
                              key={`${cmd.id}-${k}-${kIdx}`}
                              className={
                                "rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold " +
                                (active
                                  ? "border-white/25 bg-white/15 text-white"
                                  : darkMode
                                  ? "border-slate-700 bg-slate-800 text-slate-300"
                                  : "border-slate-200 bg-slate-50 text-slate-600")
                              }
                            >
                              {platformKey(k, isMac)}
                            </kbd>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <div
              className={
                "flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-[11px] " +
                (darkMode
                  ? "border-slate-800 bg-slate-950/60 text-slate-400"
                  : "border-slate-200/80 bg-slate-50/90 text-slate-500")
              }
            >
              <span>↑↓ Navigate · Enter Open · Esc Close</span>
              <span>Press <kbd className="font-mono font-semibold">S</kbd> for all shortcuts · <kbd className="font-mono font-semibold">G</kbd> to Go</span>
            </div>
          </div>
        </div>
      )}

      {/* 4. Full Keyboard Shortcuts Guide Modal (S) */}
      {shortcutsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="keyboard-shortcuts-title"
          onClick={() => setShortcutsOpen(false)}
          className="mm-fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[4px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={
              "mm-pop-in w-full max-w-2xl overflow-hidden rounded-2xl border shadow-[0_32px_80px_rgba(2,6,23,0.42)] " +
              (darkMode
                ? "border-slate-700/80 bg-slate-900 text-slate-100"
                : "border-slate-200/90 bg-white text-slate-900")
            }
          >
            <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#0F6E61] to-[#138574] px-5 py-4 text-white">
              <div>
                <h2 id="keyboard-shortcuts-title" className="text-base font-bold leading-tight">
                  Keyboard Shortcuts ({isMac ? "macOS" : "Windows / Linux"})
                </h2>
                <p className="mt-0.5 text-xs text-teal-100">
                  Press <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px]">{primaryLabel}</kbd> to run commands or <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px]">G</kbd> to jump anywhere
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close keyboard shortcuts dialog"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 text-sm font-bold transition hover:bg-white/25 cursor-pointer"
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
                placeholder="Search shortcuts (e.g. expense, voice, CSV, go, back, members)…"
                className={
                  "w-full rounded-xl border px-3.5 py-2 text-xs outline-none transition focus:border-[#0F6E61] " +
                  (darkMode
                    ? "border-slate-700 bg-slate-800 text-slate-100 placeholder:text-slate-500"
                    : "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white")
                }
              />
            </div>

            <div className="max-h-[60vh] space-y-5 overflow-y-auto p-5">
              {filteredShortcutGroups.length === 0 ? (
                <div className="py-8 text-center">
                  <p className={"text-sm font-semibold " + (darkMode ? "text-slate-200" : "text-slate-700")}>
                    No matching shortcuts
                  </p>
                  <p className={"mt-1 text-xs " + (darkMode ? "text-slate-400" : "text-slate-500")}>
                    No shortcuts match &ldquo;{shortcutSearch}&rdquo;.
                  </p>
                </div>
              ) : (
                filteredShortcutGroups.map((group) => (
                  <div key={group.title}>
                    <h3
                      className={
                        "mb-2 text-[10px] font-bold uppercase tracking-[0.14em] " +
                        (darkMode ? "text-teal-300/90" : "text-[#0F6E61]")
                      }
                    >
                      {group.title}
                    </h3>
                    <div
                      className={
                        "divide-y rounded-xl border " +
                        (darkMode
                          ? "divide-slate-800 border-slate-800 bg-slate-800/35"
                          : "divide-slate-100 border-slate-200/80 bg-white")
                      }
                    >
                      {group.items.map((item) => (
                        <div
                          key={`${group.title}-${item.description}`}
                          className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-xs"
                        >
                          <span className={"font-medium " + (darkMode ? "text-slate-200" : "text-slate-700")}>
                            {item.description}
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            {item.keys.map((k, idx) => (
                              <span
                                key={`${item.description}-${k}-${idx}`}
                                className="flex items-center gap-1"
                              >
                                {idx > 0 && (
                                  <span className="text-[10px] text-slate-400">
                                    {item.keys[0] === "G" && item.keys.length === 2 ? "→" : "+"}
                                  </span>
                                )}
                                <kbd
                                  className={
                                    "rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold " +
                                    (darkMode
                                      ? "border-slate-700 bg-slate-900 text-teal-300"
                                      : "border-slate-200 bg-slate-50 text-slate-800 shadow-2xs")
                                  }
                                >
                                  {platformKey(k, isMac)}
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

            <div
              className={
                "flex items-center justify-between border-t px-5 py-3 text-xs " +
                (darkMode
                  ? "border-slate-800 bg-slate-950/60 text-slate-400"
                  : "border-slate-200/80 bg-slate-50/90 text-slate-500")
              }
            >
              <span>Single-key shortcuts pause automatically while typing</span>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                className="rounded-xl bg-slate-900 px-3.5 py-1.5 font-semibold text-white transition hover:bg-slate-800 cursor-pointer"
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
