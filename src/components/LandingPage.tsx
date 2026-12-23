import { useState } from 'react';
import {
  ArrowRight,
  KeyRound,
  MessageCircle,
  Phone,
  QrCode,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { DEMO_SHOP } from '../types';
import { SUPPORT_PHONES, SUPPORT_PHONES_DISPLAY } from '../lib/plans';
import { useTripleClick } from '../hooks/useTripleClick';
import { getShopShareUrl } from '../lib/urls';
import { QrCodeCanvas } from './QrCodeCanvas';
import { PWAInstallButton } from './PWAInstallButton';
import { HelpModal } from './HelpModal';

interface LandingPageProps {
  onSignIn: () => void;
  onOpenCodeLogin: () => void;
  onEnterDemo: () => void;
  onOpenCustomerDemo: () => void;
  onOpenAdmin: () => void;
  authLoading: boolean;
  authError?: string | null;
}

export function LandingPage({
  onSignIn,
  onOpenCodeLogin,
  onEnterDemo,
  onOpenCustomerDemo,
  onOpenAdmin,
  authLoading,
  authError,
}: LandingPageProps) {
  const [helpOpen, setHelpOpen] = useState(false);
  const demoUrl = getShopShareUrl(DEMO_SHOP.shopCode);
  const handleBrandTripleClick = useTripleClick(onOpenAdmin);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Top Bar Contract : 3 zones strictes */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#accueil"
            onClick={(e) => {
              e.preventDefault();
              handleBrandTripleClick();
            }}
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 select-none touch-manipulation"
          >
            FasoPrint
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#fonctionnement"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Fonctionnement
            </a>
            <a
              href="#avantages"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Avantages
            </a>
            <a
              href="#tarifs"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Tarifs
            </a>
            <button
              type="button"
              onClick={onOpenCustomerDemo}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Tester QR
            </button>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Aide
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenCodeLogin}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <KeyRound className="w-4 h-4 text-[#1D4ED8]" />
              Code d’accès
            </button>
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {authLoading ? 'Connexion...' : 'Ouvrir mon espace'}
            </button>
          </div>
        </div>
      </header>

      <main id="accueil" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-10 lg:pt-16 lg:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-xs font-medium text-[#1D4ED8]">
                Ouagadougou · Bobo-Dioulasso · Koudougou · Banfora
              </p>

              <h1 className="font-display text-[clamp(2.2rem,4vw,3.6rem)] font-bold tracking-tight text-slate-900 leading-[1.08] [text-wrap:balance]">
                L’impression directe par QR code pour les secrétariats du Burkina Faso
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-[54ch]">
                Vos clients scannent le code au comptoir, choisissent leur photo ou PDF, le nombre de copies et la couleur. Le fichier arrive instantanément sur votre ordinateur, prêt à imprimer sans clé USB ni WhatsApp.
              </p>

              {authError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 max-w-md">
                  {authError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={authLoading}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  Créer mon secrétariat
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenCodeLogin}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <KeyRound className="w-4 h-4" />
                  Entrer avec un code
                </button>
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Essayer la file en direct
                </button>
                <PWAInstallButton />
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] sm:min-h-[390px] rounded-2xl overflow-hidden bg-slate-200 border border-slate-200">
                <img
                  src="/src/assets/images/accueil_fasoprint_bf_1797947693312.jpg"
                  alt="Accueil chaleureux dans un secrétariat moderne au Burkina Faso équipé de FasoPrint"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-slate-950/15 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                  <div className="text-white">
                    <p className="font-display text-lg font-semibold leading-snug">
                      Fini les clés USB infectées au comptoir
                    </p>
                    <p className="text-xs text-slate-200 mt-0.5">
                      Envoi chiffré et suppression automatique après impression
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Barre 4 chiffres clés pleine largeur */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-5 sm:p-6">
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">0</p>
              <p className="mt-1 text-xs text-slate-600">Clé USB ou câble à brancher</p>
            </div>
            <div className="p-5 sm:p-6">
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">&lt; 15 s</p>
              <p className="mt-1 text-xs text-slate-600">Pour recevoir un PDF ou une photo</p>
            </div>
            <div className="p-5 sm:p-6">
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">2 h</p>
              <p className="mt-1 text-xs text-slate-600">Suppression auto des pièces clients</p>
            </div>
            <div className="p-5 sm:p-6">
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">FCFA</p>
              <p className="mt-1 text-xs text-slate-600">Calcul exact avant impression</p>
            </div>
          </div>
        </section>

        {/* Fonctionnement en 3 étapes + démo QR en direct */}
        <section id="fonctionnement" className="max-w-7xl mx-auto px-6 py-16 lg:py-20 border-t border-slate-200">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-8">
              <div className="max-w-xl">
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                  Un parcours simple pensé pour vos clients au comptoir
                </h2>
                <p className="mt-3 text-base text-slate-600 leading-relaxed">
                  Aucune application à télécharger, aucun numéro de téléphone à dicter. Le client scanne et vous imprimez.
                </p>
              </div>

              <div className="divide-y divide-slate-200 border-y border-slate-200">
                <div className="py-5 flex gap-5">
                  <span className="font-mono text-sm font-semibold text-[#1D4ED8] shrink-0 pt-0.5 tabular-nums">
                    01.
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-900">
                      Le client scanne l’affiche QR au mur ou au comptoir
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                      Son navigateur affiche immédiatement le nom de votre secrétariat, votre quartier et votre code PIN à 6 chiffres pour éviter toute erreur de destinataire.
                    </p>
                  </div>
                </div>
                <div className="py-5 flex gap-5">
                  <span className="font-mono text-sm font-semibold text-[#1D4ED8] shrink-0 pt-0.5 tabular-nums">
                    02.
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-900">
                      Il sélectionne une photo (CNIB, diplôme) ou un PDF
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                      Il règle le nombre de copies, le format (A4, A3, Photo d’identité), le noir & blanc ou la couleur, et voit le montant exact en FCFA avant d’envoyer.
                    </p>
                  </div>
                </div>
                <div className="py-5 flex gap-5">
                  <span className="font-mono text-sm font-semibold text-[#1D4ED8] shrink-0 pt-0.5 tabular-nums">
                    03.
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-900">
                      Vous imprimez en un clic et enregistrez le paiement
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                      La demande apparaît instantanément dans votre file d’attente. Dès l’impression terminée, le fichier peut être effacé automatiquement et le paiement (Espèces, Orange Money, Moov Money, Wave) est ajouté à votre caisse.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="bg-white border border-slate-200 rounded-2xl p-8 flex flex-col items-center text-center">
                <p className="text-xs font-medium text-slate-500">
                  Secrétariat de démonstration
                </p>
                <h3 className="mt-1 font-display text-xl font-bold text-slate-900">
                  {DEMO_SHOP.name}
                </h3>
                <p className="text-sm text-slate-600">
                  {DEMO_SHOP.district} · {DEMO_SHOP.city}
                </p>

                <div className="my-6 p-3.5 bg-white border border-slate-200 rounded-xl">
                  <QrCodeCanvas
                    value={demoUrl}
                    size={188}
                    alt="QR code de démonstration FasoPrint"
                  />
                </div>

                <p className="text-xs font-mono text-slate-500 tabular-nums mb-5">
                  Code : {DEMO_SHOP.shopCode} · PIN : {DEMO_SHOP.pin}
                </p>

                <button
                  type="button"
                  onClick={onOpenCustomerDemo}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  Simuler un scan client
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Avantages terrain Burkina Faso */}
        <section id="avantages" className="bg-white border-y border-slate-200">
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                Conçu pour le quotidien réel des bureaux et cyber-imprimeries
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Zéro virus USB et pièces protégées
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Vos ordinateurs restent propres et rapides. Les documents sensibles (CNIB, actes de naissance, contrats) ne dorment plus dans le dossier Téléchargements.
                </p>
              </div>

              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Votre WhatsApp reste libre
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Plus besoin d’enregistrer le numéro de chaque client ni de fouiller des dizaines de conversations aux heures de pointe pour retrouver un PDF.
                </p>
              </div>

              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center">
                  <Wallet className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Caisse claire en FCFA et Mobile Money
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Chaque travail est archivé avec son montant exact et le mode de règlement : Espèces, Orange Money, Moov Money ou Wave. Exportable en CSV en fin de journée.
                </p>
              </div>
            </div>

            {/* Témoignage ancré */}
            <div className="mt-14 pt-10 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center gap-5 max-w-3xl">
              <img
                src="/src/assets/images/avatar_gerant_bf_1797945035457.jpg"
                alt="Portrait de Boukaré Ouédraogo, gérant d’imprimerie à Ouagadougou"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border border-slate-200 shrink-0"
              />
              <div>
                <p className="text-base text-slate-800 leading-relaxed">
                  « Avant, nous passions la moitié du matin à nettoyer les virus des clés USB et à retrouver des fichiers sur WhatsApp. Avec le QR code sur la vitre, les étudiants et fonctionnaires envoient tout avant même d’arriver au comptoir. »
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Boukaré Ouédraogo · Gérant, Imprimerie du Plateau · Ouagadougou
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Tarifs transparents en FCFA */}
        <section id="tarifs" className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Des forfaits adaptés à chaque secrétariat
            </h2>
            <p className="mt-2 text-base text-slate-600">
              Commencez gratuitement, sans carte bancaire. Évoluez selon votre volume d’impressions.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
              <p className="text-xs font-medium text-slate-500">Pour démarrer</p>
              <h3 className="mt-1 font-display text-xl font-bold text-slate-900">Essentiel</h3>
              <p className="mt-4 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                Gratuit
              </p>
              <p className="text-xs text-slate-500 mt-1">1 secrétariat · jusqu’à 100 travaux / mois</p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-600 flex-1">
                <li>Affiche QR code A4 personnalisée</li>
                <li>File d’attente en temps réel</li>
                <li>Suppression automatique après impression</li>
                <li>Grille tarifaire N&B / Couleur en FCFA</li>
              </ul>
              <button
                type="button"
                onClick={onSignIn}
                className="mt-6 w-full py-2.5 text-sm font-medium text-slate-900 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Démarrer gratuitement
              </button>
            </div>

            <div className="bg-white border border-[#1D4ED8] rounded-xl p-6 flex flex-col">
              <p className="text-xs font-medium text-[#1D4ED8]">Pour les bureaux actifs</p>
              <h3 className="mt-1 font-display text-xl font-bold text-slate-900">Secrétariat Pro</h3>
              <p className="mt-4 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                5 000 FCFA
              </p>
              <p className="text-xs text-slate-500 mt-1">Par mois · travaux illimités</p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-600 flex-1">
                <li>Tout ce qui est inclus dans Essentiel</li>
                <li>Journal de caisse Espèces, Orange, Moov, Wave</li>
                <li>Export CSV comptable journalier et mensuel</li>
                <li>Alerte sonore sur le poste du caissier</li>
              </ul>
              <button
                type="button"
                onClick={onSignIn}
                className="mt-6 w-full py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
              >
                Ouvrir mon espace Pro
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
              <p className="text-xs font-medium text-slate-500">Pour les réseaux</p>
              <h3 className="mt-1 font-display text-xl font-bold text-slate-900">Multi-agences</h3>
              <p className="mt-4 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                15 000 FCFA
              </p>
              <p className="text-xs text-slate-500 mt-1">Par mois · jusqu’à 5 points de service</p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-600 flex-1">
                <li>Un QR code unique par succursale</li>
                <li>Vue consolidée des recettes par ville</li>
                <li>Tarifs différenciés par quartier</li>
                <li>Accompagnement de déploiement</li>
              </ul>
              <button
                type="button"
                onClick={onSignIn}
                className="mt-6 w-full py-2.5 text-sm font-medium text-slate-900 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Créer mon compte réseau
              </button>
            </div>
          </div>
          {/* Contact abonnement & renouvellement */}
          <div className="mt-8 bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div>
              <p className="text-xs font-medium text-[#1D4ED8]">
                Abonnement & renouvellement
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                Activez ou prolongez votre forfait par téléphone ou WhatsApp
              </h3>
              <p className="text-sm text-slate-600 mt-1">
                Règlement par Orange Money, Moov Money, Wave ou espèces :{' '}
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {SUPPORT_PHONES_DISPLAY}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {SUPPORT_PHONES.map((phone) => (
                <div key={phone.raw} className="inline-flex items-center gap-1.5">
                  <a
                    href={`tel:${phone.intl}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap tabular-nums"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {phone.label}
                  </a>
                  <a
                    href={`https://wa.me/${phone.wa}?text=${encodeURIComponent(
                      'Bonjour, je souhaite souscrire ou renouveler un abonnement FasoPrint.'
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    title={`WhatsApp ${phone.label}`}
                    className="inline-flex items-center justify-center w-8 h-8 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                  </a>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="text-center sm:text-left space-y-1">
            <p
              onClick={handleBrandTripleClick}
              className="select-none cursor-default touch-manipulation"
            >
              FasoPrint · Impression directe par QR code pour le Burkina Faso
            </p>
            <p className="tabular-nums">
              Abonnement & renouvellement :{' '}
              <a href="tel:+22670478322" className="font-mono font-medium text-slate-700 hover:text-[#1D4ED8]">
                70 47 83 22
              </a>
              {' / '}
              <a href="tel:+22676127809" className="font-mono font-medium text-slate-700 hover:text-[#1D4ED8]">
                76 12 78 09
              </a>
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-6">
            <a href="#fonctionnement" className="hover:text-slate-900">Fonctionnement</a>
            <a href="#tarifs" className="hover:text-slate-900">Tarifs</a>
            <button type="button" onClick={() => setHelpOpen(true)} className="hover:text-slate-900 cursor-pointer">
              Aide
            </button>
            <button type="button" onClick={onEnterDemo} className="hover:text-slate-900 cursor-pointer">
              Démo en direct
            </button>
            <PWAInstallButton variant="subtle" />
          </div>
        </div>
      </footer>

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
    </div>
  );
}
