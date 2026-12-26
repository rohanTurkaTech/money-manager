"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type AuthRecord = {
  _id: string;
  action: "AUTH";
  summary: string;
  actorName: string;
  actorRole: string;
  visitorId?: string;
  workspaceId?: string;
  workspaceLabel?: string;
  createdAt: string;
};
type WorkspaceOption = { _id: string; name: string };

export default function AuthSystemPage() {
  const router = useRouter();
  const [records, setRecords] = useState<AuthRecord[]>([]);
  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>([]);
  const [workspaceId, setWorkspaceId] = useState("ALL");
  const [role, setRole] = useState("");
  const [isMasterAdmin, setIsMasterAdmin] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    const load = async () => {
      try {
        const params = new URLSearchParams({ action: "AUTH" });
        if (workspaceId !== "ALL") params.set("workspaceId", workspaceId);
        const response = await fetch(`/api/audit-logs?${params.toString()}`, { cache: "no-store" });
        if (response.status === 401 || response.status === 403) {
          router.replace("/");
          return;
        }
        if (!response.ok) return;
        const data = await response.json();
        setRecords(data.logs || []);
        setWorkspaces(data.availableWorkspaces || []);
        setRole(data.currentRole || "");
        setIsMasterAdmin(Boolean(data.isMasterAdmin));
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [router, workspaceId]);

  useEffect(() => {
    setPage(1);
  }, [query, workspaceId]);

  const filteredRecords = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (!clean) return records;
    return records.filter((item) => `${item.actorName} ${item.actorRole} ${item.summary} ${item.visitorId || ""} ${item.workspaceLabel || ""}`.toLowerCase().includes(clean));
  }, [records, query]);
  const fingerprintCount = new Set(records.map((item) => item.visitorId).filter((value) => Boolean(value && value !== "unavailable"))).size;
  const recentCount = records.filter((item) => Date.now() - new Date(item.createdAt).getTime() < 30 * 24 * 60 * 60 * 1000).length;
  const pageCount = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleRecords = filteredRecords.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return <div className="min-h-screen bg-[#F8FAFC] px-4 py-6 text-stone-800 sm:px-6 lg:px-9 lg:py-8">
    <div className="mx-auto w-full max-w-[1440px] space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[.18em] text-teal-700">Security & access</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Auth system</h1>
          <p className="mt-1.5 text-sm text-stone-500">Sign-in activity and device fingerprints for this workspace.</p>
        </div>
        <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-teal-800">{role || "Admin / Manager"} access</span>
      </header>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-stone-200/80 bg-white p-4"><p className="text-[10px] font-bold uppercase tracking-[.13em] text-stone-400">Auth events</p><p className="mt-2 text-2xl font-bold">{loading ? "—" : records.length}</p><p className="mt-1 text-xs text-stone-500">Latest recorded sign-ins</p></div>
        <div className="rounded-2xl border border-stone-200/80 bg-white p-4"><p className="text-[10px] font-bold uppercase tracking-[.13em] text-stone-400">Known devices</p><p className="mt-2 text-2xl font-bold">{loading ? "—" : fingerprintCount}</p><p className="mt-1 text-xs text-stone-500">Unique fingerprint IDs in this view</p></div>
        <div className="rounded-2xl border border-stone-200/80 bg-white p-4"><p className="text-[10px] font-bold uppercase tracking-[.13em] text-stone-400">Last 30 days</p><p className="mt-2 text-2xl font-bold">{loading ? "—" : recentCount}</p><p className="mt-1 text-xs text-stone-500">Authentication events</p></div>
      </section>

      <section className="overflow-hidden rounded-[22px] border border-stone-200/80 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/70 px-4 py-4 sm:px-5">
          <div><h2 className="text-sm font-bold">Authentication history</h2><p className="mt-1 text-xs text-stone-500">Up to 250 recent auth events, including available fingerprint IDs.</p></div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {isMasterAdmin && <div className="relative w-full sm:w-52">
              <select value={workspaceId} onChange={(event) => setWorkspaceId(event.target.value)} className="w-full appearance-none rounded-xl border border-stone-200 bg-white py-2 pl-3 pr-9 text-xs font-semibold text-stone-700 outline-none focus:border-teal-500">
                <option value="ALL">All workspaces</option>{workspaces.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select>
              <svg aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" /></svg>
            </div>}
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search activity or fingerprint" className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs outline-none focus:border-teal-500 sm:w-64 sm:flex-none" />
          </div>
        </div>
        {loading ? <div className="p-8 text-center text-sm text-stone-400">Loading authentication events…</div> : filteredRecords.length === 0 ? <div className="p-10 text-center"><p className="text-sm font-semibold text-stone-600">No auth events found</p><p className="mt-1 text-xs text-stone-400">Try another search or check again after a sign-in is recorded.</p></div> : <div className="divide-y divide-stone-200/60 p-3 sm:p-4">
          {visibleRecords.map((item) => <article key={item._id} className="grid gap-3 rounded-xl px-3 py-3.5 transition hover:bg-slate-50 sm:grid-cols-[minmax(180px,1.1fr)_minmax(180px,1.3fr)_minmax(170px,1fr)_auto] sm:items-center">
            <div className="flex min-w-0 items-center gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-teal-100 text-sm font-bold text-teal-800">{item.actorName?.slice(0, 1).toUpperCase() || "?"}</span><div className="min-w-0"><p className="truncate text-xs font-bold">{item.actorName || "Unknown user"}</p><p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-stone-400">{item.actorRole || "member"}</p></div></div>
            <div className="min-w-0"><p className="text-xs font-semibold text-stone-700">{item.summary}</p><p className="mt-1 text-[10px] text-stone-400">{item.workspaceLabel || "Active workspace"}</p></div>
            <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-stone-400">Device fingerprint</p><p className="mt-1 truncate font-mono text-[10px] text-stone-600" title={item.visitorId || "Fingerprint unavailable"}>{item.visitorId && item.visitorId !== "unavailable" ? item.visitorId : "Not available"}</p></div>
            <time className="text-[10px] font-medium text-stone-400 sm:text-right" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time>
          </article>)}
        </div>}
        {!loading && filteredRecords.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200/70 px-4 py-3 sm:px-5">
          <p className="text-xs text-stone-500">Showing <strong className="text-stone-700">{(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filteredRecords.length)}</strong> of <strong className="text-stone-700">{filteredRecords.length}</strong> events</p>
          <div className="flex items-center gap-2">
            <button type="button" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
            <span className="min-w-20 text-center text-xs font-semibold tabular-nums text-stone-500">Page {currentPage} of {pageCount}</span>
            <button type="button" disabled={currentPage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Next</button>
          </div>
        </div>}
      </section>
      <p className="text-[10px] leading-relaxed text-stone-400">Fingerprint IDs help identify returning devices. They are shown here to workspace admins and managers as part of the existing authentication audit trail.</p>
    </div>
  </div>;
}
