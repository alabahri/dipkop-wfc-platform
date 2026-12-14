"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Armchair,
  Bot,
  CalendarClock,
  Coffee,
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Settings,
  ShieldAlert,
} from "lucide-react";

interface StaffUser {
  id: string;
  username: string;
  displayName: string;
  role: "admin" | "barista";
}

const NAV_ITEMS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, adminOnly: false },
  { href: "/admin/tables", label: "Live Table Control", icon: Armchair, adminOnly: false },
  { href: "/admin/timeline", label: "Timeline View", icon: CalendarClock, adminOnly: false },
  { href: "/admin/floor-plan", label: "Floor Plan Editor", icon: LayoutGrid, adminOnly: true },
  { href: "/admin/vouchers", label: "AI Access Codes", icon: KeyRound, adminOnly: false },
  { href: "/admin/ai-settings", label: "AI Spend & Limits", icon: ShieldAlert, adminOnly: true },
  { href: "/admin/settings", label: "Café Settings", icon: Settings, adminOnly: true },
];

export function AdminShell({
  title,
  subtitle,
  headerRight,
  fitViewport = false,
  children,
}: {
  title: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  fitViewport?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<StaffUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          router.replace("/admin/login");
          return;
        }
        const json = await res.json();
        if (active) setUser(json.user);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/admin/login");
  };

  if (checking || !user) {
    return (
      <div className="min-h-screen bg-[#FAF9F5] flex items-center justify-center text-sm font-semibold text-[#1B3A2D]">
        Verifying staff session...
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#FAF9F5] text-[#17231C] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-60 shrink-0 lg:h-screen bg-[#1B3A2D] text-white flex flex-col border-r border-black/10">
        <div className="px-4 py-3 lg:px-4 lg:py-4 border-b border-white/10 shrink-0 flex items-center justify-between gap-2 lg:block">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Coffee className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-sm lg:text-base leading-none truncate">
                DIPKOP. Ops
              </div>
              <div className="text-[11px] text-white/70 mt-0.5 truncate">
                {user.displayName} ({user.role})
              </div>
            </div>
          </div>
          <div className="flex lg:hidden items-center gap-1.5 shrink-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold"
              title="Customer Table Map"
            >
              <Armchair className="w-3.5 h-3.5" />
              Map
            </Link>
            <Link
              href="/ai"
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold"
              title="Customer AI Portal"
            >
              <Bot className="w-3.5 h-3.5" />
              AI
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        <nav className="px-3 py-2 lg:p-3 flex flex-wrap lg:flex-nowrap lg:flex-col gap-1.5 lg:gap-1 lg:flex-1 lg:overflow-y-auto">
          {NAV_ITEMS.filter((item) => !item.adminOnly || user.role === "admin").map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`shrink-0 whitespace-nowrap flex items-center gap-2 px-3 min-h-[36px] py-2 rounded-xl text-xs font-semibold transition ${
                  active
                    ? "bg-white text-[#1B3A2D] shadow-sm"
                    : "text-white/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden lg:flex flex-col gap-1.5 p-3.5 border-t border-white/10 shrink-0 text-xs bg-[#163025]">
          <Link
            href="/"
            target="_blank"
            className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 transition"
          >
            <span>Customer Table Map</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <Link
            href="/ai"
            target="_blank"
            className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 transition"
          >
            <span className="flex items-center gap-1.5">
              <Bot className="w-3.5 h-3.5" /> Customer AI Portal
            </span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-white/20 hover:bg-white/10 transition text-white/85"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 lg:h-screen flex flex-col overflow-x-hidden">
        <header className="shrink-0 bg-white/90 backdrop-blur-sm border-b border-[#E6E3DA] px-4 py-2.5 sm:px-5 lg:px-6 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold text-[#17231C] leading-tight truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs text-[#54625A] mt-0.5 truncate">
                {subtitle}
              </p>
            )}
          </div>
          {headerRight && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {headerRight}
            </div>
          )}
        </header>

        <div
          className={
            fitViewport
              ? "flex-1 min-h-0 w-full px-4 py-3 sm:px-5 lg:px-6 lg:py-3.5 flex flex-col lg:overflow-hidden"
              : "flex-1 min-h-0 w-full px-4 py-4 sm:px-5 lg:px-6 lg:py-5 lg:overflow-y-auto"
          }
        >
          {children}
        </div>
      </main>
    </div>
  );
}
