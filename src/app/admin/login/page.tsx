"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Coffee, Lock, ShieldCheck, User } from "lucide-react";

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("dipkop2026");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Login failed.");
        return;
      }
      router.push("/admin");
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5] flex flex-col">
      <header className="border-b border-[#E6E4DC] bg-white px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#1B3A2D] text-white flex items-center justify-center">
            <Coffee className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-extrabold text-[#17231C] leading-none">
              DIPKOP. Staff Console
            </div>
            <div className="text-xs text-[#54625A]">
              Unified Table & AI Operations
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4 text-xs font-bold text-[#1B3A2D]">
          <Link href="/" className="hover:underline">
            Table Map
          </Link>
          <Link href="/ai" className="hover:underline">
            AI Portal
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-white border border-[#E6E4DC] shadow-xl p-7">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EBF3EE] text-[#1B3A2D] text-xs font-bold mb-4">
            <ShieldCheck className="w-3.5 h-3.5" />
            Barista & Admin Access
          </div>
          <h1 className="text-2xl font-extrabold text-[#17231C]">
            Sign in to Staff Console
          </h1>
          <p className="text-xs text-[#54625A] mt-1">
            Manage live table availability, multi-day timeline, floor plan, and
            2-hour AI vouchers in one place.
          </p>

          {error && (
            <div className="mt-4 rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#54625A] mb-1.5">
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#1B3A2D]"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#54625A] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#1B3A2D]"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white font-bold text-sm transition disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-[#F0EEE6] text-[11px] text-[#54625A] space-y-1">
            <div>
              Demo Admin: <code className="font-mono font-bold">admin</code> /{" "}
              <code className="font-mono font-bold">dipkop2026</code>
            </div>
            <div>
              Demo Barista: <code className="font-mono font-bold">barista</code>{" "}
              / <code className="font-mono font-bold">dipkop2026</code>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
