"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import MoneyManagerLogo from "@/components/MoneyManagerLogo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F3F4F1] p-4">
      <div className="w-full max-w-md bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-8 shadow-sm">
        <div className="text-center mb-6">
          <div className="inline-flex justify-center mb-3">
            <MoneyManagerLogo size={52} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-800">
            Money Manager
          </h1>
          <p className="text-sm text-stone-500 mt-1">
            Personal finance & expense tracker
          </p>
        </div>

        {(pathname === "/login" || pathname === "/register") && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-stone-200/70 rounded-xl mb-6">
            <Link
              href="/login"
              className={`py-2 text-sm font-semibold text-center rounded-lg transition ${
                pathname === "/login"
                  ? "bg-[#FAF9F6] text-stone-800 shadow-sm"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              Login
            </Link>
            <Link
              href="/register"
              className={`py-2 text-sm font-semibold text-center rounded-lg transition ${
                pathname === "/register"
                  ? "bg-[#FAF9F6] text-stone-800 shadow-sm"
                  : "text-stone-500 hover:text-stone-800"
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
