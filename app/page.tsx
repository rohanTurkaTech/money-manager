"use client";
import MoneyManagerLogo from "@/components/MoneyManagerLogo";
import WorkspaceSwitcher from "@/components/WorkspaceSwitcher";
import SidebarPieChart from "@/components/SidebarPieChart";
import CsvImportModal from "@/components/CsvImportModal";
import AiExpenseChatbot from "@/components/AiExpenseChatbot";
import VoiceTransactionButton, { VoiceExtractedData } from "@/components/VoiceTransactionButton";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser, useClerk } from "@clerk/nextjs";
import { getDeviceFingerprint } from "@/lib/fingerprint";
import { DEFAULT_CATEGORY_TREE, DeepCategoryTree } from "@/lib/categories";
import { useDashboardShortcuts } from "@/lib/useDashboardShortcuts";

interface Transaction {
  _id: string;
  title?: string;
  description?: string;
  amount: number;
  type: "income" | "expense";
  category?: string;
  subCategory?: string;
  subSubCategory?: string;
  paymentMode?: string;
  date?: string;
  createdAt?: string;
  createdById?: string;
  createdByName?: string;
  createdByRole?: string;
  updatedByName?: string;
  updatedByRole?: string;
}

type UserRole = "admin" | "manager" | "employee" | "guest";

interface UserProfile {
  _id?: string;
  id?: string;
  name: string;
  email: string;
  role?: UserRole;
}


const STANDARD_PAYMENT_MODES = ["UPI", "Cash", "Card", "Bank", "Cheque"] as const;

export default function DashboardPage() {
  useEffect(() => {
    if (typeof window !== "undefined") {
      sessionStorage.setItem("mm_tab_active", "1");
    }
  }, []);
  const router = useRouter();
  const { isSignedIn, user: clerkUser } = useUser();
  const { signOut } = useClerk();
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const filterBarRef = useRef<HTMLDivElement | null>(null);
  const [selectedTxIndex, setSelectedTxIndex] = useState<number>(-1);
  const [voiceNotice, setVoiceNotice] = useState<{
    transcript: string;
    missing: string[];
  } | null>(null);
  const [heyMmBanner, setHeyMmBanner] = useState<{
    text: string;
    error: string;
    phase: string;
    micLevel: number;
    draftItems?: any[];
    onStop: () => void;
  } | null>(null);

  const handleVoiceConfirmSave = () => {
    setVoiceNotice(null);
    resetForm();
    fetchTransactions();
  };

  const handleVoiceExtracted = (transcript: string, data: VoiceExtractedData) => {
    const validType = data.type === "income" ? "income" : "expense";
    const availableCats = Object.keys(categoryTree[validType] || {});
    const matchedCat =
      availableCats.find((c) => c.toLowerCase() === (data.category || "").toLowerCase()) ||
      data.category ||
      "";
    const availableSubs = matchedCat ? Object.keys(categoryTree[validType]?.[matchedCat] || {}) : [];
    const matchedSub =
      availableSubs.find((s) => s.toLowerCase() === (data.subCategory || "").toLowerCase()) ||
      data.subCategory ||
      "";

    if (matchedSub) setShowSubLevel(true);

    const rawMode = (data.paymentMode || "").trim();
    if (!rawMode) {
      setSelectedModeOption("UPI");
      setCustomPaymentMode("");
    } else {
      const matchedMode = STANDARD_PAYMENT_MODES.find(
        (m) => m.toLowerCase() === rawMode.toLowerCase()
      );
      if (matchedMode) {
        setSelectedModeOption(matchedMode);
        setCustomPaymentMode("");
      } else {
        setSelectedModeOption("Other");
        setCustomPaymentMode(rawMode);
      }
    }

    setFormData((prev) => ({
      ...prev,
      type: validType,
      amount: data.amount && data.amount > 0 ? String(data.amount) : "",
      date: data.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : "",
      category: matchedCat,
      subCategory: matchedSub,
      subSubCategory: "",
      title: data.description || "",
    }));

    setVoiceNotice({
      transcript,
      missing: Array.isArray(data.missingFields) ? data.missingFields : [],
    });
  };
  const todayStr = new Date().toISOString().split("T")[0];

  const [user, setUser] = useState<UserProfile | null>(() => {
    if (typeof window !== "undefined") {
      try {
        const cached = sessionStorage.getItem("mm_cached_user");
        if (cached) return JSON.parse(cached);
      } catch {}
    }
    return null;
  });
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categoryTree, setCategoryTree] = useState<DeepCategoryTree>(DEFAULT_CATEGORY_TREE);

  const [showNewCatInput, setShowNewCatInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newSubCategoryName, setNewSubCategoryName] = useState("");
  const [newSubSubCategoryName, setNewSubSubCategoryName] = useState("");
  const [catSaving, setCatSaving] = useState(false);
   const [showSubLevel, setShowSubLevel] = useState(true);
  const [showSubSubLevel, setShowSubSubLevel] = useState(false);
  const [showNewSubInput, setShowNewSubInput] = useState(false);
  const [showNewSubSubInput, setShowNewSubSubInput] = useState(false);


  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [filter, setFilter] = useState<"all" | "income" | "expense">("all");
  const [modeFilter, setModeFilter] = useState<string>("All");
  const [categoryFilter, setCategoryFilter] = useState<string>("All");
  const [subCategoryFilter, setSubCategoryFilter] = useState<string>("All");
  const [memberFilter, setMemberFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [exportRange, setExportRange] = useState<"today" | "2d" | "7d" | "30d" | "all" | "custom">("30d");
  const [exportFrom, setExportFrom] = useState(todayStr);
  const [exportTo, setExportTo] = useState(todayStr);

  const [selectedModeOption, setSelectedModeOption] = useState<string>("UPI");
  const [customPaymentMode, setCustomPaymentMode] = useState<string>("");

  const [formData, setFormData] = useState({
    title: "",
    amount: "",
    type: "expense" as "income" | "expense",
    category: "Food",
    subCategory: "Groceries",
    subSubCategory: "Pantry",
    date: todayStr,
  });

  const userRole: UserRole = user?.role || "guest";
  const canAddOrEdit = userRole !== "guest";
  const canDelete = userRole === "admin" || userRole === "manager";
  // Admin, Manager, aur Employee teeno categories/sub-categories bana sakte hain
  const canCreateCategory = userRole !== "guest";
  const canDeleteCategory = userRole === "admin" || userRole === "manager";
  const canManageMembers = userRole === "admin" || userRole === "manager";

  const currentTypeMap = categoryTree[formData.type] || {};
  const availableCategories = Object.keys(currentTypeMap);
  const currentSubMap = currentTypeMap[formData.category] || {};
  const availableSubCategories = Object.keys(currentSubMap);
  const availableSubSubCategories = currentSubMap[formData.subCategory] || [];

  useEffect(() => {
    const savedTheme = localStorage.getItem("mm_theme");
    if (savedTheme === "dark") setDarkMode(true);
  }, []);

  useEffect(() => {
    const onImportShortcut = (e: KeyboardEvent) => {
      if (e.altKey && (e.code === "KeyU" || e.key.toLowerCase() === "u" || e.key === "¨")) {
        if (user && user.role !== "guest") {
          e.preventDefault();
          e.stopPropagation();
          setCsvImportOpen((prev) => !prev);
        }
      } else if (e.key === "Escape" && csvImportOpen) {
        e.preventDefault();
        setCsvImportOpen(false);
      }
    };
    window.addEventListener("keydown", onImportShortcut, true);
    return () => window.removeEventListener("keydown", onImportShortcut, true);
  }, [user, csvImportOpen]);

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      localStorage.setItem("mm_theme", next ? "dark" : "light");
      return next;
    });
  };

  const fetchUserProfile = async () => {
    try {
      const visitorId = await getDeviceFingerprint();
      const alreadyLogged = typeof window !== "undefined" && sessionStorage.getItem("mm_fp_logged") === "1";
      const qs = new URLSearchParams({
        visitorId: visitorId || "",
        recordSso: alreadyLogged ? "0" : "1",
      });
      const res = await fetch(`/api/auth/me?${qs.toString()}`, { cache: "no-store", credentials: "include" });
      if (res.status === 401) {
        try { sessionStorage.removeItem("mm_cached_user"); } catch {}
        window.location.replace("/login");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data?.user) {
          if (typeof window !== "undefined") {
            sessionStorage.setItem("mm_tab_active", "1");
            if (!alreadyLogged && visitorId && visitorId !== "unavailable") {
              sessionStorage.setItem("mm_fp_logged", "1");
            }
            try { sessionStorage.setItem("mm_cached_user", JSON.stringify(data.user)); } catch {}
          }
          setUser(data.user);
        }
      }
    } catch (error) {
      console.error("Error fetching profile:", error);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await fetch("/api/categories");
      if (res.ok) {
        const data = await res.json();
        if (data.tree) {
          setCategoryTree(data.tree);
        }
      }
    } catch (error) {
      console.error("Error fetching categories:", error);
    }
  };

  const fetchTransactions = async () => {
    try {
      const res = await fetch("/api/transactions");
      const data = await res.json();
      if (Array.isArray(data)) {
        setTransactions(data);
        try {
          sessionStorage.setItem("mm_transactions_cache", JSON.stringify(data));
        } catch {}
      }
    } catch (error) {
      console.error("Error fetching transactions:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    try {
      const cached = sessionStorage.getItem("mm_transactions_cache");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setTransactions(parsed);
          setLoading(false);
        }
      }
    } catch {}

    fetchUserProfile();
    fetchCategories();
    fetchTransactions();
  }, []);

  useEffect(() => {
    if (isSignedIn && clerkUser) {
      sessionStorage.setItem("mm_tab_active", "1");
      if (!user) {
        const fallbackName =
          clerkUser.fullName ||
          [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") ||
          clerkUser.username ||
          clerkUser.primaryEmailAddress?.emailAddress?.split("@")[0] ||
          "User";
        const fallbackEmail = clerkUser.primaryEmailAddress?.emailAddress || "";
        setUser({
          id: clerkUser.id,
          name: fallbackName,
          email: fallbackEmail,
          role: "guest",
        });
      }
      fetchUserProfile();
    }
  }, [isSignedIn, clerkUser]);


  useEffect(() => {
    if (editingId) return;
    const mapForType = categoryTree[formData.type] || {};
    const cats = Object.keys(mapForType);
    if (formData.category && cats.length > 0 && !cats.includes(formData.category)) {
      setFormData((prev) => ({
        ...prev,
        category: "",
        subCategory: "",
        subSubCategory: "",
      }));
    }
  }, [formData.type, categoryTree, editingId, formData.category]);


  const handleCreateCategory = async () => {
    const targetCategory = newCategoryName.trim() || formData.category;
    const targetSub = newSubCategoryName.trim() || (newSubSubCategoryName.trim() ? formData.subCategory : "");
    const targetSubSub = newSubSubCategoryName.trim();
    if (!targetCategory) return;

    setCatSaving(true);
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: formData.type,
          name: targetCategory,
          subCategory: targetSub,
          subSubCategory: targetSubSub,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Could not add category/sub-category");
        return;
      }
      setNewCategoryName("");
      setNewSubCategoryName("");
      setNewSubSubCategoryName("");
      setShowNewCatInput(false);
      await fetchCategories();
      setFormData((prev) => ({
        ...prev,
        category: targetCategory,
        subCategory: targetSub || prev.subCategory,
        subSubCategory: targetSubSub || (targetSub ? "" : prev.subSubCategory),
      }));
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCategoryLevel = async (level: "category" | "subCategory" | "subSubCategory") => {
    if (!canDeleteCategory) return;
    const params = new URLSearchParams({ type: formData.type, name: formData.category });
    if (level === "subCategory" || level === "subSubCategory") {
      params.set("subCategory", formData.subCategory);
    }
    if (level === "subSubCategory") {
      params.set("subSubCategory", formData.subSubCategory);
    }

    const res = await fetch(`/api/categories?${params.toString()}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Could not delete");
      return;
    }
    await fetchCategories();
    if (level === "subSubCategory") {
      setFormData((prev) => ({ ...prev, subSubCategory: "" }));
    } else if (level === "subCategory") {
      setFormData((prev) => ({ ...prev, subCategory: "", subSubCategory: "" }));
    }
  };

  const resetForm = (keepType?: "income" | "expense") => {
    setEditingId(null);
    const activeType = keepType || formData.type;
    setSelectedModeOption("UPI");
    setCustomPaymentMode("");
    setShowSubLevel(true);
    setShowSubSubLevel(false);
    setFormData({
      title: "",
      amount: "",
      type: activeType,
      category: "",
      subCategory: "",
      subSubCategory: "",
      date: todayStr,
    });
  };



  const handleSubmitTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAddOrEdit || !formData.amount) return;
    const finalTitle =
      formData.title.trim() ||
      formData.subCategory?.trim() ||
      formData.category?.trim() ||
      (formData.type === "income" ? "Income" : "Expense");

    const finalPaymentMode =
      selectedModeOption === "Other"
        ? customPaymentMode.trim() || "Other"
        : selectedModeOption;

    setSubmitting(true);
    try {
      const url = editingId ? `/api/transactions/${editingId}` : "/api/transactions";
      const method = editingId ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: finalTitle,
          description: finalTitle,
          amount: Number(formData.amount),
          type: formData.type,
          category: formData.category,
          subCategory: formData.subCategory,
          subSubCategory: formData.subSubCategory,
          paymentMode: finalPaymentMode,
          date: formData.date,
        }),
      });

      if (res.ok) {
        resetForm();
        fetchTransactions();
      } else {
        const data = await res.json();
        alert(data.error || "Action not allowed");
      }
    } catch (error) {
      console.error("Error saving transaction:", error);
    } finally {
      setSubmitting(false);
    }
  };

  const canUserEditTx = (item: Transaction) => {
    if (!canAddOrEdit) return false;
    if (userRole === "admin" || userRole === "manager") return true;
    const currentUserId = user?._id || user?.id;
    return (
      userRole === "employee" &&
      Boolean(
        (item.createdById && currentUserId && item.createdById === currentUserId) ||
          (!item.createdById && item.createdByName === user?.name)
      )
    );
  };

  const handleEditClick = (item: Transaction) => {
    if (!canUserEditTx(item)) return;
    const currentUserId = user?._id || user?.id;
    const canEditThisItem =
      userRole === "admin" ||
      userRole === "manager" ||
      (userRole === "employee" &&
        ((item.createdById && currentUserId && item.createdById === currentUserId) ||
          (!item.createdById && item.createdByName === user?.name)));
    if (!canEditThisItem) return;
    const itemDate = item.date || item.createdAt || todayStr;
    const existingMode = item.paymentMode || "UPI";
    const isStandard = (STANDARD_PAYMENT_MODES as readonly string[]).includes(existingMode);

    if (isStandard) {
      setSelectedModeOption(existingMode);
      setCustomPaymentMode("");
    } else {
      setSelectedModeOption("Other");
      setCustomPaymentMode(existingMode === "Other" ? "" : existingMode);
    }

    setEditingId(item._id);
    setFormData({
      title: item.title || item.description || "",
      amount: String(item.amount),
      type: item.type,
      category: item.category || "General",
      subCategory: item.subCategory || "",
      subSubCategory: item.subSubCategory || "",
      date: new Date(itemDate).toISOString().split("T")[0],
    });
    setTimeout(() => {
      amountInputRef.current?.focus();
      amountInputRef.current?.select();
    }, 60);
  };

  const handleDelete = async (id: string) => {
    if (!canDelete) return;
    try {
      const res = await fetch(`/api/transactions/${id}`, { method: "DELETE" });
      if (res.ok) {
        setTransactions((prev) => prev.filter((item) => item._id !== id));
        if (editingId === id) resetForm();
      } else {
        const data = await res.json();
        alert(data.error || "Delete not allowed");
      }
    } catch (error) {
      console.error("Error deleting transaction:", error);
    }
  };

  const handleLogout = async () => {
    try {
      sessionStorage.clear();
      await fetch("/api/auth/logout", { method: "POST" });
      if (isSignedIn) {
        await signOut({ redirectUrl: "/login" });
        return;
      }
    } catch {}
    window.location.replace("/login");
  };

  const handleDownloadCSV = () => {
    const now = new Date();
    const listToExport = transactions.filter((t) => {
      const txDate = new Date(t.date || t.createdAt || todayStr);
      const txDateStr = txDate.toISOString().split("T")[0];

      if (exportRange === "today") {
        const todayIso = now.toISOString().split("T")[0];
        return txDateStr === todayIso;
      }
      if (exportRange === "2d") {
        const y = new Date(now);
        y.setDate(now.getDate() - 1);
        const yIso = y.toISOString().split("T")[0];
        return txDateStr === yIso;
      }
      if (exportRange === "7d") {
        const d = new Date(now);
        d.setDate(now.getDate() - 7);
        return txDate >= d;
      }
      if (exportRange === "30d") {
        const d = new Date(now);
        d.setDate(now.getDate() - 30);
        return txDate >= d;
      }
      if (exportRange === "custom") {
        return txDateStr >= exportFrom && txDateStr <= exportTo;
      }
      return true;
    });

    if (listToExport.length === 0) {
      alert("Is date range mein koi transaction nahi mili!");
      return;
    }

    const headers = [
      "Date",
      "Title",
      "Category",
      "Sub-Category",
      "Sub-Sub-Category",
      "Payment Mode",
      "Type",
      "Amount (INR)",
      "Added By",
      "Edited By",
    ];
    const rows = listToExport.map((t) => {
      const d = new Date(t.date || t.createdAt || todayStr).toLocaleDateString("en-IN");
      const title = `"${(t.title || t.description || "").replace(/"/g, '""')}"`;
      return [
        d,
        title,
        t.category || "General",
        t.subCategory || "-",
        t.subSubCategory || "-",
        t.paymentMode || "UPI",
        t.type,
        t.amount,
        t.createdByName || "Admin",
        t.updatedByName || "-",
      ].join(",");
    });

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows].join("\n");
    const link = document.createElement("a");
    link.href = encodeURI(csvContent);
    link.download = `statement-${exportRange}-${todayStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setSidebarOpen(false);
  };

  const allUniqueCategories = Array.from(
    new Set(transactions.map((t) => t.category || "General"))
  );
  const allUniqueSubCategories = Array.from(
    new Set(
      transactions
        .filter((t) => categoryFilter === "All" || (t.category || "General") === categoryFilter)
        .map((t) => t.subCategory)
        .filter((s): s is string => Boolean(s && s.trim()))
    )
  );
  const allUniqueMembers = Array.from(
    new Set(
      transactions
        .map((t) => t.createdByName)
        .filter((m): m is string => Boolean(m && m.trim()))
    )
  );
  const allUniqueModes = Array.from(
    new Set(["UPI", "Cash", "Card", "Bank", "Cheque", ...transactions.map((t) => t.paymentMode || "UPI")])
  );

  const filteredTransactions = transactions.filter((t) => {
    const matchesType = filter === "all" ? true : t.type === filter;
    const matchesMode =
      modeFilter === "All" ? true : (t.paymentMode || "UPI") === modeFilter;
    const matchesCategory =
      categoryFilter === "All" ? true : (t.category || "General") === categoryFilter;
    const matchesSubCategory =
      subCategoryFilter === "All" ? true : (t.subCategory || "") === subCategoryFilter;
    const matchesMember =
      memberFilter === "All" ? true : (t.createdByName || "") === memberFilter;
    const text =
      `${t.title || ""} ${t.category || ""} ${t.subCategory || ""} ${t.subSubCategory || ""} ${t.paymentMode || ""} ${t.createdByName || ""}`.toLowerCase();
    const matchesSearch = text.includes(searchQuery.toLowerCase());
    return (
      matchesType &&
      matchesMode &&
      matchesCategory &&
      matchesSubCategory &&
      matchesMember &&
      matchesSearch
    );
  });

  const [txPage, setTxPage] = useState<number>(1);
  const [txPageSize, setTxPageSize] = useState<number>(10);

  useEffect(() => {
    setTxPage(1);
  }, [filter, modeFilter, categoryFilter, subCategoryFilter, memberFilter, searchQuery, transactions.length]);

  const totalTxPages = Math.max(1, Math.ceil(filteredTransactions.length / txPageSize));
  const safeTxPage = Math.min(txPage, totalTxPages);
  const paginatedTransactions = filteredTransactions.slice(
    (safeTxPage - 1) * txPageSize,
    safeTxPage * txPageSize
  );

  const totalIncome = transactions
    .filter((t) => t.type === "income")
    .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const totalExpense = transactions
    .filter((t) => t.type === "expense")
    .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const totalBalance = totalIncome - totalExpense;

  useDashboardShortcuts({
    amountInputRef,
    filterBarRef,
    filteredTransactions: paginatedTransactions,
    selectedTxIndex,
    setSelectedTxIndex,
    setFormData,
    setSidebarCollapsed,
    canAddOrEdit,
    canDelete,
    canManageMembers,
    handleEditClick,
    handleDelete,
    pushRoute: (path) => router.push(path),
  });



  return (
    <div
      className={
        "min-h-screen flex flex-col md:flex-row transition-colors duration-200 " +
        (darkMode ? "bg-slate-950 text-slate-100" : "bg-[#F3F4F1] text-stone-800")
      }
    >
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-20 md:hidden"
        />
      )}

      {/* Left Collapsible Sidebar */}
      <aside
        className={
          "fixed md:sticky top-0 left-0 z-30 h-screen border-r flex flex-col justify-between overflow-y-auto overflow-x-hidden transition-all duration-200 " +
          (darkMode
            ? "bg-slate-900 border-slate-800 "
            : "bg-[#FAF9F6] border-stone-200/80 ") +
          (sidebarCollapsed ? "md:w-20 p-3 " : "w-72 p-5 ") +
          (sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0")
        }
      >
        <div className="space-y-4">
          <div
            className={
              "flex items-center pb-2 " +
              (sidebarCollapsed ? "justify-center flex-col gap-2.5" : "justify-between")
            }
          >
            <div className="flex items-center gap-2.5">
              <MoneyManagerLogo size={38} />
              {!sidebarCollapsed && (
                <div>
                  <h1
                    className={
                      "text-base font-bold tracking-tight leading-none " +
                      (darkMode ? "text-slate-100" : "text-stone-800")
                    }
                  >
                    Money Manager
                  </h1>
                  <span className="text-[11px] font-medium text-slate-400">
                    Company Workspaces
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
              className={
                "hidden md:flex w-8 h-8 rounded-lg border items-center justify-center text-xs font-bold transition cursor-pointer " +
                (darkMode
                  ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300"
                  : "bg-stone-100 hover:bg-stone-200/70 border-stone-200 text-stone-600")
              }
            >
              {sidebarCollapsed ? "»" : "«"}
            </button>

            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="md:hidden text-xs font-bold px-2 py-1 text-slate-400"
            >
              ✕
            </button>
          </div>

          <WorkspaceSwitcher
            darkMode={darkMode}
            collapsed={sidebarCollapsed}
            onSwitched={() => window.location.reload()}
          />

          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-3 pt-2">
              {canManageMembers && (
                <Link
                  href="/members"
                  title="Team Members & Roles"
                  className={
                    "w-11 h-11 rounded-xl border flex items-center justify-center text-base transition " +
                    (darkMode
                      ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-teal-400"
                      : "bg-stone-100 hover:bg-teal-50 border-stone-200 text-stone-700")
                  }
                >
                  👥
                </Link>
              )}

              <button
                type="button"
                onClick={toggleDarkMode}
                title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
                className={
                  "w-11 h-11 rounded-xl border flex items-center justify-center text-base transition cursor-pointer " +
                  (darkMode
                    ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-300"
                    : "bg-stone-100 hover:bg-stone-200/70 border-stone-200 text-stone-700")
                }
              >
                {darkMode ? "☀️" : "🌙"}
              </button>

                  {canManageMembers && (
                <Link
                  href="/audit-logs"
                  title="Edit & Activity History"
                  className={
                    "w-11 h-11 rounded-xl border flex items-center justify-center text-base transition " +
                    (darkMode
                      ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-400"
                      : "bg-stone-100 hover:bg-amber-50 border-stone-200 text-stone-700")
                  }
                >
                  📜
                </Link>
              )}


              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                title="Export CSV Statement"
                className={
                  "w-11 h-11 rounded-xl border flex items-center justify-center text-base font-bold transition cursor-pointer " +
                  (darkMode
                    ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-teal-400"
                    : "bg-stone-100 hover:bg-teal-50 border-stone-200 text-stone-700")
                }
              >
                ⬇
              </button>
            </div>
          ) : (
            <>
              {canManageMembers && (
  <div className="space-y-2">
    <Link
      href="/members"
      className={
        "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition " +
        (darkMode
          ? "bg-teal-950/50 border-teal-800/70 text-teal-300 hover:bg-teal-950"
          : "bg-teal-50/90 border-teal-200/80 text-teal-800 hover:bg-teal-100/70")
      }
    >
      <span>👥 Team Members & Roles</span>
      <span className="text-[11px]">→</span>
    </Link>
    <Link
      href="/audit-logs"
      className={
        "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition " +
        (darkMode
          ? "bg-amber-950/40 border-amber-800/60 text-amber-300 hover:bg-amber-950/70"
          : "bg-amber-50/90 border-amber-200/80 text-amber-800 hover:bg-amber-100/70")
      }
    >
      <span>📜 Edit & Activity History</span>
      <span className="text-[11px]">→</span>
    </Link>
  </div>
)}


              <button
                type="button"
                onClick={toggleDarkMode}
                className={
                  "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer " +
                  (darkMode
                    ? "bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-800"
                    : "bg-stone-100/80 border-stone-200/80 text-stone-700 hover:bg-stone-200/60")
                }
              >
                <span>{darkMode ? "☀️ Light Mode" : "🌙 Dark Mode"}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-teal-700/15 text-teal-600 font-bold">
                  {darkMode ? "ON" : "OFF"}
                </span>
              </button>
                                      <SidebarPieChart
             totalBalance={totalBalance}
             totalIncome={totalIncome}
             totalExpense={totalExpense}
             darkMode={darkMode}
           />



              <div
                className={
                  "border rounded-2xl p-3.5 space-y-2.5 " +
                  (darkMode
                    ? "bg-slate-800/50 border-slate-800"
                    : "bg-stone-100/80 border-stone-200/70")
                }
              >
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Export Statement
                  </p>
                  <p className="text-[11px] text-slate-400">Download CSV report</p>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: "today", label: "Today" },
                      { id: "2d", label: "Yesterday" },
                      { id: "7d", label: "Last Week" },
                      { id: "30d", label: "Last Month" },
                      { id: "all", label: "All Time" },
                      { id: "custom", label: "Custom Date Range" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExportRange(opt.id)}
                      className={
                        "py-1.5 px-2 text-[11px] font-semibold rounded-lg border transition cursor-pointer " +
                        (opt.id === "custom" ? "col-span-2 " : "") +
                        (exportRange === opt.id
                          ? "bg-teal-700 text-white border-teal-700"
                          : darkMode
                          ? "bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800"
                          : "bg-[#FAF9F6] text-stone-600 border-stone-200 hover:bg-stone-200/60")
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {exportRange === "custom" && (
                  <div className="space-y-2 pt-2 border-t border-slate-700/30">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                        From Date
                      </label>
                      <input
                        type="date"
                        value={exportFrom}
                        onChange={(e) => setExportFrom(e.target.value)}
                        className={
                          "w-full px-2.5 py-1.5 border rounded-lg text-xs " +
                          (darkMode
                            ? "bg-slate-900 border-slate-700 text-slate-100"
                            : "bg-[#FAF9F6] border-stone-200 text-stone-800")
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                        To Date
                      </label>
                      <input
                        type="date"
                        value={exportTo}
                        onChange={(e) => setExportTo(e.target.value)}
                        className={
                          "w-full px-2.5 py-1.5 border rounded-lg text-xs " +
                          (darkMode
                            ? "bg-slate-900 border-slate-700 text-slate-100"
                            : "bg-[#FAF9F6] border-stone-200 text-stone-800")
                        }
                      />
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleDownloadCSV}
                  className="w-full py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl shadow-xs transition cursor-pointer"
                >
                  ⬇ Download CSV
                </button>
                {user && user.role !== "guest" && (
                  <button
                    type="button"
                    onClick={() => setCsvImportOpen(true)}
                    title="Shortcut: Alt+U (Windows) or Option+U (Mac)"
                    className="w-full py-2 px-3 bg-stone-800 hover:bg-stone-900 text-white text-xs font-semibold rounded-xl shadow-xs transition flex items-center justify-between cursor-pointer"
                  >
                    <span>📤 Import CSV</span>
                    <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-stone-700 text-stone-200 border border-stone-600">
                      Opt/Alt+U
                    </kbd>
                  </button>
                )}
              </div>
            </>
          )}
        </div>

         {/* Bottom Profile + Role Badge + Login/Logout */}
        <div
          className={
            "pt-3 mt-4 border-t " +
            (darkMode ? "border-slate-800 " : "border-stone-200/80 ") +
            (sidebarCollapsed ? "flex flex-col items-center gap-2.5" : "space-y-2")
          }
        >
          {!user ? (
            <Link
              href="/login"
              title="Login Account"
              className={
                (sidebarCollapsed
                  ? "w-10 h-10 flex items-center justify-center text-sm font-bold "
                  : "w-full py-2.5 text-xs font-semibold flex items-center justify-center ") +
                "bg-teal-700 hover:bg-teal-800 text-white rounded-xl transition"
              }
            >
              {sidebarCollapsed ? "→" : "Login Account"}
            </Link>
          ) : (
            <>
              {sidebarCollapsed ? (
                <div
                  title={`${user.name} (${userRole.toUpperCase()})`}
                  className="w-10 h-10 rounded-xl bg-teal-700 text-white font-bold text-sm flex items-center justify-center uppercase cursor-default"
                >
                  {user.name?.charAt(0) || "U"}
                </div>
              ) : (
                <div
                  className={
                    "flex items-center gap-2.5 p-2 rounded-xl " +
                    (darkMode ? "bg-slate-800/70" : "bg-stone-100/80")
                  }
                >
                  <div className="w-9 h-9 rounded-xl bg-teal-700 text-white font-bold text-sm flex items-center justify-center uppercase shrink-0">
                    {user.name?.charAt(0) || "U"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p
                        className={
                          "text-xs font-bold truncate " +
                          (darkMode ? "text-slate-100" : "text-stone-800")
                        }
                      >
                        {user.name}
                      </p>
                      <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-teal-700/15 text-teal-600 shrink-0">
                        {userRole}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
                  </div>
                </div>
              )}

              <button
                onClick={handleLogout}
                title="Logout Account"
                className={
                  (sidebarCollapsed
                    ? "w-10 h-10 flex items-center justify-center text-sm font-bold "
                    : "w-full py-2 text-xs font-semibold ") +
                  "border rounded-xl transition cursor-pointer " +
                  (darkMode
                    ? "bg-slate-800 hover:bg-rose-950/60 text-slate-300 hover:text-rose-400 border-slate-700"
                    : "bg-stone-100 hover:bg-rose-50 text-stone-600 hover:text-rose-700 border-stone-200")
                }
              >
                {sidebarCollapsed ? "⎋" : "Logout Account"}
              </button>
            </>
          )}
        </div>
      </aside>


      {/* Right Main Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:h-full lg:overflow-hidden">
        {/* Slim Mobile Top Bar */}
        <header
          className={
            "md:hidden sticky top-0 z-10 backdrop-blur-md border-b px-4 h-14 flex items-center justify-between " +
            (darkMode
              ? "bg-slate-900/90 border-slate-800"
              : "bg-[#FAF9F6]/90 border-stone-200/80")
          }
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-teal-700 text-white font-bold flex items-center justify-center">
              ₹
            </div>
            <span
              className={
                "font-bold text-sm " +
                (darkMode ? "text-slate-100" : "text-stone-800")
              }
            >
              Money Manager
            </span>
          </div>
          <div className="flex items-center gap-2">
            {canManageMembers && (
              <Link
                href="/members"
                className="p-2 border rounded-lg text-xs font-semibold bg-teal-700 text-white border-teal-700"
              >
                👥
              </Link>
            )}
            <button
              type="button"
              onClick={toggleDarkMode}
              className={
                "p-2 border rounded-lg text-xs " +
                (darkMode
                  ? "bg-slate-800 border-slate-700 text-amber-300"
                  : "bg-stone-100 border-stone-200 text-stone-700")
              }
            >
              {darkMode ? "☀️" : "🌙"}
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className={
                "p-2 border rounded-lg text-sm font-bold " +
                (darkMode
                  ? "bg-slate-800 border-slate-700 text-slate-200"
                  : "bg-stone-100 border-stone-200 text-stone-700")
              }
            >
              ☰
            </button>
          </div>
        </header>

        {/* Main Content Container */}
        <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {/* 3 Summary Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
            <div
              className={
                "border rounded-2xl p-5 " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-[#FAF9F6] border-stone-200/80")
              }
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Total Balance
              </p>
              <h2
                className={
                  "text-2xl sm:text-3xl font-bold mt-2 tracking-tight " +
                  (totalBalance >= 0
                    ? darkMode
                      ? "text-slate-100"
                      : "text-stone-800"
                    : "text-rose-600")
                }
              >
                ₹{totalBalance.toLocaleString("en-IN")}
              </h2>
              <p className="text-xs text-slate-400 mt-1.5">Available net funds</p>
            </div>

            <div
              className={
                "border rounded-2xl p-5 " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-[#FAF9F6] border-stone-200/80")
              }
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Total Income
                </p>
                <span
                  className={
                    "px-2 py-0.5 text-[11px] font-semibold border rounded-lg " +
                    (darkMode
                      ? "bg-teal-950/60 text-teal-400 border-teal-800/60"
                      : "bg-teal-50 text-teal-800 border-teal-200/60")
                  }
                >
                  + Credit
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-teal-600 mt-2 tracking-tight">
                ₹{totalIncome.toLocaleString("en-IN")}
              </h2>
              <p className="text-xs text-slate-400 mt-1.5">Total earnings recorded</p>
            </div>

            <div
              className={
                "border rounded-2xl p-5 " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-[#FAF9F6] border-stone-200/80")
              }
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Total Expense
                </p>
                <span
                  className={
                    "px-2 py-0.5 text-[11px] font-semibold border rounded-lg " +
                    (darkMode
                      ? "bg-rose-950/60 text-rose-400 border-rose-800/60"
                      : "bg-rose-50 text-rose-700 border-rose-200/60")
                  }
                >
                  - Debit
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-rose-600 mt-2 tracking-tight">
                ₹{totalExpense.toLocaleString("en-IN")}
              </h2>
              <p className="text-xs text-slate-400 mt-1.5">Total spending recorded</p>
            </div>
          </section>


          {/* Form + History Grid */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start lg:flex-1 lg:min-h-0 lg:overflow-hidden">
            {/* Left: Add / Edit Transaction Card (Hidden for Guest) */}
            <div
              className={
                "lg:col-span-4 border rounded-2xl p-4 sm:p-5 lg:overflow-y-auto " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-[#FAF9F6] border-stone-200/80")
              }
            >
              {!user ? (
                <div className="py-10 text-center text-xs text-stone-400">
                  Loading workspace permissions...
                </div>
              ) : !canAddOrEdit ? (
                <div className="py-6 text-center space-y-2.5">
                  <div className="text-3xl">👀</div>
                  <h3 className="text-base font-bold">Read-Only Guest Access</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    You are signed in as a <strong>Guest</strong>. You can view all workspace transactions, but adding, editing, or deleting entries is restricted.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <h3
                      className={
                        "text-base font-bold whitespace-nowrap " +
                        (darkMode ? "text-slate-100" : "text-stone-800")
                      }
                    >
                      {editingId ? "Edit Transaction" : "Add New Transaction"}
                    </h3>
                    <div className="flex items-center gap-2">
                      <VoiceTransactionButton
                        darkMode={darkMode}
                        disabled={submitting}
                        onExtracted={handleVoiceExtracted}
                        onConfirmSave={handleVoiceConfirmSave}
                        onStatusChange={setHeyMmBanner}
                      />
                      {editingId && (
                        <button
                          type="button"
                          onClick={() => resetForm()}
                          className="text-xs font-semibold text-rose-500 hover:underline cursor-pointer"
                        >
                          Cancel Edit
                        </button>
                      )}
                    </div>
                  </div>

                  {heyMmBanner && (
                    <div
                      className={
                        "mb-3 w-full p-2.5 rounded-xl border text-xs font-medium leading-relaxed break-words transition-all duration-200 space-y-1.5 " +
                        (heyMmBanner.error
                          ? "bg-rose-50 border-rose-200 text-rose-700"
                          : darkMode
                          ? "bg-slate-800/90 border-teal-700 text-teal-200"
                          : "bg-teal-50 border-teal-200 text-teal-900")
                      }
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex-1 min-w-0">
                          {heyMmBanner.error || heyMmBanner.text}
                        </span>
                        <button
                          type="button"
                          onClick={heyMmBanner.onStop}
                          title="Stop Hey MM"
                          className="shrink-0 text-[11px] font-bold opacity-70 hover:opacity-100 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                      {heyMmBanner.draftItems && heyMmBanner.draftItems.length > 0 && (
                        <div className="space-y-1.5 pt-1 border-t border-teal-500/20">
                          {heyMmBanner.draftItems.map((it: any, i: number) => (
                            <div
                              key={i}
                              className={
                                "px-2 py-1.5 rounded-lg text-[11px] flex flex-wrap items-center justify-between gap-1.5 border " +
                                (darkMode
                                  ? "bg-slate-900/80 border-slate-700 text-slate-200"
                                  : "bg-white border-teal-200/80 text-stone-800")
                              }
                            >
                              <div className="font-semibold truncate">
                                <span className="text-teal-600 font-bold mr-1">#{i + 1}</span>
                                <span className={it.type === "income" ? "text-teal-600" : "text-rose-600"}>
                                  {it.type === "income" ? "+" : "-"}₹{it.amount || "?"}
                                </span>{" "}
                                <span>• {it.description || "Missing title"}</span>
                              </div>
                              <div className="flex items-center gap-1 text-[10px]">
                                <span className="px-1.5 py-0.5 rounded bg-stone-200/70 text-stone-700 font-semibold">
                                  {it.paymentMode || "⚠️ Mode?"}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-stone-200/70 text-stone-700 font-semibold">
                                  {it.date || "⚠️ Date?"}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {heyMmBanner.phase === "listening" && (
                        <div className="w-full h-1.5 bg-teal-200/60 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-teal-600 transition-all duration-75"
                            style={{ width: `${Math.max(8, heyMmBanner.micLevel)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {voiceNotice && (
                    <div
                      className={
                        "mb-4 p-3 rounded-xl border text-xs space-y-1 " +
                        (voiceNotice.missing.length > 0
                          ? "bg-amber-50 border-amber-200 text-amber-900"
                          : darkMode
                          ? "bg-teal-950/50 border-teal-800 text-teal-200"
                          : "bg-teal-50 border-teal-200 text-teal-900")
                      }
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold">
                          🎙️ Heard: &ldquo;{voiceNotice.transcript}&rdquo;
                        </p>
                        <button
                          type="button"
                          onClick={() => setVoiceNotice(null)}
                          className="text-[11px] font-bold opacity-70 hover:opacity-100 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                      <p className="text-[11px] opacity-90">
                        {voiceNotice.missing.length > 0
                          ? `⚠️ Missing/unclear: ${voiceNotice.missing.join(", ")}. Please fill or edit below before saving.`
                          : "Form auto-filled! Please review the details below and click Add Transaction to save."}
                      </p>
                    </div>
                  )}

                  <form id="tx-entry-form" onSubmit={handleSubmitTransaction} className="space-y-2.5">
                    <div
                      className={
                        "grid grid-cols-2 gap-1.5 p-1 border rounded-xl " +
                        (darkMode
                          ? "bg-slate-800/80 border-slate-700"
                          : "bg-stone-100 border-stone-200/70")
                      }
                    >
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, type: "expense" })}
                        className={
                          "py-2 text-xs font-semibold rounded-lg transition cursor-pointer " +
                          (formData.type === "expense"
                            ? darkMode
                              ? "bg-slate-900 text-rose-400 shadow-xs"
                              : "bg-white text-rose-700 shadow-xs"
                            : "text-slate-400 hover:text-slate-200")
                        }
                      >
                        - Expense
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, type: "income" })}
                        className={
                          "py-2 text-xs font-semibold rounded-lg transition cursor-pointer " +
                          (formData.type === "income"
                            ? darkMode
                              ? "bg-slate-900 text-teal-400 shadow-xs"
                              : "bg-white text-teal-700 shadow-xs"
                            : "text-slate-400 hover:text-slate-200")
                        }
                      >
                        + Income
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                          Amount (₹)
                        </label>
                        <input
                          ref={amountInputRef}
                          type="number"
                          onCompositionEnd={(e) => {
                            const cleaned = e.currentTarget.value.replace(/[^0-9.]/g, "");
                            e.currentTarget.value = cleaned;
                            setFormData((prev) => ({ ...prev, amount: cleaned }));
                          }}
                          required
                          min="1"
                          placeholder="500"
                          className={
                            "w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition " +
                            (darkMode
                              ? "bg-slate-800/80 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:bg-slate-800"
                              : "bg-stone-100/80 border-stone-200 text-stone-800 placeholder:text-stone-400 focus:bg-white")
                          }
                          value={formData.amount}
                          onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                          Date
                        </label>
                        <input
                          type="date"
                          required
                          value={formData.date}
                          onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                          className={
                            "w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition " +
                            (darkMode
                              ? "bg-slate-800/80 border-slate-700 text-slate-100 focus:bg-slate-800"
                              : "bg-stone-100/80 border-stone-200 text-stone-800 focus:bg-white")
                          }
                        />
                      </div>
                    </div>

                     {/* Progressive Drill-Down Category & Manual Sub-Categories */}
                    <div className="space-y-3">
                      {/* LEVEL 1: Main Category Dropdown (Always Visible) */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                            Category
                          </label>
                          <div className="flex items-center gap-2.5">
                            {canCreateCategory && (
                              <button
                                type="button"
                                onClick={() => setShowNewCatInput((v) => !v)}
                                className="text-[11px] font-semibold text-teal-600 hover:underline cursor-pointer"
                              >
                                {showNewCatInput ? "Cancel" : "+ New"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                if (showSubLevel) {
                                  setShowSubLevel(false);
                                  setShowSubSubLevel(false);
                                  setFormData((p) => ({ ...p, subCategory: "", subSubCategory: "" }));
                                } else {
                                  setShowSubLevel(true);
                                }
                              }}
                              className="text-[11px] font-semibold text-slate-500 hover:text-teal-600 hover:underline cursor-pointer"
                            >
                              {showSubLevel ? "− Hide Sub" : "+ Add Sub-Category"}
                            </button>
                          </div>
                        </div>

                        {showNewCatInput && canCreateCategory && (
                          <div className="flex gap-1.5 mb-2">
                            <input
                              type="text"
                              placeholder="New category name..."
                              value={newCategoryName}
                              onChange={(e) => setNewCategoryName(e.target.value)}
                              className={
                                "flex-1 px-3 py-1.5 border rounded-lg text-xs focus:outline-none focus:border-teal-600 " +
                                (darkMode
                                  ? "bg-slate-800 border-slate-700 text-slate-100"
                                  : "bg-white border-stone-200 text-stone-800")
                              }
                            />
                            <button
                              type="button"
                              disabled={catSaving}
                              onClick={async () => {
                                if (!newCategoryName.trim()) return;
                                setCatSaving(true);
                                try {
                                  const res = await fetch("/api/categories", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      type: formData.type,
                                      name: newCategoryName.trim(),
                                    }),
                                  });
                                  if (res.ok) {
                                    const created = newCategoryName.trim();
                                    setNewCategoryName("");
                                    setShowNewCatInput(false);
                                    await fetchCategories();
                                    setFormData((p) => ({
                                      ...p,
                                      category: created,
                                      subCategory: "",
                                      subSubCategory: "",
                                    }));
                                  }
                                } finally {
                                  setCatSaving(false);
                                }
                              }}
                              className="px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              {catSaving ? "..." : "Add"}
                            </button>
                          </div>
                                               )}

                        <div className="flex items-center gap-1.5">
                          <div className="relative flex-1">
                            <select
                              required
                              className={
                                "appearance-none w-full pl-3.5 pr-9 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition cursor-pointer " +
                                (darkMode
                                  ? "bg-slate-800/80 border-slate-700 text-slate-100 focus:bg-slate-800"
                                  : "bg-stone-100/80 border-stone-200 text-stone-800 focus:bg-white")
                              }
                              value={formData.category}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  category: e.target.value,
                                  subCategory: "",
                                  subSubCategory: "",
                                })
                              }
                            >
                              <option value="" disabled>
                                Select Category
                              </option>
                              {availableCategories.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                            <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-slate-400 text-xs">
                              ▾
                            </span>
                          </div>
                          {canDeleteCategory && (

                            <button
                              type="button"
                              onClick={() => handleDeleteCategoryLevel("category")}
                              title="Delete Custom Category"
                              className="px-2.5 py-2.5 rounded-xl border border-rose-200/70 bg-rose-50/70 hover:bg-rose-100 text-rose-600 text-xs cursor-pointer"
                            >
                              🗑
                            </button>
                          )}
                        </div>
                      </div>

                                           {/* LEVEL 2: Manual Text Input for Sub-Category (With Delete/Close Button) */}
                      {showSubLevel && (
                        <div className="pl-3 border-l-2 border-teal-600/30 space-y-3">
                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                                Sub-Category
                              </label>
                              <button
                                type="button"
                                onClick={() => setShowSubSubLevel(true)}
                                className="text-[11px] font-semibold text-teal-600 hover:underline cursor-pointer"
                              >
                                + Add Sub-Category
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                placeholder="Write sub-category (e.g., Client Lunch, Cab, Electricity)..."
                                value={formData.subCategory}
                                onChange={(e) =>
                                  setFormData({ ...formData, subCategory: e.target.value })
                                }
                                className={
                                  "flex-1 px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition " +
                                  (darkMode
                                    ? "bg-slate-800/80 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:bg-slate-800"
                                    : "bg-stone-100/80 border-stone-200 text-stone-800 placeholder:text-stone-400 focus:bg-white")
                                }
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setShowSubLevel(false);
                                  setShowSubSubLevel(false);
                                  setFormData((p) => ({
                                    ...p,
                                    subCategory: "",
                                    subSubCategory: "",
                                  }));
                                }}
                                title="Remove Sub-Category"
                                className="px-2.5 py-2.5 rounded-xl border border-rose-200/70 bg-rose-50/70 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          </div>

                          {/* LEVEL 3: Manual Text Input for Further Sub-Category (With Delete/Close Button) */}
                          {showSubSubLevel && (
                            <div className="pl-3 border-l-2 border-teal-600/20">
                              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                                Further Sub-Category
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  placeholder="Write further detail (e.g., Airport Pickup, Team Meeting)..."
                                  value={formData.subSubCategory}
                                  onChange={(e) =>
                                    setFormData({ ...formData, subSubCategory: e.target.value })
                                  }
                                  className={
                                    "flex-1 px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition " +
                                    (darkMode
                                      ? "bg-slate-800/80 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:bg-slate-800"
                                      : "bg-stone-100/80 border-stone-200 text-stone-800 placeholder:text-stone-400 focus:bg-white")
                                  }
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowSubSubLevel(false);
                                    setFormData((p) => ({ ...p, subSubCategory: "" }));
                                  }}
                                  title="Remove Further Sub-Category"
                                  className="px-2.5 py-2.5 rounded-xl border border-rose-200/70 bg-rose-50/70 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                 <div>
                   <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                     Description
                   </label>
                   <textarea
                     rows={1}
                     placeholder="e.g., Office lunch, Client invoice..."
                     className={
                       "w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition " +
                       (darkMode
                         ? "bg-slate-800/80 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:bg-slate-800"
                         : "bg-stone-100/80 border-stone-200 text-stone-800 placeholder:text-stone-400 focus:bg-white")
                     }
                     value={formData.title}
                     onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                   />
                 </div>

                 {/* Smart Payment Mode Dropdown + Custom Input for "Other" */}


                    {/* Smart Payment Mode Dropdown + Custom Input for "Other" */}
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Payment Mode
                      </label>
                      <div className="relative">
                        <select
                          value={selectedModeOption}
                          onChange={(e) => setSelectedModeOption(e.target.value)}
                          className={
                            "appearance-none w-full pl-3.5 pr-9 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition cursor-pointer " +
                            (darkMode
                              ? "bg-slate-800/80 border-slate-700 text-slate-100 focus:bg-slate-800"
                              : "bg-stone-100/80 border-stone-200 text-stone-800 focus:bg-white")
                          }
                        >
                          <option value="UPI">UPI</option>
                          <option value="Cash">Cash</option>
                          <option value="Card">Card</option>
                          <option value="Bank">Bank</option>
                          <option value="Cheque">Cheque</option>
                          <option value="Other">Other (Custom)</option>
                        </select>
                        <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-slate-400 text-xs">
                          ▾
                        </span>
                      </div>

                      {selectedModeOption === "Other" && (
                        <input
                          type="text"
                          required
                          placeholder="Enter custom payment mode (e.g., NEFT, Petty Cash...)"
                          value={customPaymentMode}
                          onChange={(e) => setCustomPaymentMode(e.target.value)}
                          className={
                            "w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition " +
                            (darkMode
                              ? "bg-slate-800/80 border-slate-700 text-slate-100 placeholder:text-slate-500"
                              : "bg-white border-stone-300 text-stone-800 placeholder:text-stone-400")
                          }
                        />
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-3 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-xl shadow-sm transition disabled:opacity-50 cursor-pointer"
                    >
                      {submitting
                        ? "Saving..."
                        : editingId
                        ? "Update Entry"
                        : "+ Add Transaction"}
                    </button>
                  </form>
                </>
              )}
            </div>

            {/* Right: Recent Transactions History */}
            <div
              className={
                "lg:col-span-8 border rounded-2xl p-4 sm:p-5 flex flex-col lg:h-full lg:min-h-0 lg:overflow-hidden space-y-3 " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-[#FAF9F6] border-stone-200/80")
              }
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3
                  className={
                    "text-base font-bold " +
                    (darkMode ? "text-slate-100" : "text-stone-800")
                  }
                >
                  Recent Transactions ({filteredTransactions.length})
                </h3>

                <div className="flex flex-wrap items-center gap-2">
                  {(["all", "income", "expense"] as const).map((typeOpt) => (
                    <button
                      key={typeOpt}
                      type="button"
                      onClick={() => setFilter(typeOpt)}
                      className={
                        "px-3 py-1 text-xs font-semibold rounded-lg capitalize transition cursor-pointer " +
                        (filter === typeOpt
                          ? "bg-teal-700 text-white"
                          : darkMode
                          ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                          : "bg-stone-200/70 text-stone-600 hover:bg-stone-200")
                      }
                    >
                      {typeOpt}
                    </button>
                  ))}
                </div>
              </div>

              <div ref={filterBarRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
                <input
                  type="text"
                  placeholder="Search title, category, member..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={
                    "sm:col-span-2 lg:col-span-2 w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-teal-600 " +
                    (darkMode
                      ? "bg-slate-800/80 border-slate-700 text-slate-100 placeholder:text-slate-500"
                      : "bg-stone-100/80 border-stone-200 text-stone-800 placeholder:text-stone-400")
                  }
                />

                <div className="relative w-full">
                  <select
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value);
                      setSubCategoryFilter("All");
                    }}
                    className={
                      "w-full appearance-none pl-3 pr-7 py-2 border rounded-xl text-xs font-semibold cursor-pointer focus:outline-none focus:border-teal-600 truncate " +
                      (darkMode
                        ? "bg-slate-800/80 border-slate-700 text-slate-200"
                        : "bg-stone-100/80 border-stone-200 text-stone-700")
                    }
                  >
                    <option value="All">Categories</option>
                    {allUniqueCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <svg
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </div>

                <div className="relative w-full">
                  <select
                    value={subCategoryFilter}
                    onChange={(e) => setSubCategoryFilter(e.target.value)}
                    className={
                      "w-full appearance-none pl-3 pr-7 py-2 border rounded-xl text-xs font-semibold cursor-pointer focus:outline-none focus:border-teal-600 truncate " +
                      (darkMode
                        ? "bg-slate-800/80 border-slate-700 text-slate-200"
                        : "bg-stone-100/80 border-stone-200 text-stone-700")
                    }
                  >
                    <option value="All">Sub-Categories</option>
                    {allUniqueSubCategories.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                  <svg
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </div>

                <div className="relative w-full">
                  <select
                    value={memberFilter}
                    onChange={(e) => setMemberFilter(e.target.value)}
                    className={
                      "w-full appearance-none pl-3 pr-7 py-2 border rounded-xl text-xs font-semibold cursor-pointer focus:outline-none focus:border-teal-600 truncate " +
                      (darkMode
                        ? "bg-slate-800/80 border-slate-700 text-slate-200"
                        : "bg-stone-100/80 border-stone-200 text-stone-700")
                    }
                  >
                    <option value="All">Members</option>
                    {allUniqueMembers.map((m) => (
                      <option key={m} value={m}>
                        By: {m}
                      </option>
                    ))}
                  </select>
                  <svg
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </div>

                <div className="relative w-full">
                  <select
                    value={modeFilter}
                    onChange={(e) => setModeFilter(e.target.value)}
                    className={
                      "w-full appearance-none pl-3 pr-7 py-2 border rounded-xl text-xs font-semibold cursor-pointer focus:outline-none focus:border-teal-600 truncate " +
                      (darkMode
                        ? "bg-slate-800/80 border-slate-700 text-slate-200"
                        : "bg-stone-100/80 border-stone-200 text-stone-700")
                    }
                  >
                    <option value="All">Modes</option>
                    {allUniqueModes.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <svg
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>



              {loading ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Loading transactions...
                </div>
              ) : filteredTransactions.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-sm font-semibold text-slate-500">
                    No matching transactions
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Add an entry or adjust your filters.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 lg:flex-1 lg:min-h-0 lg:overflow-y-auto p-1">
                  {paginatedTransactions.map((item, idx) => {
                    const displayDate = item.date || item.createdAt;
                    const formattedDate = displayDate
                      ? new Date(displayDate).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })
                      : "";

                                        const currentUserId = user?._id || user?.id;
                    const canEditThisItem =
                      userRole === "admin" ||
                      userRole === "manager" ||
                      (userRole === "employee" &&
                        ((item.createdById && currentUserId && item.createdById === currentUserId) ||
                          (!item.createdById && item.createdByName === user?.name)));

                    const categoryPath = [
                      item.category || "General",
                      item.subCategory,
                      item.subSubCategory,
                    ]
                      .filter(Boolean)
                      .join(" › ");

                    return (

                      <div
                        key={item._id}
                        onMouseEnter={() => setSelectedTxIndex(idx)}
                        onClick={() => setSelectedTxIndex(idx)}
                        className={
                          (selectedTxIndex === idx ? "ring-2 ring-teal-500/60 " : "") +
                          "flex items-center justify-between gap-3 p-3.5 sm:p-4 border rounded-xl transition " +
                          (darkMode
                            ? "bg-slate-800/50 hover:bg-slate-800/80 border-slate-800"
                            : "bg-stone-100/70 hover:bg-stone-100 border-stone-200/60")
                        }
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={
                              "w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 " +
                              (item.type === "income"
                                ? "bg-teal-700/15 text-teal-600"
                                : "bg-rose-700/15 text-rose-600")
                            }
                          >
                            {item.type === "income" ? "↓" : "↑"}
                          </div>
                          <div className="min-w-0">
                            <p
                              className={
                                "text-sm font-semibold truncate " +
                                (darkMode ? "text-slate-100" : "text-stone-800")
                              }
                            >
                              {item.title || item.description || "Transaction"}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 mt-1">
                              <span className="font-medium text-teal-600">
                                {categoryPath}
                              </span>
                              <span>•</span>
                              <span
                                className={
                                  "px-2 py-0.5 text-[11px] font-semibold border rounded-md " +
                                  (darkMode
                                    ? "bg-slate-900 border-slate-700 text-slate-300"
                                    : "bg-white border-stone-200 text-stone-700")
                                }
                              >
                                {item.paymentMode || "UPI"}
                              </span>
                              {formattedDate && (
                                <span className="text-[11px] text-slate-400">
                                  • {formattedDate}
                                </span>
                              )}
                              {item.createdByName && (
                                <span
                                  className={
                                    "px-2 py-0.5 text-[11px] font-medium rounded-md " +
                                    (darkMode
                                      ? "bg-slate-800 text-slate-300"
                                      : "bg-stone-200/80 text-stone-700")
                                  }
                                >
                                  👤 Added by {item.createdByName}
                                  {item.createdByRole ? ` (${item.createdByRole})` : ""}
                                </span>
                              )}
                              {item.updatedByName && (
                                <span className="text-[11px] text-amber-600 font-medium">
                                  • ✎ Edited by {item.updatedByName}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={
                              "text-sm sm:text-base font-bold mr-1 " +
                              (item.type === "income" ? "text-teal-600" : "text-rose-600")
                            }
                          >
                            {item.type === "income" ? "+" : "-"}₹
                            {Number(item.amount).toLocaleString("en-IN")}
                          </span>

                                                    {canEditThisItem && (
                            <button
                              onClick={() => handleEditClick(item)}
                              title="Edit"
                              className="p-1.5 text-slate-400 hover:text-teal-600 hover:bg-teal-500/10 rounded-lg transition cursor-pointer"
                            >
                              ✎
                            </button>
                          )}


                          {canDelete && (
                            <button
                              onClick={() => handleDelete(item._id)}
                              title="Delete"
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg transition cursor-pointer"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {!loading && filteredTransactions.length > 0 && (
                <div
                  className={
                    "pt-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-xs " +
                    (darkMode ? "border-slate-800 text-slate-400" : "border-stone-200/80 text-stone-500")
                  }
                >
                  <div className="flex items-center gap-2">
                    <span>
                      Showing{" "}
                      <strong className={darkMode ? "text-slate-200" : "text-stone-700"}>
                        {(safeTxPage - 1) * txPageSize + 1}
                      </strong>
                      –
                      <strong className={darkMode ? "text-slate-200" : "text-stone-700"}>
                        {Math.min(safeTxPage * txPageSize, filteredTransactions.length)}
                      </strong>{" "}
                      of{" "}
                      <strong className={darkMode ? "text-slate-200" : "text-stone-700"}>
                        {filteredTransactions.length}
                      </strong>
                    </span>
                    <select
                      value={txPageSize}
                      onChange={(e) => {
                        setTxPageSize(Number(e.target.value));
                        setTxPage(1);
                      }}
                      className={
                        "px-2 py-1 rounded-lg border text-[11px] font-semibold outline-none cursor-pointer " +
                        (darkMode
                          ? "bg-slate-800 border-slate-700 text-slate-200"
                          : "bg-white border-stone-200 text-stone-700")
                      }
                    >
                      <option value={10}>10 / page</option>
                      <option value={25}>25 / page</option>
                      <option value={50}>50 / page</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeTxPage <= 1}
                      onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                      className={
                        "px-2.5 py-1 rounded-lg border font-semibold transition disabled:opacity-40 cursor-pointer " +
                        (darkMode
                          ? "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
                          : "bg-white border-stone-200 text-stone-700 hover:bg-stone-100")
                      }
                    >
                      ← Prev
                    </button>

                    {Array.from({ length: totalTxPages }, (_, i) => i + 1)
                      .filter((p) => p === 1 || p === totalTxPages || Math.abs(p - safeTxPage) <= 1)
                      .map((p, idx, arr) => (
                        <span key={p} className="flex items-center gap-1">
                          {idx > 0 && arr[idx - 1] !== p - 1 && <span className="px-1">…</span>}
                          <button
                            type="button"
                            onClick={() => setTxPage(p)}
                            className={
                              "w-7 h-7 rounded-lg font-bold transition cursor-pointer " +
                              (p === safeTxPage
                                ? "bg-teal-700 text-white"
                                : darkMode
                                ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                                : "bg-white border border-stone-200 text-stone-700 hover:bg-stone-100")
                            }
                          >
                            {p}
                          </button>
                        </span>
                      ))}

                    <button
                      type="button"
                      disabled={safeTxPage >= totalTxPages}
                      onClick={() => setTxPage((p) => Math.min(totalTxPages, p + 1))}
                      className={
                        "px-2.5 py-1 rounded-lg border font-semibold transition disabled:opacity-40 cursor-pointer " +
                        (darkMode
                          ? "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
                          : "bg-white border-stone-200 text-stone-700 hover:bg-stone-100")
                      }
                    >
                      Next →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </main>
      </div>
      <AiExpenseChatbot darkMode={darkMode} onTransactionAdded={fetchTransactions} />
      <CsvImportModal
        isOpen={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        existingTransactions={transactions}
        onImportSuccess={() => {
          fetchTransactions();
          fetchCategories();
        }}
        darkMode={darkMode}
      />
    </div>
  );
}

