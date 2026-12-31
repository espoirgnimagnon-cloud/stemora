import React from "react";
import Link from "next/link";
import { AudioWaveform, ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-white/[0.07] bg-[#090B12]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-1">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#171D2B] ring-1 ring-[#8B5CF6]/40">
                <AudioWaveform className="h-4 w-4 text-[#22D3EE]" />
              </div>
              <span className="text-base font-bold tracking-wider text-[#F8FAFC]">
                STEM<span className="text-[#8B5CF6]">ORA</span>
              </span>
            </Link>
            <p className="mt-3 text-xs leading-relaxed text-[#94A3B8]">
              Studio professionnel de séparation des sources musicales par intelligence artificielle
              (HTDemucs v4 &amp; MDX-Net ONNX) et suite d&apos;outils DSP haute précision.
            </p>
            <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#22C55E]/25 bg-[#22C55E]/10 px-2.5 py-1 text-[11px] font-medium text-[#22C55E]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Fichiers privés &amp; purge automatique
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]">Studio &amp; Outils</h3>
            <ul className="mt-3 space-y-2 text-sm text-[#94A3B8]">
              <li>
                <Link href="/studio" className="hover:text-[#F8FAFC]">
                  Studio de séparation IA
                </Link>
              </li>
              <li>
                <Link href="/tools" className="hover:text-[#F8FAFC]">
                  Suite de 9 outils audio
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="hover:text-[#F8FAFC]">
                  Historique &amp; projets
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="hover:text-[#F8FAFC]">
                  Paliers &amp; capacités
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]">Ressources</h3>
            <ul className="mt-3 space-y-2 text-sm text-[#94A3B8]">
              <li>
                <Link href="/docs" className="hover:text-[#F8FAFC]">
                  Documentation utilisateur &amp; API
                </Link>
              </li>
              <li>
                <Link href="/#comment-ca-marche" className="hover:text-[#F8FAFC]">
                  Comment ça marche
                </Link>
              </li>
              <li>
                <Link href="/#faq" className="hover:text-[#F8FAFC]">
                  Questions fréquentes (FAQ)
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]">
              Confidentialité &amp; Légal
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-[#94A3B8]">
              <li>
                <Link href="/privacy" className="hover:text-[#F8FAFC]">
                  Politique de confidentialité
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-[#F8FAFC]">
                  Conditions d&apos;utilisation &amp; droits d&apos;auteur
                </Link>
              </li>
              <li>
                <a href="mailto:contact@stemora.audio" className="hover:text-[#22D3EE]">
                  contact@stemora.audio
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-white/[0.06] pt-6 text-xs text-[#94A3B8] sm:flex-row">
          <p>© {new Date().getFullYear()} STEMORA Audio Technologies. Tous droits réservés.</p>
          <p>Traitement neuronal réel • Synchronisation Web Audio 0.00 ms • Confidentialité garantie</p>
        </div>
      </div>
    </footer>
  );
}
