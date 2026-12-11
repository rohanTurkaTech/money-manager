import mongoose, { Schema, Document } from "mongoose";

export type UserRole = "admin" | "manager" | "employee" | "guest";

export interface IUser extends Document {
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
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    password: { type: String, required: true },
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
  },
  { timestamps: true }
);

export default mongoose.models.User || mongoose.model<IUser>("User", UserSchema);
