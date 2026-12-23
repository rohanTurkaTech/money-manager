import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { clerkMiddleware } from "@clerk/nextjs/server";

const PUBLIC_PREFIXES = [
  "/login",
  "/register",
  "/sign-in",
  "/sign-up",
  "/sso-callback",
  "/verify-email",
  "/verify-otp",
  "/forgot-password",
  "/reset-password",
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

const hasClerkKeys = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
);

function legacyProxy(request: NextRequest) {
  const token = request.cookies.get("token")?.value;
  const { pathname } = request.nextUrl;
  const isRscOrApi = pathname.startsWith("/api") || request.headers.has("rsc") || request.nextUrl.searchParams.has("_rsc");

  if (!token && !isPublicPath(pathname) && !isRscOrApi) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

const clerkHandler = clerkMiddleware(async (auth, request) => {
  const { pathname, searchParams } = request.nextUrl;
  if (pathname.startsWith("/api/auth")) return NextResponse.next();
  // OAuth callback and Clerk's sign-in/up continuation pages must stay reachable
  // while Clerk is still completing the browser session.
  if (isPublicPath(pathname)) return NextResponse.next();

  const token = request.cookies.get("token")?.value;
  const { userId } = await auth();

  const isRscOrApi = pathname.startsWith("/api") || request.headers.has("rsc") || searchParams.has("_rsc");
  const isClerkHandshake =
    searchParams.has("__clerk_db_jwt") ||
    searchParams.has("__clerk_handshake") ||
    searchParams.has("__clerk_status");

  if (!userId && !token && !isPublicPath(pathname) && !isClerkHandshake && !isRscOrApi) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
});

export function proxy(request: NextRequest, event: any) {
  if (!hasClerkKeys) {
    return legacyProxy(request);
  }
  return clerkHandler(request, event);
}

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/(api|trpc)(.*)"],
};
