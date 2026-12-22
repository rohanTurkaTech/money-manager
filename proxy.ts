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

  if (!token && !isPublicPath(pathname)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (
    token &&
    (pathname === "/login" ||
      pathname === "/register" ||
      pathname.startsWith("/verify-email"))
  ) {
    const res = NextResponse.next();
    res.cookies.set("token", "", {
      httpOnly: true,
      path: "/",
      maxAge: 0,
    });
    return res;
  }

  return NextResponse.next();
}

const clerkHandler = clerkMiddleware(async (auth, request) => {
  if (request.nextUrl.pathname.startsWith("/api/auth")) return NextResponse.next();
  const token = request.cookies.get("token")?.value;
  const { pathname, searchParams } = request.nextUrl;
  const { userId } = await auth();

  // Allow Clerk handshake / OAuth callback query params to complete without premature redirect
  const isClerkHandshake =
    searchParams.has("__clerk_db_jwt") ||
    searchParams.has("__clerk_handshake") ||
    searchParams.has("__clerk_status");

  if (!userId && !token && !isPublicPath(pathname) && !isClerkHandshake) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (
    token &&
    (pathname === "/login" ||
      pathname === "/register" ||
      pathname.startsWith("/verify-email"))
  ) {
    const res = NextResponse.next();
    res.cookies.set("token", "", {
      httpOnly: true,
      path: "/",
      maxAge: 0,
    });
    return res;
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
