"use client";

import { useState, useEffect, useRef } from "react";

interface WorkspaceItem {
  _id: string;
  name: string;
  memberCount: number;
  role: string;
  isMember: boolean;
  isCurrent: boolean;
}

interface Props {
  darkMode?: boolean;
  collapsed?: boolean;
  openUpward?: boolean;
  onSwitched?: () => void;
}

export default function WorkspaceSwitcher({ darkMode = false, collapsed = false, openUpward = false, onSwitched }: Props) {
  const [open, setOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const [activeId, setActiveId] = useState("");
  const [activeName, setActiveName] = useState("Workspace");
  const [role, setRole] = useState("admin");
  const [canCreate, setCanCreate] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [creating, setCreating] = useState(false);

  const [showRename, setShowRename] = useState(false);
  const [renameVal, setRenameVal] = useState("");
  const [renaming, setRenaming] = useState(false);

  const [showNameModal, setShowNameModal] = useState(false);
  const [modalName, setModalName] = useState("");
  const [error, setError] = useState("");

  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const fetchWorkspaces = async () => {
    try {
      const res = await fetch("/api/workspaces", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setWorkspaces(d.workspaces || []);
        setActiveId(d.activeWorkspaceId || "");
        setActiveName(d.activeWorkspaceName || "Workspace");
        setRole(d.currentRole || "admin");
        setCanCreate(Boolean(d.canCreateWorkspace));
        setIsSuperAdmin(Boolean(d.isSuperAdmin));

        if (
          d.currentRole === "admin" &&
          typeof d.activeWorkspaceName === "string" &&
          d.activeWorkspaceName.endsWith("'s Workspace") &&
          typeof window !== "undefined"
        ) {
          const key = `mm_ws_named_${d.activeWorkspaceId}`;
          if (!localStorage.getItem(key)) setShowNameModal(true);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkspaces();
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
        setShowCreate(false);
        setShowRename(false);
        setError("");
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const handleSwitch = async (workspaceId: string) => {
    if (switchingId) return;
    setSwitchingId(workspaceId);
    setError("");
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      if (res.ok) {
        try { sessionStorage.removeItem("mm_cached_user"); } catch {}
        setOpen(false);
        if (onSwitched) onSwitched();
        else window.location.reload();
      } else {
        const err = await res.json().catch(() => ({}));
        setError(err.error || "Switch failed");
      }
    } finally {
      setSwitchingId(null);
    }
  };

  useEffect(() => {
    const onWorkspaceShortcut = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable='true'], [role='textbox']")) return;
      const match = event.code.match(/^(?:Digit|Numpad)([0-9])$/);
      if (!match) return;
      const digit = Number(match[1]);
      const workspaceIndex = event.shiftKey ? 9 + (digit === 0 ? 10 : digit) : digit === 0 ? 9 : digit - 1;
      const switchable = workspaces.filter((item) => item.isMember).concat(
        isSuperAdmin ? workspaces.filter((item) => !item.isMember) : []
      );
      const workspace = switchable[workspaceIndex];
      if (!workspace || workspace.isCurrent || switchingId) return;
      event.preventDefault();
      void handleSwitch(workspace._id);
    };
    window.addEventListener("keydown", onWorkspaceShortcut, true);
    return () => window.removeEventListener("keydown", onWorkspaceShortcut, true);
  }, [workspaces, switchingId, isSuperAdmin]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim() || creating) return;
    setCreating(true);
    setError("");
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newWsName.trim() }),
      });
      const d = await res.json();
      if (res.ok) {
        try { sessionStorage.removeItem("mm_cached_user"); } catch {}
        setNewWsName("");
        setShowCreate(false);
        setOpen(false);
        if (onSwitched) onSwitched();
        else window.location.reload();
      } else {
        setError(d.error || "Create failed");
      }
    } finally {
      setCreating(false);
    }
  };

  const handleRename = async (val?: string) => {
    const clean = (val ?? renameVal).trim();
    if (clean.length < 2 || renaming) return;
    setRenaming(true);
    setError("");
    try {
      const res = await fetch("/api/workspaces", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: activeId, name: clean }),
      });
      if (res.ok) {
        if (typeof window !== "undefined" && activeId) {
          localStorage.setItem(`mm_ws_named_${activeId}`, "1");
        }
        setActiveName(clean);
        setShowRename(false);
        setShowNameModal(false);
        fetchWorkspaces();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d.error || "Rename failed");
      }
    } finally {
      setRenaming(false);
    }
  };

  const initial = (activeName || "W").charAt(0).toUpperCase();
  const myWorkspaces = workspaces.filter((w) => w.isMember);
  const adminOtherWorkspaces = isSuperAdmin ? workspaces.filter((w) => !w.isMember) : [];
  return (
    <>
      <div ref={dropdownRef} className="relative w-full min-w-0">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          title={`Active Workspace: ${activeName} (${role}) — Click to switch`}
          aria-haspopup="menu"
          aria-expanded={open}
          className={
            "w-full min-w-0 flex items-center justify-between gap-2 rounded-2xl border transition cursor-pointer " +
            (collapsed ? "p-2 justify-center " : "px-2.5 py-2 ") +
            (darkMode
              ? "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100 shadow-sm"
              : "bg-white hover:bg-[#F1F8F5] border-[#D7E5DF] text-stone-800 shadow-[0_5px_16px_rgba(16,58,43,.05)]") +
            " focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/30 focus-visible:ring-offset-2 " +
            (darkMode ? "focus-visible:ring-offset-slate-950" : "focus-visible:ring-offset-[#F8FAFC]")
          }
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-[#0F6E61] text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,.18)]">
              {initial}
            </div>
            {!collapsed && (
              <div className="text-left min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-bold truncate leading-tight">{loading ? "Loading..." : activeName}</span>
                  <span className={"shrink-0 text-[9px] uppercase font-bold tracking-wide px-1.5 py-0.5 rounded-md " + (darkMode ? "bg-teal-400/15 text-teal-300" : "bg-[#E5F3EF] text-[#0F6E61]")}>
                    {role}
                  </span>
                </div>
              </div>
            )}
          </div>
          {!collapsed && (
            <svg aria-hidden="true" className={"h-4 w-4 shrink-0 transition-transform " + (open ? "rotate-180" : "")} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m5 7.5 5 5 5-5" /></svg>
          )}
        </button>

        {open && (
          <div
            className={
              "rounded-2xl border shadow-[0_18px_48px_rgba(15,23,42,.22)] z-50 overflow-hidden box-border " +
              (collapsed ? "fixed left-20 top-16 w-72 max-w-[calc(100vw-32px)] " : openUpward ? "absolute bottom-full left-0 mb-2 w-full max-w-[300px] " : "absolute left-0 top-full mt-2 w-full max-w-[300px] ") +
              (darkMode
                ? "bg-slate-950 border-slate-700 text-slate-100"
                : "bg-white border-stone-200 text-stone-800")
            }
          >
            <div className={"px-4 py-3 border-b flex items-center justify-between gap-2 " + (darkMode ? "border-slate-800 bg-slate-900" : "border-stone-200 bg-stone-50")}>
              <div className="min-w-0">
                <span className={"block text-[10px] font-bold uppercase tracking-[.12em] truncate " + (darkMode ? "text-slate-300" : "text-slate-600")}>Switch workspace</span>
                <span className="mt-1 block text-[10px] text-slate-400">⌥ 1–0 · ⌥⇧ 11–20</span>
              </div>
              {role === "admin" && !showRename && (
                <button
                  type="button"
                  onClick={() => { setRenameVal(activeName); setShowRename(true); }}
                  className={"shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-semibold cursor-pointer " + (darkMode ? "text-teal-300 hover:bg-slate-800" : "text-teal-700 hover:bg-teal-50")}
                >
                  Rename
                </button>
              )}
            </div>

            {showRename && (
              <div className={"p-3 border-b space-y-2 " + (darkMode ? "border-slate-800 bg-slate-900" : "border-stone-200 bg-teal-50/50")}>
                <input
                  type="text"
                  value={renameVal}
                  onChange={(e) => setRenameVal(e.target.value)}
                  placeholder="New workspace name..."
                  autoFocus
                  className={
                    "w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none " +
                    (darkMode ? "bg-slate-900 border-slate-700 text-white" : "bg-white border-stone-300 text-stone-900")
                  }
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={renaming || renameVal.trim().length < 2}
                    onClick={() => handleRename()}
                    className="flex-1 py-1 rounded-lg bg-teal-600 text-white text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {renaming ? "Saving..." : "Save"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRename(false)}
                    className={"px-2 py-1 rounded-lg text-[11px] cursor-pointer " + (darkMode ? "text-slate-400 hover:bg-slate-800" : "text-slate-500 hover:bg-white")}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="max-h-64 overflow-y-auto space-y-1 p-2">
              {myWorkspaces.map((ws, index) => (
                <button
                  key={ws._id}
                  type="button"
                  disabled={ws.isCurrent || switchingId === ws._id}
                  onClick={() => handleSwitch(ws._id)}
                  className={
                    "w-full rounded-xl border px-2.5 py-2 text-left grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 transition cursor-pointer disabled:cursor-default " +
                    (ws.isCurrent
                      ? darkMode ? "border-teal-800/70 bg-teal-950/50" : "border-teal-100 bg-teal-50/80"
                      : darkMode ? "border-transparent hover:border-slate-700 hover:bg-slate-900" : "border-transparent hover:border-stone-200 hover:bg-stone-50")
                  }
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className={"grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xs font-bold " + (ws.isCurrent ? "bg-teal-700 text-white" : darkMode ? "bg-slate-800 text-slate-200" : "bg-stone-100 text-stone-600")}>{ws.name?.charAt(0).toUpperCase() || "W"}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold truncate" title={ws.name}>{ws.name}</div>
                      <div className={"mt-1 truncate text-[10px] " + (darkMode ? "text-slate-400" : "text-stone-500")}>
                        {ws.memberCount} {ws.memberCount === 1 ? "member" : "members"} <span className="mx-0.5">·</span><span className="uppercase font-semibold">{ws.role}</span>
                      </div>
                    </div>
                  </div>
                  <span className="flex min-w-[58px] flex-col items-end gap-1.5">
                    {index < 20 && <kbd className={"rounded-md border px-1.5 py-0.5 font-mono text-[9px] " + (darkMode ? "border-slate-700 bg-slate-900 text-slate-400" : "border-stone-200 bg-white text-slate-500")}>
                      ⌥ {index >= 10 ? "⇧ " : ""}{index % 10 === 9 ? "0" : (index % 10) + 1}
                    </kbd>}
                    {switchingId === ws._id ? (
                      <span className="text-[10px] font-bold text-teal-600">Switching…</span>
                    ) : ws.isCurrent ? (
                      <span className="rounded-full bg-teal-600 px-2 py-1 text-[9px] font-bold text-white">✓ Active</span>
                    ) : (
                      <span className={"rounded-lg border px-2 py-1 text-[9px] font-semibold " + (darkMode ? "border-slate-700 text-slate-300" : "border-stone-200 text-slate-600")}>Switch →</span>
                    )}
                  </span>
                </button>
              ))}
              {adminOtherWorkspaces.length > 0 && (
                <>
                  <div className="px-2.5 py-2 text-[10px] font-bold uppercase tracking-wider text-amber-600">
                    All Workspaces (Super Admin)
                  </div>
                  {adminOtherWorkspaces.map((ws, index) => (
                    <button
                      key={ws._id}
                      type="button"
                      disabled={switchingId === ws._id}
                      onClick={() => handleSwitch(ws._id)}
                      className={"w-full rounded-xl border border-transparent px-2.5 py-2 text-left grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 transition cursor-pointer " + (darkMode ? "hover:border-slate-700 hover:bg-slate-900" : "hover:border-stone-200 hover:bg-stone-50")}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-xs font-bold text-amber-800">{ws.name?.charAt(0).toUpperCase() || "W"}</span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold truncate" title={ws.name}>{ws.name}</div>
                          <div className="mt-1 truncate text-[10px] text-slate-400">{ws.memberCount} {ws.memberCount === 1 ? "member" : "members"}</div>
                        </div>
                      </div>
                      <span className="flex min-w-[58px] flex-col items-end gap-1.5">
                        {myWorkspaces.length + index < 20 && <kbd className="rounded-md border border-amber-200/80 bg-white/80 px-1.5 py-0.5 font-mono text-[9px] text-amber-700">⌥ {myWorkspaces.length + index >= 10 ? "⇧ " : ""}{(myWorkspaces.length + index) % 10 === 9 ? "0" : ((myWorkspaces.length + index) % 10) + 1}</kbd>}
                        <span className="text-[9px] font-semibold text-amber-600">Inspect →</span>
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>

            {error && <div className="px-3 py-1.5 text-[11px] text-red-500">{error}</div>}

            {canCreate && (
              <div className={"p-2 border-t " + (darkMode ? "border-slate-800 bg-slate-900/70" : "border-stone-200 bg-stone-50/80")}>
                {!showCreate ? (
                  <button
                    type="button"
                    onClick={() => setShowCreate(true)}
                    className={"w-full rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer " + (darkMode ? "text-teal-300 hover:bg-teal-950/60" : "text-teal-700 hover:bg-teal-100/70")}
                  >
                    + Add a workspace
                  </button>
                ) : (
                  <form onSubmit={handleCreate} className="space-y-2">
                    <input
                      type="text"
                      value={newWsName}
                      onChange={(e) => setNewWsName(e.target.value)}
                      placeholder="Enter workspace name..."
                      autoFocus
                      className={
                        "w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none " +
                        (darkMode ? "bg-slate-800 border-slate-700 text-white" : "bg-white border-stone-300 text-stone-900")
                      }
                    />
                    <div className="flex gap-1.5">
                      <button
                        type="submit"
                        disabled={creating || newWsName.trim().length < 2}
                        className="flex-1 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {creating ? "Creating..." : "Create"}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowCreate(false); setError(""); }}
                        className={"px-2.5 py-1.5 rounded-lg text-xs cursor-pointer " + (darkMode ? "text-slate-400 hover:bg-slate-700" : "text-slate-500 hover:bg-white")}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {showNameModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={
              "w-full max-w-md rounded-2xl border p-6 shadow-2xl space-y-4 " +
              (darkMode ? "bg-slate-900 border-slate-700 text-slate-100" : "bg-white border-stone-200 text-stone-800")
            }
          >
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-teal-600">
                Welcome to Money Manager
              </span>
              <h2 className="text-lg font-bold mt-1">Name Your Workspace</h2>
              <p className="text-xs text-slate-400 mt-1">
                Give your workspace a name (e.g., your company, team, or personal budget).
              </p>
            </div>
            <input
              type="text"
              value={modalName}
              onChange={(e) => setModalName(e.target.value)}
              placeholder="e.g. Turka Tech, Personal Finance..."
              autoFocus
              className={
                "w-full px-3.5 py-2.5 text-sm rounded-xl border outline-none " +
                (darkMode ? "bg-slate-800 border-slate-700 text-white" : "bg-stone-50 border-stone-300 text-stone-900")
              }
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== "undefined" && activeId) {
                    localStorage.setItem(`mm_ws_named_${activeId}`, "1");
                  }
                  setShowNameModal(false);
                }}
                className={"px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer " + (darkMode ? "text-slate-300 hover:bg-slate-800" : "text-slate-500 hover:bg-slate-100")}
              >
                Keep Default
              </button>
              <button
                type="button"
                disabled={renaming || modalName.trim().length < 2}
                onClick={() => handleRename(modalName)}
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {renaming ? "Saving..." : "Save Workspace Name"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
