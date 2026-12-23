import mongoose, { Schema, Document, Model } from "mongoose";

export type VectorSourceType = "transaction" | "audit_log" | "summary";

export interface IVectorChunk extends Document {
  workspaceId: mongoose.Types.ObjectId;
  sourceType: VectorSourceType;
  sourceId: string;
  content: string;
  contentHash: string;
  embedding: number[];
  metadata: {
    type?: string;
    category?: string;
    subCategory?: string;
    amount?: number;
    date?: string;
    actorName?: string;
    action?: string;
  };
  updatedAt: Date;
  createdAt: Date;
}

const VectorChunkSchema = new Schema<IVectorChunk>(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    sourceType: {
      type: String,
      enum: ["transaction", "audit_log", "summary"],
      required: true,
    },
    sourceId: {
      type: String,
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    contentHash: {
      type: String,
      required: true,
    },
    embedding: {
      type: [Number],
      required: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

VectorChunkSchema.index({ workspaceId: 1, sourceType: 1, sourceId: 1 }, { unique: true });

export const VectorChunkModel: Model<IVectorChunk> =
  mongoose.models.VectorChunk || mongoose.model<IVectorChunk>("VectorChunk", VectorChunkSchema);
