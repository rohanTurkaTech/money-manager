import mongoose, { Schema, model, models } from "mongoose";

const TransactionSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0.01 },
    type: { type: String, enum: ["income", "expense"], required: true },
    category: { type: String, required: true, trim: true },
    date: { type: String, required: true },
  },
  { timestamps: true }
);

export const TransactionModel =
  models.Transaction || model("Transaction", TransactionSchema);