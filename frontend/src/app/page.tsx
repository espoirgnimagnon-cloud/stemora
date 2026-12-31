"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight,
  AudioWaveform,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cpu,
  Disc3,
  Download,
  FileAudio,
  Guitar,
  Headphones,
  Layers,
  Lock,
  Mic2,
  Music,
  Music2,
  Piano,
  Radio,
  ShieldCheck,
  Sliders,
  Sparkles,
  Upload,
  Users,
  Volume2,
  VolumeX,
  Wand2,
} from "lucide-react";

interface ShowcaseStem {
  id: string;
  label: string;
  sublabel: string;
  color: string;
  db: string;
  bars: number[];
}

const SHOWCASE_STEMS: ShowcaseStem[] = [
  {
    id: "vocals",
    label: "Voix principale",
    sublabel: "HTDemucs v4 • Lead",
    color: "#8B5CF6",
    db: "-3.4 dBFS",
    bars: [
      18, 25, 62, 78, 54, 30, 16, 22, 70, 88, 92, 65, 42, 20, 15, 48, 84, 95, 76, 58, 36, 18, 28,
      74, 86, 68, 44, 24, 14, 52, 80, 72, 48, 26, 18, 35,
    ],
  },
  {
    id: "choirs",
    label: "Chœurs & Harmonies",
    sublabel: "Cascade MDX-Net ONNX",
    color: "#EC4899",
    db: "-7.8 dBFS",
    bars: [
      10, 12, 28, 44, 40, 20, 10, 12, 36, 60, 68, 52, 30, 14, 10, 24, 58, 72, 64, 46, 22, 12, 16,
      46, 62, 50, 28, 14, 10, 30, 56, 48, 32, 16, 12, 20,
    ],
  },
  {
    id: "piano",
    label: "Piano & Claviers",
    sublabel: "HTDemucs 6-Stems",
    color: "#22D3EE",
    db: "-5.1 dBFS",
    bars: [
      34, 56, 42, 38, 66, 52, 44, 70, 58, 46, 62, 74, 50, 40, 64, 54, 48, 76, 62, 46, 58, 68, 44,
      52, 72, 60, 48, 64, 52, 42, 68, 56, 46, 58, 44, 38,
    ],
  },
  {
    id: "bass",
    label: "Basse",
    sublabel: "Sub & Fondamentales",
    color: "#F59E0B",
    db: "-4.2 dBFS",
    bars: [
      64, 72, 68, 60, 76, 70, 62, 80, 74, 68, 78, 82, 70, 64, 76, 72, 68, 84, 78, 70, 74, 80, 66,
      72, 82, 74, 68, 76, 70, 64, 78, 72, 68, 74, 66, 60,
    ],
  },
  {
    id: "drums",
    label: "Batterie & Percussions",
    sublabel: "Transitoires préservés",
    color: "#10B981",
    db: "-2.1 dBFS",
    bars: [
      90, 28, 46, 86, 32, 52, 92, 30, 48, 88, 36, 58, 94, 28, 50, 86, 34, 56, 95, 32, 48, 90, 34,
      54, 92, 30, 48, 88, 36, 54, 90, 32, 46, 86, 38, 62,
    ],
  },
  {
    id: "guitar",
    label: "Guitare",
    sublabel: "Acoustique & Électrique",
    color: "#F97316",
    db: "-6.0 dBFS",
    bars: [
      22, 38, 52, 48, 34, 42, 60, 54, 40, 46, 66, 58, 42, 36, 54, 64, 50, 44, 68, 60, 46, 38, 56,
      62, 48, 40, 58, 52, 38, 44, 62, 54, 42, 48, 36, 28,
    ],
  },
];

const STEPS = [
  {
    step: "01",
    title: "Importez votre musique",
    description:
      "Glissez-déposez un fichier MP3, WAV, FLAC, M4A, AAC ou OGG. Notre moteur vérifie instantanément l'intégrité acoustique, la fréquence d'échantillonnage et la dynamique.",
    icon: Upload,
    accent: "#8B5CF6",
  },
  {
    step: "02",
    title: "Choisissez les pistes à isoler",
    description:
      "Sélectionnez le Mode Rapide (4 pistes : Voix, Batterie, Basse, Autres + Instrumental) ou le Mode Détaillé (6 pistes incluant Piano et Guitare) avec l'option Cascade Voix / Chœurs.",
    icon: Sliders,
    accent: "#22D3EE",
  },
  {
    step: "03",
    title: "Écoutez et téléchargez vos stems",
    description:
      "Mixez en temps réel dans le studio multipiste synchronisé (solo, mute, panoramique, boucle A-B), puis exportez chaque piste en WAV 16/24-bit, FLAC, MP3 ou archive ZIP.",
    icon: Download,
    accent: "#A78BFA",
  },
];

const POSSIBILITIES = [
  {
    name: "Voix principale",
    tag: "HTDemucs v4",
    color: "#8B5CF6",
    icon: Mic2,
    description:
      "Extrayez des pistes a cappella nettes ou supprimez la voix pour créer un accompagnement instrumental fidèle.",
  },
  {
    name: "Chœurs & Harmonies",
    tag: "Cascade MDX-Net ONNX",
    color: "#EC4899",
    icon: Users,
    description:
      "Dissociez la voix lead des harmonies vocales et doublages grâce au second étage neuronal UVR MDX-Net.",
  },
  {
    name: "Piano & Claviers",
    tag: "Mode Détaillé 6-Stems",
    color: "#22D3EE",
    icon: Piano,
    description:
      "Isolez les accords, arpèges et lignes harmoniques de piano pour relever une partition ou travailler votre jeu.",
  },
  {
    name: "Basse",
    tag: "Grave & Groove",
    color: "#F59E0B",
    icon: AudioWaveform,
    description:
      "Analysez chaque note fondamentale et articulation de basse électrique ou synthétique avec une phase préservée.",
  },
  {
    name: "Batterie",
    tag: "Rythmique pure",
    color: "#10B981",
    icon: Disc3,
    description:
      "Isolez les transitoires de grosse caisse, caisse claire et cymbales pour l'entraînement rythmique ou le remix.",
  },
  {
    name: "Guitare & Autres instruments",
    tag: "6-Stems & Résiduel",
    color: "#F97316",
    icon: Guitar,
    description:
      "Séparez les parties de guitare des nappes orchestrales, cuivres et synthétiseurs regroupés dans la piste complémentaire.",
  },
];

const AUDIENCES = [
  {
    title: "Musiciens & Instrumentistes",
    description:
      "Coupez votre propre instrument dans un morceau complet pour répéter par-dessus l'enregistrement original.",
    icon: Guitar,
  },
  {
    title: "Chanteurs & Coachs vocaux",
    description:
      "Créez des versions instrumentales sur mesure et étudiez séparément la voix principale et les harmonies de chœurs.",
    icon: Mic2,
  },
  {
    title: "Producteurs & Ingénieurs",
    description:
      "Inspectez l'équilibre fréquentiel d'un mixage de référence et exportez des stems WAV 24-bit alignés à l'échantillon près.",
    icon: Sliders,
  },
  {
    title: "DJ & Performers Live",
    description:
      "Préparez des a cappellas propres, des boucles rythmiques et des transitions harmoniques fluides pour vos sets.",
    icon: Disc3,
  },
  {
    title: "Églises & Groupes de louange",
    description:
      "Isolez les voix d'harmonie, le piano ou la basse afin d'aider chaque membre de l'équipe musicale à préparer le culte.",
    icon: Users,
  },
  {
    title: "Beatmakers",
    description:
      "Découpez, normalisez en LUFS et étudiez les textures instrumentales avec les 9 outils DSP intégrés au studio.",
    icon: Cpu,
  },
  {
    title: "Créateurs de contenu",
    description:
      "Ajustez finement l'équilibre entre voix et musique ou convertissez vos prises audio dans le format optimal.",
    icon: Radio,
  },
  {
    title: "Étudiants & Écoles de musique",
    description:
      "Ralentissez votre apprentissage grâce à la boucle A-B de précision et au relevé note à note sur piste isolée.",
    icon: Music2,
  },
];

const WHY_STEMORA = [
  {
    title: "Architecture IA Hybride Réelle",
    description:
      "Propulsé par Meta Hybrid Transformer Demucs v4 (4-stems, 6-stems & Fine-Tuned) combiné à UVR MDX-Net ONNX pour la séparation Voix / Chœurs.",
    icon: Sparkles,
  },
  {
    title: "Interface Studio Fluide",
    description:
      "Aucune installation requise : accédez immédiatement au studio en mode invité ou créez un compte pour conserver l'historique de vos sessions.",
    icon: Wand2,
  },
  {
    title: "Synchronisation 0.00 ms",
    description:
      "Chaque stem exporté partage exactement le même nombre d'échantillons PCM que la source et se lit via une horloge Web Audio unique sans dérive.",
    icon: Clock,
  },
  {
    title: "Écoute Multipiste en Ligne",
    description:
      "Visualisez les vraies crêtes acoustiques de chaque piste, activez Solo/Mute à la volée, réglez la panoramique stéréo et comparez avec le mix original.",
    icon: Headphones,
  },
  {
    title: "Téléchargement Individuel & ZIP",
    description:
      "Récupérez uniquement la piste souhaitée ou téléchargez une archive ZIP structurée incluant uniquement les stems produits et leur manifeste metadata.json.",
    icon: FileAudio,
  },
  {
    title: "Suite de 9 Outils DSP Inclus",
    description:
      "Convertisseur multiformat, isolateurs dédiés, découpeur avec fondus, normaliseur ITU-R BS.1770-4 LUFS, mixeur de stems et analyseur acoustique.",
    icon: Layers,
  },
];

const FAQS = [
  {
    question: "Quelle qualité sonore puis-je attendre des pistes isolées ?",
    answer:
      "STEMORA exécute de véritables réseaux neuronaux de séparation de sources (HTDemucs v4 et MDX-Net ONNX) sans dégradation artificielle de fréquence d'échantillonnage. Vous pouvez exporter en WAV PCM non compressé (16-bit ou 24-bit, 44.1 ou 48 kHz), en FLAC sans perte ou en MP3 haute qualité.",
  },
  {
    question: "Quels formats audio sont acceptés lors de l'importation ?",
    answer:
      "Le studio accepte les fichiers MP3, WAV, FLAC, M4A, AAC et OGG. Chaque fichier est vérifié par notre moteur FFmpeg avant traitement afin de rejeter proprement les fichiers corrompus ou non audio.",
  },
  {
    question: "Quelles sont les limites techniques réelles de la séparation par IA ?",
    answer:
      "Nous privilégions une transparence totale : si l'isolation Voix / Batterie / Basse atteint aujourd'hui une très grande netteté, le modèle 6 pistes peut laisser subsister une légère diaphonie harmonique entre le piano, la guitare et certains synthétiseurs complexes, ainsi que les queues de réverbération partagées dans le mixage original.",
  },
  {
    question: "Mes fichiers audio restent-ils privés et quand sont-ils supprimés ?",
    answer:
      "Oui. STEMORA ne dispose d'aucune bibliothèque publique et ne partage jamais vos morceaux. Les flux audio sont protégés par des jetons HMAC signés à durée limitée, isolés par session, et automatiquement purgés du stockage après expiration (6 h en mode invité, 72 h+ selon votre palier compte, ou immédiatement sur simple clic).",
  },
  {
    question: "Comment fonctionnent les téléchargements individuels et l'export ZIP ?",
    answer:
      "Depuis le studio ou votre tableau de bord, vous pouvez télécharger chaque stem séparément dans le format de votre choix (WAV, FLAC, MP3) ou générer une archive ZIP propre contenant exclusivement les pistes réellement produites accompagnées d'un fichier technique metadata.json.",
  },
  {
    question: "Quelles sont les règles concernant les droits d'auteur ?",
    answer:
      "STEMORA est un outil technique destiné à l'étude musicale, la répétition, la production autorisée et le traitement de vos propres créations. En important un fichier, vous confirmez détenir les droits nécessaires ou agir dans le cadre légal applicable (copie privée, enseignement ou licence appropriée).",
  },
];

export default function LandingPage() {
  const [mutedIds, setMutedIds] = useState<string[]>([]);
  const [soloIds, setSoloIds] = useState<string[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const hasSolo = soloIds.length > 0;

  const toggleMute = (id: string) => {
    setMutedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
    setSoloIds((prev) => prev.filter((item) => item !== id));
  };

  const toggleSolo = (id: string) => {
    setSoloIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
    setMutedIds((prev) => prev.filter((item) => item !== id));
  };

  const resetMixerPreview = () => {
    setMutedIds([]);
    setSoloIds([]);
  };

  const activeStemCount = useMemo(() => {
    return SHOWCASE_STEMS.filter((s) =>
      hasSolo ? soloIds.includes(s.id) : !mutedIds.includes(s.id)
    ).length;
  }, [hasSolo, soloIds, mutedIds]);

  return (
    <div className="relative overflow-hidden bg-[#090B12] text-[#F8FAFC]">
      {/* Ambient studio lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[680px] bg-[radial-gradient(ellipse_75%_50%_at_50%_-10%,rgba(139,92,246,0.22),rgba(34,211,238,0.08)_45%,transparent_80%)]"
      />

      {/* HERO SECTION */}
      <section className="relative z-10 mx-auto max-w-7xl px-4 pb-20 pt-14 sm:px-6 lg:px-8 lg:pb-28 lg:pt-20">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Left Hero Copy */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="lg:col-span-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-[#8B5CF6]/35 bg-[#111522]/90 px-3.5 py-1.5 text-xs font-medium text-[#A78BFA] shadow-lg shadow-[#8B5CF6]/10">
              <Sparkles className="h-3.5 w-3.5 text-[#22D3EE]" />
              <span>HTDemucs v4 + Cascade MDX-Net ONNX • Studio Web Audio</span>
            </div>

            <h1 className="mt-6 text-4xl font-extrabold leading-[1.12] tracking-tight text-[#F8FAFC] sm:text-5xl lg:text-[3.4rem]">
              Chaque son mérite sa propre piste.
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#94A3B8] sm:text-lg">
              Isolez les voix, le piano, la basse, la batterie et vos instruments préférés grâce à
              l&apos;intelligence artificielle. Transformez n&apos;importe quel morceau en pistes
              indépendantes.
            </p>

            <div className="mt-8 flex flex-col gap-3.5 sm:flex-row sm:items-center">
              <Link
                href="/studio"
                className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] px-6 py-3.5 text-sm font-semibold text-[#F8FAFC] shadow-xl shadow-[#8B5CF6]/25 transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-[#22D3EE]"
              >
                <span>Commencer gratuitement</span>
                <ArrowRight className="h-4 w-4 text-[#22D3EE]" />
              </Link>

              <Link
                href="#fonctionnalites"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#111522] px-6 py-3.5 text-sm font-semibold text-[#F8FAFC] transition hover:border-[#22D3EE]/40 hover:bg-[#171D2B]"
              >
                <Sliders className="h-4 w-4 text-[#22D3EE]" />
                <span>Découvrir le studio</span>
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs text-[#94A3B8]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
                Accès immédiat sans inscription obligatoire
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#22D3EE]" />
                Fichiers privés &amp; suppression automatique
              </span>
              <span className="inline-flex items-center gap-1.5">
                <FileAudio className="h-4 w-4 text-[#A78BFA]" />
                WAV 24-bit • FLAC • MP3 • ZIP
              </span>
            </div>
          </motion.div>

          {/* Right Interactive Multi-Layer Stem Decomposition Showcase */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="lg:col-span-6"
          >
            <div className="relative rounded-2xl border border-white/10 bg-[#111522]/95 p-4 shadow-2xl shadow-black/60 backdrop-blur-xl sm:p-5">
              {/* Top Studio Header Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]/80" />
                  </div>
                  <span className="ml-1 font-mono text-xs font-medium text-[#F8FAFC]">
                    Aperçu Console Multipiste • 6 Stems IA
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="rounded-md border border-[#22D3EE]/25 bg-[#22D3EE]/10 px-2 py-0.5 font-mono text-[11px] text-[#22D3EE]">
                    {activeStemCount}/{SHOWCASE_STEMS.length} pistes actives
                  </span>
                  {(mutedIds.length > 0 || soloIds.length > 0) && (
                    <button
                      type="button"
                      onClick={resetMixerPreview}
                      className="rounded-md border border-white/10 bg-[#171D2B] px-2 py-0.5 text-[11px] font-medium text-[#94A3B8] transition hover:text-[#F8FAFC]"
                    >
                      Réinitialiser
                    </button>
                  )}
                </div>
              </div>

              {/* Interactive Stem Tracks */}
              <div className="mt-3.5 space-y-2">
                {SHOWCASE_STEMS.map((stem, idx) => {
                  const isSolo = soloIds.includes(stem.id);
                  const isMuted = mutedIds.includes(stem.id);
                  const isAudible = hasSolo ? isSolo : !isMuted;

                  return (
                    <motion.div
                      key={stem.id}
                      initial={{ opacity: 0, x: 14 }}
                      animate={{ opacity: isAudible ? 1 : 0.42, x: 0 }}
                      transition={{ duration: 0.28, delay: idx * 0.04 }}
                      className="group flex items-center gap-3 rounded-xl border border-white/[0.06] bg-[#171D2B]/90 px-3 py-2.5 transition hover:border-white/15"
                    >
                      {/* Color indicator & Stem Title */}
                      <div className="flex w-36 shrink-0 items-center gap-2.5 sm:w-44">
                        <span
                          className="h-8 w-1.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: stem.color,
                            boxShadow: isAudible ? `0 0 12px ${stem.color}66` : "none",
                          }}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#F8FAFC]">
                            {stem.label}
                          </p>
                          <p className="truncate text-[10px] text-[#94A3B8]">{stem.sublabel}</p>
                        </div>
                      </div>

                      {/* Solo / Mute Interactive Buttons */}
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleSolo(stem.id)}
                          aria-pressed={isSolo}
                          title={`Isoler (Solo) ${stem.label}`}
                          className={`flex h-6 w-6 items-center justify-center rounded text-[10px] font-bold transition ${
                            isSolo
                              ? "bg-[#22D3EE] text-[#090B12] shadow shadow-[#22D3EE]/40"
                              : "border border-white/10 bg-[#111522] text-[#94A3B8] hover:text-[#F8FAFC]"
                          }`}
                        >
                          S
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleMute(stem.id)}
                          aria-pressed={isMuted}
                          title={`Couper (Mute) ${stem.label}`}
                          className={`flex h-6 w-6 items-center justify-center rounded text-[10px] font-bold transition ${
                            isMuted
                              ? "bg-[#EF4444] text-[#F8FAFC] shadow shadow-[#EF4444]/40"
                              : "border border-white/10 bg-[#111522] text-[#94A3B8] hover:text-[#F8FAFC]"
                          }`}
                        >
                          M
                        </button>
                      </div>

                      {/* Animated Waveform Bars */}
                      <div
                        className="relative flex h-8 flex-1 items-center gap-[2px] overflow-hidden rounded-lg bg-[#090B12]/70 px-2"
                        aria-hidden="true"
                      >
                        {stem.bars.map((val, bIdx) => (
                          <motion.span
                            key={bIdx}
                            animate={{
                              height: isAudible ? `${Math.max(14, val)}%` : "12%",
                              opacity: isAudible ? 0.9 : 0.25,
                            }}
                            transition={{ duration: 0.25 }}
                            className="flex-1 rounded-full"
                            style={{ backgroundColor: stem.color }}
                          />
                        ))}
                      </div>

                      {/* dBFS Readout */}
                      <div className="hidden w-16 shrink-0 text-right font-mono text-[10px] text-[#94A3B8] sm:block">
                        {isAudible ? (
                          <span className="inline-flex items-center gap-1 text-[#F8FAFC]">
                            <Volume2 className="h-3 w-3 text-[#22D3EE]" />
                            {stem.db.replace(" dBFS", "")}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#94A3B8]/60">
                            <VolumeX className="h-3 w-3" />
                            -∞
                          </span>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>

              {/* Studio Footer Bar */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3 text-[11px] text-[#94A3B8]">
                <span>
                  Cliquez sur <strong className="text-[#22D3EE]">S</strong> (Solo) ou{" "}
                  <strong className="text-[#EF4444]">M</strong> (Mute) pour tester la logique des
                  couches.
                </span>
                <Link
                  href="/studio"
                  className="inline-flex items-center gap-1 font-semibold text-[#A78BFA] hover:text-[#22D3EE]"
                >
                  Importer mon propre morceau
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* SECTION: COMMENT ÇA MARCHE */}
      <section
        id="comment-ca-marche"
        className="border-y border-white/[0.06] bg-[#111522]/60 py-20 lg:py-24"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              Flux de travail studio
            </span>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              Comment ça marche ?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#94A3B8] sm:text-base">
              De votre fichier stéréo original jusqu&apos;aux stems alignés à l&apos;échantillon
              près, en trois étapes transparentes.
            </p>
          </div>

          <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-3">
            {STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="relative flex flex-col rounded-2xl border border-white/[0.08] bg-[#171D2B] p-6 shadow-lg shadow-black/20"
                >
                  <div className="flex items-center justify-between">
                    <div
                      className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#111522]"
                      style={{ boxShadow: `0 0 24px ${item.accent}22` }}
                    >
                      <Icon className="h-5 w-5" style={{ color: item.accent }} />
                    </div>
                    <span className="font-mono text-2xl font-bold text-white/15">{item.step}</span>
                  </div>
                  <h3 className="mt-5 text-lg font-bold text-[#F8FAFC]">{item.title}</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#94A3B8]">{item.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION: LES POSSIBILITÉS (#fonctionnalites) */}
      <section id="fonctionnalites" className="py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#A78BFA]">
                Décomposition neuronale
              </span>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
                Les possibilités d&apos;isolation
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#94A3B8] sm:text-base">
                Séparez un mixage complet en pistes musicales distinctes grâce à l&apos;association
                de HTDemucs v4 (4 ou 6 sources) et de la cascade vocale MDX-Net ONNX.
              </p>
            </div>
            <Link
              href="/studio"
              className="inline-flex items-center gap-2 self-start rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-4 py-2.5 text-sm font-semibold text-[#F8FAFC] transition hover:bg-[#8B5CF6]/25 md:self-auto"
            >
              <span>Ouvrir le studio multipiste</span>
              <ArrowRight className="h-4 w-4 text-[#22D3EE]" />
            </Link>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {POSSIBILITIES.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.name}
                  className="group rounded-2xl border border-white/[0.07] bg-[#171D2B] p-6 transition hover:-translate-y-0.5 hover:border-white/15"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div
                      className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#111522]"
                      style={{ border: `1px solid ${card.color}44` }}
                    >
                      <Icon className="h-5 w-5" style={{ color: card.color }} />
                    </div>
                    <span
                      className="rounded-full px-2.5 py-1 font-mono text-[11px] font-medium"
                      style={{
                        backgroundColor: `${card.color}18`,
                        color: card.color,
                      }}
                    >
                      {card.tag}
                    </span>
                  </div>
                  <h3 className="mt-5 text-lg font-bold text-[#F8FAFC]">{card.name}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">{card.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION: POUR QUI ? */}
      <section className="border-y border-white/[0.06] bg-[#111522]/60 py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              Conçu pour la pratique musicale
            </span>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              Pour qui est pensé STEMORA ?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#94A3B8] sm:text-base">
              De la répétition personnelle jusqu&apos;à la scène, la cabine de mixage ou
              l&apos;accompagnement de chorale.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {AUDIENCES.map((aud) => {
              const Icon = aud.icon;
              return (
                <div
                  key={aud.title}
                  className="rounded-2xl border border-white/[0.07] bg-[#171D2B]/90 p-5 transition hover:border-[#8B5CF6]/40"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#A78BFA]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-[#F8FAFC]">{aud.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">{aud.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION: POURQUOI STEMORA ? */}
      <section className="py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#A78BFA]">
              Ingénierie Audio Sans Compromis
            </span>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              Pourquoi choisir STEMORA ?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#94A3B8] sm:text-base">
              Un moteur de séparation authentique, un lecteur multipiste précis et 9 outils de
              traitement du signal regroupés dans un environnement sobre et rapide.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {WHY_STEMORA.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="flex gap-4 rounded-2xl border border-white/[0.07] bg-[#111522] p-6"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#22D3EE]/25 bg-[#171D2B] text-[#22D3EE]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#F8FAFC]">{feat.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
                      {feat.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Highlight bar for the 9 DSP tools */}
          <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#22D3EE]/20 bg-gradient-to-r from-[#171D2B] via-[#111522] to-[#171D2B] p-6 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3.5 sm:items-center">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#22D3EE]/15 text-[#22D3EE]">
                <Music className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#F8FAFC]">
                  Besoin d&apos;un traitement rapide sans ouvrir toute la console ?
                </h3>
                <p className="mt-0.5 text-xs text-[#94A3B8] sm:text-sm">
                  Accédez directement à nos 9 utilitaires : Convertisseur, Isolateurs dédiés,
                  Découpeur, Normaliseur LUFS, Mixeur de stems et Analyseur acoustique.
                </p>
              </div>
            </div>
            <Link
              href="/tools"
              className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-4 py-2.5 text-xs font-semibold text-[#22D3EE] transition hover:bg-[#22D3EE]/20 sm:text-sm"
            >
              <span>Explorer les 9 outils audio</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* SECTION: QUESTIONS FRÉQUENTES (#faq) */}
      <section id="faq" className="border-t border-white/[0.06] bg-[#111522]/50 py-20 lg:py-24">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              Transparence technique &amp; confidentialité
            </span>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              Questions fréquentes
            </h2>
            <p className="mt-3 text-sm text-[#94A3B8] sm:text-base">
              Tout ce qu&apos;il faut savoir sur la qualité audio, les formats, la vie privée et les
              droits d&apos;utilisation.
            </p>
          </div>

          <div className="mt-12 space-y-3">
            {FAQS.map((faq, index) => {
              const isOpen = openFaq === index;
              return (
                <div
                  key={faq.question}
                  className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#171D2B]"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : index)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left text-sm font-semibold text-[#F8FAFC] transition hover:bg-white/[0.02] sm:text-base"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[#A78BFA] transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-[#22D3EE]" : ""
                      }`}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22 }}
                      >
                        <div className="border-t border-white/[0.06] px-6 py-4 text-sm leading-relaxed text-[#94A3B8]">
                          {faq.answer}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* BOTTOM CALL TO ACTION */}
      <section className="py-16 lg:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-3xl border border-[#8B5CF6]/30 bg-gradient-to-br from-[#171D2B] via-[#111522] to-[#090B12] px-6 py-12 text-center shadow-2xl sm:px-12">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[#8B5CF6]/20 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-[#22D3EE]/15 blur-3xl"
            />

            <div className="relative z-10 mx-auto max-w-2xl">
              <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#090B12]/70 px-3 py-1 text-xs font-medium text-[#22D3EE]">
                <Lock className="h-3.5 w-3.5" />
                Session privée • Mode invité instantané
              </div>
              <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-[#F8FAFC] sm:text-4xl">
                Prêt à explorer l&apos;intérieur de vos morceaux ?
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#94A3B8] sm:text-base">
                Importez votre premier fichier audio dès maintenant et prenez le contrôle individuel
                de chaque voix et de chaque instrument.
              </p>
              <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
                <Link
                  href="/studio"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] px-7 py-3.5 text-sm font-semibold text-[#F8FAFC] shadow-lg shadow-[#8B5CF6]/30 transition hover:brightness-110"
                >
                  <span>Commencer gratuitement</span>
                  <ArrowRight className="h-4 w-4 text-[#22D3EE]" />
                </Link>
                <Link
                  href="/docs"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#111522] px-6 py-3.5 text-sm font-semibold text-[#F8FAFC] transition hover:border-white/25"
                >
                  <span>Consulter la documentation</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
