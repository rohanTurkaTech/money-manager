"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useClerk, useUser } from "@clerk/nextjs";
import AiExpenseChatbot from "@/components/AiExpenseChatbot";
import MoneyManagerLogo from "@/components/MoneyManagerLogo";
import WorkspaceSwitcher from "@/components/WorkspaceSwitcher";
import ConfirmModal from "@/components/ConfirmModal";
import type { VoiceExtractedData } from "@/components/VoiceTransactionButton";

type Profile = { name: string; email: string; role?: string; authProvider?: string; isSuperAdmin?: boolean };
type IconName = "dashboard" | "search" | "team" | "transactions" | "analytics" | "reminders" | "history" | "fingerprint" | "export" | "settings" | "profile" | "theme" | "more";

type RouteItem = { label: string; href: string; icon: IconName; shortcut?: string; privileged?: boolean };

const routeGroups: { label: string; items: RouteItem[] }[] = [
  { label: "Finance", items: [
    { label: "Dashboard", href: "/", icon: "dashboard", shortcut: "Alt+D" },
    { label: "Transactions", href: "/transactions", icon: "transactions", shortcut: "Alt+T" },
    { label: "Analytics", href: "/analytics", icon: "analytics" },
    { label: "Reminders & Dues", href: "/reminders", icon: "reminders", shortcut: "Alt+R" },
  ] },
  { label: "Collaboration", items: [
    { label: "Members & roles", href: "/members", icon: "team", shortcut: "Alt+M", privileged: true },
  ] },
  { label: "System", items: [
    { label: "Edit & activity history", href: "/audit-logs", icon: "history", shortcut: "Alt+H", privileged: true },
    { label: "Auth system · fingerprints", href: "/auth-system", icon: "fingerprint", privileged: true },
    { label: "CSV export", href: "/export", icon: "export" },
  ] },
];

function SidebarIcon({ name, size = 19 }: { name: IconName; size?: number }) {
  let drawing: ReactNode = null;
  switch (name) {
    case "dashboard": drawing = <><path d="m3.5 10.5 8.5-7 8.5 7" /><path d="M5.5 9.5v10h5v-6h3v6h5v-10" /></>; break;
    case "search": drawing = <><circle cx="10.8" cy="10.8" r="6.7" /><path d="m16 16 4.5 4.5" /></>; break;
    case "team": drawing = <><circle cx="9" cy="8" r="3.3" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.2 3.2 0 0 1 0 6.2M17 14a5.2 5.2 0 0 1 4.5 5.2" /></>; break;
    case "transactions": drawing = <><path d="M6 3.5h9l4 4V20H6z" /><path d="M14.5 3.5v4h4M9 12h7M9 16h7" /></>; break;
    case "analytics": drawing = <><path d="M4 20V11M10 20V5M16 20v-8M22 20H2" /></>; break;
    case "reminders": drawing = <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></>; break;
    case "history": drawing = <><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" /><path d="M3 3v5h5M12 7v5l3.5 2" /></>; break;
    case "fingerprint": drawing = <><path d="M12 3a7 7 0 0 0-7 7v2M8 21c2-2 2-5 2-8M16 21c-1.5-2.2-1.5-6-1.5-9a2.5 2.5 0 0 0-5 0M19 18c-.5-1.5-.5-4-.5-7a6.5 6.5 0 0 0-13 0v1" /></>; break;
    case "export": drawing = <><path d="M12 3v12M7 10l5 5 5-5M4 17v4h16v-4" /></>; break;
    case "settings": drawing = <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 1.1 1.9-2 2-1.9-1.1a8 8 0 0 1-2 .8L14 21h-4l-.6-2.4a8 8 0 0 1-2-.8l-1.9 1.1-2-2L4.6 15a8 8 0 0 1-.8-2L1.5 12l2.3-1a8 8 0 0 1 .8-2L3.5 7l2-2 1.9 1.1a8 8 0 0 1 2-.8L10 3h4l.6 2.3a8 8 0 0 1 2 .8L18.5 5l2 2-1.1 2a8 8 0 0 1 .8 2l2.3 1-2.3 1a8 8 0 0 1-.8 2Z" /></>; break;
    case "profile": drawing = <><circle cx="12" cy="8" r="3.5" /><path d="M4 21a8 8 0 0 1 16 0" /></>; break;
    case "theme": drawing = <path d="M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5 8.5 8.5 0 1 0 20.5 15.5Z" />; break;
    case "more": drawing = <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>; break;
  }
  return <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{drawing}</svg>;
}

function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(
    target.closest("input, textarea, select, [contenteditable='true'], [role='textbox']")
  );
}

export default function AppChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { signOut } = useClerk();
  const { isSignedIn } = useUser();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [dark, setDark] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [dueRemindersCount, setDueRemindersCount] = useState(0);
  const footerMenuRef = useRef<HTMLDivElement | null>(null);

  const isAuthPage = /^\/(login|register|sign-in|sign-up|verify-email|verify-otp|forgot-password|reset-password|sso-callback)(\/|$)/.test(pathname);
  const showSidebar = !isAuthPage;

  useEffect(() => {
    const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || navigator.userAgent;
    setIsMac(/mac|iphone|ipad|ipod/i.test(platform));
    const savedTheme = localStorage.getItem("mm_theme") === "dark";
    setDark(savedTheme);
    document.documentElement.dataset.theme = savedTheme ? "dark" : "light";
    fetch("/api/auth/me?recordSso=0", { cache: "no-store", credentials: "include" })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (data?.user) setProfile({ name: data.user.name, email: data.user.email, role: data.user.role, authProvider: data.user.authProvider, isSuperAdmin: data.user.isSuperAdmin });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const fetchDueCount = () => {
      const wsId = typeof window !== "undefined" ? localStorage.getItem("mm_active_workspace") : null;
      const query = wsId ? `?workspaceId=${encodeURIComponent(wsId)}` : "";
      fetch(`/api/reminders${query}`, { cache: "no-store", credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.summary && typeof d.summary.dueCount === "number") {
            setDueRemindersCount(d.summary.dueCount);
          }
        })
        .catch(() => {});
    };
    fetchDueCount();
    window.addEventListener("mm:reminders-updated", fetchDueCount);
    window.addEventListener("mm:transactions-refresh", fetchDueCount);
    window.addEventListener("mm:workspace-changed", fetchDueCount);
    return () => {
      window.removeEventListener("mm:reminders-updated", fetchDueCount);
      window.removeEventListener("mm:transactions-refresh", fetchDueCount);
      window.removeEventListener("mm:workspace-changed", fetchDueCount);
    };
  }, [pathname]);

  useEffect(() => {
    const syncTheme = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      setDark(Boolean(event.detail));
      document.documentElement.dataset.theme = event.detail ? "dark" : "light";
    };
    window.addEventListener("mm:theme-change", syncTheme);
    return () => window.removeEventListener("mm:theme-change", syncTheme);
  }, []);

  const requestLogout = useCallback(() => setConfirmLogout(true), []);
  const completeLogout = useCallback(async () => {
    setLoggingOut(true);
    try {
      const clerkSession = Boolean(isSignedIn) || profile?.authProvider === "clerk" || Boolean((window as Window & { Clerk?: { session?: unknown } }).Clerk?.session);
      sessionStorage.clear();
      const logoutReq = fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => {});
      const tasks: Promise<unknown>[] = [logoutReq];
      if (clerkSession) {
        tasks.push(signOut().catch(() => {}));
      }
      await Promise.race([
        Promise.all(tasks),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
    } catch {}
    window.location.replace("/login");
  }, [isSignedIn, profile?.authProvider, signOut]);

  useEffect(() => {
    const onLogoutRequest = () => requestLogout();
    const onToggleSidebar = () => setCollapsed((current) => !current);
    const onToggleTheme = () => {
      setDark((current) => {
        const next = !current;
        localStorage.setItem("mm_theme", next ? "dark" : "light");
        document.documentElement.dataset.theme = next ? "dark" : "light";
        window.dispatchEvent(new CustomEvent("mm:theme-change", { detail: next }));
        return next;
      });
    };
    const isPrivileged = Boolean(profile?.isSuperAdmin || ["admin", "manager"].includes(profile?.role || ""));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || isTyping(event.target)) return;
      if (!event.altKey || event.ctrlKey || event.metaKey) return;

      if (event.shiftKey) {
        if (event.code === "KeyL" || event.key.toLowerCase() === "l") {
          event.preventDefault();
          requestLogout();
        }
        return;
      }

      if (event.code === "KeyD") {
        event.preventDefault();
        setCollapsed(false);
        router.push("/");
        window.setTimeout(() => document.querySelector<HTMLElement>('[data-nav-href="/"]')?.focus(), 0);
      } else if (event.code === "KeyT") {
        event.preventDefault();
        router.push("/transactions");
      } else if (event.code === "KeyA") {
        event.preventDefault();
        router.push("/analytics");
      } else if (event.code === "KeyN") {
        event.preventDefault();
        router.push("/transactions/new");
      } else if (event.code === "KeyP") {
        event.preventDefault();
        router.push("/profile");
      } else if (event.code === "KeyM") {
        if (isPrivileged) {
          event.preventDefault();
          router.push("/members");
        }
      } else if (event.code === "KeyH") {
        if (isPrivileged) {
          event.preventDefault();
          router.push("/audit-logs");
        }
      } else if (event.code === "KeyB") {
        event.preventDefault();
        if (window.history.length > 1) router.back();
        else router.push("/");
      } else if (event.code === "KeyS" && showSidebar) {
        event.preventDefault();
        setCollapsed((current) => !current);
      }
    };
    window.addEventListener("mm:request-logout", onLogoutRequest);
    window.addEventListener("mm:toggle-sidebar", onToggleSidebar);
    window.addEventListener("mm:toggle-theme", onToggleTheme);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mm:request-logout", onLogoutRequest);
      window.removeEventListener("mm:toggle-sidebar", onToggleSidebar);
      window.removeEventListener("mm:toggle-theme", onToggleTheme);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [profile?.isSuperAdmin, profile?.role, requestLogout, router, showSidebar]);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    localStorage.setItem("mm_theme", next ? "dark" : "light");
    document.documentElement.dataset.theme = next ? "dark" : "light";
    window.dispatchEvent(new CustomEvent("mm:theme-change", { detail: next }));
  };

  const canSeeRoute = (item: RouteItem) => !item.privileged || profile?.isSuperAdmin || ["admin", "manager"].includes(profile?.role || "");

  const routeTargetId = (href: string) => {
    if (href === "/") return "nav-dashboard";
    if (href === "/transactions/new") return "new-transaction";
    return `nav-${href.replace(/^\//, "")}`;
  };

  const routeLink = (item: RouteItem, compact = false) => {
    const active = item.href === "/" ? pathname === "/" : pathname === item.href;
    const isReminderDueAlert = item.href === "/reminders" && dueRemindersCount > 0;
    return <Link key={item.href} href={item.href} data-nav-href={item.href} data-shortcut-target={routeTargetId(item.href)} title={compact ? item.label : undefined} aria-current={active ? "page" : undefined} className={`workspace-nav-link ${active ? "workspace-nav-link-active" : ""} ${compact ? "workspace-nav-link-collapsed" : ""} ${isReminderDueAlert ? "mm-reminder-due-glow" : ""}`} onClick={() => setMobileOpen(false)}>
      <span className="workspace-nav-icon"><SidebarIcon name={item.icon} /></span>
      {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
      {!collapsed && isReminderDueAlert && (
        <span className="ml-auto rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
          {dueRemindersCount}
        </span>
      )}
    </Link>;
  };

  return (
    <>
      {showSidebar ? <div className={`workspace-frame ${dark ? "workspace-frame-dark" : ""}`}>
        {mobileOpen && <button aria-label="Close navigation" className="workspace-backdrop" onClick={() => setMobileOpen(false)} />}
        <aside className={`workspace-sidebar ${collapsed ? "workspace-sidebar-collapsed" : ""} ${mobileOpen ? "workspace-sidebar-open" : ""}`}>
          <div className="workspace-sidebar-top">
            <div className="workspace-brand-row">
              <Link href="/" className="workspace-brand" onClick={() => setMobileOpen(false)}>
                <MoneyManagerLogo size={40} />
                {!collapsed && <span><strong>Money Manager</strong><small>AI finance workspace</small></span>}
              </Link>
              <button data-shortcut-target="toggle-sidebar" className="workspace-collapse" onClick={() => setCollapsed((current) => !current)} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? "›" : "‹"}</button>
            </div>
          </div>

          <nav className="workspace-nav" aria-label="Money Manager navigation">
            {routeGroups.map((group) => {
              const items = group.items.filter((item) => canSeeRoute(item));
              if (!items.length) return null;
              return <section className="workspace-nav-group" key={group.label} aria-label={group.label}>
                {!collapsed && <p className="workspace-nav-caption">{group.label}</p>}
                {items.map((item) => routeLink(item, collapsed))}
              </section>;
            })}
          </nav>

          <div className="workspace-sidebar-bottom" ref={footerMenuRef}>
            <WorkspaceSwitcher darkMode={dark} collapsed={collapsed} openUpward onSwitched={() => window.location.reload()} />

            <div className={`workspace-account-card ${collapsed ? "workspace-account-card-collapsed" : ""}`}>
              <Link
                href="/profile"
                data-shortcut-target="nav-profile"
                className="workspace-profile-mini"
                title={`Open profile · ${isMac ? "Option+P" : "Alt+P"}`}
                onClick={() => setMobileOpen(false)}
              >
                <span className="workspace-avatar">{profile?.name?.slice(0, 1).toUpperCase() || "M"}</span>
                {!collapsed && (
                  <span className="workspace-profile-copy">
                    <span className="workspace-profile-heading">
                      <strong>{profile?.name || "Your profile"}</strong>
                      {profile?.role && <span className="workspace-role-badge">{profile.role}</span>}
                    </span>
                    <small>{profile?.email || "Manage account details"}</small>
                  </span>
                )}
              </Link>

              <div className="workspace-utility-bar">
                <button
                  type="button"
                  data-shortcut-target="toggle-theme"
                  className="workspace-utility-btn"
                  onClick={toggleTheme}
                  aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
                  title={dark ? "Light mode" : "Dark mode"}
                >
                  <SidebarIcon name="theme" size={15} />
                  {!collapsed && <span>{dark ? "Light" : "Dark"}</span>}
                </button>
                <Link
                  href="/settings"
                  data-shortcut-target="nav-settings"
                  aria-label="Settings"
                  title="Settings"
                  className={`workspace-utility-btn ${pathname === "/settings" ? "workspace-utility-btn-active" : ""}`}
                  onClick={() => setMobileOpen(false)}
                >
                  <SidebarIcon name="settings" size={15} />
                  {!collapsed && <span>Settings</span>}
                </Link>
                <button
                  type="button"
                  data-shortcut-target="logout"
                  className="workspace-utility-btn workspace-utility-btn-danger"
                  onClick={requestLogout}
                  aria-label="Log out"
                  title={`Log out · ${isMac ? "Option+Shift+L" : "Alt+Shift+L"}`}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <path d="m16 17 5-5-5-5" />
                    <path d="M21 12H9" />
                  </svg>
                  {!collapsed && <span>Log out</span>}
                </button>
              </div>
            </div>
          </div>
        </aside>

        <main className="workspace-main" key={pathname}>
          <div className="workspace-mobile-header">
            <button onClick={() => { setCollapsed(false); setMobileOpen(true); }} aria-label="Open navigation">☰</button>
            <span>Money Manager</span>
            <Link href="/profile" aria-label="Open profile">{profile?.name?.slice(0, 1).toUpperCase() || "M"}</Link>
          </div>
          {children}
        </main>
      </div> : children}
      {showSidebar && <AiExpenseChatbot
        darkMode={dark}
        showTrigger={pathname !== "/"}
        onTransactionAdded={() => window.dispatchEvent(new Event("mm:transactions-refresh"))}
        onVoiceExtracted={(transcript, data: VoiceExtractedData) => {
          const act = String((data as { action?: string })?.action || "");
          const replyLower = String((data as { spokenReply?: string })?.spokenReply || "").toLowerCase();
          const txLower = String(transcript || "").toLowerCase();
          const todayIso = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split("T")[0];
          const itemDate = Array.isArray((data as any)?.items) && (data as any).items[0]?.date ? String((data as any).items[0].date) : "";
          const isFutureDate = /^\d{4}-\d{2}-\d{2}$/.test(itemDate) && itemDate > todayIso;
          const isReminderFlow =
            act === "add_reminder" ||
            isFutureDate ||
            /(aayeg|aane hain|deni hai|dena hai|karni hai|karna hai|kharch hoga|reminder|future)/i.test(txLower) ||
            replyLower.includes("reminder") ||
            replyLower.includes("kisko deni") ||
            replyLower.includes("kahan se aayeg");
          if (isReminderFlow) {
            if (pathname !== "/reminders") router.push("/reminders");
            window.dispatchEvent(new CustomEvent("mm:reminders-updated"));
            return;
          }
          const detail = { transcript, data };
          try { sessionStorage.setItem("mm_voice_draft", JSON.stringify(detail)); } catch {}
          if (pathname !== "/transactions/new") router.push("/transactions/new");
          window.dispatchEvent(new CustomEvent("mm:voice-transaction-extracted", { detail }));
        }}
        onVoiceConfirmSave={() => window.dispatchEvent(new Event("mm:voice-transaction-saved"))}
      />}
      <ConfirmModal
        open={confirmLogout}
        title="Log out of Money Manager?"
        message="You will be signed out of this account. You can sign back in at any time."
        confirmLabel={loggingOut ? "Logging out…" : "Log out"}
        variant="danger"
        onConfirm={() => { if (!loggingOut) void completeLogout(); }}
        onCancel={() => setConfirmLogout(false)}
      />
    </>
  );
}
