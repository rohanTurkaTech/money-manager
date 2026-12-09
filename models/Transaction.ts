import mongoose, { Schema, Document } from "mongoose";

export interface ITransaction extends Document {
  userId: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  amount: number;
  type: "income" | "expense";
  category: string;
  paymentMode: "Cash" | "UPI" | "Card" | "Others";
  date: Date;
}

const TransactionSchema = new Schema<ITransaction>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    title: { type: String, required: true },
    description: { type: String },
    amount: { type: Number, required: true },
    type: { type: String, enum: ["income", "expense"], required: true },
    category: { type: String, default: "General" },
    paymentMode: {
      type: String,
      enum: ["Cash", "UPI", "Card", "Others"],
      default: "UPI",
    },
    date: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const TransactionModel =
  mongoose.models.Transaction ||
  mongoose.model<ITransaction>("Transaction", TransactionSchema);

export default TransactionModel;
