"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import ConfirmModal from "@/components/ConfirmModal";
import { isValidEmail, isValidName, EMAIL_VALIDATION_ERROR } from "@/lib/validators";

type Role = "admin" | "manager" | "employee" | "guest";

interface Member {
  _id: string;
  name: string;
  email: string;
  role: Role;
  isVerified?: boolean;
  inviteLink?: string;
  createdAt?: string;
}

const ROLE_PERMISSIONS: Record<Role, string> = {
  admin:
    "Full access to all features, members, categories, Edit & Activity History, and settings.",
  manager:
    "Can add/remove employees & guests, view Edit & Activity History, manage categories, and edit or delete any entry.",
  employee:
    "Can add entries and edit/update only their own entries (cannot delete any entries, view audit history, or manage members).",
  guest:
    "Read-only access (can view workspace entries; cannot add, edit, or delete).",
};

const ALL_ROLES: Role[] = ["admin", "manager", "employee", "guest"];

export default function MembersPage() {
  const router = useRouter();
  const [members, setMembers] = useState<Member[]>([]);
  const [currentRole, setCurrentRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("employee");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [toast, setToast] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    variant: "danger" | "primary";
    onConfirm: () => void;
  } | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const roleSelectRefs = useRef<Record<string, HTMLSelectElement | null>>({});
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const roleSelectRef = useRef<HTMLSelectElement | null>(null);
  const submitBtnRef = useRef<HTMLButtonElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  }, []);

  const fetchMembers = async () => {
    try {
      const res = await fetch("/api/members");
      if (res.status === 401 || res.status === 403) {
        router.replace("/");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        const roleFromApi: Role = data.currentRole || "guest";
        if (roleFromApi !== "admin" && roleFromApi !== "manager") {
          router.replace("/");
          return;
        }
        setMembers(data.members || []);
        setCurrentRole(roleFromApi);
      } else {
        const errData = await res.json().catch(() => ({}));
        setError(errData.error || "Unable to load team members right now.");
        setCurrentRole("admin");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMembers();
  }, []);

  useEffect(() => {
    if (!loading && currentRole) {
      const t = setTimeout(() => {
        nameInputRef.current?.focus();
      }, 80);
      return () => clearTimeout(t);
    }
  }, [loading, currentRole]);

  const canRemoveTarget = useCallback(
    (targetRole: Role) => {
      if (targetRole === "admin") return false;
      if (currentRole === "admin") return true;
      if (currentRole === "manager") {
        return targetRole === "employee" || targetRole === "guest";
      }
      return false;
    },
    [currentRole]
  );

  const handleRoleChange = useCallback(
    async (memberId: string, newRole: Role) => {
      const targetMember = members.find((item) => item._id === memberId);
      if (targetMember && targetMember.role === newRole) return;
      setConfirmDialog({
        title: "Confirm Role Change",
        message: `Are you sure you want to change ${targetMember?.name || "this member"}'s role to ${newRole.toUpperCase()}?`,
        confirmLabel: `Change to ${newRole.toUpperCase()}`,
        variant: "primary",
        onConfirm: async () => {
          setConfirmDialog(null);
          setError("");
          setSuccess("");
          const res = await fetch(`/api/members/${memberId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ role: newRole }),
          });
          const data = await res.json();
          if (res.ok) {
            showToast(`Role updated to ${newRole.toUpperCase()}`);
            fetchMembers();
          } else {
            setError(data.error || "Failed to update role");
            fetchMembers();
          }
        },
      });
      return;
      setError("");
      setSuccess("");
      const res = await fetch(`/api/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: newRole }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Role updated to ${newRole.toUpperCase()}`);
        fetchMembers();
      } else {
        setError(data.error || "Failed to update role");
      }
    },
    [showToast]
  );

  const handleRemoveMember = useCallback(
    async (member: Member) => {
      setConfirmDialog({
        title: "Remove Team Member",
        message: `Are you sure you want to remove ${member.name} (${member.role.toUpperCase()}) from this workspace? Their access will be revoked immediately.`,
        confirmLabel: "Yes, Remove",
        variant: "danger",
        onConfirm: async () => {
          setConfirmDialog(null);
          setDeletingId(member._id);
          setError("");
          setSuccess("");
          try {
            const res = await fetch(`/api/members/${member._id}`, { method: "DELETE" });
            const data = await res.json();
            if (res.ok) {
              showToast(`${member.name} removed from workspace`);
              fetchMembers();
            } else {
              setError(data.error || "Failed to remove member");
            }
          } finally {
            setDeletingId(null);
          }
        },
      });
      return;
      if (deletingId) return;
      setError("");
      setSuccess("");
      setDeletingId(member._id);
      try {
        const res = await fetch(`/api/members/${member._id}`, { method: "DELETE" });
        const data = await res.json();
        if (res.ok) {
          showToast(`${member.name} deleted successfully`);
          fetchMembers();
        } else {
          setError(data.error || "Failed to remove member");
        }
      } finally {
        setDeletingId(null);
      }
    },
    [deletingId, showToast]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.code === "KeyB" || e.key.toLowerCase() === "b" || e.key === "∫")) {
        e.preventDefault();
        router.push("/");
        return;
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const formElements = [
        nameInputRef.current,
        emailInputRef.current,
        roleSelectRef.current,
        submitBtnRef.current,
      ].filter(Boolean) as HTMLElement[];

      const formIdx = activeEl ? formElements.indexOf(activeEl) : -1;

      if (formIdx !== -1) {
        if (activeEl instanceof HTMLSelectElement) {
          if (e.key === "Enter") {
            e.preventDefault();
            try {
              (activeEl as HTMLSelectElement & { showPicker?: () => void }).showPicker?.();
            } catch {}
            return;
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            return;
          }
        }
        if (e.key === "ArrowDown") {
          e.preventDefault();
          activeEl?.blur();
          if (members.length > 0) setSelectedIndex(0);
          return;
        }

        if (e.key === "ArrowRight") {
          const isInput = activeEl instanceof HTMLInputElement;
          const atEnd =
            !isInput ||
            activeEl.selectionStart === null ||
            activeEl.selectionStart === activeEl.value.length;
          if (atEnd && formIdx < formElements.length - 1) {
            e.preventDefault();
            formElements[formIdx + 1].focus();
          }
          return;
        }

        if (e.key === "ArrowLeft") {
          const isInput = activeEl instanceof HTMLInputElement;
          const atStart =
            !isInput ||
            activeEl.selectionStart === null ||
            activeEl.selectionStart === 0;
          if (atStart && formIdx > 0) {
            e.preventDefault();
            formElements[formIdx - 1].focus();
          }
          return;
        }
        return;
      }

      if (members.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (selectedIndex >= members.length - 1 && nameInputRef.current) {
          setSelectedIndex(-1);
          nameInputRef.current.focus();
        } else {
          setSelectedIndex((prev) => (prev < 0 ? 0 : prev + 1));
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (selectedIndex <= 0 && nameInputRef.current) {
          setSelectedIndex(-1);
          nameInputRef.current.focus();
        } else {
          setSelectedIndex((prev) => Math.max(0, prev - 1));
        }
      } else if (
        e.altKey &&
        (e.code === "KeyR" || e.key.toLowerCase() === "r" || e.key === "®") &&
        (currentRole === "admin" || currentRole === "manager") &&
        selectedIndex >= 0
      ) {
        const activeMember = members[selectedIndex];
        if (!activeMember || activeMember.role === "admin") return;
        if (currentRole === "manager" && activeMember.role === "manager") return;
        e.preventDefault();
        const sel = roleSelectRefs.current[activeMember._id];
        if (sel) {
          sel.focus();
          try {
            (sel as HTMLSelectElement & { showPicker?: () => void }).showPicker?.();
          } catch {}
        }
      } else if (
        (e.key === "ArrowRight" || e.key === "ArrowLeft") &&
        currentRole === "admin" &&
        selectedIndex >= 0
      ) {
        e.preventDefault();
        const activeMember = members[selectedIndex];
        if (!activeMember || activeMember.role === "admin") return;
        const currIdx = ALL_ROLES.indexOf(activeMember.role);
        const nextIdx =
          e.key === "ArrowRight"
            ? (currIdx + 1) % ALL_ROLES.length
            : (currIdx - 1 + ALL_ROLES.length) % ALL_ROLES.length;
        handleRoleChange(activeMember._id, ALL_ROLES[nextIdx]);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedIndex >= 0) {
        const activeMember = members[selectedIndex];
        if (activeMember && canRemoveTarget(activeMember.role)) {
          e.preventDefault();
          handleRemoveMember(activeMember);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [members, selectedIndex, currentRole, router, canRemoveTarget, handleRoleChange, handleRemoveMember]);

  if (loading || !currentRole) {
    return (
      <div className="min-h-screen bg-[#F3F4F1] flex items-center justify-center text-stone-600 text-sm font-medium">
        Verifying access permissions...
      </div>
    );
  }

  const canAddMembers = currentRole === "admin" || currentRole === "manager";
  const assignableRoles: Role[] =
    currentRole === "admin" ? ["admin", "manager", "employee", "guest"] : ["employee", "guest"];

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!isValidName(name)) {
      setError("Name must contain only letters (minimum 3 characters).");
      return;
    }
    if (!isValidEmail(email)) {
      setError(EMAIL_VALIDATION_ERROR);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to add member");
        return;
      }

      setSuccess(data.message || `Invitation email sent to ${email} (valid for 10 minutes)!`);
      setName("");
      setEmail("");
      setRole("employee");
      fetchMembers();
    } catch {
      setError("Network error while adding member.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F4F1] text-stone-800 py-8 px-4 sm:px-6 lg:px-8">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-stone-900 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2">
          <span className="text-teal-400">✓</span>
          <span>{toast}</span>
        </div>
      )}

      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold text-stone-800">Team Members & Roles</h1>
              <span className="px-2.5 py-0.5 text-xs font-bold uppercase rounded-lg bg-teal-100 text-teal-800">
                Your Role: {currentRole}
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-1">
              Shortcuts: ↑/↓ Form & List • ←/→ Move Fields/Roles • Enter Submit • Del Remove • Alt/Opt+B Back
            </p>
          </div>
          <Link
            href="/"
            className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition"
          >
            ← Back to Dashboard
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(["admin", "manager", "employee", "guest"] as Role[]).map((r) => (
            <div
              key={r}
              className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-4 space-y-1.5"
            >
              <span className="inline-block px-2 py-0.5 text-[11px] font-bold uppercase rounded-md bg-stone-200/80 text-stone-800">
                {r}
              </span>
              <p className="text-xs text-stone-600 leading-relaxed">{ROLE_PERMISSIONS[r]}</p>
            </div>
          ))}
        </div>

        {canAddMembers && (
          <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-stone-800">
              {currentRole === "admin" ? "Invite Workspace Member" : "Invite Employee / Guest"}
            </h2>

            {error && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-semibold">
                {error}
              </div>
            )}
            {success && (
              <div className="p-3 bg-teal-50 border border-teal-200 rounded-xl text-teal-800 text-xs font-semibold">
                {success}
              </div>
            )}

            <form
              onSubmit={handleAddMember}
              noValidate
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
            >
              <input
                ref={nameInputRef}
                  autoFocus
                type="text"
                required
                placeholder="Full Name"
                value={name}
                onFocus={() => setSelectedIndex(-1)}
                onChange={(e) => setName(e.target.value)}
                className="px-3.5 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600"
              />
              <input
                ref={emailInputRef}
                type="email"
                required
                placeholder="Email Address (e.g. a@domain.com)"
                value={email}
                onFocus={() => setSelectedIndex(-1)}
                onChange={(e) => setEmail(e.target.value)}
                className="px-3.5 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600"
              />
              <div className="relative">
                <select
                  ref={roleSelectRef}
                  value={role}
                  onFocus={() => setSelectedIndex(-1)}
                  onChange={(e) => setRole(e.target.value as Role)}
                  className="w-full appearance-none pl-3.5 pr-9 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600 capitalize cursor-pointer"
                >
                  {assignableRoles.map((r) => (
                    <option key={r} value={r}>
                      {r.charAt(0).toUpperCase() + r.slice(1)}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-500 text-xs font-bold">
                  ▾
                </span>
              </div>
              <button
                ref={submitBtnRef}
                type="submit"
                disabled={submitting}
                className="py-2.5 px-4 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition disabled:opacity-50 cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {submitting ? "Sending Invite..." : "Send Invite →"}
              </button>
            </form>
          </div>
        )}

        <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-stone-800">
            Workspace Members ({members.length})
          </h2>

          <div className="divide-y divide-stone-200/80">
            {members.map((m, idx) => (
              <div
                key={m._id}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => setSelectedIndex(idx)}
                className={
                  "py-3.5 px-2.5 -mx-2.5 rounded-xl flex flex-wrap items-center justify-between gap-3 transition cursor-pointer " +
                  (selectedIndex === idx ? "bg-teal-50/70 ring-1 ring-teal-500/40" : "")
                }
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-teal-700 text-white font-bold text-sm flex items-center justify-center uppercase">
                    {m.name?.charAt(0) || "U"}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-stone-800">{m.name}</p>
                      {m.isVerified === false && (
                        <>
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-amber-100 text-amber-800">
                            Pending Setup
                          </span>
                          
                        </>
                      )}
                    </div>
                    {m.isVerified === false && m.inviteLink ? (
                      <button
                        type="button"
                        title="Click to copy invite setup link"
                        onClick={async (e) => {
                          e.stopPropagation();
                          try {
                            await navigator.clipboard.writeText(m.inviteLink!);
                            showToast(`📋 Invite link copied for ${m.email}!`);
                          } catch {
                            showToast(m.inviteLink!);
                          }
                        }}
                        className="text-xs text-teal-700 hover:text-teal-900 underline decoration-dotted font-medium cursor-pointer text-left"
                      >
                        {m.email} (click to copy invite link)
                      </button>
                    ) : (
                      <p className="text-xs text-stone-500">{m.email}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  {((currentRole === "admin" && m.role !== "admin") ||
                    (currentRole === "manager" && (m.role === "employee" || m.role === "guest"))) ? (
                    <div className="relative">
                      <select
                        ref={(el) => {
                          roleSelectRefs.current[m._id] = el;
                        }}
                        data-role-select="true"
                        data-member-id={m._id}
                        value={m.role}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => handleRoleChange(m._id, e.target.value as Role)}
                        className="appearance-none pl-3 pr-8 py-1.5 bg-stone-100 border border-stone-200 rounded-lg text-xs font-semibold capitalize cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-600"
                      >
                        {currentRole === "admin" && <option value="manager">Manager</option>}
                        <option value="employee">Employee</option>
                        <option value="guest">Guest</option>
                      </select>
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 text-[11px] font-bold">
                        ▾
                      </span>
                    </div>
                  ) : (
                    <span className="px-2.5 py-1 bg-stone-200/80 text-stone-700 rounded-lg text-xs font-bold uppercase">
                      {m.role}
                    </span>
                  )}

                  {canRemoveTarget(m.role) && (
                    <button
                      type="button"
                      disabled={deletingId === m._id}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveMember(m);
                      }}
                      className="min-w-[72px] px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold cursor-pointer flex items-center justify-center disabled:opacity-70"
                    >
                      {deletingId === m._id ? (
                        <span className="w-10 h-1.5 bg-rose-200 rounded-full overflow-hidden block"><span className="block h-full w-1/2 bg-rose-600 rounded-full animate-pulse" /></span>
                      ) : (
                        "Remove"
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <ConfirmModal
        open={Boolean(confirmDialog)}
        title={confirmDialog?.title || ""}
        message={confirmDialog?.message || ""}
        confirmLabel={confirmDialog?.confirmLabel}
        variant={confirmDialog?.variant}
        onConfirm={() => confirmDialog?.onConfirm()}
        onCancel={() => {
          setConfirmDialog(null);
          fetchMembers();
        }}
      />
    </div>
  );
}
