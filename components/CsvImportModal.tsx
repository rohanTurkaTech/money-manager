"use client";

import { useMemo, useRef, useState } from "react";
import {
  ColumnMapping,
  CsvTargetField,
  SAMPLE_CSV_CONTENT,
  buildDuplicateFingerprint,
  detectColumnMapping,
  parseCsvText,
  validateCsvRows,
} from "@/lib/csvImport";

interface ExistingTransactionLite {
  title?: string; description?: string;
  amount: number;
  type: "income" | "expense";
  date?: string;
}

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingTransactions: ExistingTransactionLite[];
  onImportSuccess: () => void;
  darkMode?: boolean;
}

const FIELD_META: Array<{ key: CsvTargetField; label: string; required?: boolean }> = [
  { key: "date", label: "Period / Date", required: true },
  { key: "title", label: "Note / Title", required: true },
  { key: "amount", label: "INR / Amount", required: true },
  { key: "type", label: "Income / Expense", required: true },
  { key: "category", label: "Category" },
  { key: "subCategory", label: "Subcategory" },
  { key: "paymentMode", label: "Accounts / Payment Mode" },
  { key: "description", label: "Description" },
];

export default function CsvImportModal({
  isOpen,
  onClose,
  existingTransactions,
  onImportSuccess,
  darkMode = false,
}: CsvImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    date: "",
    paymentMode: "",
    category: "",
    subCategory: "",
    title: "",
    description: "",
    amount: "",
    type: "",
  });
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [filterTab, setFilterTab] = useState<"all" | "valid" | "duplicate" | "invalid">("all");
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [importResult, setImportResult] = useState<{
    importedCount: number;
    skippedDuplicateCount: number;
    invalidCount: number;
    message: string;
  } | null>(null);

  const existingSignatures = useMemo(() => {
    const set = new Set<string>();
    for (const tx of existingTransactions) {
      if ((tx.title || tx.description) && tx.amount && tx.type && tx.date) {
        const d = new Date(tx.date);
        const iso = !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : String(tx.date).slice(0, 10);
        set.add(
          buildDuplicateFingerprint({
            title: tx.title || tx.description || "",
            amount: tx.amount,
            type: tx.type,
            date: iso,
          })
        );
      }
    }
    return set;
  }, [existingTransactions]);

  const validatedRows = useMemo(() => {
    if (rawRows.length === 0) return [];
    return validateCsvRows(rawRows, mapping, existingSignatures);
  }, [rawRows, mapping, existingSignatures]);

  const stats = useMemo(() => {
    let valid = 0;
    let duplicates = 0;
    let invalid = 0;
    for (const r of validatedRows) {
      if (r.errors.length > 0) invalid++;
      else if (r.isDuplicate) duplicates++;
      else valid++;
    }
    return { total: validatedRows.length, valid, duplicates, invalid };
  }, [validatedRows]);

  const filteredPreview = useMemo(() => {
    if (filterTab === "valid") return validatedRows.filter((r) => r.errors.length === 0 && !r.isDuplicate);
    if (filterTab === "duplicate") return validatedRows.filter((r) => r.errors.length === 0 && r.isDuplicate);
    if (filterTab === "invalid") return validatedRows.filter((r) => r.errors.length > 0);
    return validatedRows;
  }, [validatedRows, filterTab]);

  if (!isOpen) return null;

  const resetState = () => {
    setFileName("");
    setHeaders([]);
    setRawRows([]);
    setErrorMsg("");
    setImportResult(null);
    setFilterTab("all");
  };

  const processCsvContent = (name: string, text: string) => {
    setErrorMsg("");
    setImportResult(null);
    const parsed = parseCsvText(text);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      setErrorMsg("The CSV file appears empty or missing data rows.");
      return;
    }
    setFileName(name);
    setHeaders(parsed.headers);
    setRawRows(parsed.rows);
    setMapping(detectColumnMapping(parsed.headers));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") && file.type !== "text/csv") {
      setErrorMsg("Please select a valid .csv file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => processCsvContent(file.name, String(reader.result || ""));
    reader.onerror = () => setErrorMsg("Unable to read the selected CSV file.");
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV_CONTENT], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "money-manager-sample-import.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmImport = async () => {
    const rowsToSubmit = validatedRows
      .filter((r) => r.errors.length === 0 && (!skipDuplicates || !r.isDuplicate))
      .map((r) => ({
        rowNumber: r.rowNumber,
        title: r.title,
        description: r.description,
        amount: r.amount,
        type: r.type,
        category: r.category,
        subCategory: r.subCategory,
        paymentMode: r.paymentMode,
        date: r.date,
      }));

    if (rowsToSubmit.length === 0) {
      setErrorMsg("No eligible valid rows to import. Adjust column mapping or uncheck 'Skip duplicates'.");
      return;
    }

    setImporting(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/transactions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: rowsToSubmit, skipDuplicates }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Import failed.");
        return;
      }
      setImportResult(data);
      if (data.importedCount > 0) {
        onImportSuccess();
      }
    } catch {
      setErrorMsg("Network error while importing transactions.");
    } finally {
      setImporting(false);
    }
  };

  const eligibleCount = skipDuplicates ? stats.valid : stats.valid + stats.duplicates;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div
        className={
          "w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden " +
          (darkMode
            ? "bg-slate-900 border-slate-800 text-slate-100"
            : "bg-white border-stone-200 text-stone-900")
        }
      >
        <div
          className={
            "px-6 py-4 border-b flex items-center justify-between " +
            (darkMode ? "border-slate-800 bg-slate-900/90" : "border-stone-200 bg-stone-50/80")
          }
        >
          <div>
            <h2 className="text-base font-bold">Import Transactions from CSV</h2>
            <p className="text-xs text-slate-400">
              Supports Period, Accounts, Category, Subcategory, Note, INR, Income/Expense & Description
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadSample}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-teal-600/30 text-teal-600 hover:bg-teal-500/10 transition cursor-pointer"
            >
              ⬇ Sample CSV
            </button>
            <button
              type="button"
              onClick={() => {
                resetState();
                onClose();
              }}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-500/10 transition cursor-pointer"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-medium">
              {errorMsg}
            </div>
          )}

          {importResult && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs space-y-1">
              <p className="font-bold text-sm">✅ {importResult.message}</p>
              <p>
                Imported: <strong>{importResult.importedCount}</strong> • Skipped duplicates:{" "}
                <strong>{importResult.skippedDuplicateCount}</strong> • Invalid rows:{" "}
                <strong>{importResult.invalidCount}</strong>
              </p>
            </div>
          )}

          {rawRows.length === 0 ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) {
                  const reader = new FileReader();
                  reader.onload = () => processCsvContent(f.name, String(reader.result || ""));
                  reader.readAsText(f);
                }
              }}
              className={
                "border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition " +
                (darkMode
                  ? "border-slate-700 hover:border-teal-500 bg-slate-800/40"
                  : "border-stone-300 hover:border-teal-600 bg-stone-50/70")
              }
            >
              <p className="text-3xl mb-2">📄</p>
              <p className="text-sm font-bold">Click to select a CSV file or drag & drop here</p>
              <p className="text-xs text-slate-400 mt-1">
                Auto-maps Period, Accounts, Category, Subcategory, Note, INR, Income/Expense, and Description
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-slate-500/20 bg-slate-500/5">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-teal-600">📎 {fileName}</span>
                  <span className="text-slate-400">({stats.total} rows parsed)</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-500/30 hover:bg-slate-500/10 transition cursor-pointer"
                  >
                    Replace File
                  </button>
                  <button
                    type="button"
                    onClick={resetState}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  1. Field Mapping (Auto-Recognized — Adjust if Needed)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {FIELD_META.map((field) => (
                    <div key={field.key} className="space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-400">
                        {field.label} {field.required && <span className="text-rose-500">*</span>}
                      </label>
                      <select
                        value={mapping[field.key]}
                        onChange={(e) =>
                          setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        className={
                          "w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none " +
                          (darkMode
                            ? "bg-slate-800 border-slate-700 text-slate-100"
                            : "bg-white border-stone-300 text-stone-800")
                        }
                      >
                        <option value="">— Not Mapped —</option>
                        {headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setFilterTab("all")}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      filterTab === "all" ? "bg-slate-700 text-white" : "bg-slate-500/10 text-slate-400"
                    }`}
                  >
                    All ({stats.total})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab("valid")}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      filterTab === "valid"
                        ? "bg-emerald-600 text-white"
                        : "bg-emerald-500/10 text-emerald-600"
                    }`}
                  >
                    Valid ({stats.valid})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab("duplicate")}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      filterTab === "duplicate"
                        ? "bg-amber-600 text-white"
                        : "bg-amber-500/10 text-amber-600"
                    }`}
                  >
                    Duplicates ({stats.duplicates})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab("invalid")}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      filterTab === "invalid"
                        ? "bg-rose-600 text-white"
                        : "bg-rose-500/10 text-rose-600"
                    }`}
                  >
                    Invalid ({stats.invalid})
                  </button>
                </div>

                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    className="rounded accent-teal-600"
                  />
                  Skip duplicate entries ({stats.duplicates})
                </label>
              </div>

              <div className="border border-slate-500/20 rounded-xl overflow-x-auto max-h-64">
                <table className="w-full text-left border-collapse text-xs">
                  <thead
                    className={
                      "sticky top-0 text-[11px] uppercase tracking-wider " +
                      (darkMode ? "bg-slate-800 text-slate-300" : "bg-stone-100 text-stone-600")
                    }
                  >
                    <tr>
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Period</th>
                      <th className="py-2 px-3">Note / Title</th>
                      <th className="py-2 px-3">Type</th>
                      <th className="py-2 px-3">INR</th>
                      <th className="py-2 px-3">Category</th>
                      <th className="py-2 px-3">Accounts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-500/15">
                    {filteredPreview.slice(0, 100).map((r) => {
                      const hasErr = r.errors.length > 0;
                      return (
                        <tr
                          key={r.rowNumber}
                          className={
                            hasErr ? "bg-rose-500/5" : r.isDuplicate ? "bg-amber-500/5" : ""
                          }
                        >
                          <td className="py-2 px-3 font-mono text-slate-400">#{r.rowNumber}</td>
                          <td className="py-2 px-3">
                            {hasErr ? (
                              <span className="inline-block px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-600 font-semibold">
                                ✕ {r.errors.join("; ")}
                              </span>
                            ) : r.isDuplicate ? (
                              <span className="inline-block px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 font-semibold">
                                ⚠ {r.duplicateReason}
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 font-semibold">
                                ✓ Ready
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">{r.date}</td>
                          <td className="py-2 px-3 font-medium max-w-[180px] truncate">{r.title || "—"}</td>
                          <td className="py-2 px-3 capitalize">{r.type}</td>
                          <td className="py-2 px-3 font-semibold">₹{r.amount.toLocaleString("en-IN")}</td>
                          <td className="py-2 px-3">
                            {r.category}
                            {r.subCategory ? ` › ${r.subCategory}` : ""}
                          </td>
                          <td className="py-2 px-3">{r.paymentMode}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div
          className={
            "px-6 py-3.5 border-t flex items-center justify-between gap-3 " +
            (darkMode ? "border-slate-800 bg-slate-900" : "border-stone-200 bg-stone-50")
          }
        >
          <p className="text-xs text-slate-400">
            {rawRows.length > 0
              ? `${eligibleCount} transaction${eligibleCount === 1 ? "" : "s"} will be saved to your workspace`
              : "Upload a .csv file to preview and validate rows"}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                resetState();
                onClose();
              }}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-500/30 hover:bg-slate-500/10 transition cursor-pointer"
            >
              Close
            </button>
            {rawRows.length > 0 && (
              <button
                type="button"
                disabled={importing || eligibleCount === 0}
                onClick={handleConfirmImport}
                className="px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-xl shadow-xs transition cursor-pointer"
              >
                {importing ? "Importing..." : `Import ${eligibleCount} Valid Row${eligibleCount === 1 ? "" : "s"}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
