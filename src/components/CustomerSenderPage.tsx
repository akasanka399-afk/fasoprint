import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  ImagePlus,
  MapPin,
  Minus,
  Plus,
  Send,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type {
  ColorMode,
  FinishingOption,
  LivePrintJob,
  PaperFormat,
  PrintSides,
  PublicShop,
} from '../types';
import { DEMO_SHOP } from '../types';
import { calculateJobPriceFcfa, formatFcfa, formatFileSize } from '../lib/pricing';

interface CustomerSenderPageProps {
  shopCode: string;
  initialShop?: PublicShop | null;
  onBack?: () => void;
  embedded?: boolean;
  onJobSent?: (job: LivePrintJob) => void;
}

interface SelectedFileItem {
  id: string;
  file: File;
  previewUrl: string | null;
  previewBroken?: boolean;
}

const MAX_FILES = 10;
const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL_UPLOAD_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXT_REGEX = /\.(pdf|jpe?g|png|webp|heic|heif)$/i;
const PREVIEWABLE_IMAGE_EXT_REGEX = /\.(jpe?g|png|webp)$/i;
const GENERIC_BINARY_MIME_TYPES = new Set([
  '',
  'application/octet-stream',
  'binary/octet-stream',
  'application/binary',
  'application/x-download',
  'application/download',
]);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/x-pdf',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/x-png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

function normalizeMime(mime: string | undefined): string {
  return String(mime || '')
    .toLowerCase()
    .split(';')[0]
    .trim();
}

function buildSafeFileName(file: File, idx: number): string {
  const mime = normalizeMime(file.type);
  const fallbackExt =
    mime === 'application/pdf' || mime === 'application/x-pdf'
      ? '.pdf'
      : mime === 'image/png' || mime === 'image/x-png'
        ? '.png'
        : mime === 'image/webp'
          ? '.webp'
          : mime === 'image/heic'
            ? '.heic'
            : mime === 'image/heif'
              ? '.heif'
              : '.jpg';
  const cleaned = String(file.name || '')
    .trim()
    .replace(/[/\\:*?"<>|\r\n]+/g, '_');
  if (!cleaned) return `document-${idx + 1}${fallbackExt}`;
  if (!ALLOWED_EXT_REGEX.test(cleaned)) {
    return `${cleaned}${fallbackExt}`;
  }
  return cleaned;
}

function detectInAppBrowser(): { isInApp: boolean; isAndroid: boolean } {
  if (typeof navigator === 'undefined') {
    return { isInApp: false, isAndroid: false };
  }
  const ua = navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  const isInApp =
    /; wv\b/i.test(ua) ||
    /FBAN|FBAV|Instagram|Line\/|MicroMessenger|Twitter|Snapchat|GSA\/|GoogleLens|MiuiBrowser.*QQ/i.test(
      ua
    ) ||
    (isAndroid && /Version\/\d+\.\d+.*Chrome\//i.test(ua));
  return { isInApp, isAndroid };
}

function readCachedShop(code: string): PublicShop | null {
  try {
    const raw = sessionStorage.getItem(`fasoprint_shop_${code.toUpperCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PublicShop>;
    if (!parsed.shopCode || !parsed.name || !parsed.pin) return null;
    return parsed as PublicShop;
  } catch {
    return null;
  }
}

function writeCachedShop(shop: PublicShop): void {
  try {
    sessionStorage.setItem(`fasoprint_shop_${shop.shopCode.toUpperCase()}`, JSON.stringify(shop));
  } catch {
    // Ignorer si sessionStorage indisponible
  }
}

export function CustomerSenderPage({
  shopCode,
  initialShop,
  onBack,
  embedded = false,
  onJobSent,
}: CustomerSenderPageProps) {
  const [shop, setShop] = useState<PublicShop | null>(() => {
    if (initialShop) return initialShop;
    if (shopCode.toUpperCase() === DEMO_SHOP.shopCode) return DEMO_SHOP;
    return readCachedShop(shopCode);
  });
  const [loadingShop, setLoadingShop] = useState(() => {
    if (initialShop) return false;
    if (shopCode.toUpperCase() === DEMO_SHOP.shopCode) return false;
    return !readCachedShop(shopCode);
  });
  const [shopError, setShopError] = useState<string | null>(null);

  const [selectedFiles, setSelectedFiles] = useState<SelectedFileItem[]>([]);
  const selectedFilesRef = useRef<SelectedFileItem[]>([]);
  selectedFilesRef.current = selectedFiles;
  const [copies, setCopies] = useState(1);
  const [colorMode, setColorMode] = useState<ColorMode>('bw');
  const [paperFormat, setPaperFormat] = useState<PaperFormat>('A4');
  const [sides, setSides] = useState<PrintSides>('single');
  const [finishing, setFinishing] = useState<FinishingOption>('none');
  const [customerName, setCustomerName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fileNotice, setFileNotice] = useState<string | null>(null);
  const [sentJob, setSentJob] = useState<LivePrintJob | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const browserEnv = useMemo(() => detectInAppBrowser(), []);
  const chromeIntentUrl = useMemo(() => {
    if (typeof window === 'undefined' || !browserEnv.isAndroid) return '';
    const raw = window.location.href;
    const withoutScheme = raw.replace(/^https?:\/\//i, '');
    const scheme = raw.startsWith('http://') ? 'http' : 'https';
    return `intent://${withoutScheme}#Intent;scheme=${scheme};package=com.android.chrome;end`;
  }, [browserEnv.isAndroid]);

  const handleCopyPageLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setLinkCopied(false);
    }
  };

  useEffect(() => {
    if (initialShop) {
      setShop(initialShop);
      writeCachedShop(initialShop);
      setLoadingShop(false);
      return;
    }

    let active = true;
    const cached = readCachedShop(shopCode);
    if (cached) {
      setShop(cached);
      setLoadingShop(false);
    } else if (shopCode.toUpperCase() !== DEMO_SHOP.shopCode) {
      setLoadingShop(true);
    }
    setShopError(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);

    const resolveShop = async () => {
      try {
        const res = await fetch(`/api/shops/${encodeURIComponent(shopCode)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as PublicShop;
          writeCachedShop(data);
          if (active) setShop(data);
          return;
        }
        if (res.status === 404) {
          // Chargement paresseux de Firebase uniquement si absent du serveur SQL
          const { fetchPublicShopFromFirestore } = await import('../lib/firebase');
          const fromFirestore = await fetchPublicShopFromFirestore(shopCode);
          if (fromFirestore) {
            writeCachedShop(fromFirestore);
            void fetch('/api/shops/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(fromFirestore),
            }).catch(() => {});
            if (active) setShop(fromFirestore);
            return;
          }
        }
        if (shopCode.toUpperCase() === DEMO_SHOP.shopCode) {
          if (active) setShop(DEMO_SHOP);
          return;
        }
        if (active && !cached) {
          setShopError('Ce secrétariat est introuvable. Vérifiez le QR code affiché au comptoir.');
        }
      } catch {
        if (shopCode.toUpperCase() === DEMO_SHOP.shopCode && active) {
          setShop(DEMO_SHOP);
        } else if (active && !cached) {
          setShopError('Connexion impossible pour le moment. Réessayez dans quelques secondes.');
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (active) setLoadingShop(false);
      }
    };

    void resolveShop();
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [shopCode, initialShop]);

  // Nettoyer les object URLs uniquement à la destruction du composant (évite de casser les miniatures existantes lors de l'ajout d'un 2e fichier)
  useEffect(() => {
    return () => {
      for (const item of selectedFilesRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const handleFilesAdded = (pickedFiles: File[]) => {
    if (pickedFiles.length === 0) return;
    setSubmitError(null);
    setFileNotice(null);

    const remaining = Math.max(0, MAX_FILES - selectedFilesRef.current.length);
    const additions: SelectedFileItem[] = [];
    let skippedFormat = 0;
    let skippedSize = 0;
    let skippedLimit = 0;

    for (const file of pickedFiles) {
      if (additions.length >= remaining) {
        skippedLimit += 1;
        continue;
      }
      const mime = normalizeMime(file.type);
      const name = file.name || '';
      const validByMime = ALLOWED_MIME_TYPES.has(mime);
      const validByExt =
        GENERIC_BINARY_MIME_TYPES.has(mime) && ALLOWED_EXT_REGEX.test(name);
      if (!validByMime && !validByExt) {
        skippedFormat += 1;
        continue;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        skippedSize += 1;
        continue;
      }

      const isPreviewableImage =
        (mime.startsWith('image/') && !mime.includes('heic') && !mime.includes('heif')) ||
        (!mime && PREVIEWABLE_IMAGE_EXT_REGEX.test(name));

      let previewUrl: string | null = null;
      if (isPreviewableImage) {
        try {
          previewUrl = URL.createObjectURL(file);
        } catch {
          previewUrl = null;
        }
      }

      additions.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl,
      });
    }

    const notices: string[] = [];
    if (skippedFormat > 0) {
      notices.push(
        `${skippedFormat} fichier(s) ignoré(s) : envoyez uniquement des photos (JPG, PNG, WebP, HEIC) ou des PDF.`
      );
    }
    if (skippedSize > 0) {
      notices.push(
        `${skippedSize} fichier(s) ignoré(s) : taille maximale de 20 Mo par fichier.`
      );
    }
    if (skippedLimit > 0) {
      notices.push(`Limite atteinte : ${MAX_FILES} fichiers maximum par envoi.`);
    }
    if (notices.length > 0) {
      setFileNotice(notices.join(' '));
    }

    if (additions.length > 0) {
      setSelectedFiles((prev) => [...prev, ...additions]);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const picked = input.files ? Array.from(input.files) : [];
    handleFilesAdded(picked);
    window.setTimeout(() => {
      input.value = '';
    }, 0);
  };

  const handleRemoveFile = (id: string) => {
    setSelectedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const totalFcfa = useMemo(() => {
    if (!shop) return 0;
    return calculateJobPriceFcfa(
      {
        fileCount: Math.max(1, selectedFiles.length),
        copies,
        colorMode,
        paperFormat,
        sides,
        finishing,
      },
      shop
    );
  }, [shop, selectedFiles.length, copies, colorMode, paperFormat, sides, finishing]);

  const handleSubmit = async () => {
    if (!shop || selectedFiles.length === 0) return;
    setSubmitting(true);
    setSubmitError(null);

    const totalBytes = selectedFiles.reduce((sum, item) => sum + item.file.size, 0);
    if (totalBytes > MAX_TOTAL_UPLOAD_BYTES) {
      setSubmitting(false);
      setSubmitError(
        'Le poids total dépasse 25 Mo. Envoyez vos fichiers en deux fois.'
      );
      return;
    }

    const sendRequest = async () => {
      const formData = new FormData();
      formData.append('shopCode', shop.shopCode);
      formData.append('copies', String(copies));
      formData.append('colorMode', colorMode);
      formData.append('paperFormat', paperFormat);
      formData.append('sides', sides);
      formData.append('finishing', finishing);
      formData.append('customerName', customerName.trim() || 'Client');
      formData.append('source', 'qr');
      selectedFiles.forEach((item, idx) => {
        formData.append('files', item.file, buildSafeFileName(item.file, idx));
      });
      return fetch('/api/print-jobs', {
        method: 'POST',
        body: formData,
      });
    };

    try {
      let res = await sendRequest();

      // Si le serveur a redémarré ou ne connaît pas encore ce secrétariat en mémoire, resynchroniser et retenter une fois
      if (res.status === 404) {
        const synced = await fetch('/api/shops/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(shop),
        }).catch(() => null);
        if (synced?.ok) {
          res = await sendRequest();
        }
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const isJson = contentType.includes('application/json');
      const data = isJson
        ? ((await res.json().catch(() => ({}))) as { job?: LivePrintJob; error?: string })
        : {};
      if (!res.ok || !data.job) {
        if (data.error) throw new Error(data.error);
        if (res.status === 413) {
          throw new Error('Un fichier dépasse la taille maximale autorisée (20 Mo).');
        }
        if (res.status === 502 || res.status === 503 || res.status === 504) {
          throw new Error('Serveur momentanément indisponible. Réessayez dans quelques secondes.');
        }
        if (res.status === 404 || res.status === 405) {
          throw new Error(
            `Service d’envoi introuvable (code ${res.status}). Rechargez ou republiez l’application.`
          );
        }
        if (!isJson && contentType.includes('text/html')) {
          throw new Error(
            `Réponse inattendue du serveur (HTML, code ${res.status}). Rechargez ou republiez l’application.`
          );
        }
        throw new Error(
          `Échec de l’envoi des fichiers (code ${res.status}). Réessayez.`
        );
      }
      setSentJob(data.job);
      onJobSent?.(data.job);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/failed to fetch|networkerror|load failed/i.test(msg)) {
        setSubmitError('Connexion interrompue pendant l’envoi. Vérifiez votre réseau et réessayez.');
      } else {
        setSubmitError(msg || 'Erreur réseau lors de l’envoi.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    for (const item of selectedFiles) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    setSelectedFiles([]);
    setCopies(1);
    setColorMode('bw');
    setPaperFormat('A4');
    setSides('single');
    setFinishing('none');
    setSentJob(null);
    setSubmitError(null);
    setFileNotice(null);
  };

  if (loadingShop) {
    return (
      <div className={`${embedded ? 'py-16' : 'min-h-screen'} bg-[#F8FAFC] flex items-center justify-center p-6`}>
        <div className="w-full max-w-md space-y-4">
          <div className="h-24 bg-slate-200 rounded-xl animate-pulse" />
          <div className="h-40 bg-slate-200 rounded-xl animate-pulse" />
          <div className="h-28 bg-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (shopError || !shop) {
    return (
      <div className={`${embedded ? 'py-16' : 'min-h-screen'} bg-[#F8FAFC] flex items-center justify-center p-6`}>
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4">
          <h1 className="font-display text-xl font-semibold text-slate-900">
            Secrétariat introuvable
          </h1>
          <p className="text-sm text-slate-600">{shopError}</p>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Retour
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`${embedded ? 'bg-[#F8FAFC]' : 'min-h-screen bg-[#F8FAFC]'} flex flex-col`}>
      {/* En-tête mobile compact */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="w-10 h-10 -ml-2 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                aria-label="Retour"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <p className="font-display text-base font-semibold text-slate-900 truncate">
                Envoyer une impression
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                Photo ou PDF · Sans clé USB
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-[#1D4ED8] whitespace-nowrap shrink-0">
            FasoPrint
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-5 pb-28 space-y-5">
        {/* Bandeau de confirmation du secrétariat (inspiré des captures d'écran) */}
        <section className="bg-[#1D4ED8] text-white rounded-2xl p-5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0 mt-0.5">
              <MapPin className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-blue-100">
                Votre fichier va vers ce secrétariat
              </p>
              <h1 className="font-display text-xl font-bold tracking-tight mt-0.5 break-words">
                {shop.name}
              </h1>
              <p className="text-xs text-blue-100 mt-1 tabular-nums">
                {shop.district} · {shop.city} · PIN {shop.pin}
              </p>
            </div>
          </div>
        </section>

        {sentJob ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <p className="text-xs font-medium text-emerald-700">
                Fichier reçu au comptoir
              </p>
              <h2 className="mt-1 font-display text-3xl font-bold text-slate-900 tabular-nums">
                Ticket {sentJob.jobCode}
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Présentez ce numéro à <span className="font-semibold text-slate-900">{shop.name}</span> pour récupérer votre impression.
              </p>
            </div>

            <div className="bg-slate-50 rounded-xl p-4 text-left space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Fichiers envoyés</span>
                <span className="font-medium text-slate-900 tabular-nums">
                  {sentJob.files.length} fichier(s)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Réglages</span>
                <span className="font-medium text-slate-900 tabular-nums">
                  {sentJob.paperFormat} · {sentJob.colorMode === 'color' ? 'Couleur' : 'N&B'} · {sentJob.copies} copie(s)
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <span className="font-medium text-slate-900">Montant estimé</span>
                <span className="font-mono font-semibold text-[#1D4ED8] tabular-nums">
                  {formatFcfa(sentJob.amountFcfa)}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-500 flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              Votre document est supprimé automatiquement après impression.
            </p>

            <button
              type="button"
              onClick={handleReset}
              className="w-full h-12 rounded-xl bg-[#1D4ED8] text-white font-medium text-sm hover:bg-[#1E40AF] transition-colors cursor-pointer"
            >
              Envoyer un autre document
            </button>
          </section>
        ) : (
          <>
            {/* Étape 1 : Choisir une photo ou un PDF */}
            <section
              className={`space-y-3 rounded-2xl transition-colors ${
                isDragging ? 'ring-2 ring-[#1D4ED8] bg-blue-50/60 p-2 -m-2' : ''
              }`}
              onDragOver={(e) => {
                e.preventDefault();
                if (!isDragging) setIsDragging(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setIsDragging(false);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
                handleFilesAdded(dropped);
              }}
            >
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#1D4ED8] text-white text-xs font-mono font-semibold flex items-center justify-center shrink-0">
                  {selectedFiles.length > 0 ? '✓' : '1'}
                </span>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Choisissez une photo ou un PDF
                </h2>
              </div>

              {browserEnv.isInApp && !embedded && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
                  <p className="text-xs text-amber-900 leading-relaxed">
                    Vous êtes dans le lecteur intégré du scanner QR. Si l’ajout de fichier ne fonctionne pas ici, ouvrez cette page dans votre navigateur habituel.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {chromeIntentUrl && (
                      <a
                        href={chromeIntentUrl}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-medium hover:bg-amber-950 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Ouvrir dans Chrome
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyPageLink}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-medium hover:bg-amber-100 transition-colors cursor-pointer"
                    >
                      {linkCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {linkCopied ? 'Lien copié' : 'Copier le lien'}
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                <div className="relative isolate overflow-hidden min-h-[86px] rounded-xl bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors">
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-2 py-3.5 text-center pointer-events-none select-none">
                    <Camera className="w-6 h-6 shrink-0" />
                    <span className="text-xs sm:text-sm font-medium leading-tight">
                      Prendre photo
                    </span>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    aria-label="Prendre une photo avec la caméra"
                    onChange={handleFileInputChange}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 text-[0px] file:absolute file:inset-0 file:w-full file:h-full file:cursor-pointer file:border-0 file:bg-transparent"
                  />
                </div>

                <div className="relative isolate overflow-hidden min-h-[86px] rounded-xl bg-white border border-slate-200 text-slate-900 hover:bg-slate-50 transition-colors">
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-2 py-3.5 text-center pointer-events-none select-none">
                    <ImagePlus className="w-6 h-6 text-[#1D4ED8] shrink-0" />
                    <span className="text-xs sm:text-sm font-medium leading-tight">
                      Galerie photos
                    </span>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    aria-label="Choisir des photos dans la galerie"
                    onChange={handleFileInputChange}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 text-[0px] file:absolute file:inset-0 file:w-full file:h-full file:cursor-pointer file:border-0 file:bg-transparent"
                  />
                </div>

                <div className="relative isolate overflow-hidden min-h-[86px] rounded-xl bg-white border border-slate-200 text-slate-900 hover:bg-slate-50 transition-colors">
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-2 py-3.5 text-center pointer-events-none select-none">
                    <FileText className="w-6 h-6 text-[#1D4ED8] shrink-0" />
                    <span className="text-xs sm:text-sm font-medium leading-tight">
                      Fichier PDF
                    </span>
                  </div>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    multiple
                    aria-label="Choisir un fichier PDF"
                    onChange={handleFileInputChange}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 text-[0px] file:absolute file:inset-0 file:w-full file:h-full file:cursor-pointer file:border-0 file:bg-transparent"
                  />
                </div>
              </div>

              {/* Sélecteur natif visible sans masque, sans filtre ni multiple (compatibilité maximale avec tous les scanners QR et WebViews Android) */}
              <div
                className={`rounded-xl border border-dashed p-3 transition-colors ${
                  isDragging
                    ? 'border-[#1D4ED8] bg-blue-50'
                    : 'border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-medium text-slate-700 mb-2">
                  <Upload className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                  <span>
                    {isDragging
                      ? 'Déposez vos fichiers ici'
                      : 'Sélection directe (photo ou PDF — vous pouvez ajouter plusieurs fichiers un par un)'}
                  </span>
                </div>
                <input
                  type="file"
                  aria-label="Sélectionner une photo ou un PDF directement sur votre appareil"
                  onChange={handleFileInputChange}
                  className="block w-full text-xs text-slate-600 cursor-pointer file:mr-3 file:rounded-lg file:border-0 file:bg-[#1D4ED8] file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-white file:cursor-pointer hover:file:bg-[#1E40AF]"
                />
              </div>

              <p className="text-[11px] text-slate-500">
                Formats acceptés : JPG, PNG, WebP, HEIC et PDF · jusqu’à 10 fichiers (20 Mo max par fichier).
              </p>

              {fileNotice && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                  {fileNotice}
                </div>
              )}

              {selectedFiles.length > 0 && (
                <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {selectedFiles.length === 1
                    ? '1 fichier ajouté — prêt à envoyer'
                    : `${selectedFiles.length} fichiers ajoutés — prêts à envoyer`}
                </p>
              )}

              {selectedFiles.length > 0 && (
                <div className="flex flex-wrap gap-3 pt-1">
                  {selectedFiles.map((item) => {
                    const isPdf =
                      item.file.type === 'application/pdf' ||
                      /\.pdf$/i.test(item.file.name || '');
                    return (
                      <div
                        key={item.id}
                        className="relative w-24 h-24 rounded-xl bg-white border border-slate-200 overflow-hidden flex flex-col items-center justify-center p-2"
                      >
                        {item.previewUrl && !item.previewBroken ? (
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            onError={() =>
                              setSelectedFiles((prev) =>
                                prev.map((f) =>
                                  f.id === item.id ? { ...f, previewBroken: true } : f
                                )
                              )
                            }
                            className="absolute inset-0 w-full h-full object-cover"
                          />
                        ) : (
                          <div className="text-center">
                            {isPdf ? (
                              <FileText className="w-7 h-7 text-[#1D4ED8] mx-auto" />
                            ) : (
                              <ImagePlus className="w-7 h-7 text-[#1D4ED8] mx-auto" />
                            )}
                            <p className="mt-1 text-[10px] text-slate-600 line-clamp-2 break-all leading-tight">
                              {item.file.name}
                            </p>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(item.id)}
                          className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/80 text-white flex items-center justify-center hover:bg-slate-900 cursor-pointer"
                          aria-label={`Retirer ${item.file.name}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <span className="absolute bottom-1 left-1 right-1 px-1 py-0.5 rounded bg-black/60 text-white text-[9px] font-mono truncate text-center tabular-nums">
                          {formatFileSize(item.file.size)}
                        </span>
                      </div>
                    );
                  })}
                  {selectedFiles.length < MAX_FILES && (
                    <div className="relative isolate overflow-hidden w-24 h-24 rounded-xl border border-dashed border-slate-300 bg-white text-slate-500 hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors">
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1 pointer-events-none select-none">
                        <Plus className="w-5 h-5" />
                        <span className="text-[11px] font-medium">Photo</span>
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        aria-label="Ajouter une photo"
                        onChange={handleFileInputChange}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 text-[0px] file:absolute file:inset-0 file:w-full file:h-full file:cursor-pointer file:border-0 file:bg-transparent"
                      />
                    </div>
                  )}
                  {selectedFiles.length < MAX_FILES && (
                    <div className="relative isolate overflow-hidden w-24 h-24 rounded-xl border border-dashed border-slate-300 bg-white text-slate-500 hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors">
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1 pointer-events-none select-none">
                        <FileText className="w-5 h-5" />
                        <span className="text-[11px] font-medium">PDF</span>
                      </div>
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        multiple
                        aria-label="Ajouter un PDF"
                        onChange={handleFileInputChange}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 text-[0px] file:absolute file:inset-0 file:w-full file:h-full file:cursor-pointer file:border-0 file:bg-transparent"
                      />
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Étape 2 : Options d'impression et copies */}
            <section className="space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-xs font-mono font-semibold flex items-center justify-center shrink-0">
                  2
                </span>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Combien de copies et en quelle couleur ?
                </h2>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-5">
                {/* Copies */}
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-900">Nombre de copies</p>
                    <p className="text-xs text-slate-500">Par document envoyé</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setCopies((c) => Math.max(1, c - 1))}
                      className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-800 hover:bg-slate-100 cursor-pointer"
                      aria-label="Retirer une copie"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-10 text-center font-mono text-lg font-semibold text-slate-900 tabular-nums">
                      {copies}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCopies((c) => Math.min(200, c + 1))}
                      className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-800 hover:bg-slate-100 cursor-pointer"
                      aria-label="Ajouter une copie"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Couleur */}
                <div className="space-y-2">
                  <p className="text-sm font-medium text-slate-900">Couleur</p>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setColorMode('bw')}
                      className={`min-h-[44px] text-sm font-medium rounded-md transition-colors cursor-pointer ${
                        colorMode === 'bw'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Noir & Blanc
                    </button>
                    <button
                      type="button"
                      onClick={() => setColorMode('color')}
                      className={`min-h-[44px] text-sm font-medium rounded-md transition-colors cursor-pointer ${
                        colorMode === 'color'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Couleur
                    </button>
                  </div>
                </div>

                {/* Format */}
                <div className="space-y-2">
                  <p className="text-sm font-medium text-slate-900">Format</p>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                    {([
                      ['A4', 'A4'],
                      ['A3', 'A3'],
                      ['ID', 'Photo ID'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setPaperFormat(val)}
                        className={`min-h-[44px] text-sm font-medium rounded-md transition-colors cursor-pointer ${
                          paperFormat === val
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Recto / Recto-verso */}
                {paperFormat !== 'ID' && (
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-slate-900">Faces</p>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setSides('single')}
                        className={`min-h-[44px] text-sm font-medium rounded-md transition-colors cursor-pointer ${
                          sides === 'single'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Recto
                      </button>
                      <button
                        type="button"
                        onClick={() => setSides('duplex')}
                        className={`min-h-[44px] text-sm font-medium rounded-md transition-colors cursor-pointer ${
                          sides === 'duplex'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Recto-verso
                      </button>
                    </div>
                  </div>
                )}

                {/* Finition */}
                <div className="space-y-2">
                  <p className="text-sm font-medium text-slate-900">Finition (optionnelle)</p>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                    {([
                      ['none', 'Aucune'],
                      ['lamination', 'Plastification'],
                      ['binding', 'Reliure'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setFinishing(val)}
                        className={`min-h-[44px] px-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          finishing === val
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Nom client */}
                <div className="space-y-1.5">
                  <label htmlFor="customerName" className="text-sm font-medium text-slate-900 block">
                    Votre prénom ou repère
                  </label>
                  <input
                    id="customerName"
                    type="text"
                    maxLength={60}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ex. Moussa — copie CNIB"
                    className="w-full h-11 px-3.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Confidentialité */}
            <p className="text-xs text-slate-500 flex items-center gap-2 px-1">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              Envoi direct sans WhatsApp. Vos documents sont automatiquement effacés après impression.
            </p>

            {submitError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                {submitError}
              </div>
            )}
          </>
        )}
      </main>

      {/* Barre d'action collée en bas (Zone pouce) */}
      {!sentJob && (
        <div
          className={`${
            embedded ? 'sticky bottom-0' : 'fixed bottom-0 left-0 right-0'
          } bg-white/95 backdrop-blur border-t border-slate-200 p-4 z-20`}
        >
          <div className="max-w-2xl mx-auto flex items-center gap-4">
            <div className="shrink-0">
              <p className="text-[11px] text-slate-500">Total estimé</p>
              <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
                {selectedFiles.length > 0 ? formatFcfa(totalFcfa) : '0 FCFA'}
              </p>
            </div>
            <button
              type="button"
              disabled={selectedFiles.length === 0 || submitting}
              onClick={handleSubmit}
              className="flex-1 h-12 rounded-xl bg-[#1D4ED8] text-white font-medium text-sm inline-flex items-center justify-center gap-2 hover:bg-[#1E40AF] disabled:bg-slate-200 disabled:text-slate-500 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Envoi en cours...' : 'Envoyer au secrétariat'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
