import mongoose, { Schema, Document } from "mongoose";

export type UserRole = "admin" | "manager" | "employee" | "guest";

export interface IUser extends Document {
  clerkId?: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  workspaceId?: mongoose.Types.ObjectId;
  isVerified: boolean;
  verificationToken?: string;
  verificationTokenExpiry?: Date;
  resetOtp?: string;
  resetOtpExpiry?: Date;
  registrationVisitorId?: string;
  lastLoginVisitorId?: string;
  knownVisitorIds?: string[];
}

const UserSchema = new Schema<IUser>(
  {
    clerkId: { type: String, index: true, sparse: true },
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    password: { type: String, required: false, default: "" },
    role: {
      type: String,
      enum: ["admin", "manager", "employee", "guest"],
      default: "admin",
    },
    workspaceId: { type: Schema.Types.ObjectId, ref: "User" },
    isVerified: { type: Boolean, default: false },
    verificationToken: { type: String },
    verificationTokenExpiry: { type: Date },
    resetOtp: { type: String },
    resetOtpExpiry: { type: Date },
    registrationVisitorId: { type: String, default: "" },
    lastLoginVisitorId: { type: String, default: "" },
    knownVisitorIds: { type: [String], default: [] },
  },
  { timestamps: true }
);

export default mongoose.models.User || mongoose.model<IUser>("User", UserSchema);
