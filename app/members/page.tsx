"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";

type Role = "admin" | "manager" | "employee" | "guest";

interface Member {
  _id: string;
  name: string;
  email: string;
  role: Role;
  isVerified?: boolean;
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
  const [submitting, setSubmitting] = useState(false);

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
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMembers();
  }, []);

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
    setSubmitting(true);

    try {
      const res = await fetch("/api/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to add member");
        return;
      }

      setSuccess(
        data.message || `Invitation email sent to ${email} to verify & set their password!`
      );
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

  const handleRoleChange = async (memberId: string, newRole: Role) => {
    setError("");
    setSuccess("");
    const res = await fetch(`/api/members/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: newRole }),
    });
    const data = await res.json();
    if (res.ok) {
      setSuccess("Member role updated!");
      fetchMembers();
    } else {
      setError(data.error || "Failed to update role");
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setError("");
    setSuccess("");
    const res = await fetch(`/api/members/${memberId}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) {
      setSuccess("Member removed from workspace.");
      fetchMembers();
    } else {
      setError(data.error || "Failed to remove member");
    }
  };

  const canRemoveTarget = (targetRole: Role) => {
    if (currentRole === "admin") return true;
    if (currentRole === "manager") {
      return targetRole === "employee" || targetRole === "guest";
    }
    return false;
  };

  return (
    <div className="min-h-screen bg-[#F3F4F1] text-stone-800 py-8 px-4 sm:px-6 lg:px-8">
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
              Invite members via email—they verify their email and set their own password.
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
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
            >
              <input
                type="text"
                required
                placeholder="Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="px-3.5 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:border-teal-600"
              />
              <input
                type="email"
                required
                placeholder="Email Address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="px-3.5 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:border-teal-600"
              />
              <div className="relative">
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                  className="w-full appearance-none pl-3.5 pr-9 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:border-teal-600 capitalize cursor-pointer"
                >
                  {assignableRoles.map((r) => (
                    <option key={r} value={r}>
                      {r.charAt(0).toUpperCase() + r.slice(1)}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-stone-500 text-xs">
                  ▼
                </span>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="py-2.5 px-4 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition disabled:opacity-50 cursor-pointer"
              >
                {submitting ? "Sending Invite..." : "✉ Send Invite"}
              </button>
            </form>
          </div>
        )}

        <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-stone-800">
            Workspace Members ({members.length})
          </h2>

          <div className="divide-y divide-stone-200/80">
            {members.map((m) => (
              <div
                key={m._id}
                className="py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-teal-700 text-white font-bold text-sm flex items-center justify-center uppercase">
                    {m.name?.charAt(0) || "U"}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-stone-800">{m.name}</p>
                      {m.isVerified === false && (
                        <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-amber-100 text-amber-800">
                          Pending Setup
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500">{m.email}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  {currentRole === "admin" ? (
                    <div className="relative">
                      <select
                        value={m.role}
                        onChange={(e) => handleRoleChange(m._id, e.target.value as Role)}
                        className="appearance-none pl-3 pr-8 py-1.5 bg-stone-100 border border-stone-200 rounded-lg text-xs font-semibold capitalize cursor-pointer focus:outline-none focus:border-teal-600"
                      >
                        <option value="admin">Admin</option>
                        <option value="manager">Manager</option>
                        <option value="employee">Employee</option>
                        <option value="guest">Guest</option>
                      </select>
                      <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-stone-500 text-[10px]">
                        ▼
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
                      onClick={() => handleRemoveMember(m._id)}
                      className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
