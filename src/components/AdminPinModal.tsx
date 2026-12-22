import { useCallback, useEffect, useState } from 'react';
import { Delete, Lock, ShieldCheck, X } from 'lucide-react';

interface AdminPinModalProps {
  isStandalone?: boolean;
  onSuccess: () => void;
  onCancel: () => void;
}

const PIN_LENGTH = 6;

export function AdminPinModal({
  isStandalone = false,
  onSuccess,
  onCancel,
}: AdminPinModalProps) {
  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitPin = useCallback(
    async (value: string) => {
      if (value.length !== PIN_LENGTH || verifying) return;
      setVerifying(true);
      setError(null);
      try {
        const res = await fetch('/api/admin/verify-pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: value }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
        };
        if (res.ok && data.ok) {
          onSuccess();
          return;
        }
        setPin('');
        setError(data.error || 'Code PIN incorrect.');
      } catch {
        setPin('');
        setError('Vérification impossible pour le moment. Réessayez.');
      } finally {
        setVerifying(false);
      }
    },
    [onSuccess, verifying]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (verifying) return;
      setError(null);
      setPin((prev) => {
        if (prev.length >= PIN_LENGTH) return prev;
        const next = prev + digit;
        if (next.length === PIN_LENGTH) {
          void submitPin(next);
        }
        return next;
      });
    },
    [submitPin, verifying]
  );

  const removeDigit = useCallback(() => {
    if (verifying) return;
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [verifying]);

  const clearPin = useCallback(() => {
    if (verifying) return;
    setError(null);
    setPin('');
  }, [verifying]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        removeDigit();
        return;
      }
      if (e.key === 'Enter' && pin.length === PIN_LENGTH) {
        e.preventDefault();
        void submitPin(pin);
        return;
      }
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendDigit, onCancel, pin, removeDigit, submitPin]);

  const card = (
    <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm p-6 sm:p-7 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-[#1D4ED8]" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 leading-tight">
              Accès administration
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Saisissez le code PIN à 6 chiffres
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Fermer"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Indicateurs de saisie */}
      <div className="space-y-3">
        <div className="flex items-center justify-center gap-3" aria-label="Code PIN">
          {Array.from({ length: PIN_LENGTH }).map((_, idx) => {
            const filled = idx < pin.length;
            return (
              <div
                key={idx}
                className={`w-10 h-12 rounded-xl border flex items-center justify-center font-mono text-xl font-bold transition-colors ${
                  error
                    ? 'border-red-300 bg-red-50 text-red-700'
                    : filled
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-slate-200 bg-slate-50 text-slate-300'
                }`}
              >
                {filled ? '•' : ''}
              </div>
            );
          })}
        </div>

        <div className="min-h-[20px] text-center">
          {error ? (
            <p className="text-xs font-medium text-red-600">{error}</p>
          ) : verifying ? (
            <p className="text-xs text-slate-500">Vérification en cours...</p>
          ) : (
            <p className="text-xs text-slate-400">
              Utilisez le clavier ou les touches ci-dessous
            </p>
          )}
        </div>
      </div>

      {/* Clavier numérique tactile */}
      <div className="grid grid-cols-3 gap-2.5">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={verifying}
            onClick={() => appendDigit(digit)}
            className="h-12 rounded-xl border border-slate-200 bg-white text-slate-900 font-mono text-lg font-semibold tabular-nums hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          disabled={verifying || pin.length === 0}
          onClick={clearPin}
          className="h-12 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
        >
          Effacer
        </button>
        <button
          type="button"
          disabled={verifying}
          onClick={() => appendDigit('0')}
          className="h-12 rounded-xl border border-slate-200 bg-white text-slate-900 font-mono text-lg font-semibold tabular-nums hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
        >
          0
        </button>
        <button
          type="button"
          disabled={verifying || pin.length === 0}
          onClick={removeDigit}
          aria-label="Supprimer le dernier chiffre"
          className="h-12 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 flex items-center justify-center hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
        >
          <Delete className="w-5 h-5" />
        </button>
      </div>

      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
        >
          Annuler
        </button>
        <button
          type="button"
          disabled={verifying || pin.length !== PIN_LENGTH}
          onClick={() => void submitPin(pin)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer disabled:opacity-50"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Déverrouiller
        </button>
      </div>
    </div>
  );

  if (isStandalone) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        {card}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      {card}
    </div>
  );
}
