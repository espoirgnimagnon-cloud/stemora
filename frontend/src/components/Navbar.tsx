"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AudioWaveform,
  Disc3,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sliders,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { clearAuthSession, getStoredUser, UserProfile } from "@/lib/api";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const sync = () => setUser(getStoredUser());
    sync();
    window.addEventListener("stemora-auth-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("stemora-auth-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const handleLogout = () => {
    clearAuthSession();
    setMobileOpen(false);
    router.push("/");
  };

  const navLinks = [
    { href: "/", label: "Accueil" },
    { href: "/#fonctionnalites", label: "Fonctionnalités" },
    { href: "/#comment-ca-marche", label: "Comment ça marche" },
    { href: "/tools", label: "Outils Audio" },
    { href: "/pricing", label: "Tarifs" },
    { href: "/docs", label: "Docs" },
  ];

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.07] bg-[#090B12]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand Logo */}
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#22D3EE] p-[1px] shadow-lg shadow-[#8B5CF6]/20">
            <div className="flex h-full w-full items-center justify-center rounded-[11px] bg-[#111522]">
              <AudioWaveform className="h-5 w-5 text-[#22D3EE] transition-transform duration-200 group-hover:scale-110" />
            </div>
          </div>
          <div className="flex flex-col">
            <span className="text-lg font-bold tracking-wider text-[#F8FAFC]">
              STEM<span className="text-[#8B5CF6]">ORA</span>
            </span>
            <span className=" -mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-[#94A3B8]">
              AI Audio Studio
            </span>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-6 lg:flex">
          {navLinks.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`text-sm font-medium transition-colors ${
                  active ? "text-[#22D3EE]" : "text-[#94A3B8] hover:text-[#F8FAFC]"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Actions */}
        <div className="hidden items-center gap-3 lg:flex">
          <Link
            href="/dashboard"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
              pathname === "/dashboard"
                ? "bg-[#171D2B] text-[#F8FAFC]"
                : "text-[#94A3B8] hover:bg-[#111522] hover:text-[#F8FAFC]"
            }`}
          >
            <LayoutDashboard className="h-4 w-4 text-[#A78BFA]" />
            Projets
          </Link>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/settings"
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#111522] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] hover:border-[#8B5CF6]/40"
              >
                <User className="h-3.5 w-3.5 text-[#22D3EE]" />
                <span className="max-w-[110px] truncate">{user.name}</span>
                <span className="rounded bg-[#8B5CF6]/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#A78BFA]">
                  {user.tier}
                </span>
              </Link>
              <button
                onClick={handleLogout}
                title="Se déconnecter"
                className="rounded-lg p-2 text-[#94A3B8] transition hover:bg-[#171D2B] hover:text-[#EF4444]"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-[#94A3B8] transition hover:bg-[#111522] hover:text-[#F8FAFC]"
            >
              Connexion
            </Link>
          )}

          <Link
            href="/studio"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] px-4 py-2 text-sm font-semibold text-[#F8FAFC] shadow-lg shadow-[#8B5CF6]/25 transition hover:brightness-110"
          >
            <Sparkles className="h-4 w-4 text-[#22D3EE]" />
            Séparer ma musique
          </Link>
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Menu"
          className="rounded-lg border border-white/10 bg-[#111522] p-2 text-[#F8FAFC] lg:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#111522] px-4 py-4 lg:hidden">
          <div className="flex flex-col space-y-2">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-[#F8FAFC] hover:bg-[#171D2B]"
              >
                {link.label}
              </Link>
            ))}
            <Link
              href="/dashboard"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[#F8FAFC] hover:bg-[#171D2B]"
            >
              <Disc3 className="h-4 w-4 text-[#A78BFA]" />
              Mes projets & historique
            </Link>
            {user ? (
              <>
                <Link
                  href="/settings"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[#F8FAFC] hover:bg-[#171D2B]"
                >
                  <Settings className="h-4 w-4 text-[#22D3EE]" />
                  Paramètres ({user.name})
                </Link>
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-[#EF4444] hover:bg-[#171D2B]"
                >
                  <LogOut className="h-4 w-4" />
                  Déconnexion
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-2">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg border border-white/10 bg-[#171D2B] py-2 text-center text-sm font-medium text-[#F8FAFC]"
                >
                  Connexion
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 py-2 text-center text-sm font-medium text-[#A78BFA]"
                >
                  Créer un compte
                </Link>
              </div>
            )}
            <Link
              href="/studio"
              onClick={() => setMobileOpen(false)}
              className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] py-2.5 text-sm font-semibold text-[#F8FAFC]"
            >
              <Sliders className="h-4 w-4" />
              Séparer ma musique
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
