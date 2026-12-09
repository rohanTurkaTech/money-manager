"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

interface Transaction {
  _id: string;
  title?: string;
  description?: string;
  amount: number;
  type: "income" | "expense";
  category?: string;
  paymentMode?: "Cash" | "UPI" | "Card" | "Others";
  createdAt?: string;
}

interface UserProfile {
  name: string;
  email: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [filter, setFilter] = useState<"all" | "income" | "expense">("all");
  const [modeFilter, setModeFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [formData, setFormData] = useState({
    title: "",
    amount: "",
    type: "expense" as "income" | "expense",
    category: "General",
    paymentMode: "UPI" as "Cash" | "UPI" | "Card" | "Others",
  });

  const fetchUserProfile = async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
      }
    } catch (error) {
      console.error("Error fetching profile:", error);
    }
  };

  const fetchTransactions = async () => {
    try {
      const res = await fetch("/api/transactions");
      const data = await res.json();
      if (Array.isArray(data)) {
        setTransactions(data);
      } else if (data.transactions && Array.isArray(data.transactions)) {
        setTransactions(data.transactions);
      }
    } catch (error) {
      console.error("Error fetching transactions:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUserProfile();
    fetchTransactions();
  }, []);

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title || !formData.amount) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: formData.title,
          description: formData.title,
          amount: Number(formData.amount),
          type: formData.type,
          category: formData.category,
          paymentMode: formData.paymentMode,
        }),
      });

      if (res.ok) {
        setFormData({
          title: "",
          amount: "",
          type: "expense",
          category: "General",
          paymentMode: "UPI",
        });
        fetchTransactions();
      }
    } catch (error) {
      console.error("Error adding transaction:", error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/transactions/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setTransactions((prev) => prev.filter((item) => item._id !== id));
      }
    } catch (error) {
      console.error("Error deleting transaction:", error);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const totalIncome = transactions
    .filter((t) => t.type === "income")
    .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const totalExpense = transactions
    .filter((t) => t.type === "expense")
    .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const totalBalance = totalIncome - totalExpense;

  const filteredTransactions = transactions.filter((t) => {
    const matchesType = filter === "all" ? true : t.type === filter;
    const matchesMode =
      modeFilter === "All" ? true : (t.paymentMode || "UPI") === modeFilter;
    const text = `${t.title || ""} ${t.category || ""} ${t.paymentMode || ""}`.toLowerCase();
    const matchesSearch = text.includes(searchQuery.toLowerCase());
    return matchesType && matchesMode && matchesSearch;
  });
  return (
    <div className="min-h-screen bg-[#F3F4F1] text-stone-800 flex flex-col md:flex-row">
      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-stone-900/30 backdrop-blur-xs z-20 md:hidden"
        />
      )}

      {/* Left Responsive Sidebar */}
      <aside
        className={`fixed md:sticky top-0 left-0 z-30 h-screen w-64 bg-[#FAF9F6] border-r border-stone-200/80 flex flex-col justify-between p-5 transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="space-y-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-teal-700 text-stone-50 font-bold text-lg flex items-center justify-center shadow-sm">
                ₹
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-stone-800 leading-none">
                  Money Manager
                </h1>
                <p className="text-[11px] text-stone-500 mt-1">Finance Tracker</p>
              </div>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="md:hidden p-1.5 text-stone-500 hover:text-stone-800 rounded-lg"
            >
              ✕
            </button>
          </div>

          <nav className="space-y-1.5">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-2">
              Overview
            </p>
            {(
              [
                { id: "all", label: "All Transactions", icon: "◈" },
                { id: "income", label: "Income Records", icon: "↓" },
                { id: "expense", label: "Expense Records", icon: "↑" },
              ] as const
            ).map((nav) => (
              <button
                key={nav.id}
                onClick={() => {
                  setFilter(nav.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-semibold rounded-xl transition cursor-pointer ${
                  filter === nav.id
                    ? "bg-teal-700/10 text-teal-800"
                    : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                }`}
              >
                <span className="text-base">{nav.icon}</span>
                <span>{nav.label}</span>
              </button>
            ))}
          </nav>
        </div>

        {/* Bottom User Profile Card + Logout */}
        <div className="space-y-3 pt-4 border-t border-stone-200/80">
          {user && (
            <div className="flex items-center gap-3 p-2.5 bg-stone-100/90 border border-stone-200/70 rounded-xl">
              <div className="w-9 h-9 rounded-lg bg-teal-700 text-stone-50 font-bold text-sm flex items-center justify-center uppercase shrink-0">
                {user.name?.charAt(0) || "U"}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-stone-800 truncate">{user.name}</p>
                <p className="text-[11px] text-stone-500 truncate">{user.email}</p>
              </div>
            </div>
          )}

          <button
            onClick={handleLogout}
            className="w-full py-2.5 text-xs font-semibold text-stone-600 bg-stone-100 hover:bg-rose-50 hover:text-rose-700 border border-stone-200 hover:border-rose-200 rounded-xl transition cursor-pointer"
          >
            Logout Account
          </button>
        </div>
      </aside>

      {/* Right Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Slim Mobile Top Bar */}
        <header className="md:hidden sticky top-0 z-10 bg-[#FAF9F6]/90 backdrop-blur-md border-b border-stone-200/80 px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-teal-700 text-stone-50 font-bold flex items-center justify-center">
              ₹
            </div>
            <span className="font-bold text-sm text-stone-800">Money Manager</span>
          </div>
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 bg-stone-100 border border-stone-200 rounded-lg text-stone-700 text-sm font-bold"
          >
            ☰
          </button>
        </header>

        {/* Main Content Container */}
        <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {/* 3 Summary Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
            <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                Total Balance
              </p>
              <h2
                className={`text-2xl sm:text-3xl font-bold mt-2 tracking-tight ${
                  totalBalance >= 0 ? "text-stone-800" : "text-rose-700"
                }`}
              >
                ₹{totalBalance.toLocaleString("en-IN")}
              </h2>
              <p className="text-xs text-stone-500 mt-1.5">Available net funds</p>
            </div>

            <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                  Total Income
                </p>
                <span className="px-2 py-0.5 text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200/60 rounded-lg">
                  + Credit
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-teal-700 mt-2 tracking-tight">
                ₹{totalIncome.toLocaleString("en-IN")}
              </h2>
              <p className="text-xs text-stone-500 mt-1.5">Total earnings recorded</p>
            </div>

            <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                  Total Expense
                </p>
                <span className="px-2 py-0.5 text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/60 rounded-lg">
                  - Debit
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-rose-700 mt-2 tracking-tight">
                ₹{totalExpense.toLocaleString("en-IN")}
              </h2>
              <p className="text-xs text-stone-500 mt-1.5">Total spending recorded</p>
            </div>
          </section>
          {/* Form + History Grid */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Add Transaction Card */}
            <div className="lg:col-span-4 bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5 sm:p-6">
              <h3 className="text-base font-bold text-stone-800 mb-4">
                Add New Transaction
              </h3>

              <form onSubmit={handleAddTransaction} className="space-y-4">
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-stone-200/70 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, type: "expense" })}
                    className={
                      "py-2 text-xs font-semibold rounded-lg transition cursor-pointer " +
                      (formData.type === "expense"
                        ? "bg-[#FAF9F6] text-rose-700 shadow-sm"
                        : "text-stone-500 hover:text-stone-800")
                    }
                  >
                    Expense
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, type: "income" })}
                    className={
                      "py-2 text-xs font-semibold rounded-lg transition cursor-pointer " +
                      (formData.type === "income"
                        ? "bg-[#FAF9F6] text-teal-700 shadow-sm"
                        : "text-stone-500 hover:text-stone-800")
                    }
                  >
                    Income
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
                    Title / Description
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Grocery, Salary, Rent"
                    className="w-full px-3.5 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm text-stone-800 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600 transition"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
                      Amount (₹)
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      placeholder="500"
                      className="w-full px-3.5 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm text-stone-800 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600 transition"
                      value={formData.amount}
                      onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
                      Category
                    </label>
                    <select
                      className="w-full px-3.5 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm text-stone-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600 transition"
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    >
                      <option value="General">General</option>
                      <option value="Food & Dining">Food & Dining</option>
                      <option value="Travel">Travel</option>
                      <option value="Bills & Rent">Bills & Rent</option>
                      <option value="Shopping">Shopping</option>
                      <option value="Salary">Salary</option>
                      <option value="Freelance">Freelance</option>
                      <option value="Others">Others</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
                    Payment Mode
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(["UPI", "Cash", "Card", "Others"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setFormData({ ...formData, paymentMode: mode })}
                        className={
                          "py-2 text-xs font-semibold rounded-xl border transition cursor-pointer " +
                          (formData.paymentMode === mode
                            ? "bg-teal-700 text-stone-50 border-teal-700 shadow-xs"
                            : "bg-stone-100/80 text-stone-600 border-stone-200 hover:bg-stone-200/70")
                        }
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 bg-teal-700 hover:bg-teal-800 text-stone-50 text-sm font-semibold rounded-xl shadow-sm transition disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Adding..." : "+ Add Transaction"}
                </button>
              </form>
            </div>
            {/* Right: Transaction History List */}
            <div className="lg:col-span-8 bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <h3 className="text-base font-bold text-stone-800">
                  Recent Transactions
                </h3>

                <div className="inline-flex p-1 bg-stone-200/70 rounded-xl self-start sm:self-auto">
                  {(["all", "income", "expense"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setFilter(tab)}
                      className={
                        "px-3 py-1.5 text-xs font-semibold capitalize rounded-lg transition cursor-pointer " +
                        (filter === tab
                          ? "bg-[#FAF9F6] text-stone-800 shadow-sm"
                          : "text-stone-500 hover:text-stone-800")
                      }
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search Bar & Mode Filter */}
              <div className="flex flex-col sm:flex-row gap-2.5 mb-5">
                <input
                  type="text"
                  placeholder="Search by title, category, or mode..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="flex-1 px-3.5 py-2 bg-stone-100/80 border border-stone-200 rounded-xl text-xs sm:text-sm text-stone-800 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:border-teal-600 transition"
                />
                <select
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value)}
                  className="px-3 py-2 bg-stone-100/80 border border-stone-200 rounded-xl text-xs sm:text-sm font-medium text-stone-700 focus:bg-white focus:outline-none focus:border-teal-600 transition"
                >
                  <option value="All">All Modes</option>
                  <option value="UPI">UPI Only</option>
                  <option value="Cash">Cash Only</option>
                  <option value="Card">Card Only</option>
                  <option value="Others">Others</option>
                </select>
              </div>

              {loading ? (
                <div className="py-12 text-center text-sm text-stone-400">
                  Loading transactions...
                </div>
              ) : filteredTransactions.length === 0 ? (
                <div className="py-12 text-center border-2 border-dashed border-stone-200 rounded-xl">
                  <p className="text-sm font-semibold text-stone-600">
                    No matching transactions
                  </p>
                  <p className="text-xs text-stone-400 mt-1">
                    Try clearing filters or add a new transaction.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredTransactions.map((item) => (
                    <div
                      key={item._id}
                      className="flex items-center justify-between gap-3 p-3.5 sm:p-4 bg-stone-100/70 hover:bg-stone-100 border border-stone-200/60 rounded-xl transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={
                            "w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 " +
                            (item.type === "income"
                              ? "bg-teal-700/10 text-teal-800"
                              : "bg-rose-700/10 text-rose-700")
                          }
                        >
                          {item.type === "income" ? "↓" : "↑"}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-stone-800 truncate">
                            {item.title || item.description || "Transaction"}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 mt-1">
                            <span>{item.category || "General"}</span>
                            <span>•</span>
                            <span className="px-2 py-0.5 text-[11px] font-semibold bg-white border border-stone-200 rounded-md text-stone-700">
                              {item.paymentMode || "UPI"}
                            </span>
                            {item.createdAt && (
                              <span className="text-[11px] text-stone-400">
                                •{" "}
                                {new Date(item.createdAt).toLocaleDateString("en-IN", {
                                  day: "numeric",
                                  month: "short",
                                })}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className={
                            "text-sm sm:text-base font-bold " +
                            (item.type === "income" ? "text-teal-700" : "text-rose-700")
                          }
                        >
                          {item.type === "income" ? "+" : "-"}₹
                          {Number(item.amount).toLocaleString("en-IN")}
                        </span>
                        <button
                          onClick={() => handleDelete(item._id)}
                          title="Delete"
                          className="p-2 text-stone-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
