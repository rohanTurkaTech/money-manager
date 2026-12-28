import { NextResponse } from "next/server";

export async function POST() {
  const response = NextResponse.json({ message: "Logged out successfully" });
  response.cookies.set("token", "", {
    httpOnly: true,
    path: "/",
    maxAge: 0,
  });
  response.cookies.set("active_workspace_id", "", {
    httpOnly: false,
    path: "/",
    maxAge: 0,
  });
  return response;
}
