"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  FileAudio,
  HardDrive,
  Info,
  Layers,
  Server,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  apiFetch,
  formatDuration,
  getStoredUser,
  ModelSpec,
  PlatformConfig,
  TierSpec,
  UserProfile,
} from "@/lib/api";

const FALLBACK_MODELS: Record<string, ModelSpec> = {
  htdemucs: {
    id: "htdemucs",
    name: "HTDemucs v4 (Rapide — 4 Stems + Instrumental)",
    architecture: "Meta Hybrid Transformer Demucs v4",
    mode: "fast",
    native_stems: ["vocals", "drums", "bass", "other"],
    computed_stems: ["instrumental"],
    supports_vocal_cascade: TrueBoolean(true),
    limitations_fr:
      "Modèle 4 pistes haute fidélité. Le piano, la guitare et les synthétiseurs sont regroupés dans « Autres instruments ».",
  },
  htdemucs_6s: {
    id: "htdemucs_6s",
    name: "HTDemucs v4 6-Stems (Détaillé — Piano & Guitare)",
    architecture: "Meta Hybrid Transformer Demucs v4 (6 sources)",
    mode: "detailed",
    native_stems: ["vocals", "piano", "guitar", "bass", "drums", "other"],
    computed_stems: ["instrumental"],
    supports_vocal_cascade: TrueBoolean(true),
    limitations_fr:
      "Isole Voix, Piano, Guitare, Basse, Batterie et Autres instruments. Une légère diaphonie harmonique peut subsister entre piano et guitare.",
  },
  htdemucs_ft: {
    id: "htdemucs_ft",
    name: "HTDemucs v4 Fine-Tuned (Qualité Studio Maximale)",
    architecture: "Ensemble de 4 modèles Hybrid Transformer Demucs affinés",
    mode: "fast",
    native_stems: ["vocals", "drums", "bass", "other"],
    computed_stems: ["instrumental"],
    supports_vocal_cascade: TrueBoolean(true),
    recommended_hardware: "GPU recommandé (4× plus lent sur CPU)",
    limitations_fr:
      "Ensemble de 4 réseaux neuronaux spécialisés par piste. Temps de calcul ~4× supérieur à HTDemucs standard sur processeur CPU.",
  },
};

function TrueBoolean(v: boolean): boolean {
  return v;
}

const FALLBACK_TIERS: Record<string, TierSpec> = {
  free: {
    id: "free",
    name: "FREE",
    tagline: "Découverte & pratique musicale quotidienne",
    billing_status: "Accès immédiat inclus",
    daily_jobs_limit: 5,
    max_file_size_mb: 60,
    max_duration_seconds: 480,
    retention_hours: 6,
    allowed_models: ["htdemucs", "htdemucs_6s"],
    allow_vocal_cascade: true,
    allowed_export_formats: ["wav", "mp3", "flac"],
    priority_queue: false,
    features: [
      "Jusqu'à 5 séparations par jour",
      "Fichiers jusqu'à 60 Mo (max 8 min)",
      "Modèles HTDemucs 4 stems & 6 stems",
      "Studio multipiste synchronisé & export WAV / MP3 / FLAC",
      "Conservation temporaire sécurisée (6h en mode invité)",
    ],
  },
  pro: {
    id: "pro",
    name: "PRO",
    tagline: "Producteurs, musiciens de scène, DJ & créateurs",
    billing_status: "Configurable via passerelle de facturation",
    daily_jobs_limit: 30,
    max_file_size_mb: 150,
    max_duration_seconds: 1200,
    retention_hours: 72,
    allowed_models: ["htdemucs", "htdemucs_6s", "htdemucs_ft"],
    allow_vocal_cascade: true,
    allowed_export_formats: ["wav", "flac", "mp3"],
    priority_queue: true,
    features: [
      "Jusqu'à 30 séparations par jour",
      "Fichiers jusqu'à 150 Mo (max 20 min)",
      "Séparation détaillée 6 stems + cascade Voix principale / Chœurs",
      "Historique des projets conservé 72h",
      "File de traitement prioritaire sur worker dédié lorsqu'activé",
    ],
  },
  studio: {
    id: "studio",
    name: "STUDIO",
    tagline: "Ingénieurs du son, studios, églises & équipes",
    billing_status: "Configurable selon l'infrastructure GPU allouée",
    daily_jobs_limit: 120,
    max_file_size_mb: 300,
    max_duration_seconds: 2400,
    retention_hours: 144,
    allowed_models: ["htdemucs", "htdemucs_6s", "htdemucs_ft"],
    allow_vocal_cascade: true,
    allowed_export_formats: ["wav", "flac", "mp3"],
    priority_queue: true,
    features: [
      "Jusqu'à 120 séparations par jour (selon capacité worker)",
      "Fichiers haute résolution jusqu'à 300 Mo (max 40 min)",
      "Exports WAV 24-bit / 48 kHz, FLAC sans perte & archive ZIP complète",
      "Accès complet aux 9 outils DSP & mixeur multipiste",
      "Connexion transparente aux workers GPU dédiés",
    ],
  },
};

export default function PricingPage() {
  const [config, setConfig] = useState<PlatformConfig | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isFallback, setIsFallback] = useState(false);

  useEffect(() => {
    setUser(getStoredUser());
    let active = true;
    apiFetch<PlatformConfig>("/api/config")
      .then((data) => {
        if (!active) return;
        setConfig(data);
        setIsFallback(false);
      })
      .catch(() => {
        if (!active) return;
        setIsFallback(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const tiersMap = config?.tiers || FALLBACK_TIERS;
  const modelsMap = config?.models || FALLBACK_MODELS;
  const orderedTiers: TierSpec[] = ["free", "pro", "studio"]
    .map((k) => tiersMap[k])
    .filter(Boolean);

  return (
    <div className="min-h-screen bg-[#090B12] py-14 text-[#F8FAFC] sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#8B5CF6]/35 bg-[#111522] px-3.5 py-1.5 text-xs font-medium text-[#A78BFA]">
            <Server className="h-3.5 w-3.5 text-[#22D3EE]" />
            <span>Capacités configurables • Quotas transparents</span>
          </div>

          <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-[#F8FAFC] sm:text-5xl">
            Paliers &amp; Capacités de Traitement
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[#94A3B8] sm:text-base">
            La séparation neuronale mobilise un calcul intensif réel (PyTorch &amp; ONNX Runtime).
            Chaque palier reflète fidèlement les quotas journaliers, tailles maximales et durées de
            conservation configurés sur le moteur STEMORA.
          </p>

          {/* Live engine status badge */}
          <div className="mt-6 inline-flex flex-wrap items-center justify-center gap-3 rounded-xl border border-white/10 bg-[#111522] px-4 py-2 text-xs text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-[#22D3EE]" />
              Moteur détecté :{" "}
              <strong className="font-mono uppercase text-[#F8FAFC]">
                {loading ? "Synchronisation..." : config?.device || "CPU / Local"}
              </strong>
            </span>
            <span className="text-white/20">•</span>
            <span>
              Mode worker :{" "}
              <strong className="font-mono text-[#A78BFA]">
                {config?.worker_mode || "local"}
              </strong>
            </span>
            {isFallback && (
              <>
                <span className="text-white/20">•</span>
                <span className="text-[#F59E0B]">Valeurs de référence affichées (API hors ligne)</span>
              </>
            )}
          </div>
        </div>

        {/* 3 TIER CARDS */}
        <div className="mt-14 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {orderedTiers.map((tier) => {
            const isPro = tier.id === "pro";
            const isCurrent = user?.tier === tier.id;

            return (
              <div
                key={tier.id}
                className={`relative flex flex-col rounded-2xl border p-6 shadow-xl transition sm:p-8 ${
                  isPro
                    ? "border-[#8B5CF6]/60 bg-gradient-to-b from-[#171D2B] to-[#111522] shadow-[#8B5CF6]/15"
                    : "border-white/[0.08] bg-[#171D2B]/90"
                }`}
              >
                {isPro && (
                  <div className="absolute -top-3.5 right-6 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#090B12]">
                    <Sparkles className="h-3 w-3" />
                    Production Régulière
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-[#22D3EE]">
                    Palier {tier.name}
                  </span>
                  {isCurrent && (
                    <span className="rounded-full border border-[#22C55E]/35 bg-[#22C55E]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#22C55E]">
                      Votre palier actuel
                    </span>
                  )}
                </div>

                <h2 className="mt-2 text-2xl font-extrabold text-[#F8FAFC]">{tier.name}</h2>
                <p className="mt-1.5 text-sm text-[#94A3B8]">{tier.tagline}</p>

                {/* Dynamic Billing Status Box (No arbitrary fake prices!) */}
                <div className="mt-5 rounded-xl border border-white/[0.07] bg-[#090B12]/70 px-4 py-3">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                    Statut d&apos;accès
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#F8FAFC]">{tier.billing_status}</p>
                </div>

                {/* Key Technical Specs Grid */}
                <div className="mt-5 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl border border-white/[0.06] bg-[#111522] p-3">
                    <span className="flex items-center gap-1 text-[#94A3B8]">
                      <Zap className="h-3.5 w-3.5 text-[#A78BFA]" />
                      Quota / 24h
                    </span>
                    <p className="mt-1 font-mono text-base font-bold text-[#F8FAFC]">
                      {tier.daily_jobs_limit} tâches
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.06] bg-[#111522] p-3">
                    <span className="flex items-center gap-1 text-[#94A3B8]">
                      <HardDrive className="h-3.5 w-3.5 text-[#22D3EE]" />
                      Taille max
                    </span>
                    <p className="mt-1 font-mono text-base font-bold text-[#F8FAFC]">
                      {tier.max_file_size_mb} Mo
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.06] bg-[#111522] p-3">
                    <span className="flex items-center gap-1 text-[#94A3B8]">
                      <FileAudio className="h-3.5 w-3.5 text-[#22C55E]" />
                      Durée max
                    </span>
                    <p className="mt-1 font-mono text-base font-bold text-[#F8FAFC]">
                      {formatDuration(tier.max_duration_seconds)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.06] bg-[#111522] p-3">
                    <span className="flex items-center gap-1 text-[#94A3B8]">
                      <Clock className="h-3.5 w-3.5 text-[#F59E0B]" />
                      Rétention
                    </span>
                    <p className="mt-1 font-mono text-base font-bold text-[#F8FAFC]">
                      {tier.retention_hours} heures
                    </p>
                  </div>
                </div>

                {/* Allowed Models & Formats */}
                <div className="mt-5 space-y-2 border-t border-white/[0.07] pt-4 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#94A3B8]">Modèles :</span>
                    {tier.allowed_models.map((m) => (
                      <span
                        key={m}
                        className="rounded-md border border-[#8B5CF6]/30 bg-[#8B5CF6]/15 px-2 py-0.5 font-mono text-[11px] text-[#A78BFA]"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#94A3B8]">Exports :</span>
                    {tier.allowed_export_formats.map((fmt) => (
                      <span
                        key={fmt}
                        className="rounded-md border border-white/10 bg-[#111522] px-2 py-0.5 font-mono text-[11px] uppercase text-[#F8FAFC]"
                      >
                        {fmt}
                      </span>
                    ))}
                    {tier.allow_vocal_cascade && (
                      <span className="rounded-md border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-2 py-0.5 text-[11px] text-[#22D3EE]">
                        + Cascade Chœurs
                      </span>
                    )}
                  </div>
                </div>

                {/* Features List */}
                <ul className="mt-5 flex-1 space-y-2.5 border-t border-white/[0.07] pt-4 text-sm text-[#94A3B8]">
                  {tier.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                {/* CTA */}
                <div className="mt-7 pt-2">
                  {tier.id === "free" ? (
                    <Link
                      href="/studio"
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] px-4 py-3 text-sm font-semibold text-[#F8FAFC] shadow-lg shadow-[#8B5CF6]/25 transition hover:brightness-110"
                    >
                      <span>Lancer le studio immédiatement</span>
                      <ArrowRight className="h-4 w-4 text-[#22D3EE]" />
                    </Link>
                  ) : user ? (
                    <Link
                      href="/settings"
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#111522] px-4 py-3 text-sm font-semibold text-[#F8FAFC] transition hover:border-[#22D3EE]/40 hover:bg-[#090B12]"
                    >
                      <span>Gérer mon profil &amp; mes quotas</span>
                      <ArrowRight className="h-4 w-4 text-[#22D3EE]" />
                    </Link>
                  ) : (
                    <Link
                      href="/register"
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-4 py-3 text-sm font-semibold text-[#F8FAFC] transition hover:bg-[#8B5CF6]/25"
                    >
                      <span>Créer un compte STEMORA</span>
                      <ArrowRight className="h-4 w-4 text-[#22D3EE]" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* TRANSPARENT HARDWARE & NEURAL MODELS NOTES */}
        <div className="mt-16 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-white/[0.08] bg-[#111522] p-6 sm:p-8 lg:col-span-7">
            <div className="flex items-center gap-2.5 text-[#22D3EE]">
              <Layers className="h-5 w-5" />
              <h2 className="text-lg font-bold text-[#F8FAFC]">
                Comparatif des modèles neuronaux disponibles
              </h2>
            </div>
            <p className="mt-2 text-sm text-[#94A3B8]">
              Tous les modèles s&apos;exécutent réellement en virgule flottante 32-bit sans
              simulation ni filtre d&apos;égalisation simpliste.
            </p>

            <div className="mt-5 space-y-3.5">
              {Object.values(modelsMap).map((model) => (
                <div
                  key={model.id}
                  className="rounded-xl border border-white/[0.06] bg-[#171D2B] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#F8FAFC]">{model.name}</h3>
                    <span className="rounded bg-[#8B5CF6]/20 px-2 py-0.5 font-mono text-[11px] text-[#A78BFA]">
                      {model.id}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#22D3EE]">{model.architecture}</p>
                  <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
                    {model.limitations_fr}
                  </p>
                  {model.recommended_hardware && (
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-[#F59E0B]/25 bg-[#F59E0B]/10 px-2.5 py-1 text-[11px] text-[#F59E0B]">
                      <Info className="h-3.5 w-3.5" />
                      {model.recommended_hardware}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-6 rounded-2xl border border-white/[0.08] bg-[#111522] p-6 sm:p-8 lg:col-span-5">
            <div>
              <div className="flex items-center gap-2.5 text-[#A78BFA]">
                <Cpu className="h-5 w-5" />
                <h2 className="text-lg font-bold text-[#F8FAFC]">
                  Transparence Matérielle (CPU vs GPU)
                </h2>
              </div>
              <div className="mt-4 space-y-3.5 text-sm leading-relaxed text-[#94A3B8]">
                <p>
                  Contrairement aux promesses irréalistes de « traitement GPU illimité », STEMORA
                  dimensionne honnêtement ses files d&apos;attente afin de préserver la stabilité
                  mémoire et la précision acoustique de chaque session.
                </p>
                <p>
                  Sur <strong className="text-[#F8FAFC]">worker GPU CUDA dédié</strong>, un morceau
                  de 4 minutes est généralement séparé en 12 à 35 secondes. Sur{" "}
                  <strong className="text-[#F8FAFC]">processeur CPU local</strong>, notre pipeline
                  découpe le signal en fenêtres optimisées avec recouvrement progressif (1 à 4
                  minutes selon le modèle choisi) sans jamais saturer la RAM.
                </p>
                <p>
                  Le modèle <code className="font-mono text-xs text-[#22D3EE]">htdemucs_ft</code>{" "}
                  exécutant quatre réseaux spécialisés successifs, il est réservé en priorité aux
                  paliers disposant d&apos;une capacité worker étendue.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#22C55E]/25 bg-[#22C55E]/10 p-4 text-xs text-[#F8FAFC]">
              <div className="flex items-center gap-2 font-semibold text-[#22C55E]">
                <ShieldCheck className="h-4 w-4" />
                <span>Conservation maîtrisée &amp; Zéro revente de données</span>
              </div>
              <p className="mt-1.5 leading-relaxed text-[#94A3B8]">
                Créer un compte gratuit étend automatiquement la conservation de vos projets (de{" "}
                {config?.retention?.guest_hours ?? 6}h en mode invité à{" "}
                {config?.retention?.user_hours ?? 72}h sur compte enregistré) tout en vous donnant
                le contrôle de purge instantanée depuis vos paramètres.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
