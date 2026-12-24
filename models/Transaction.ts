import mongoose, { Schema, Document } from "mongoose";
import { computeAmountHash, decryptAmount, encryptAmount } from "@/lib/amount-crypto";

export interface ITransaction extends Document {
  userId: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  amount: number;
  amountHash?: string;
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
    amount: {
      type: Schema.Types.Mixed,
      required: true,
      set: (val: unknown) => encryptAmount(val),
      get: (val: unknown) => decryptAmount(val),
    },
    amountHash: {
      type: String,
      default: "",
      index: true,
    },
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
  } as any,
  {
    timestamps: true,
    toJSON: { getters: true },
    toObject: { getters: true },
  }
);

TransactionSchema.pre("validate", function () {
  const doc = this as any;
  const numericAmount = decryptAmount(doc.get("amount", null, { getters: false }));
  doc.amountHash = computeAmountHash(numericAmount);
});

TransactionSchema.pre("insertMany", function (docs: any[]) {
  if (Array.isArray(docs)) {
    for (const d of docs) {
      if (d && d.amount !== undefined) {
        const numericAmount = decryptAmount(d.amount);
        d.amount = encryptAmount(numericAmount);
        d.amountHash = computeAmountHash(numericAmount);
      }
    }
  }
});

function hydratePlainDoc(doc: any) {
  if (doc && typeof doc === "object" && doc.amount !== undefined && !(doc instanceof mongoose.Document)) {
    doc.amount = decryptAmount(doc.amount);
  }
}

TransactionSchema.post("find", function (docs: any[]) {
  if (Array.isArray(docs)) docs.forEach(hydratePlainDoc);
});

TransactionSchema.post("findOne", function (doc: any) {
  hydratePlainDoc(doc);
});

TransactionSchema.post("findOneAndUpdate", function (doc: any) {
  hydratePlainDoc(doc);
});

export const TransactionModel =
  mongoose.models.Transaction ||
  mongoose.model<ITransaction>("Transaction", TransactionSchema);

export default TransactionModel;
