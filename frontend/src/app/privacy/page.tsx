import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Confidentialité — STEMORA" };

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Confidentialité"
      title="Politique de confidentialité"
      updated="30 décembre 2026"
      sections={[
        {
          title: "1. Principe : vos fichiers restent privés",
          body: (
            <p>
              La musique que vous importez peut être inédite ou confidentielle. STEMORA ne publie, ne partage et
              n&apos;indexe jamais vos fichiers. Ils ne servent qu&apos;à produire les pistes que vous demandez et ne sont
              <strong> jamais utilisés pour entraîner des modèles</strong>.
            </p>
          ),
        },
        {
          title: "2. Données traitées",
          body: (
            <ul>
              <li>Fichiers audio importés et pistes générées (stockage temporaire).</li>
              <li>Métadonnées techniques : durée, format, fréquence d&apos;échantillonnage, nombre de canaux.</li>
              <li>Pour les comptes : adresse e-mail, nom affiché, mot de passe haché avec bcrypt (jamais stocké en clair).</li>
              <li>Adresse IP, utilisée uniquement en mémoire pour la limitation de débit anti-abus.</li>
            </ul>
          ),
        },
        {
          title: "3. Conservation & suppression automatique",
          body: (
            <>
              <p>
                Un processus de nettoyage tourne en continu sur le serveur et supprime les fichiers expirés. Durées par
                défaut (configurables par l&apos;opérateur) :
              </p>
              <ul>
                <li><strong>Mode invité</strong> : 6 heures après la création du projet.</li>
                <li><strong>Compte FREE / PRO</strong> : 72 heures.</li>
                <li><strong>Compte STUDIO</strong> : 144 heures.</li>
              </ul>
              <p>
                Vous pouvez supprimer un projet à tout moment depuis « Mes projets », purger tous vos fichiers ou supprimer
                votre compte depuis « Paramètres ». La suppression est immédiate et définitive.
              </p>
            </>
          ),
        },
        {
          title: "4. Isolation & sécurité",
          body: (
            <ul>
              <li>Chaque projet est rattaché à un propriétaire (compte JWT ou jeton invité signé HMAC-SHA256). Toute requête vers le projet d&apos;un autre utilisateur renvoie une erreur 404.</li>
              <li>L&apos;écoute se fait via des URL temporaires signées qui expirent après une heure.</li>
              <li>Les fichiers sont stockés sous des identifiants aléatoires, hors de toute racine web publique ; aucun chemin interne n&apos;est exposé.</li>
              <li>Chaque fichier importé est vérifié (signature binaire, sonde FFprobe, décodage complet) avant traitement.</li>
            </ul>
          ),
        },
        {
          title: "5. Sous-traitance de calcul",
          body: (
            <p>
              Si l&apos;opérateur active un worker GPU distant, vos fichiers y sont transmis via une connexion authentifiée,
              traités, puis rapatriés. Cette configuration est indiquée dans la documentation du déploiement.
            </p>
          ),
        },
        {
          title: "6. Vos droits",
          body: (
            <p>
              Conformément au RGPD, vous disposez d&apos;un droit d&apos;accès, de rectification et d&apos;effacement de vos données.
              La plupart de ces actions sont disponibles directement dans l&apos;application. Pour toute demande :{" "}
              <a href="mailto:privacy@stemora.audio" className="text-[#22D3EE]">privacy@stemora.audio</a>.
            </p>
          ),
        },
      ]}
    />
  );
}
