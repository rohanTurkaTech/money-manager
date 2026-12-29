import mongoose, { Schema, Document } from "mongoose";

export type ReminderType = "receive" | "pay" | "reminder";
export type ReminderRepeat = "none" | "daily" | "weekly" | "monthly" | "yearly";

export interface IReminderItem extends Document {
  workspaceId: mongoose.Types.ObjectId;
  type: ReminderType;
  title: string;
  partyName: string;
  amount: number;
  category: string;
  paymentMode: string;
  dueDate: string;
  repeat: ReminderRepeat;
  status: "pending" | "done";
  settledTxId?: mongoose.Types.ObjectId;
  settledAt?: Date;
  createdByName?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ReminderItemSchema = new Schema<IReminderItem>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace", required: true, index: true },
    type: { type: String, enum: ["receive", "pay", "reminder"], default: "receive" },
    title: { type: String, required: true, trim: true },
    partyName: { type: String, default: "", trim: true },
    amount: { type: Number, default: 0, min: 0 },
    category: { type: String, default: "General", trim: true },
    paymentMode: { type: String, default: "UPI", trim: true },
    dueDate: { type: String, required: true, trim: true },
    repeat: {
      type: String,
      enum: ["none", "daily", "weekly", "monthly", "yearly"],
      default: "none",
    },
    status: { type: String, enum: ["pending", "done"], default: "pending", index: true },
    settledTxId: { type: Schema.Types.ObjectId, ref: "Transaction" },
    settledAt: { type: Date },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true }
);

export default mongoose.models.ReminderItem ||
  mongoose.model<IReminderItem>("ReminderItem", ReminderItemSchema);
