import mongoose, { Schema, Document } from "mongoose";

export interface ITransaction extends Document {
  userId: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  amount: number;
  type: "income" | "expense";
  category: string;
  subCategory?: string;
  subSubCategory?: string;
  paymentMode: string;
  date: Date;
  createdById?: mongoose.Types.ObjectId;
  createdByName?: string;
  createdByRole?: string;
  updatedByName?: string;
  updatedByRole?: string;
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
    subCategory: { type: String, default: "" },
    subSubCategory: { type: String, default: "" },
    paymentMode: {
      type: String,
      default: "UPI",
      trim: true,
    },
    date: { type: Date, default: Date.now },
    createdById: { type: Schema.Types.ObjectId, ref: "User" },
    createdByName: { type: String },
    createdByRole: { type: String },
    updatedByName: { type: String },
    updatedByRole: { type: String },
  },
  { timestamps: true }
);

export const TransactionModel =
  mongoose.models.Transaction ||
  mongoose.model<ITransaction>("Transaction", TransactionSchema);

export default TransactionModel;
