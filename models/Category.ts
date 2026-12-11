import mongoose, { Schema, Document } from "mongoose";

export interface ICategory extends Document {
  workspaceId: mongoose.Types.ObjectId;
  type: "expense" | "income";
  name: string;
  subCategories: string[];
  nestedMap: Record<string, string[]>;
  createdBy: mongoose.Types.ObjectId;
}

const CategorySchema = new Schema<ICategory>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["expense", "income"], default: "expense" },
    name: { type: String, required: true, trim: true },
    subCategories: { type: [String], default: [] },
    nestedMap: { type: Schema.Types.Mixed, default: {} },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

export default mongoose.models.Category || mongoose.model<ICategory>("Category", CategorySchema);
