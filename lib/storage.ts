import { Transaction } from "@/types/transaction";

const STORAGE_KEY = "money_manager_transactions_v1";

export function loadTransactions(): Transaction[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Transaction[]) : [];
  } catch {
    return [];
  }
}

export function saveTransactions(transactions: Transaction[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

export function exportTransactionsJson(transactions: Transaction[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      transactions,
    },
    null,
    2
  );
}

export function parseTransactionsJson(jsonText: string): Transaction[] {
  const parsed = JSON.parse(jsonText);
  const items = Array.isArray(parsed) ? parsed : parsed?.transactions;
  if (!Array.isArray(items)) {
    throw new Error("Invalid backup JSON format");
  }
  return items.filter(
    (item): item is Transaction =>
      typeof item?.id === "string" &&
      typeof item?.title === "string" &&
      typeof item?.amount === "number" &&
      (item?.type === "income" || item?.type === "expense") &&
      typeof item?.category === "string" &&
      typeof item?.date === "string"
  );
}