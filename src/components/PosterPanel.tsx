import { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Printer } from 'lucide-react';
import type { PublicShop } from '../types';
import { formatFcfa } from '../lib/pricing';
import {
  getStoredPublicOrigin,
  isPrivateDevOrigin,
  setStoredPublicOrigin,
} from '../lib/urls';
import { QrCodeCanvas } from './QrCodeCanvas';

interface PosterPanelProps {
  shop: PublicShop;
  onOpenSenderPreview: () => void;
}

export function PosterPanel({ shop, onOpenSenderPreview }: PosterPanelProps) {
  const [copied, setCopied] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [customOrigin, setCustomOrigin] = useState(() => getStoredPublicOrigin());
  const [originDraft, setOriginDraft] = useState(() => getStoredPublicOrigin());
  const [originSaved, setOriginSaved] = useState(false);

  const originBase = customOrigin || window.location.origin;
  const shareUrl = `${originBase.replace(/\/+$/, '')}/?s=${encodeURIComponent(shop.shopCode)}`;
  const usingDevOrigin = isPrivateDevOrigin() && !customOrigin;

  const handleSaveOrigin = () => {
    const saved = setStoredPublicOrigin(originDraft);
    setCustomOrigin(saved);
    setOriginDraft(saved);
    setOriginSaved(true);
    window.setTimeout(() => setOriginSaved(false), 1800);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `QR-${shop.shopCode}.png`;
    link.click();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Colonne actions et lien */}
      <div className="lg:col-span-5 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Affiche comptoir prête à imprimer
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Imprimez cette fiche A4 et collez-la sur la vitrine ou près de la caisse. Vos clients scannent le code avec l’appareil photo de leur téléphone pour envoyer PDF et photos sans clé USB.
            </p>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-500 block">
              Lien direct d’envoi client
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copié' : 'Copier'}
              </button>
            </div>
            {usingDevOrigin && (
              <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5 space-y-2 leading-relaxed">
                <p>
                  Vous êtes sur l’adresse privée de développement (<span className="font-mono">ais-dev</span>), inaccessible depuis un téléphone externe. <strong>Publiez</strong> l’application pour obtenir un lien public, puis ouvrez l’affiche depuis ce lien publié (ou collez-le ci-dessous).
                </p>
                <div className="flex items-center gap-1.5">
                  <input
                    type="url"
                    value={originDraft}
                    onChange={(e) => setOriginDraft(e.target.value)}
                    placeholder="https://votre-domaine-public.app"
                    className="flex-1 min-w-0 h-8 px-2.5 text-[11px] font-mono bg-white border border-amber-300 rounded-md text-slate-800 focus:outline-none focus:border-[#1D4ED8]"
                  />
                  <button
                    type="button"
                    onClick={handleSaveOrigin}
                    className="h-8 px-2.5 text-[11px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
                  >
                    {originSaved ? 'Enregistré' : 'Appliquer'}
                  </button>
                </div>
              </div>
            )}
            {customOrigin && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="truncate">
                  Domaine QR : <strong className="font-mono text-slate-700">{customOrigin}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStoredPublicOrigin('');
                    setCustomOrigin('');
                    setOriginDraft('');
                  }}
                  className="text-[#1D4ED8] hover:underline shrink-0 cursor-pointer"
                >
                  Réinitialiser
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                document.body.dataset.printMode = 'poster';
                const cleanup = () => {
                  delete document.body.dataset.printMode;
                  window.removeEventListener('afterprint', cleanup);
                };
                window.addEventListener('afterprint', cleanup);
                window.print();
                window.setTimeout(cleanup, 30000);
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Imprimer l’affiche A4
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Télécharger le QR
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenSenderPreview}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] rounded-lg hover:bg-blue-100 transition-colors cursor-pointer"
          >
            <ExternalLink className="w-4 h-4" />
            Ouvrir la page client mobile
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Conseils d’affichage au Burkina Faso
          </h3>
          <ul className="space-y-2.5 text-sm text-slate-600 leading-relaxed">
            <li>Plastifiez l’affiche A4 pour la protéger de la poussière et de l’humidité en saison des pluies.</li>
            <li>Placez un exemplaire sur la vitre extérieure pour que les clients préparent l’envoi pendant la file d’attente.</li>
            <li>Vérifiez ensemble le code PIN <span className="font-mono font-semibold text-slate-900 tabular-nums">{shop.pin}</span> affiché sur leur écran.</li>
          </ul>
        </div>
      </div>

      {/* Aperçu imprimable A4 */}
      <div className="lg:col-span-7 flex justify-center">
        <div
          id="printable-poster"
          className="w-full max-w-[540px] bg-white border border-slate-200 rounded-xl p-8 sm:p-10 flex flex-col items-center text-center"
        >
          <p className="font-display text-lg font-bold tracking-tight text-[#1D4ED8]">
            FasoPrint
          </p>

          <h3 className="mt-4 font-display text-2xl sm:text-3xl font-bold text-slate-900 leading-tight [text-wrap:balance]">
            Scannez pour envoyer une photo ou un PDF à imprimer
          </h3>

          <p className="mt-2 text-sm text-slate-600">
            Sans clé USB · Sans WhatsApp · Sans application à installer
          </p>

          <div className="mt-7 p-4 bg-white border border-slate-200 rounded-xl">
            <QrCodeCanvas
              value={shareUrl}
              size={220}
              alt={`QR code ${shop.name}`}
              onDataUrl={setQrDataUrl}
            />
          </div>

          <div className="mt-6 w-full bg-[#EFF6FF] rounded-lg px-5 py-4">
            <p className="font-display text-lg font-bold text-slate-900">
              {shop.name}
            </p>
            <p className="mt-0.5 text-sm text-slate-600">
              {shop.district} · {shop.city}
            </p>
            <p className="mt-2 text-xs font-mono font-semibold text-[#1D4ED8] tabular-nums">
              Code : {shop.shopCode} · PIN : {shop.pin}
            </p>
          </div>

          <div className="mt-7 w-full grid grid-cols-3 gap-4 pt-6 border-t border-slate-100 text-left">
            <div>
              <p className="text-xs font-mono font-semibold text-[#1D4ED8]">01.</p>
              <p className="mt-1 text-xs font-semibold text-slate-900">Scannez</p>
              <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                Ouvrez la caméra de votre téléphone.
              </p>
            </div>
            <div>
              <p className="text-xs font-mono font-semibold text-[#1D4ED8]">02.</p>
              <p className="mt-1 text-xs font-semibold text-slate-900">Envoyez</p>
              <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                Photo, CNIB ou PDF et nombre de copies.
              </p>
            </div>
            <div>
              <p className="text-xs font-mono font-semibold text-[#1D4ED8]">03.</p>
              <p className="mt-1 text-xs font-semibold text-slate-900">Récupérez</p>
              <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                Fichier supprimé après impression.
              </p>
            </div>
          </div>

          <div className="mt-6 w-full flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-500 pt-4 border-t border-slate-100 tabular-nums">
            <span>N&B A4 : {formatFcfa(shop.bwA4Price)}</span>
            <span aria-hidden="true">·</span>
            <span>Couleur A4 : {formatFcfa(shop.colorA4Price)}</span>
            <span aria-hidden="true">·</span>
            <span>Photo ID : {formatFcfa(shop.idPhotoPrice)}</span>
          </div>

          <p className="mt-3 text-[11px] text-slate-400">
            Paiements acceptés : Espèces · Orange Money · Moov Money · Wave
          </p>
        </div>
      </div>
    </div>
  );
}
