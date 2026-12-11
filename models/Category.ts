
import mongoose, { Schema, Document } from "mongoose";

export interface ICategory extends Document {
  workspaceId: mongoose.Types.ObjectId;
  name: string;
  createdBy: mongoose.Types.ObjectId;
}

const CategorySchema = new Schema<ICategory>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

export default mongoose.models.Category || mongoose.model<ICategory>("Category", CategorySchema);
