export type DeepCategoryTree = Record<"expense" | "income", Record<string, Record<string, string[]>>>;

export const DEFAULT_CATEGORY_TREE: DeepCategoryTree = {
  expense: {
    "Food & Dining": {},
    "Travel & Transport": {},
    "Office & Operations": {},
    "Bills & Utilities": {},
    "Rent & Maintenance": {},
    "Software & Subscriptions": {},
    "Marketing & Ads": {},
    "Equipment & Hardware": {},
    "Salaries & Payroll": {},
    "Client Entertainment": {},
    "Taxes & Legal": {},
    "Training & Events": {},
    "Shipping & Courier": {},
    "Miscellaneous": {},
  },
  income: {
    "Client Payments": {},
    "Product Sales": {},
    "Consulting & Services": {},
    "Project Retainer": {},
    "Salary & Bonus": {},
    "Commission & Affiliate": {},
    "Investments & Interest": {},
    "Refunds & Reimbursements": {},
    "Other Income": {},
  },
};

export function mergeCategoryTrees(
  customDocs: Array<{
    type?: "expense" | "income";
    name: string;
    subCategories?: string[];
    nestedMap?: Record<string, string[]>;
  }>
): DeepCategoryTree {
  const merged: DeepCategoryTree = { expense: {}, income: {} };

  for (const t of ["expense", "income"] as const) {
    for (const cat of Object.keys(DEFAULT_CATEGORY_TREE[t])) {
      merged[t][cat] = {};
    }
  }

  for (const doc of customDocs) {
    const t: "expense" | "income" = doc.type === "income" ? "income" : "expense";
    if (!merged[t][doc.name]) merged[t][doc.name] = {};
  }

  return merged;
}
