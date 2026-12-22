import { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'default' | 'compact' | 'subtle';
  className?: string;
}

export function PWAInstallButton({
  variant = 'default',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setGuideOpen(true);
  };

  const buttonClasses =
    variant === 'compact'
      ? `w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap ${className}`
      : variant === 'subtle'
        ? `inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap ${className}`
        : `inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap ${className}`;

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClasses}>
        <Download className={variant === 'compact' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        Installer l’app
      </button>

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGuideOpen(false);
          }}
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5 text-[#1D4ED8]" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Installer FasoPrint
                  </h3>
                  <p className="text-xs text-slate-500">
                    Accès direct depuis l’écran d’accueil ou le bureau
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Fermer"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
                <p>Pour installer FasoPrint sur iPhone ou iPad (Safari) :</p>
                <ol className="space-y-2 list-decimal list-inside text-slate-700">
                  <li>
                    Appuyez sur le bouton <strong className="font-semibold">Partager</strong> dans la barre Safari.
                  </li>
                  <li>
                    Faites défiler puis choisissez <strong className="font-semibold">Sur l’écran d’accueil</strong>.
                  </li>
                  <li>
                    Confirmez en appuyant sur <strong className="font-semibold">Ajouter</strong>.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
                <p>
                  Sur <strong className="font-semibold text-slate-900">Android (Chrome)</strong> : ouvrez le menu <strong className="font-semibold">⋮</strong> puis appuyez sur <strong className="font-semibold">Installer l’application</strong> ou <strong className="font-semibold">Ajouter à l’écran d’accueil</strong>.
                </p>
                <p>
                  Sur <strong className="font-semibold text-slate-900">Ordinateur (Chrome / Edge)</strong> : cliquez sur l’icône d’installation à droite de la barre d’adresse.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white border border-amber-700">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      Mode hors ligne — les données en cache restent affichées.
    </div>
  );
}
