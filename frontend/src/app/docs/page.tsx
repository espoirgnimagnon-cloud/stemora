import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Documentation — STEMORA" };

export default function DocsPage() {
  return (
    <LegalPage
      eyebrow="Documentation"
      title="Guide d'utilisation de STEMORA"
      updated="30 décembre 2026"
      sections={[
        {
          title: "Démarrage rapide",
          body: (
            <ul>
              <li>Ouvrez le <Link href="/studio" className="text-[#22D3EE]">Studio</Link> et déposez un fichier MP3, WAV, FLAC, M4A, AAC ou OGG.</li>
              <li>Choisissez un mode (Rapide ou Détaillé) et les pistes souhaitées.</li>
              <li>Cliquez sur « Lancer la séparation ». La progression affichée est celle du serveur (segments réellement traités).</li>
              <li>Une fois terminé, le studio multipiste s&apos;ouvre : écoutez, mixez, téléchargez chaque piste ou l&apos;archive ZIP.</li>
            </ul>
          ),
        },
        {
          title: "Mode Rapide vs Mode Détaillé",
          body: (
            <>
              <p>
                <strong>Mode Rapide — HTDemucs v4 (4 sources)</strong> : Voix, Batterie, Basse, Autres instruments, plus
                une piste Instrumental calculée en additionnant les sources non vocales (alignement à l&apos;échantillon près).
                Meilleure qualité globale (~9 dB SDR sur MUSDB18-HQ).
              </p>
              <p>
                <strong>Mode Détaillé — HTDemucs 6 sources</strong> : Voix, Piano, Guitare, Basse, Batterie, Autres. Le piano
                et la guitare sont moins précis que les quatre sources principales ; cordes, cuivres et synthés restent
                dans « Autres ».
              </p>
              <p>
                <strong>Cascade chœurs (option)</strong> : le modèle MDX-Net <code>UVR_MDXNET_KARA_2</code> est appliqué à la
                piste vocale pour séparer la <strong>voix principale</strong> des <strong>chœurs / harmonies</strong>
                (calculés comme le résidu vocal en phase). Efficace sur les productions où les chœurs sont distincts de la
                voix lead ; moins fiable sur les unissons.
              </p>
              <p>
                <strong>HTDemucs Fine-Tuned</strong> : ensemble de 4 modèles, légèrement meilleur, environ 4× plus lent.
                Recommandé uniquement sur worker GPU.
              </p>
            </>
          ),
        },
        {
          title: "Studio multipiste",
          body: (
            <ul>
              <li>Toutes les pistes sont lues sur une seule horloge Web Audio : aucune dérive entre elles.</li>
              <li><strong>S</strong> (solo), <strong>M</strong> (mute), volume 0–150 %, panoramique gauche/droite (double-clic = centre).</li>
              <li><strong>A/B</strong> : basculez instantanément entre l&apos;original et votre mix de stems.</li>
              <li>Zoom 1×–8×, clic sur une forme d&apos;onde pour se positionner.</li>
              <li>Raccourcis : <code>Espace</code> lecture/pause, <code>Origine</code> retour au début.</li>
            </ul>
          ),
        },
        {
          title: "Les 9 outils audio",
          body: (
            <ul>
              <li><strong>Audio Converter</strong> : WAV, FLAC, MP3 320k, M4A AAC 256k, OGG ; rééchantillonnage libsoxr ; mono/stéréo.</li>
              <li><strong>Vocal Isolator / Instrumental Extractor / Drum Isolator / Bass Isolator</strong> : inférence HTDemucs v4 réelle.</li>
              <li><strong>Audio Trimmer</strong> : découpe à l&apos;échantillon près, fondus en cosinus anti-clic.</li>
              <li><strong>Audio Normalizer</strong> : sonie intégrée ITU-R BS.1770-4 (LUFS) ou crête (dBFS), avec limiteur doux.</li>
              <li><strong>Stem Mixer</strong> : sommation en 32 bits flottants, loi de panoramique à puissance constante.</li>
              <li><strong>Audio Information</strong> : durée, sample rate, bit depth, canaux, LUFS, crête, RMS, corrélation stéréo, tempo estimé.</li>
            </ul>
          ),
        },
        {
          title: "Formats, limites & bonnes pratiques",
          body: (
            <ul>
              <li>Importez la meilleure source possible (WAV/FLAC) : les artefacts d&apos;un MP3 basse qualité se retrouvent dans les stems.</li>
              <li>Exports en WAV 16/24 bits, FLAC ou MP3 320 kbps, en 44,1 kHz, 48 kHz ou à la fréquence d&apos;origine.</li>
              <li>Taille et durée maximales selon votre palier (voir <Link href="/pricing" className="text-[#22D3EE]">Tarifs</Link>).</li>
              <li>Sur un serveur CPU, comptez environ 15 à 40 secondes de calcul par minute de musique en mode Rapide ; nettement moins sur GPU.</li>
            </ul>
          ),
        },
        {
          title: "API (développeurs)",
          body: (
            <>
              <p>La documentation OpenAPI interactive du backend est disponible à l&apos;adresse <code>/docs</code> du service FastAPI. Principaux endpoints :</p>
              <ul>
                <li><code>POST /api/separate</code> (alias <code>POST /api/jobs</code>) — crée une tâche (multipart).</li>
                <li><code>GET /api/jobs/{"{id}"}</code> — statut et progression réelle.</li>
                <li><code>GET /api/jobs/{"{id}"}/results</code> — pistes, formes d&apos;onde, URL d&apos;écoute signées.</li>
                <li><code>GET /api/jobs/{"{id}"}/download</code> — piste (<code>?stem=</code>) ou ZIP complet, <code>?format=wav|flac|mp3</code>.</li>
                <li><code>DELETE /api/jobs/{"{id}"}</code> — annule et supprime.</li>
                <li><code>POST /api/tools/*</code> — convert, trim, normalize, mix, info, isolate.</li>
              </ul>
            </>
          ),
        },
      ]}
    />
  );
}
