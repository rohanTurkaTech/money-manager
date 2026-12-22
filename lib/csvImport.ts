export type CsvTargetField =
  | "date"
  | "paymentMode"
  | "category"
  | "subCategory"
  | "title"
  | "description"
  | "amount"
  | "type";

export type ColumnMapping = Record<CsvTargetField, string>;

export interface ValidatedCsvRow {
  rowNumber: number;
  raw: Record<string, string>;
  title: string;
  description: string;
  amount: number;
  type: "income" | "expense";
  category: string;
  subCategory: string;
  paymentMode: string;
  date: string;
  errors: string[];
  isDuplicate: boolean;
  duplicateReason?: string;
}

const HEADER_ALIASES: Record<CsvTargetField, string[]> = {
  date: ["period", "date", "transaction date", "tx date", "day", "timestamp"],
  paymentMode: ["accounts", "account", "paymentmode", "payment mode", "mode", "method"],
  category: ["category", "cat", "group", "head"],
  subCategory: ["subcategory", "sub category", "sub_category", "sub-category"],
  title: ["note", "title", "name", "item", "particulars", "narration", "merchant"],
  description: ["description", "desc", "notes", "memo", "remarks", "details"],
  amount: ["inr", "amount", "amt", "value", "price", "total", "sum"],
  type: ["income/expense", "type", "transaction type", "tx type", "dr/cr", "debit/credit"],
};

export function parseCsvText(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const cleaned = text.replace(/^\uFEFF/, "");
  const firstLine = cleaned.split(/\r?\n/)[0] || "";
  const delimiter = firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";

  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell.trim());
        cell = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(cell.trim());
        if (row.some((c) => c !== "")) matrix.push(row);
        row = [];
        cell = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(cell.trim());
        if (row.some((c) => c !== "")) matrix.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }

  if (cell !== "" || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) matrix.push(row);
  }

  if (matrix.length === 0) return { headers: [], rows: [] };

  const seen = new Map<string, number>();
  const headers = matrix[0].map((h, idx) => {
    const base = h || `Column ${idx + 1}`;
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return count > 1 ? `${base} (${count})` : base;
  });

  const rows: Record<string, string>[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (!line.some((v) => v && v.trim() !== "")) continue;
    const obj: Record<string, string> = {};
    headers.forEach((h, cIdx) => {
      obj[h] = (line[cIdx] ?? "").trim();
    });
    rows.push(obj);
  }

  return { headers, rows };
}

export function detectColumnMapping(headers: string[]): ColumnMapping {
  const normalized = headers.map((h) => ({
    original: h,
    norm: h.toLowerCase().replace(/\s*\(\d+\)$/, "").replace(/[^a-z0-9/ ]/g, "").trim(),
  }));

  const mapping: ColumnMapping = {
    date: "",
    paymentMode: "",
    category: "",
    subCategory: "",
    title: "",
    description: "",
    amount: "",
    type: "",
  };

  (Object.keys(HEADER_ALIASES) as CsvTargetField[]).forEach((field) => {
    const aliases = HEADER_ALIASES[field];
    const exact = normalized.find((h) => aliases.includes(h.norm));
    if (exact) {
      mapping[field] = exact.original;
      return;
    }
    const partial = normalized.find((h) => aliases.some((a) => h.norm.includes(a)));
    if (partial) mapping[field] = partial.original;
  });

  if (!mapping.title && mapping.description) mapping.title = mapping.description;
  return mapping;
}

export function normalizeDateString(rawDate: string): string | null {
  const trimmed = rawDate.trim();
  if (!trimmed) return new Date().toISOString().slice(0, 10);

  const datePart = trimmed.split(/\s+/)[0];

  const isoMatch = datePart.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const [, yStr, mStr, dStr] = isoMatch;
    const y = Number(yStr), m = Number(mStr), d = Number(dStr);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
      return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return null;
  }

  const dmyMatch = datePart.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const [, dStr, mStr, yStr] = dmyMatch;
    const d = Number(dStr), m = Number(mStr), y = Number(yStr);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
      return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return null;
  }

  const parsed = new Date(trimmed);
  return !Number.isNaN(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : null;
}

export function buildDuplicateFingerprint(item: {
  title: string;
  amount: number;
  type: string;
  date: string;
}): string {
  return `${item.title.trim().toLowerCase().replace(/\.+$/, "").replace(/\.+$/, "")}|${Number(item.amount).toFixed(2)}|${item.type.toLowerCase()}|${item.date.slice(0, 10)}`;
}

export function validateCsvRows(
  rows: Record<string, string>[],
  mapping: ColumnMapping,
  existingSignatures: Set<string> = new Set()
): ValidatedCsvRow[] {
  const seenInFile = new Set<string>();

  return rows.map((raw, index) => {
    const rowNumber = index + 2;
    const errors: string[] = [];

    const noteVal = (mapping.title ? raw[mapping.title] : "") || "";
    const descVal = (mapping.description ? raw[mapping.description] : "") || "";
    const category = ((mapping.category ? raw[mapping.category] : "") || "").trim() || "General";
    const subCategory = ((mapping.subCategory ? raw[mapping.subCategory] : "") || "").trim();
    const paymentMode = ((mapping.paymentMode ? raw[mapping.paymentMode] : "") || "").trim() || "UPI";

    // Use Note/Description as title; fallback to Subcategory/Category if Note is blank
    const title = (noteVal || descVal || subCategory || category).trim();
    const description = (descVal || noteVal || title).trim();

    if (!title || title === "General") {
      errors.push("Missing Note/Description/Title");
    }

    const rawAmountStr =
      (mapping.amount ? raw[mapping.amount] : "") || raw["INR"] || raw["Amount"] || "";
    const cleanedAmount = rawAmountStr.replace(/[₹$,\s]/g, "");
    const parsedNum = Number(cleanedAmount);
    if (!cleanedAmount || Number.isNaN(parsedNum) || !Number.isFinite(parsedNum) || parsedNum === 0) {
      errors.push(`Invalid INR/Amount "${rawAmountStr || "empty"}"`);
    }

    const rawTypeStr = ((mapping.type ? raw[mapping.type] : "") || "").trim().toLowerCase().replace(/\.+$/, "").replace(/\.+$/, "");
    let type: "income" | "expense" = "expense";
    if (["income", "credit", "cr", "in", "earning", "salary", "+"].includes(rawTypeStr)) {
      type = "income";
    } else if (["expense", "exp", "debit", "dr", "out", "spend", "-"].includes(rawTypeStr)) {
      type = "expense";
    } else if (!rawTypeStr && !Number.isNaN(parsedNum)) {
      type = parsedNum < 0 ? "expense" : "expense";
    } else {
      errors.push(`Invalid Income/Expense value "${rawTypeStr}"`);
    }

    const amount = !Number.isNaN(parsedNum) ? Math.abs(parsedNum) : 0;
    const rawDateStr = (mapping.date ? raw[mapping.date] : "") || "";
    const normalizedDate = normalizeDateString(rawDateStr);
    if (!normalizedDate) {
      errors.push(`Invalid Period/Date "${rawDateStr}"`);
    }

    const safeDate = normalizedDate || new Date().toISOString().slice(0, 10);
    let isDuplicate = false;
    let duplicateReason: string | undefined;

    if (errors.length === 0) {
      const sig = buildDuplicateFingerprint({ title, amount, type, date: safeDate });
      if (existingSignatures.has(sig)) {
        isDuplicate = true;
        duplicateReason = "Already exists in workspace";
      } else if (seenInFile.has(sig)) {
        isDuplicate = true;
        duplicateReason = "Duplicate row in CSV";
      } else {
        seenInFile.add(sig);
      }
    }

    return {
      rowNumber,
      raw,
      title,
      description,
      amount,
      type,
      category,
      subCategory,
      paymentMode,
      date: safeDate,
      errors,
      isDuplicate,
      duplicateReason,
    };
  });
}

export const SAMPLE_CSV_CONTENT = `Period,Accounts,Category,Subcategory,Note,INR,Income/Expense,Tag,Description,Amount,Currency,Accounts
20/12/2026,Bank Transfer,Freelance,Web Development,Client Website Retainer,45000,Income,Client,December milestone payment,45000,INR,Bank Transfer
21/12/2026,UPI,Food & Dining,Restaurant,Team Lunch at Bistro,1250,Expense,Team,Weekly team sync lunch,1250,INR,UPI
22/12/2026,Card,Office & Operations,Cloud Services,Cloud Hosting Invoice,2400,Expense,Infra,Monthly server billing,2400,INR,Card
`;
