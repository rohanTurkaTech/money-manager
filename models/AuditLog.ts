import mongoose, { Schema, Document } from "mongoose";

export interface IAuditLog extends Document {
  workspaceId: mongoose.Types.ObjectId;
  action: "CREATE" | "UPDATE" | "DELETE";
  summary: string;
  beforeData?: string;
  afterData?: string;
  actorName: string;
  actorRole: string;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: {
      type: String,
      enum: ["CREATE", "UPDATE", "DELETE"],
      required: true,
    },
    summary: { type: String, required: true },
    beforeData: { type: String, default: "" },
    afterData: { type: String, default: "" },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
  },
  { timestamps: true }
);

export default mongoose.models.AuditLog || mongoose.model<IAuditLog>("AuditLog", AuditLogSchema);
