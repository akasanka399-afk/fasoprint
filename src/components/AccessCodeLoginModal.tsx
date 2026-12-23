import { useState } from 'react';
import { ChevronDown, ChevronUp, KeyRound, Loader2, X } from 'lucide-react';
import { BURKINA_CITIES } from '../types';
import { SUPPORT_PHONES_DISPLAY } from '../lib/plans';
import { sqlSignInWithAccessCode, type AccessCodeSignInResult } from '../lib/sql-api';

interface AccessCodeLoginModalProps {
  onSuccess: (result: AccessCodeSignInResult) => void;
  onClose: () => void;
}

export function AccessCodeLoginModal({ onSuccess, onClose }: AccessCodeLoginModalProps) {
  const [code, setCode] = useState('');
  const [showCustomize, setShowCustomize] = useState(false);
  const [shopName, setShopName] = useState('');
  const [city, setCity] = useState('Ouagadougou');
  const [district, setDistrict] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      setError('Saisissez le code fourni par l’administration.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await sqlSignInWithAccessCode({
        code: cleaned,
        shopName: showCustomize && shopName.trim() ? shopName.trim() : undefined,
        city: showCustomize ? city : undefined,
        district: showCustomize && district.trim() ? district.trim() : undefined,
      });
      onSuccess(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/failed to fetch|networkerror|load failed/i.test(msg)) {
        setError('Connexion au serveur impossible. Vérifiez votre réseau et réessayez.');
      } else {
        setError(msg || 'Impossible de valider ce code pour le moment.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 leading-snug">
                Accéder avec un code
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Utilisez le code remis par l’administration FasoPrint
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="access-code-login-input"
              className="text-xs font-medium text-slate-700 block"
            >
              Code d’accès
            </label>
            <input
              id="access-code-login-input"
              type="text"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              maxLength={32}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                if (error) setError(null);
              }}
              placeholder="FP-PRO-XXXX-XXXX"
              className="w-full h-11 px-3.5 text-base font-mono tracking-wider uppercase bg-white border border-slate-300 rounded-lg focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none text-slate-900"
            />
          </div>

          <div className="border border-slate-200 rounded-lg bg-slate-50/60">
            <button
              type="button"
              onClick={() => setShowCustomize((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer"
            >
              <span>Première activation ? Renseigner mon secrétariat (optionnel)</span>
              {showCustomize ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>
            {showCustomize && (
              <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-slate-200">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600 block">
                    Nom du secrétariat
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="Ex. Secrétariat Étoile du Faso"
                    className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 block">
                      Ville
                    </label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full h-9 px-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                    >
                      {BURKINA_CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 block">
                      Quartier
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="Ex. Gounghin"
                      className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Si l’administration a déjà enregistré votre secrétariat avec ce code, ses informations seront reprises automatiquement.
                </p>
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !code.trim()}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer disabled:opacity-60"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {loading ? 'Vérification...' : 'Ouvrir mon espace'}
          </button>
        </form>

        <p className="text-[11px] text-slate-500 text-center leading-relaxed border-t border-slate-100 pt-3">
          Besoin d’un code d’accès ? Contactez l’administration au{' '}
          <span className="font-mono font-medium text-slate-700 tabular-nums">
            {SUPPORT_PHONES_DISPLAY}
          </span>
          .
        </p>
      </div>
    </div>
  );
}
