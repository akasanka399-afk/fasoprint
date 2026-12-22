import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  HelpCircle,
  MessageCircle,
  Phone,
  Printer,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { SUPPORT_PHONES, SUPPORT_PHONES_DISPLAY } from '../lib/plans';

interface HelpModalProps {
  onClose: () => void;
}

type HelpTab = 'gerant' | 'client' | 'pwa' | 'contact';

export function HelpModal({ onClose }: HelpModalProps) {
  const [tab, setTab] = useState<HelpTab>('gerant');
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);

  const copyNumber = async (raw: string) => {
    try {
      await navigator.clipboard.writeText(raw);
      setCopiedPhone(raw);
      window.setTimeout(() => setCopiedPhone(null), 1800);
    } catch {
      setCopiedPhone(null);
    }
  };

  const tabs: { id: HelpTab; label: string }[] = [
    { id: 'gerant', label: 'Gérant' },
    { id: 'client', label: 'Client QR' },
    { id: 'pwa', label: 'Installer l’app' },
    { id: 'contact', label: 'Abonnement' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* En-tête */}
        <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] flex items-center justify-center shrink-0">
              <HelpCircle className="w-5 h-5 text-[#1D4ED8]" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Aide à l’utilisation
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Guide pratique FasoPrint pour votre secrétariat au Burkina Faso
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l’aide"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Onglets */}
        <div className="px-6 pt-3 border-b border-slate-200 flex gap-1 overflow-x-auto">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'border-[#1D4ED8] text-[#1D4ED8]'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Contenu */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {tab === 'gerant' && (
            <div className="space-y-4">
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                <div className="p-4 flex gap-4">
                  <span className="font-mono text-sm font-semibold text-[#1D4ED8] tabular-nums">
                    01.
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Configurez votre secrétariat et vos tarifs FCFA
                    </h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Dans <strong>Tarifs & Paramètres</strong>, renseignez le nom, la ville, le quartier, votre code PIN de confirmation et vos prix (A4 N&B, A4 couleur, A3, photo d’identité, plastification, reliure).
                    </p>
                  </div>
                </div>
                <div className="p-4 flex gap-4">
                  <span className="font-mono text-sm font-semibold text-[#1D4ED8] tabular-nums">
                    02.
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Imprimez et affichez votre QR code au comptoir
                    </h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Ouvrez <strong>Mon QR & Affiche</strong> pour imprimer l’affiche A4 prête à coller sur votre vitre ou comptoir, ou téléchargez l’image du QR code.
                    </p>
                  </div>
                </div>
                <div className="p-4 flex gap-4">
                  <span className="font-mono text-sm font-semibold text-[#1D4ED8] tabular-nums">
                    03.
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Imprimez les demandes en temps réel
                    </h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Chaque envoi client apparaît dans <strong>File d’impression</strong> avec un bip sonore. Prévisualisez le fichier, lancez l’impression, puis validez le mode de paiement (Espèces, Orange Money, Moov Money ou Wave).
                    </p>
                  </div>
                </div>
                <div className="p-4 flex gap-4">
                  <span className="font-mono text-sm font-semibold text-[#1D4ED8] tabular-nums">
                    04.
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Suivez votre caisse et protégez vos clients
                    </h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Les fichiers sensibles (CNIB, diplômes, actes) sont automatiquement supprimés après impression (ou sous 2 h). Consultez <strong>Caisse & Historique</strong> pour exporter votre bilan en CSV.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <p>
                    <strong className="text-slate-900">Confidentialité garantie</strong> : zéro fichier client stocké durablement, fini les virus de clés USB.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex gap-2.5">
                  <Printer className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <p>
                    <strong className="text-slate-900">Formats acceptés</strong> : PDF, JPG, PNG et WebP jusqu’à 20 Mo par fichier (10 fichiers max).
                  </p>
                </div>
              </div>
            </div>
          )}

          {tab === 'client' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Vos clients n’ont <strong>aucune application à installer</strong> ni aucun compte à créer :
              </p>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                <div className="p-4 flex gap-3.5 items-start">
                  <QrCode className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      1. Scanner le QR code
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Avec l’appareil photo du téléphone, le client vérifie le nom de votre secrétariat et le code PIN à 6 chiffres.
                    </p>
                  </div>
                </div>
                <div className="p-4 flex gap-3.5 items-start">
                  <Smartphone className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      2. Choisir la photo ou le PDF
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Il peut prendre une photo directe (CNIB, récépissé) ou sélectionner un document PDF depuis sa galerie.
                    </p>
                  </div>
                </div>
                <div className="p-4 flex gap-3.5 items-start">
                  <Printer className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      3. Régler ses options et envoyer
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Copies, N&B / Couleur, A4 / A3 / Photo ID, Recto-verso et finitions : le prix exact en FCFA s’affiche avant l’envoi et il reçoit un numéro de ticket.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'pwa' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 rounded-xl bg-[#EFF6FF] border border-blue-100">
                <Download className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 leading-relaxed">
                  Installez <strong>FasoPrint</strong> sur votre téléphone ou l’ordinateur du comptoir pour l’ouvrir en plein écran comme une vraie application, plus rapidement et même sur une connexion instable.
                </div>
              </div>

              <div className="space-y-3 text-sm text-slate-700">
                <div className="p-4 rounded-xl border border-slate-200">
                  <p className="font-semibold text-slate-900 text-xs uppercase tracking-wide">
                    Android (Chrome)
                  </p>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                    Appuyez sur le bouton <strong>Installer l’app</strong> ou ouvrez le menu <strong>⋮</strong> en haut à droite puis sélectionnez <strong>Installer l’application</strong> / <strong>Ajouter à l’écran d’accueil</strong>.
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-slate-200">
                  <p className="font-semibold text-slate-900 text-xs uppercase tracking-wide">
                    Ordinateur (Chrome / Edge)
                  </p>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                    Cliquez sur le bouton <strong>Installer l’app</strong> ou sur l’icône d’ordinateur/plus située à droite dans la barre d’adresse du navigateur.
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-slate-200">
                  <p className="font-semibold text-slate-900 text-xs uppercase tracking-wide">
                    iPhone / iPad (Safari)
                  </p>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                    Touchez <strong>Partager</strong> en bas de l’écran, puis <strong>Sur l’écran d’accueil</strong> et enfin <strong>Ajouter</strong>.
                  </p>
                </div>
              </div>
            </div>
          )}

          {tab === 'contact' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <p className="text-xs font-medium text-[#1D4ED8]">
                  Souscription & renouvellement d’abonnement
                </p>
                <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {SUPPORT_PHONES_DISPLAY}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Contactez-nous par appel ou WhatsApp pour activer ou renouveler votre forfait (<strong>Essentiel</strong>, <strong>Secrétariat Pro</strong> ou <strong>Multi-agences</strong>). Après règlement (Orange Money, Moov Money, Wave ou espèces), vous recevez immédiatement votre code d’accès à saisir dans <strong>Tarifs & Paramètres</strong>.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SUPPORT_PHONES.map((phone) => (
                  <div
                    key={phone.raw}
                    className="p-4 rounded-xl border border-slate-200 bg-white space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                        {phone.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyNumber(phone.raw)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 rounded-md hover:bg-slate-200 cursor-pointer"
                      >
                        {copiedPhone === phone.raw ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            Copié
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copier
                          </>
                        )}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={`tel:${phone.intl}`}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Appeler
                      </a>
                      <a
                        href={`https://wa.me/${phone.wa}?text=${encodeURIComponent(
                          'Bonjour, je souhaite souscrire ou renouveler un abonnement FasoPrint.'
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Pied de modale */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Abonnement & assistance :{' '}
            <span className="font-mono font-semibold text-slate-800 tabular-nums">
              {SUPPORT_PHONES_DISPLAY}
            </span>
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
