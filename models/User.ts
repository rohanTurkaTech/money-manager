import mongoose, { Schema, Document } from "mongoose";

export type UserRole = "admin" | "manager" | "employee" | "guest";

export interface IUserWorkspaceMembership {
  workspaceId: mongoose.Types.ObjectId;
  role: UserRole;
  joinedAt: Date;
}

export interface IUserPasskey {
  credentialID: string;
  publicKey: string;
  counter: number;
  deviceName: string;
  transports?: string[];
  createdAt: Date;
}

export interface IUser extends Document {
  clerkId?: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  workspaceId?: mongoose.Types.ObjectId;
  activeWorkspaceId?: mongoose.Types.ObjectId;
  workspaces: IUserWorkspaceMembership[];
  isSuperAdmin: boolean;
  isVerified: boolean;
  verificationToken?: string;
  verificationTokenExpiry?: Date;
  resetOtp?: string;
  resetOtpExpiry?: Date;
  registrationVisitorId?: string;
  lastLoginVisitorId?: string;
  knownVisitorIds?: string[];
  passkeys?: IUserPasskey[];
}

const UserWorkspaceMembershipSchema = new Schema<IUserWorkspaceMembership>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace", required: true },
    role: {
      type: String,
      enum: ["admin", "manager", "employee", "guest"],
      default: "admin",
    },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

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
    workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace" },
    activeWorkspaceId: { type: Schema.Types.ObjectId, ref: "Workspace" },
    workspaces: { type: [UserWorkspaceMembershipSchema], default: [] },
    isSuperAdmin: { type: Boolean, default: false },
    isVerified: { type: Boolean, default: false },
    verificationToken: { type: String },
    verificationTokenExpiry: { type: Date },
    resetOtp: { type: String },
    resetOtpExpiry: { type: Date },
    registrationVisitorId: { type: String, default: "" },
    lastLoginVisitorId: { type: String, default: "" },
    knownVisitorIds: { type: [String], default: [] },
    passkeys: {
      type: [
        {
          credentialID: { type: String, required: true },
          publicKey: { type: String, required: true },
          counter: { type: Number, default: 0 },
          deviceName: { type: String, default: "MacBook Touch ID" },
          transports: { type: [String], default: [] },
          createdAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

if (mongoose.models.User && !mongoose.models.User.schema.path("passkeys")) {
  delete mongoose.models.User;
}
export default mongoose.models.User || mongoose.model<IUser>("User", UserSchema);
