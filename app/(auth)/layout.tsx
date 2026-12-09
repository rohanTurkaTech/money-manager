"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-slate-50 via-emerald-50/40 to-slate-100 p-4">
      <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-2xl p-8 shadow-lg shadow-slate-200/50">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-emerald-600 text-white font-bold text-xl mb-3 shadow-sm">
            ₹
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Money Manager
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Personal finance & expense tracker
          </p>
        </div>

        {/* Quick Login / Register Switcher */}
        {(pathname === "/login" || pathname === "/register") && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-6">
            <Link
              href="/login"
              className={`py-2 text-sm font-semibold text-center rounded-lg transition ${
                pathname === "/login"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Login
            </Link>
            <Link
              href="/register"
              className={`py-2 text-sm font-semibold text-center rounded-lg transition ${
                pathname === "/register"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Register
            </Link>
          </div>
        )}

        {children}
      </div>
    </div>
  );
}
