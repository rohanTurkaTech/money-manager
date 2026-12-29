"use client";
import CsvImportModal from "@/components/CsvImportModal";
import { BudgetPlannerCard } from "@/components/BudgetPlannerCard";
import type { VoiceExtractedData } from "@/components/VoiceTransactionButton";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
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
  isSuperAdmin?: boolean;
}


const STANDARD_PAYMENT_MODES = ["UPI", "Cash", "Card", "Bank", "Cheque"] as const;

function formatRupees(amount: number) {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

function titleCase(value: string) {
  return value.trim().toLowerCase().replace(/(^|[\s/&-])([a-z])/g, (_, separator: string, letter: string) => `${separator}${letter.toUpperCase()}`);
}

function displayPaymentMode(value: string) {
  return value.trim().toLowerCase() === "upi" ? "UPI" : titleCase(value);
}

function transactionTime(item: Transaction) {
  const raw = item.date || item.createdAt;
  if (!raw) return 0;
  const time = new Date(raw).getTime();
  return Number.isFinite(time) ? time : 0;
}

function sparklinePath(values: number[]) {
  if (!values.length) return "";
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const range = Math.max(1, max - min);
  return values.map((value, index) => {
    const x = values.length === 1 ? 48 : (index / (values.length - 1)) * 96;
    const y = 30 - ((value - min) / range) * 26;
    return `${index ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
}

function transactionMark(category: string) {
  const value = category.toLowerCase();
  if (value.includes("food") || value.includes("dining")) return "✦";
  if (value.includes("salary") || value.includes("income")) return "₹";
  if (value.includes("house")) return "⌂";
  if (value.includes("electronic")) return "▣";
  if (value.includes("travel") || value.includes("transport")) return "↗";
  return category.trim().charAt(0).toUpperCase() || "•";
}

export type TransactionsWorkspaceView = "dashboard" | "transactions" | "add";

export function TransactionsWorkspace({
  view,
  editId,
}: {
  view: TransactionsWorkspaceView;
  editId?: string;
}) {
  useEffect(() => {
    if (typeof window !== "undefined") {
      sessionStorage.setItem("mm_tab_active", "1");
    }
  }, []);
  const router = useRouter();
  const { isSignedIn, user: clerkUser } = useUser();
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const hasAutoFocusedAmountRef = useRef(false);
  const filterBarRef = useRef<HTMLDivElement | null>(null);
  const initializedEditIdRef = useRef<string | null>(null);
  const [selectedTxIndex, setSelectedTxIndex] = useState<number>(-1);
  const todayStr = new Date().toISOString().split("T")[0];

  // Keep the first render identical on the server and client. Hydrate cached
  // profile data in an effect below to avoid sidebar markup mismatches.
  const [user, setUser] = useState<UserProfile | null>(null);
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
  const [txFeedbackToast, setTxFeedbackToast] = useState<string | null>(null);
  useEffect(() => {
    try {
      const pendingToast = sessionStorage.getItem("mm_tx_toast");
      if (pendingToast) {
        sessionStorage.removeItem("mm_tx_toast");
        setTxFeedbackToast(pendingToast);
        setTimeout(() => setTxFeedbackToast(null), 3200);
      }
    } catch {}
  }, []);

  const [filter, setFilter] = useState<"all" | "income" | "expense">("all");
  const [modeFilter, setModeFilter] = useState<string>("All");
  const [categoryFilter, setCategoryFilter] = useState<string>("All");
  const [subCategoryFilter, setSubCategoryFilter] = useState<string>("All");
  const [memberFilter, setMemberFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLoadError, setEditLoadError] = useState<string | null>(null);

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
  const canManageMembers = userRole === "admin" || userRole === "manager" || Boolean(user?.isSuperAdmin);

  const currentTypeMap = categoryTree[formData.type] || {};
  const availableCategories = Object.keys(currentTypeMap);
  const currentSubMap = currentTypeMap[formData.category] || {};
  const availableSubCategories = Object.keys(currentSubMap);
  const availableSubSubCategories = currentSubMap[formData.subCategory] || [];

  useEffect(() => {
    const syncTheme = (event?: Event) => {
      const next = event instanceof CustomEvent
        ? Boolean(event.detail)
        : localStorage.getItem("mm_theme") === "dark";
      setDarkMode(next);
    };
    syncTheme();
    window.addEventListener("mm:theme-change", syncTheme);
    return () => window.removeEventListener("mm:theme-change", syncTheme);
  }, []);

  useEffect(() => {
    const onImportShortcut = (e: KeyboardEvent) => {
      if (
        view === "transactions" &&
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.code === "KeyU" || e.key.toLowerCase() === "u" || e.key === "¨")
      ) {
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
    const onOpenCsvEvent = () => {
      if (view === "transactions" && user && user.role !== "guest") {
        setCsvImportOpen(true);
      }
    };
    window.addEventListener("keydown", onImportShortcut, true);
    window.addEventListener("mm:open-csv-import", onOpenCsvEvent);
    return () => {
      window.removeEventListener("keydown", onImportShortcut, true);
      window.removeEventListener("mm:open-csv-import", onOpenCsvEvent);
    };
  }, [user, csvImportOpen, view]);

  useEffect(() => {
    if (view === "transactions" && user && user.role !== "guest") {
      try {
        if (sessionStorage.getItem("mm_open_csv_import") === "1") {
          sessionStorage.removeItem("mm_open_csv_import");
          setCsvImportOpen(true);
        }
      } catch {}
    }
  }, [view, user]);

  useEffect(() => {
    if (view !== "add" || editId) return;
    const applyRequestedType = (requested: "expense" | "income") => {
      setFormData((prev) => ({
        ...prev,
        type: requested,
        amount: String(prev.amount || "").replace(/[^0-9.]/g, ""),
      }));
      setTimeout(() => {
        amountInputRef.current?.focus();
      }, 60);
    };
    try {
      const pendingType = sessionStorage.getItem("mm_new_tx_type");
      if (pendingType === "expense" || pendingType === "income") {
        sessionStorage.removeItem("mm_new_tx_type");
        applyRequestedType(pendingType);
      }
    } catch {}
    const onSetType = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: "expense" | "income" }>).detail;
      if (detail?.type === "expense" || detail?.type === "income") {
        applyRequestedType(detail.type);
      }
    };
    window.addEventListener("mm:set-tx-type", onSetType);
    return () => window.removeEventListener("mm:set-tx-type", onSetType);
  }, [view, editId]);

  // Auto-focus Amount input once the New Transaction form mounts (user presses Esc to exit focus for shortcuts)
  useEffect(() => {
    if (view !== "add" || editId || !user || user.role === "guest" || hasAutoFocusedAmountRef.current) return;
    const timer = setTimeout(() => {
      if (amountInputRef.current && !hasAutoFocusedAmountRef.current) {
        amountInputRef.current.focus();
        hasAutoFocusedAmountRef.current = true;
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [view, editId, user]);

  useEffect(() => {
    if (view !== "transactions") return;
    try {
      const pendingFilter = sessionStorage.getItem("mm_tx_filter");
      if (pendingFilter === "all" || pendingFilter === "income" || pendingFilter === "expense") {
        sessionStorage.removeItem("mm_tx_filter");
        setFilter(pendingFilter);
      }
    } catch {}
    const onSetFilter = (event: Event) => {
      const detail = (event as CustomEvent<{ filter?: "all" | "income" | "expense" }>).detail;
      if (detail?.filter === "all" || detail?.filter === "income" || detail?.filter === "expense") {
        setFilter(detail.filter);
      }
    };
    window.addEventListener("mm:set-tx-filter", onSetFilter);
    return () => window.removeEventListener("mm:set-tx-filter", onSetFilter);
  }, [view]);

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

    try {
      const cached = sessionStorage.getItem("mm_cached_user");
      if (cached) setUser(JSON.parse(cached));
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
    setEditLoadError(null);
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

  const handleVoiceExtracted = (transcript: string, data: VoiceExtractedData) => {
    const validType = data.type === "income" ? "income" : "expense";
    const availableCats = Object.keys(categoryTree[validType] || {});
    const matchedCat = availableCats.find((category) => category.toLowerCase() === (data.category || "").toLowerCase()) || data.category || "";
    const availableSubs = matchedCat ? Object.keys(categoryTree[validType]?.[matchedCat] || {}) : [];
    const matchedSub = availableSubs.find((subCategory) => subCategory.toLowerCase() === (data.subCategory || "").toLowerCase()) || data.subCategory || "";

    if (matchedSub) setShowSubLevel(true);
    const rawMode = (data.paymentMode || "").trim();
    const matchedMode = STANDARD_PAYMENT_MODES.find((mode) => mode.toLowerCase() === rawMode.toLowerCase());
    if (!rawMode) {
      setSelectedModeOption("UPI");
      setCustomPaymentMode("");
    } else if (matchedMode) {
      setSelectedModeOption(matchedMode);
      setCustomPaymentMode("");
    } else {
      setSelectedModeOption("Other");
      setCustomPaymentMode(rawMode);
    }

    setFormData((previous) => ({
      ...previous,
      type: validType,
      amount: data.amount && data.amount > 0 ? String(data.amount) : "",
      date: data.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : "",
      category: matchedCat,
      subCategory: matchedSub,
      subSubCategory: "",
      title: data.description || "",
    }));
  };

  useEffect(() => {
    const refreshTransactions = () => { void fetchTransactions(); };
    const voiceTransactionSaved = () => {
      resetForm();
      void fetchTransactions();
    };
    window.addEventListener("mm:transactions-refresh", refreshTransactions);
    window.addEventListener("mm:voice-transaction-saved", voiceTransactionSaved);
    return () => {
      window.removeEventListener("mm:transactions-refresh", refreshTransactions);
      window.removeEventListener("mm:voice-transaction-saved", voiceTransactionSaved);
    };
  }, []);

  useEffect(() => {
    if (view !== "add") return;
    const applyVoiceDraft = (detail: { transcript: string; data: VoiceExtractedData }) => {
      handleVoiceExtracted(detail.transcript, detail.data);
      try { sessionStorage.removeItem("mm_voice_draft"); } catch {}
    };
    const onVoiceDraft = (event: Event) => {
      const detail = (event as CustomEvent<{ transcript: string; data: VoiceExtractedData }>).detail;
      if (detail?.data) applyVoiceDraft(detail);
    };
    window.addEventListener("mm:voice-transaction-extracted", onVoiceDraft);
    try {
      const pendingDraft = sessionStorage.getItem("mm_voice_draft");
      if (pendingDraft) {
        const detail = JSON.parse(pendingDraft) as { transcript: string; data: VoiceExtractedData };
        if (detail?.data) applyVoiceDraft(detail);
      }
    } catch { sessionStorage.removeItem("mm_voice_draft"); }
    return () => window.removeEventListener("mm:voice-transaction-extracted", onVoiceDraft);
  }, [view]);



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
        const savedTx = await res.json().catch(() => null);
        const wasEditing = Boolean(editingId);
        if (savedTx && savedTx._id) {
          const next = wasEditing
            ? transactions.map((t) => (t._id === savedTx._id ? savedTx : t))
            : [savedTx, ...transactions];
          try {
            sessionStorage.setItem("mm_transactions_cache", JSON.stringify(next));
          } catch {}
          setTransactions(next);
        }
        resetForm();
        const toastMsg = wasEditing
          ? "Transaction updated successfully!"
          : `Transaction added successfully! (${finalTitle} • ₹${Number(formData.amount).toLocaleString("en-IN")})`;
        if (view === "add" && wasEditing) {
          try { sessionStorage.setItem("mm_tx_toast", toastMsg); } catch {}
          router.push("/transactions");
          return;
        }
        setTxFeedbackToast(toastMsg);
        setTimeout(() => setTxFeedbackToast(null), 3200);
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

  const populateEditForm = (item: Transaction) => {
    const itemDate = item.date || item.createdAt || todayStr;
    const parsedDate = new Date(itemDate);
    const safeDate = Number.isNaN(parsedDate.getTime())
      ? todayStr
      : parsedDate.toISOString().split("T")[0];
    const existingMode = item.paymentMode || "UPI";
    const isStandard = (STANDARD_PAYMENT_MODES as readonly string[]).includes(existingMode);

    if (isStandard) {
      setSelectedModeOption(existingMode);
      setCustomPaymentMode("");
    } else {
      setSelectedModeOption("Other");
      setCustomPaymentMode(existingMode === "Other" ? "" : existingMode);
    }

    setShowSubLevel(true);
    setShowSubSubLevel(Boolean(item.subSubCategory));
    setEditLoadError(null);
    setEditingId(item._id);
    setFormData({
      title: item.title || item.description || "",
      amount: String(item.amount),
      type: item.type,
      category: item.category || "General",
      subCategory: item.subCategory || "",
      subSubCategory: item.subSubCategory || "",
      date: safeDate,
    });
    setTimeout(() => {
      amountInputRef.current?.focus();
      amountInputRef.current?.select();
    }, 60);
  };

  const handleEditClick = (item: Transaction) => {
    if (!canUserEditTx(item)) return;
    if (view === "transactions") {
      router.push(`/transactions/new?edit=${encodeURIComponent(item._id)}`);
      return;
    }
    populateEditForm(item);
  };

  useEffect(() => {
    if (view !== "add") return;
    if (!editId) {
      if (initializedEditIdRef.current !== null) {
        initializedEditIdRef.current = null;
        resetForm();
      }
      return;
    }
    if (initializedEditIdRef.current === editId) {
      if (user && editingId === editId) {
        const currentTarget = transactions.find((t) => t._id === editId);
        if (currentTarget && !canUserEditTx(currentTarget)) {
          setEditingId(null);
          setEditLoadError("You do not have permission to edit this transaction.");
        }
      }
      return;
    }
    if (!user) return;

    const target = transactions.find((t) => t._id === editId);
    if (target) {
      initializedEditIdRef.current = editId;
      if (canUserEditTx(target)) {
        populateEditForm(target);
      } else {
        setEditLoadError("You do not have permission to edit this transaction.");
      }
    } else if (!loading) {
      initializedEditIdRef.current = editId;
      setEditLoadError("Transaction not found.");
    }
  }, [view, editId, user, transactions, loading]);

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
  const expenseCategoryRows = Object.entries(
    transactions.filter((item) => item.type === "expense").reduce<Record<string, number>>((totals, item) => {
      const category = item.category || "General";
      totals[category] = (totals[category] || 0) + Number(item.amount || 0);
      return totals;
    }, {})
  ).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const paymentModeRows = Object.entries(
    transactions.filter((item) => item.type === "expense").reduce<Record<string, number>>((totals, item) => {
      const mode = item.paymentMode || "UPI";
      totals[mode] = (totals[mode] || 0) + Number(item.amount || 0);
      return totals;
    }, {})
  ).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxExpenseCategory = Math.max(1, ...expenseCategoryRows.map(([, amount]) => amount));
  const monthAnchor = new Date();
  const monthlyCashflow = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(monthAnchor.getFullYear(), monthAnchor.getMonth() - 5 + index, 1);
    return {
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: date.toLocaleDateString("en-IN", { month: "short" }),
      income: 0,
      expense: 0,
    };
  });
  const monthIndexByKey = new Map(monthlyCashflow.map((month, index) => [month.key, index]));
  for (const item of transactions) {
    const timestamp = transactionTime(item);
    if (!timestamp) continue;
    const date = new Date(timestamp);
    const monthIndex = monthIndexByKey.get(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
    if (monthIndex === undefined) continue;
    if (item.type === "income") monthlyCashflow[monthIndex].income += Number(item.amount || 0);
    else monthlyCashflow[monthIndex].expense += Number(item.amount || 0);
  }
  const chartMax = Math.max(1, ...monthlyCashflow.flatMap((month) => [month.income, month.expense]));
  const chartPoint = (value: number, index: number) => ({ x: 44 + index * 136, y: 190 - (value / chartMax) * 150 });
  const incomePoints = monthlyCashflow.map((month, index) => chartPoint(month.income, index));
  const expensePoints = monthlyCashflow.map((month, index) => chartPoint(month.expense, index));
  const linePath = (points: { x: number; y: number }[]) => points.map((point, index) => `${index ? "L" : "M"}${point.x},${point.y.toFixed(1)}`).join(" ");
  const areaPath = (points: { x: number; y: number }[]) => `${linePath(points)} L${points[points.length - 1].x},190 L${points[0].x},190 Z`;
  const currentMonth = monthlyCashflow[5];
  const previousMonth = monthlyCashflow[4];
  const trendLabel = (current: number, previous: number) => {
    if (previous === 0) return current !== 0 ? "New this month" : "No activity yet";
    const change = ((current - previous) / Math.abs(previous)) * 100;
    return `${change >= 0 ? "+" : ""}${change.toFixed(1)}% this month`;
  };
  const dashboardPaymentRows = ["Cash", "UPI", "Card"].map((mode) => {
    const matching = paymentModeRows.find(([name]) => name.toLowerCase() === mode.toLowerCase());
    return matching || [mode, 0] as [string, number];
  }).filter(([, amount]) => amount > 0);
  for (const row of paymentModeRows) {
    if (!dashboardPaymentRows.some(([mode]) => mode.toLowerCase() === row[0].toLowerCase())) dashboardPaymentRows.push(row);
  }
  const paymentTotal = dashboardPaymentRows.reduce((sum, [, amount]) => sum + amount, 0);
  const recentDashboardTransactions = [...transactions].sort((a, b) => transactionTime(b) - transactionTime(a)).slice(0, 4);

  useDashboardShortcuts({
    view,
    amountInputRef,
    filterBarRef,
    filteredTransactions: paginatedTransactions,
    selectedTxIndex,
    setSelectedTxIndex,
    setFormData,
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
        "min-h-screen transition-colors duration-200 " +
        (darkMode ? "bg-slate-950 text-slate-100" : "bg-[#F8FAFC] text-slate-900")
      }
    >
      {/* Main Content Container */}
        <main className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
          {view === "dashboard" ? (
            <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#0F6E61]">Workspace overview</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Dashboard</h1>
                <p className="mt-1.5 text-sm text-slate-500">Your workspace finances, clearly in view.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button type="button" data-shortcut-target="open-ai" onClick={() => window.dispatchEvent(new Event("mm:open-ai-assistant"))} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#DCE5E2] bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-[#A9C9C0] hover:bg-[#F3F9F6] hover:text-[#0F6E61]">
                  <span aria-hidden="true" className="text-[#0F6E61]">✦</span> Ask AI
                </button>
                {user && canAddOrEdit && (
                  <Link href="/transactions/new" data-shortcut-target="new-transaction" className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0F6E61] px-4 text-sm font-semibold text-white shadow-[0_5px_14px_rgba(15,110,97,.18)] transition hover:bg-[#0B5D52]"><span aria-hidden="true">+</span> New Transaction</Link>
                )}
              </div>
            </header>
          ) : (
            <header className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.18em] text-teal-700">Workspace finance</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                  {view === "add"
                    ? editId || editingId
                      ? "Edit transaction"
                      : "New transaction"
                    : "Transactions"}
                </h1>
                <p className="mt-1 text-sm text-stone-500">
                  {view === "add"
                    ? editId || editingId
                      ? "Update the transaction details below."
                      : "Record income or spending for this workspace."
                    : "Search and review your workspace transaction history."}
                </p>
              </div>
              {view === "transactions" && user && canAddOrEdit && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    data-shortcut-target="import-csv"
                    onClick={() => setCsvImportOpen(true)}
                    className={"inline-flex h-10 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold shadow-sm transition cursor-pointer " + (darkMode ? "border-slate-700 bg-slate-900 text-teal-300 hover:bg-slate-800" : "border-[#DCE5E2] bg-white text-[#0F6E61] hover:border-[#A9C9C0] hover:bg-[#F3F9F6]")}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 15V3m0 0L8 7m4-4 4 4" />
                      <path d="M5 13v7h14v-7" />
                    </svg>
                    <span>Import CSV</span>
                  </button>
                  <Link href="/transactions/new" data-shortcut-target="new-transaction" className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0F6E61] px-4 text-sm font-semibold text-white shadow-[0_5px_14px_rgba(15,110,97,.18)] transition hover:bg-[#0B5D52]">
                    <span aria-hidden="true">+</span> New Transaction
                  </Link>
                </div>
              )}
              {view === "add" && <Link href="/transactions" className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-stone-600 transition hover:border-teal-300 hover:text-teal-700">← Transactions</Link>}
            </header>
          )}

          {view === "dashboard" && <>
            <BudgetPlannerCard refreshTrigger={transactions.length} />
          <section className="grid gap-4 md:grid-cols-3">
            {[
              { label: "Total balance", amount: totalBalance, caption: "Available net funds", values: monthlyCashflow.map((month) => month.income - month.expense), trend: trendLabel(currentMonth.income - currentMonth.expense, previousMonth.income - previousMonth.expense), positive: currentMonth.income - currentMonth.expense >= previousMonth.income - previousMonth.expense, tone: "#0F6E61" },
              { label: "Total income", amount: totalIncome, caption: "Income recorded", values: monthlyCashflow.map((month) => month.income), trend: trendLabel(currentMonth.income, previousMonth.income), positive: currentMonth.income >= previousMonth.income, tone: "#0F6E61" },
              { label: "Total expense", amount: totalExpense, caption: "Workspace spending", values: monthlyCashflow.map((month) => month.expense), trend: trendLabel(currentMonth.expense, previousMonth.expense), positive: currentMonth.expense <= previousMonth.expense, tone: "#E45B6B" },
            ].map((metric) => <article key={metric.label} className={`relative overflow-hidden rounded-[20px] border p-5 sm:p-6 ${darkMode ? "border-slate-800 bg-slate-900" : "border-[#E2E8F0] bg-white shadow-[0_3px_12px_rgba(15,23,42,.025)]"}`}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className={`text-[10px] font-bold uppercase tracking-[.14em] ${darkMode ? "text-slate-400" : "text-slate-500"}`}>{metric.label}</p>
                  <p className={`mt-2 text-[28px] font-bold leading-none tracking-[-.04em] tabular-nums sm:text-[31px] ${metric.label === "Total expense" ? "text-[#D9485F]" : metric.label === "Total income" ? "text-[#0F6E61]" : darkMode ? "text-slate-50" : "text-slate-950"}`}>{formatRupees(metric.amount)}</p>
                  <p className={`mt-2.5 text-xs ${darkMode ? "text-slate-400" : "text-slate-500"}`}>{metric.caption}</p>
                </div>
                <svg aria-hidden="true" className="mt-1 h-9 w-[88px] shrink-0 overflow-visible" viewBox="0 0 96 34"><path d={sparklinePath(metric.values)} fill="none" stroke={metric.tone} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /><circle cx="96" cy={sparklinePath(metric.values).split(" ").at(-1)?.split(",")[1] || "4"} r="2.5" fill={metric.tone} /></svg>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2">
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold tabular-nums ${metric.positive ? "bg-[#EAF6F1] text-[#0F6E61]" : "bg-rose-50 text-rose-700"}`}>{metric.trend}</span>
                <span className={`text-[10px] ${darkMode ? "text-slate-500" : "text-slate-400"}`}>vs previous month</span>
              </div>
            </article>)}
          </section>

          <section className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,.85fr)]">
            <article className={`rounded-[22px] border p-5 sm:p-6 ${darkMode ? "border-slate-800 bg-slate-900" : "border-[#E2E8F0] bg-white shadow-[0_3px_14px_rgba(15,23,42,.025)]"}`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div><p className={`text-[10px] font-bold uppercase tracking-[.14em] ${darkMode ? "text-teal-300" : "text-[#0F6E61]"}`}>Cashflow</p><h2 className="mt-1 text-base font-bold tracking-tight">Income and expense trends</h2><p className={`mt-1 text-xs ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Monthly movement across the last six months</p></div>
                <div className={`rounded-xl border px-3.5 py-2.5 ${darkMode ? "border-slate-700 bg-slate-800/70" : "border-[#E2E8F0] bg-[#F8FAFC]"}`}><p className={`text-[9px] font-bold uppercase tracking-[.1em] ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Net balance</p><p className="mt-1 text-lg font-bold tracking-tight tabular-nums text-[#0F6E61]">{formatRupees(totalBalance)}</p></div>
              </div>
              <div className="mt-5 flex items-center gap-5 text-[10px] font-semibold">
                <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-[#0F6E61]" />Income</span>
                <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-[#E45B6B]" />Expense</span>
                <Link href="/analytics" className="ml-auto text-[10px] font-semibold text-[#0F6E61] hover:underline">View analytics <span aria-hidden="true">↗</span></Link>
              </div>
              <div className="mt-2 overflow-hidden">
                <svg role="img" aria-label="Monthly income and expense area chart for the last six months" viewBox="0 0 768 228" className="h-[190px] w-full sm:h-[220px]">
                  <defs><linearGradient id="incomeAreaFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0F6E61" stopOpacity=".18" /><stop offset="100%" stopColor="#0F6E61" stopOpacity=".01" /></linearGradient><linearGradient id="expenseAreaFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#E45B6B" stopOpacity=".14" /><stop offset="100%" stopColor="#E45B6B" stopOpacity=".01" /></linearGradient></defs>
                  {[40, 90, 140, 190].map((y) => <line key={y} x1="44" x2="724" y1={y} y2={y} stroke={darkMode ? "#26343b" : "#EDF1F4"} strokeDasharray="3 5" />)}
                  <path d={areaPath(incomePoints)} fill="url(#incomeAreaFill)" />
                  <path d={areaPath(expensePoints)} fill="url(#expenseAreaFill)" />
                  <path d={linePath(incomePoints)} fill="none" stroke="#0F6E61" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d={linePath(expensePoints)} fill="none" stroke="#E45B6B" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
                  {incomePoints.map((point, index) => <circle key={`income-${index}`} cx={point.x} cy={point.y} r="3.5" fill={darkMode ? "#111827" : "white"} stroke="#0F6E61" strokeWidth="2" />)}
                  {expensePoints.map((point, index) => <circle key={`expense-${index}`} cx={point.x} cy={point.y} r="3" fill={darkMode ? "#111827" : "white"} stroke="#E45B6B" strokeWidth="1.8" />)}
                  {monthlyCashflow.map((month, index) => <text key={month.key} x={44 + index * 136} y="218" textAnchor="middle" fontSize="10" fill={darkMode ? "#94a3b8" : "#83909D"}>{month.label}</text>)}
                </svg>
              </div>
            </article>

            <article className={`rounded-[22px] border p-5 sm:p-6 ${darkMode ? "border-slate-800 bg-slate-900" : "border-[#E2E8F0] bg-white shadow-[0_3px_14px_rgba(15,23,42,.025)]"}`}>
              <div><p className={`text-[10px] font-bold uppercase tracking-[.14em] ${darkMode ? "text-teal-300" : "text-[#0F6E61]"}`}>Payment mix</p><h2 className="mt-1 text-base font-bold tracking-tight">Spending by payment mode</h2><p className={`mt-1 text-xs ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Where workspace expenses were paid</p></div>
              {dashboardPaymentRows.length ? <div className="mt-5 grid items-center gap-5 sm:grid-cols-[minmax(130px,.9fr)_minmax(120px,1fr)] xl:grid-cols-1 2xl:grid-cols-[minmax(130px,.9fr)_minmax(120px,1fr)]">
                <div className="relative mx-auto aspect-square w-full max-w-[180px]">
                  <svg role="img" aria-label="Donut chart of expenses by payment mode" viewBox="0 0 180 180" className="h-full w-full -rotate-90">
                    <circle cx="90" cy="90" r="59" fill="none" stroke={darkMode ? "#26343b" : "#EEF2F4"} strokeWidth="19" />
                    {(() => { const circumference = 2 * Math.PI * 59; let offset = 0; const colors = ["#0F6E61", "#39A98E", "#6B8EE8", "#E6A74B", "#AF7AE8"]; return dashboardPaymentRows.map(([mode, amount], index) => { const segment = paymentTotal ? (amount / paymentTotal) * circumference : 0; const circle = <circle key={mode} cx="90" cy="90" r="59" fill="none" stroke={colors[index % colors.length]} strokeWidth="19" strokeDasharray={`${segment} ${circumference - segment}`} strokeDashoffset={-offset} />; offset += segment; return circle; }); })()}
                  </svg>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className={`text-[9px] font-bold uppercase tracking-[.12em] ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Total spend</span><strong className="mt-1 text-base font-bold tabular-nums">{formatRupees(paymentTotal)}</strong></div>
                </div>
                <div className="space-y-3">
                  {dashboardPaymentRows.map(([mode, amount], index) => { const colors = ["#0F6E61", "#39A98E", "#6B8EE8", "#E6A74B", "#AF7AE8"]; return <div key={mode} className="flex items-center justify-between gap-3"><span className="flex min-w-0 items-center gap-2 text-xs font-semibold"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colors[index % colors.length] }} />{displayPaymentMode(mode)}</span><span className="shrink-0 text-xs font-bold tabular-nums">{formatRupees(amount)}</span></div>; })}
                  <div className={`border-t pt-3 text-[10px] ${darkMode ? "border-slate-800 text-slate-400" : "border-[#E8EDF1] text-slate-500"}`}>Based on recorded expense transactions</div>
                </div>
              </div> : <p className={`py-12 text-center text-xs ${darkMode ? "text-slate-400" : "text-slate-400"}`}>Add expenses to see payment mode breakdown.</p>}
            </article>
          </section>

          <section className="grid gap-4 xl:grid-cols-[minmax(320px,.85fr)_minmax(0,1.15fr)]">
            <article className={`rounded-[22px] border p-5 sm:p-6 ${darkMode ? "border-slate-800 bg-slate-900" : "border-[#E2E8F0] bg-white shadow-[0_3px_14px_rgba(15,23,42,.025)]"}`}>
              <div><p className={`text-[10px] font-bold uppercase tracking-[.14em] ${darkMode ? "text-rose-300" : "text-rose-600"}`}>Where it goes</p><h2 className="mt-1 text-base font-bold tracking-tight">Expense categories</h2><p className={`mt-1 text-xs ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Your highest spending categories</p></div>
              <div className="mt-4 space-y-1">
                {expenseCategoryRows.length ? expenseCategoryRows.map(([category, amount], index) => <div key={category} className={`rounded-xl px-2.5 py-3 ${darkMode ? "hover:bg-slate-800/70" : "hover:bg-[#F8FAFC]"}`}>
                  <div className="flex items-center gap-3">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-semibold ${darkMode ? "bg-slate-800 text-teal-300" : "bg-[#EEF7F3] text-[#0F6E61]"}`}>{transactionMark(category)}</span>
                    <div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-3"><span className="truncate text-xs font-semibold">{titleCase(category)}</span><span className="shrink-0 text-xs font-bold tabular-nums">{formatRupees(amount)}</span></div><div className={`mt-2 h-1.5 overflow-hidden rounded-full ${darkMode ? "bg-slate-800" : "bg-[#EDF1F4]"}`}><div className="h-full rounded-full bg-[#0F6E61]" style={{ width: `${Math.max(3, amount / maxExpenseCategory * 100)}%` }} /></div></div>
                    <span className={`w-5 text-right text-[9px] font-semibold tabular-nums ${darkMode ? "text-slate-500" : "text-slate-400"}`}>{String(index + 1).padStart(2, "0")}</span>
                  </div>
                </div>) : <p className={`py-12 text-center text-xs ${darkMode ? "text-slate-400" : "text-slate-400"}`}>Add expenses to see category breakdown.</p>}
              </div>
            </article>

            <article className={`rounded-[22px] border p-5 sm:p-6 ${darkMode ? "border-slate-800 bg-slate-900" : "border-[#E2E8F0] bg-white shadow-[0_3px_14px_rgba(15,23,42,.025)]"}`}>
              <div className="flex items-end justify-between gap-4"><div><p className={`text-[10px] font-bold uppercase tracking-[.14em] ${darkMode ? "text-teal-300" : "text-[#0F6E61]"}`}>Latest activity</p><h2 className="mt-1 text-base font-bold tracking-tight">Recent transactions</h2><p className={`mt-1 text-xs ${darkMode ? "text-slate-400" : "text-slate-500"}`}>The latest entries across this workspace</p></div><Link href="/transactions" className="shrink-0 text-[11px] font-semibold text-[#0F6E61] hover:underline">View all <span aria-hidden="true">↗</span></Link></div>
              <div className={`mt-4 divide-y ${darkMode ? "divide-slate-800" : "divide-[#EDF1F4]"}`}>
                {recentDashboardTransactions.map((item) => { const category = titleCase(item.category || "General"); const itemTitle = titleCase(item.title || item.description || item.category || "Transaction"); return <div key={item._id} className="flex items-center gap-3 py-3.5 sm:gap-4">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-[14px] text-sm font-semibold ${item.type === "income" ? "bg-[#E4F5F0] text-[#0F6E61]" : "bg-[#FFF0F1] text-[#D9485F]"}`}>{transactionMark(category)}</span>
                  <div className="min-w-0 flex-1"><p className={`truncate text-xs font-semibold ${darkMode ? "text-slate-100" : "text-slate-800"}`}>{itemTitle}</p><div className={`mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] ${darkMode ? "text-slate-400" : "text-slate-500"}`}><span className={`rounded-md px-1.5 py-0.5 ${darkMode ? "bg-slate-800" : "bg-[#F1F5F7]"}`}>{category}</span><span aria-hidden="true" className="text-slate-300">·</span><span className={`rounded-md px-1.5 py-0.5 ${darkMode ? "bg-slate-800" : "bg-[#F1F5F7]"}`}>{displayPaymentMode(item.paymentMode || "UPI")}</span></div></div>
                  <span className={`shrink-0 text-right text-sm font-bold tabular-nums ${item.type === "income" ? "text-[#0F6E61]" : "text-[#D9485F]"}`}>{item.type === "income" ? "+" : "-"}{formatRupees(Number(item.amount || 0))}</span>
                </div>; })}
                {!recentDashboardTransactions.length && <p className="py-10 text-center text-xs text-slate-400">Your first transaction will appear here.</p>}
              </div>
            </article>
          </section>
          </>}

          {/* Form + History Grid */}
          {view !== "dashboard" && <section className={`grid grid-cols-1 ${view === "add" ? "w-full" : "lg:grid-cols-12"} gap-5 items-start`}>
            {/* Left: Add / Edit Transaction Card (Hidden for Guest) */}
            {view !== "transactions" && <div
              className={
                (view === "add" ? "lg:col-span-1 w-full p-5 sm:p-8 shadow-sm border-t-4 border-t-teal-600 " : "lg:col-span-4 p-4 sm:p-5 ") +
                "border rounded-2xl lg:overflow-y-auto " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-white border-stone-200/80")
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
              ) : view === "add" && editId && editLoadError ? (
                <div className="py-8 text-center space-y-3">
                  <p className="text-sm font-semibold text-rose-500">{editLoadError}</p>
                  <Link
                    href="/transactions"
                    className="inline-flex rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-stone-700 transition hover:border-teal-300 hover:text-teal-700"
                  >
                    ← Back to Transactions
                  </Link>
                </div>
              ) : view === "add" && editId && !editingId ? (
                <div className="py-10 text-center text-xs text-stone-400">
                  Loading transaction details...
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <div>
                    <h3
                      className={
                        "text-base font-bold whitespace-nowrap " +
                        (darkMode ? "text-slate-100" : "text-stone-800")
                      }
                    >
                      {editingId ? "Edit Transaction" : view === "add" ? "Transaction details" : "Add New Transaction"}
                    </h3>
                    {view === "add" && <p className="mt-1 text-xs text-stone-400">Enter the details below to keep your workspace records up to date.</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-shortcut-target="import-csv"
                        onClick={() => setCsvImportOpen(true)}
                        title="Import CSV · Option+U"
                        aria-label="Import CSV"
                        className={"inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition " + (darkMode ? "border-slate-700 bg-slate-800 text-teal-300 hover:bg-slate-700" : "border-stone-200 bg-white text-teal-700 hover:bg-teal-50")}
                      >
                        <span>Import CSV</span>
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 15V3m0 0L8 7m4-4 4 4" />
                          <path d="M5 13v7h14v-7" />
                          <path d="M9 17h6" />
                        </svg>
                      </button>
                      {editingId && (
                        <button
                          type="button"
                          onClick={() => {
                            if (view === "add" && editId) {
                              router.push("/transactions");
                            } else {
                              resetForm();
                            }
                          }}
                          className="text-xs font-semibold text-rose-500 hover:underline cursor-pointer"
                        >
                          Cancel Edit
                        </button>
                      )}
                    </div>
                  </div>

                  <form id="tx-entry-form" onSubmit={handleSubmitTransaction} className={view === "add" ? "space-y-5" : "space-y-2.5"}>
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
                        data-shortcut-target="new-expense"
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
                        data-shortcut-target="new-income"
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

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                            "w-full px-3.5 py-2.5 border rounded-xl focus:outline-none focus:border-teal-600 transition " +
                            (view === "add" ? "text-base font-semibold " : "text-sm ") +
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
                    <div className={view === "add" && showSubLevel ? "grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start" : view === "add" ? "grid grid-cols-1 gap-4" : "space-y-3"}>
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
                              {formData.category && !availableCategories.includes(formData.category) && (
                                <option value={formData.category}>
                                  {formData.category}
                                </option>
                              )}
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

                 <div className={view === "add" ? "space-y-5" : "space-y-3"}>
                 <div>
                   <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                     Description
                   </label>
                   <textarea
                     rows={view === "add" ? 2 : 1}
                     placeholder="e.g., Office lunch, Client invoice..."
                     className={
                       "w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition " +
                       (view === "add" ? "min-h-[76px] resize-y " : "") +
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
                        : "+ New Transaction"}
                    </button>
                  </form>
                </>
              )}
            </div>}

            {/* Right: Recent Transactions History */}
            {view !== "add" && <div
              className={
                (view === "transactions" ? "lg:col-span-12 " : "lg:col-span-8 ") +
                "border rounded-2xl p-4 sm:p-5 flex flex-col lg:h-full lg:min-h-0 lg:overflow-hidden space-y-3 " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-white border-stone-200/80")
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
                      data-shortcut-target={`filter-${typeOpt}`}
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

                    const canEditThisItem = canUserEditTx(item);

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
                            : "bg-white hover:bg-[#FAFCFD] border-[#E2E8F0] shadow-[0_2px_8px_rgba(15,23,42,.025)] hover:border-[#C8DDD5]")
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
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleEditClick(item);
                              }}
                              title="Edit"
                              aria-label="Edit transaction"
                              className="p-1.5 text-slate-400 hover:text-teal-600 hover:bg-teal-500/10 rounded-lg transition cursor-pointer"
                            >
                              ✎
                            </button>
                          )}


                          {canDelete && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(item._id);
                              }}
                              title="Delete"
                              aria-label="Delete transaction"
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
            </div>}
          </section>}
      </main>
      {(view === "add" || view === "transactions") && <CsvImportModal
        isOpen={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        existingTransactions={transactions}
        onImportSuccess={() => {
          fetchTransactions();
          fetchCategories();
        }}
        darkMode={darkMode}
      />}
    
      {txFeedbackToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-xl bg-teal-700 px-4 py-3 text-xs font-semibold text-white shadow-lg border border-teal-600"
        >
          <span>✓</span>
          <span>{txFeedbackToast}</span>
        </div>
      )}
    </div>
  );
}

