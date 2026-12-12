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
  createdAt?: string;
}

const ROLE_PERMISSIONS: Record<Role, string> = {
  admin:
    "Full access to all features, members, categories, Edit & Activity History, and settings.",
  manager:
    "Can add employees/guests, view Edit & Activity History, manage categories, and edit or delete any entry.",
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
  const [password, setPassword] = useState("");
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

  // Jab tak role verify na ho ya unauthorized ho, kuch render mat karo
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
        body: JSON.stringify({ name, email, password, role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to add member");
        return;
      }

      setSuccess(`${name} added as ${role.toUpperCase()}!`);
      setName("");
      setEmail("");
      setPassword("");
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

  return (
    <div className="min-h-screen bg-[#F3F4F1] text-stone-800 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold text-stone-800">Team Members & Roles</h1>
              <span className="px-2.5 py-0.5 text-xs font-bold uppercase rounded-lg bg-teal-100 text-teal-800">
                Your Role: {currentRole}
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-1">
              Manage workspace members and role-based access permissions.
            </p>
          </div>
          <Link
            href="/"
            className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition"
          >
            ← Back to Dashboard
          </Link>
        </div>

        {/* Role Permissions Guide */}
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

        {/* Add Member Form (Visible only to Admin & Manager) */}
        {canAddMembers && (
          <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-stone-800">
              {currentRole === "admin" ? "Add Workspace Member" : "Add Employee / Guest"}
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

            <form onSubmit={handleAddMember} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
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
              <input
                type="password"
                required
                placeholder="Password (e.g. Emp@123)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="px-3.5 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:border-teal-600"
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="px-3.5 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:border-teal-600 capitalize"
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {r.charAt(0).toUpperCase() + r.slice(1)}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={submitting}
                className="py-2.5 px-4 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition disabled:opacity-50 cursor-pointer"
              >
                {submitting ? "Adding..." : "+ Add Member"}
              </button>
            </form>
          </div>
        )}

        {/* Members List */}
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
                    <p className="text-sm font-bold text-stone-800">{m.name}</p>
                    <p className="text-xs text-stone-500">{m.email}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  {currentRole === "admin" ? (
                    <select
                      value={m.role}
                      onChange={(e) => handleRoleChange(m._id, e.target.value as Role)}
                      className="px-3 py-1.5 bg-stone-100 border border-stone-200 rounded-lg text-xs font-semibold capitalize cursor-pointer"
                    >
                      <option value="admin">Admin</option>
                      <option value="manager">Manager</option>
                      <option value="employee">Employee</option>
                      <option value="guest">Guest</option>
                    </select>
                  ) : (
                    <span className="px-2.5 py-1 bg-stone-200/80 text-stone-700 rounded-lg text-xs font-bold uppercase">
                      {m.role}
                    </span>
                  )}

                  {currentRole === "admin" && (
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
