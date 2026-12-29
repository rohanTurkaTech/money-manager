import mongoose from "mongoose";
import Budget from "@/models/Budget";
import { TransactionModel } from "@/models/Transaction";

export async function getCategoryBudgetWarningText(
  workspaceId: string,
  category: string,
  dateStr?: string
): Promise<string> {
  try {
    if (!workspaceId || !category) return "";
    const month =
      dateStr && /^\d{4}-\d{2}/.test(dateStr)
        ? dateStr.slice(0, 7)
        : new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7);

    const wsObjectId = new mongoose.Types.ObjectId(workspaceId);
    const budget = await Budget.findOne({
      workspaceId: wsObjectId,
      month,
      category: { $regex: new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
    }).lean();

    if (!budget) return "";

    const [yearStr, monStr] = month.split("-");
    const year = Number(yearStr);
    const mon = Number(monStr);
    const startDate = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0));
    const endDate = new Date(Date.UTC(year, mon, 1, 0, 0, 0));

    const expenses = await TransactionModel.find({
      userId: wsObjectId,
      type: "expense",
      category: (budget as { category: string }).category,
      date: { $gte: startDate, $lt: endDate },
    });

    const spent = expenses.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    const limit = Number((budget as { monthlyLimit: number }).monthlyLimit) || 0;
    if (limit <= 0) return "";

    const percent = Math.round((spent / limit) * 100);
    const spentFmt = `₹${spent.toLocaleString("en-IN")}`;
    const limitFmt = `₹${limit.toLocaleString("en-IN")}`;
    const catName = (budget as { category: string }).category;

    if (percent >= 100) {
      return `\n\n🚨 Overspend Alert: ${catName} has exceeded its monthly budget at ${percent}% (${spentFmt} / ${limitFmt}).`;
    }
    if (percent >= 80) {
      return `\n\n⚠️ Budget Warning: ${catName} has reached ${percent}% (${spentFmt} / ${limitFmt}) of your monthly budget.`;
    }
    return "";
  } catch {
    return "";
  }
}
