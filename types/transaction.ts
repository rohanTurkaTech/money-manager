export type TransactionType = "income" | "expense";

export interface Transaction {
  id: string;
  _id?: string;
  title: string;
  description?: string;
  amount: number;
  type: TransactionType;
  category: string;
  subCategory?: string;
  paymentMode?: "Cash" | "UPI" | "Card" | "Others";
  date: string;
  createdAt?: string;
  createdByName?: string;
  createdByRole?: string;
  updatedByName?: string;
  updatedByRole?: string;
}
