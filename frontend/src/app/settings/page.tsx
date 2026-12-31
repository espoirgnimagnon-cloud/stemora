"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, Save, ShieldAlert, Trash2, UserPlus } from "lucide-react";
import {
  apiFetch,
  clearAuthSession,
  getStoredGuestToken,
  getStoredJwt,
  setAuthSession,
  UserProfile,
} from "@/lib/api";

export default function SettingsPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"loading" | "user" | "guest">("loading");
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [name, setName] = useState("");
  const [fmt, setFmt] = useState<"wav" | "flac" | "mp3">("wav");
  const [sr, setSr] = useState<string>("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!getStoredJwt()) {
      setMode("guest");
      return;
    }
    apiFetch<UserProfile>("/api/auth/me")
      .then((p) => {
        setProfile(p);
        setName(p.name);
        setFmt(p.default_export_format);
        setSr(p.default_sample_rate ? String(p.default_sample_rate) : "");
        setMode("user");
      })
      .catch(() => {
        clearAuthSession();
        setMode("guest");
      });
  }, []);

  const save = async () => {
    setBusy("save");
    setMsg(null);
    try {
      const updated = await apiFetch<UserProfile>("/api/auth/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, default_export_format: fmt, default_sample_rate: sr ? parseInt(sr, 10) : null }),
      });
      const jwt = getStoredJwt();
      if (jwt) setAuthSession(jwt, { ...(profile as UserProfile), ...updated });
      setMsg({ ok: true, text: "Préférences enregistrées." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Échec de l'enregistrement." });
    } finally {
      setBusy(null);
    }
  };

  const purge = async () => {
    if (!window.confirm("Supprimer immédiatement tous vos projets et fichiers audio ? Cette action est irréversible.")) return;
    setBusy("purge");
    try {
      const r = await apiFetch<{ deleted_projects: number }>("/api/auth/purge-storage", { method: "POST" });
      setMsg({ ok: true, text: `${r.deleted_projects} projet(s) et leurs fichiers ont été supprimés.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Échec de la purge." });
    } finally {
      setBusy(null);
    }
  };

  const deleteAccount = async () => {
    if (!window.confirm("Supprimer définitivement votre compte, vos projets et vos fichiers ?")) return;
    setBusy("delete");
    try {
      await apiFetch("/api/auth/account", { method: "DELETE" });
      clearAuthSession();
      router.push("/");
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Échec de la suppression." });
      setBusy(null);
    }
  };

  const fieldCls = "mt-1 w-full rounded-lg border border-white/10 bg-[#111522] px-3 py-2 text-sm";

  if (mode === "loading") {
    return (
      <div className="flex justify-center py-24 text-[#94A3B8]">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (mode === "guest") {
    const tok = getStoredGuestToken();
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <h1 className="text-3xl font-bold">Paramètres</h1>
        <div className="mt-6 rounded-2xl border border-white/10 bg-[#171D2B] p-6">
          <h2 className="font-semibold">Session invité</h2>
          <p className="mt-2 text-sm text-[#94A3B8]">
            Vous utilisez STEMORA sans compte. Vos projets sont liés à un jeton signé stocké dans ce navigateur
            {tok ? ` (identifiant ${tok.slice(0, 12)}…)` : ""} et supprimés automatiquement après la durée de conservation invité.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/register" className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-sm font-semibold">
              <UserPlus className="h-4 w-4" /> Créer un compte (projets transférés)
            </Link>
            <button
              onClick={() => {
                window.localStorage.removeItem("stemora_guest_token_v1");
                setMsg({ ok: true, text: "Session invité réinitialisée sur ce navigateur." });
              }}
              className="rounded-lg border border-white/10 px-4 py-2 text-sm text-[#94A3B8] hover:text-white"
            >
              Réinitialiser la session invité
            </button>
          </div>
          {msg && <p className="mt-4 text-sm text-[#22C55E]">{msg.text}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-3xl font-bold">Paramètres du compte</h1>
      <p className="mt-1 text-sm text-[#94A3B8]">
        {profile?.email} • palier <span className="font-semibold text-[#A78BFA]">{profile?.tier.toUpperCase()}</span>
      </p>

      <section className="mt-6 rounded-2xl border border-white/10 bg-[#171D2B] p-6">
        <h2 className="font-semibold">Profil &amp; préférences d&apos;export</h2>
        <div className="mt-4 space-y-4">
          <label className="block text-xs text-[#94A3B8]">
            Nom affiché
            <input value={name} onChange={(e) => setName(e.target.value)} className={fieldCls} maxLength={80} />
          </label>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-xs text-[#94A3B8]">
              Format d&apos;export par défaut
              <select value={fmt} onChange={(e) => setFmt(e.target.value as "wav" | "flac" | "mp3")} className={fieldCls}>
                <option value="wav">WAV</option>
                <option value="flac">FLAC</option>
                <option value="mp3">MP3</option>
              </select>
            </label>
            <label className="block text-xs text-[#94A3B8]">
              Sample rate par défaut
              <select value={sr} onChange={(e) => setSr(e.target.value)} className={fieldCls}>
                <option value="">Identique à l&apos;original</option>
                <option value="44100">44 100 Hz</option>
                <option value="48000">48 000 Hz</option>
              </select>
            </label>
          </div>
        </div>
        <button
          onClick={() => void save()}
          disabled={busy !== null || name.trim().length < 2}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-sm font-semibold disabled:opacity-50"
        >
          {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer
        </button>
      </section>

      {msg && (
        <p className={`mt-4 flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-[#22C55E]/10 text-[#22C55E]" : "bg-[#EF4444]/10 text-[#EF4444]"}`}>
          {msg.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />} {msg.text}
        </p>
      )}

      <section className="mt-6 rounded-2xl border border-[#EF4444]/25 bg-[#EF4444]/5 p-6">
        <h2 className="flex items-center gap-2 font-semibold text-[#EF4444]">
          <ShieldAlert className="h-4 w-4" /> Données &amp; confidentialité
        </h2>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <button
            onClick={() => void purge()}
            disabled={busy !== null}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#111522] px-4 py-2 text-sm"
          >
            {busy === "purge" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            Purger immédiatement tous mes fichiers audio
          </button>
          <button
            onClick={() => void deleteAccount()}
            disabled={busy !== null}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#EF4444] px-4 py-2 text-sm font-semibold"
          >
            {busy === "delete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            Supprimer définitivement mon compte
          </button>
        </div>
      </section>
    </div>
  );
}
