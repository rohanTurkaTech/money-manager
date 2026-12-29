import mongoose, { Schema, Document } from "mongoose";

export interface IBudget extends Document {
  workspaceId: mongoose.Types.ObjectId;
  category: string;
  month: string;
  monthlyLimit: number;
  updatedById?: mongoose.Types.ObjectId;
  updatedByName?: string;
  createdAt: Date;
  updatedAt: Date;
}

const BudgetSchema = new Schema<IBudget>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace", required: true, index: true },
    category: { type: String, required: true, trim: true },
    month: { type: String, required: true, trim: true },
    monthlyLimit: { type: Number, required: true, min: 1 },
    updatedById: { type: Schema.Types.ObjectId, ref: "User" },
    updatedByName: { type: String },
  },
  { timestamps: true }
);

BudgetSchema.index({ workspaceId: 1, month: 1, category: 1 }, { unique: true });

export default mongoose.models.Budget ||
  mongoose.model<IBudget>("Budget", BudgetSchema);
