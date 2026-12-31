"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  AudioWaveform,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Sparkles,
} from "lucide-react";
import { apiFetch, setAuthSession, UserProfile } from "@/lib/api";

interface AuthResponse {
  access_token: string;
  token_type: string;
  migrated_projects: number;
  user: UserProfile;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [migratedCount, setMigratedCount] = useState<number | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("Veuillez renseigner votre adresse e-mail et votre mot de passe.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch<AuthResponse>("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      setAuthSession(data.access_token, data.user);

      if (data.migrated_projects > 0) {
        setMigratedCount(data.migrated_projects);
        setTimeout(() => {
          router.push("/dashboard");
        }, 2000);
      } else {
        router.push("/dashboard");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de la connexion.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] items-center justify-center bg-[#090B12] px-4 py-14 text-[#F8FAFC] sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(139,92,246,0.18),transparent_80%)]"
      />

      <div className="relative z-10 w-full max-w-md">
        <div className="rounded-2xl border border-white/10 bg-[#171D2B]/95 p-6 shadow-2xl shadow-black/50 backdrop-blur-xl sm:p-8">
          {/* Header */}
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8B5CF6] to-[#22D3EE] p-[1px] shadow-lg shadow-[#8B5CF6]/20">
              <div className="flex h-full w-full items-center justify-center rounded-[15px] bg-[#111522]">
                <AudioWaveform className="h-6 w-6 text-[#22D3EE]" />
              </div>
            </div>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-[#F8FAFC]">
              Connexion à STEMORA
            </h1>
            <p className="mt-1.5 text-sm text-[#94A3B8]">
              Retrouvez vos projets multipistes, vos préférences d&apos;export et vos quotas.
            </p>
          </div>

          {/* Guest Mode Quick Bypass */}
          <div className="mt-6">
            <Link
              href="/studio"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-4 py-2.5 text-xs font-semibold text-[#22D3EE] transition hover:bg-[#22D3EE]/20 sm:text-sm"
            >
              <Sparkles className="h-4 w-4" />
              <span>Utiliser directement en mode invité</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="my-6 flex items-center gap-3 text-xs text-[#94A3B8]">
            <span className="h-px flex-1 bg-white/10" />
            <span>ou avec votre compte</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>

          {/* Migration Notice */}
          {migratedCount !== null && migratedCount > 0 && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#22C55E]/35 bg-[#22C55E]/15 p-3.5 text-xs text-[#F8FAFC]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
              <div>
                <p className="font-semibold text-[#22C55E]">
                  Connexion réussie • {migratedCount} projet{migratedCount > 1 ? "s" : ""} invité
                  {migratedCount > 1 ? "s" : ""} rattaché{migratedCount > 1 ? "s" : ""} !
                </p>
                <p className="mt-0.5 text-[#94A3B8]">
                  Vos séparations en cours ont été automatiquement transférées sur votre compte avec
                  une durée de conservation étendue. Redirection...
                </p>
              </div>
            </div>
          )}

          {/* Error Notice */}
          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/15 p-3.5 text-xs text-[#F8FAFC]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold uppercase tracking-wider text-[#94A3B8]"
              >
                Adresse e-mail
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vous@studio.fr"
                  className="w-full rounded-xl border border-white/10 bg-[#111522] py-2.5 pl-10 pr-4 text-sm text-[#F8FAFC] placeholder-[#94A3B8]/50 focus:border-[#8B5CF6] focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold uppercase tracking-wider text-[#94A3B8]"
              >
                Mot de passe
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-white/10 bg-[#111522] py-2.5 pl-10 pr-10 text-sm text-[#F8FAFC] placeholder-[#94A3B8]/50 focus:border-[#8B5CF6] focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={
                    showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#F8FAFC]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || migratedCount !== null}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] px-4 py-3 text-sm font-semibold text-[#F8FAFC] shadow-lg shadow-[#8B5CF6]/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Connexion en cours...</span>
                </>
              ) : (
                <>
                  <span>Se connecter</span>
                  <ArrowRight className="h-4 w-4 text-[#22D3EE]" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-[#94A3B8]">
            Pas encore de compte ?{" "}
            <Link
              href="/register"
              className="font-semibold text-[#A78BFA] transition hover:text-[#22D3EE]"
            >
              Créer un compte gratuitement
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
