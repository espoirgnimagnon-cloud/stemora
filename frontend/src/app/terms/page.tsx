import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Conditions d'utilisation — STEMORA" };

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="Légal"
      title="Conditions d'utilisation"
      updated="30 décembre 2026"
      sections={[
        {
          title: "1. Objet",
          body: (
            <p>
              STEMORA est un outil de séparation de sources audio par intelligence artificielle et de traitement audio.
              En utilisant le service, avec ou sans compte, vous acceptez les présentes conditions.
            </p>
          ),
        },
        {
          title: "2. Droits sur les contenus importés",
          id: "droits",
          body: (
            <>
              <p>
                <strong>Vous déclarez détenir les droits nécessaires</strong> (droits d&apos;auteur, droits voisins, licences)
                ou disposer d&apos;une autorisation explicite des ayants droit pour chaque fichier que vous importez et traitez.
              </p>
              <p>
                Séparer un morceau ne vous confère aucun droit sur l&apos;œuvre ni sur les pistes obtenues. Leur utilisation
                (publication, remix, diffusion publique, usage commercial) reste soumise aux droits des titulaires.
                Des usages privés comme l&apos;apprentissage d&apos;un instrument ou la répétition peuvent relever d&apos;exceptions
                légales selon votre pays : il vous appartient de le vérifier.
              </p>
            </>
          ),
        },
        {
          title: "3. Ce que STEMORA ne fait pas",
          body: (
            <ul>
              <li>STEMORA ne propose aucune bibliothèque publique de morceaux, protégés ou non.</li>
              <li>Les fichiers des utilisateurs ne sont jamais publiés ni partagés automatiquement.</li>
              <li>STEMORA ne revendique aucun droit sur vos fichiers ni sur les pistes produites.</li>
            </ul>
          ),
        },
        {
          title: "4. Usages interdits",
          body: (
            <ul>
              <li>Traiter des contenus sans en détenir les droits ou l&apos;autorisation, en vue de les diffuser.</li>
              <li>Contourner les limites, quotas ou mesures de sécurité, ou automatiser des requêtes abusives.</li>
              <li>Importer des fichiers malveillants ou tenter d&apos;accéder aux données d&apos;autres utilisateurs.</li>
            </ul>
          ),
        },
        {
          title: "5. Qualité & limites techniques",
          body: (
            <p>
              La séparation est obtenue par des réseaux neuronaux (HTDemucs v4, MDX-Net). Le résultat dépend du mixage
              d&apos;origine : des fuites entre pistes (« bleed ») et des artefacts sont possibles, notamment sur le piano, la
              guitare et les chœurs. Le service est fourni « en l&apos;état », sans garantie de résultat.
            </p>
          ),
        },
        {
          title: "6. Quotas & paliers",
          body: (
            <p>
              Les limites (nombre de traitements, taille, durée, conservation) dépendent de votre palier et sont affichées
              sur la page Tarifs. Elles peuvent évoluer selon la capacité de calcul disponible. Aucun traitement
              illimité n&apos;est garanti.
            </p>
          ),
        },
        {
          title: "7. Signalement & contact",
          body: (
            <p>
              Pour signaler un usage abusif ou une atteinte à vos droits :{" "}
              <a href="mailto:legal@stemora.audio" className="text-[#22D3EE]">legal@stemora.audio</a>.
            </p>
          ),
        },
      ]}
    />
  );
}
