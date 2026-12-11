import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import User, { UserRole } from "@/models/User";
import { getAuthSession } from "@/lib/auth";
import { isValidEmail, isValidName, isStrongPassword } from "@/lib/validators";

export async function GET() {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Block Employee and Guest from viewing workspace members
  if (session.role !== "admin" && session.role !== "manager") {
    return NextResponse.json(
      { error: "Forbidden: You do not have permission to view team members." },
      { status: 403 }
    );
  }

  await connectDB();
  const members = await User.find({
    $or: [{ workspaceId: session.workspaceId }, { _id: session.workspaceId }],
  })
    .select("name email role isVerified createdAt")
    .sort({ createdAt: 1 });

  return NextResponse.json({ members, currentRole: session.role }, { status: 200 });
}



export async function POST(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Only Admin and Manager can add members
  if (session.role !== "admin" && session.role !== "manager") {
    return NextResponse.json(
      { error: "Forbidden: Only Admin and Manager can add team members." },
      { status: 403 }
    );
  }

  const { name, email, password, role } = await req.json();

  if (!name || !isValidName(name)) {
    return NextResponse.json({ error: "Valid name required (min 3 letters)." }, { status: 400 });
  }
  if (!email || !isValidEmail(email)) {
    return NextResponse.json({ error: "Valid email required." }, { status: 400 });
  }
  if (!password || !isStrongPassword(password)) {
    return NextResponse.json(
      { error: "Password must be 6+ chars with letter, number & special character." },
      { status: 400 }
    );
  }

  const allowedRoles: UserRole[] =
    session.role === "admin" ? ["admin", "manager", "employee", "guest"] : ["employee", "guest"];

  if (!allowedRoles.includes(role)) {
    return NextResponse.json(
      { error: `As ${session.role}, you can only assign: ${allowedRoles.join(", ")}.` },
      { status: 403 }
    );
  }

  await connectDB();
  const cleanEmail = email.toLowerCase().trim();
  const exists = await User.findOne({ email: cleanEmail });
  if (exists) {
    return NextResponse.json({ error: "A user with this email already exists." }, { status: 409 });
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const member = await User.create({
    name: name.trim(),
    email: cleanEmail,
    password: hashedPassword,
    role,
    workspaceId: session.workspaceId,
    isVerified: true, // Workspace members added by Admin/Manager are pre-verified
  });

  return NextResponse.json(
    {
      message: "Member added successfully",
      member: { _id: member._id, name: member.name, email: member.email, role: member.role },
    },
    { status: 201 }
  );
}
