import { cookies } from "next/headers";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/mongodb";
import User, { UserRole } from "@/models/User";

export interface AuthSession {
  userId: string;
  role: UserRole;
  workspaceId: string;
  name: string;
  email: string;
}

export async function getAuthSession(): Promise<AuthSession | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("token")?.value;
    if (!token) return null;

    const decoded = jwt.verify(token, process.env.JWT_SECRET!) as { userId: string };
    await connectDB();

    const user = await User.findById(decoded.userId).select("name email role workspaceId");
    if (!user) return null;

    const role: UserRole = user.role || "admin";
    const workspaceId = (user.workspaceId || user._id).toString();

    return {
      userId: user._id.toString(),
      role,
      workspaceId,
      name: user.name,
      email: user.email,
    };
  } catch {
    return null;
  }
}
