import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  const token = request.cookies.get("token")?.value;
  const { pathname } = request.nextUrl;

  const isAuthPage =
    pathname.startsWith("/login") ||
    pathname.startsWith("/register") ||
    pathname.startsWith("/forgot-password") ||
    pathname.startsWith("/verify-otp") ||
    pathname.startsWith("/reset-password");

  // Agar user logged-in nahi hai aur Dashboard (/) kholne ki koshish kare -> /login par bhejo
  if (!token && (pathname === "/" || pathname.startsWith("/members"))) {
  return NextResponse.redirect(new URL("/login", request.url));
}


  // Agar user pehle se logged-in hai aur /login ya /register khole -> Dashboard (/) par bhejo
  if (token && isAuthPage) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/register", "/forgot-password", "/verify-otp", "/reset-password"],
};
