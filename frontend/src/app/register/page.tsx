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
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { apiFetch, setAuthSession, UserProfile } from "@/lib/api";

interface AuthResponse {
  access_token: string;
  token_type: string;
  migrated_projects: number;
  user: UserProfile;
}

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [migratedCount, setMigratedCount] = useState<number | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError("Votre nom ou pseudonyme doit contenir au moins 2 caractères.");
      return;
    }
    if (password.length < 8) {
      setError("Le mot de passe doit comporter au moins 8 caractères.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch<AuthResponse>("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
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
      setError(err instanceof Error ? err.message : "Impossible de créer le compte.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] items-center justify-center bg-[#090B12] px-4 py-14 text-[#F8FAFC] sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(34,211,238,0.14),rgba(139,92,246,0.12)_50%,transparent_80%)]"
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
              Créer un compte STEMORA
            </h1>
            <p className="mt-1.5 text-sm text-[#94A3B8]">
              Conservez vos projets jusqu&apos;à 72h, personnalisez vos formats d&apos;export et
              migrez automatiquement vos sessions invitées.
            </p>
          </div>

          {/* Guest Mode Direct Link */}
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
            <span>ou inscription gratuite</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>

          {/* Migration Banner */}
          {migratedCount !== null && migratedCount > 0 && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#22C55E]/35 bg-[#22C55E]/15 p-3.5 text-xs text-[#F8FAFC]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
              <div>
                <p className="font-semibold text-[#22C55E]">
                  Compte créé • {migratedCount} projet{migratedCount > 1 ? "s" : ""} invité
                  {migratedCount > 1 ? "s" : ""} sauvegardé{migratedCount > 1 ? "s" : ""} !
                </p>
                <p className="mt-0.5 text-[#94A3B8]">
                  Vos travaux récents ont été liés à votre nouveau profil et leur durée de
                  conservation a été prolongée. Redirection vers vos projets...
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
                htmlFor="register-name"
                className="block text-xs font-semibold uppercase tracking-wider text-[#94A3B8]"
              >
                Nom ou nom d&apos;artiste
              </label>
              <div className="relative mt-1.5">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  id="register-name"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Camille Studio"
                  className="w-full rounded-xl border border-white/10 bg-[#111522] py-2.5 pl-10 pr-4 text-sm text-[#F8FAFC] placeholder-[#94A3B8]/50 focus:border-[#8B5CF6] focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="register-email"
                className="block text-xs font-semibold uppercase tracking-wider text-[#94A3B8]"
              >
                Adresse e-mail
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  id="register-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="camille@studio.fr"
                  className="w-full rounded-xl border border-white/10 bg-[#111522] py-2.5 pl-10 pr-4 text-sm text-[#F8FAFC] placeholder-[#94A3B8]/50 focus:border-[#8B5CF6] focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="register-password"
                className="block text-xs font-semibold uppercase tracking-wider text-[#94A3B8]"
              >
                Mot de passe (8 caractères min.)
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  id="register-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Au moins 8 caractères"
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

            <div className="flex items-start gap-2 rounded-xl border border-white/[0.06] bg-[#111522] p-3 text-[11px] leading-relaxed text-[#94A3B8]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
              <span>
                En créant un compte, vous acceptez nos{" "}
                <Link href="/terms" className="text-[#A78BFA] underline hover:text-[#22D3EE]">
                  Conditions d&apos;utilisation
                </Link>{" "}
                et notre{" "}
                <Link href="/privacy" className="text-[#A78BFA] underline hover:text-[#22D3EE]">
                  Politique de confidentialité
                </Link>
                .
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting || migratedCount !== null}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] px-4 py-3 text-sm font-semibold text-[#F8FAFC] shadow-lg shadow-[#8B5CF6]/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Création du compte...</span>
                </>
              ) : (
                <>
                  <span>Créer mon compte</span>
                  <ArrowRight className="h-4 w-4 text-[#22D3EE]" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-[#94A3B8]">
            Vous avez déjà un compte ?{" "}
            <Link
              href="/login"
              className="font-semibold text-[#A78BFA] transition hover:text-[#22D3EE]"
            >
              Se connecter
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
