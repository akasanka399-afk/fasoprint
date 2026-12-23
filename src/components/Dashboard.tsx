import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Check,
  Download,
  ExternalLink,
  Eye,
  FileText,
  HelpCircle,
  Inbox,
  KeyRound,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  Phone,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  LivePrintFile,
  LivePrintJob,
  PaymentMethod,
  PosCategory,
  PosSale,
  PrintRecord,
  PublicShop,
  Shop,
} from '../types';
import {
  BURKINA_CITIES,
  PAYMENT_LABELS,
  POS_CATEGORY_LABELS,
  STATUS_LABELS,
} from '../types';
import {
  fetchPrintRecords,
  loadOrCreateShopSubscription,
  redeemAccessCodeAtomic,
  savePrintRecord,
  updateShopSettings,
} from '../lib/firebase';
import {
  sqlCreatePosSales,
  sqlDeletePosSale,
  sqlFetchPosSales,
  sqlFetchPrintRecords,
  sqlLoadOwnerSubscription,
  sqlRedeemAccessCode,
  sqlSavePrintRecord,
  sqlUpdateOwnerShop,
} from '../lib/sql-api';
import {
  PLAN_META,
  PLATFORM_ADMIN_EMAIL,
  SUB_STATUS_LABELS,
  SUPPORT_PHONES,
  SUPPORT_PHONES_DISPLAY,
  formatShortDateFr,
  type PlatformSubscription,
} from '../lib/plans';
import {
  formatDateShort,
  formatFcfa,
  formatFileSize,
  formatTimeShort,
  generatePin,
} from '../lib/pricing';
import { useTripleClick } from '../hooks/useTripleClick';
import { PosterPanel } from './PosterPanel';
import { CustomerSenderPage } from './CustomerSenderPage';
import { HelpModal } from './HelpModal';
import { PosPanel } from './PosPanel';
import { PWAInstallButton } from './PWAInstallButton';

type TabKey = 'queue' | 'poster' | 'ledger' | 'settings';

interface DashboardProps {
  user: User | null;
  shop: Shop;
  isDemo: boolean;
  sessionCode?: string | null;
  onShopUpdated: (next: Shop) => void;
  onSignOut: () => void;
  onSignInFromDemo: () => void;
  onOpenAdmin: () => void;
}

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Audio ignoré si bloqué par le navigateur
  }
}

export function Dashboard({
  user,
  shop,
  isDemo,
  sessionCode,
  onShopUpdated,
  onSignOut,
  onSignInFromDemo,
  onOpenAdmin,
}: DashboardProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('queue');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);

  const [jobs, setJobs] = useState<LivePrintJob[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'queued' | 'printed'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [previewJob, setPreviewJob] = useState<LivePrintJob | null>(null);
  const [previewFileIndex, setPreviewFileIndex] = useState(0);
  const [senderModalOpen, setSenderModalOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const [records, setRecords] = useState<PrintRecord[]>([]);
  const [posSales, setPosSales] = useState<PosSale[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [ledgerFilter, setLedgerFilter] = useState<'all' | PaymentMethod>('all');
  const [ledgerSourceFilter, setLedgerSourceFilter] = useState<'all' | 'print' | 'pos'>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [confirmDeleteSaleId, setConfirmDeleteSaleId] = useState<string | null>(null);

  const [selectedPayment, setSelectedPayment] = useState<PaymentMethod>('cash');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [printingFileId, setPrintingFileId] = useState<string | null>(null);
  const [printImageAsset, setPrintImageAsset] = useState<{
    url: string;
    name: string;
    isBlob: boolean;
  } | null>(null);
  const [printNotice, setPrintNotice] = useState<{
    type: 'info' | 'error';
    text: string;
    file?: LivePrintFile;
  } | null>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement | null>(null);
  const previewImgRef = useRef<HTMLImageElement | null>(null);
  const printImgRef = useRef<HTMLImageElement | null>(null);
  const activePrintCleanupRef = useRef<(() => void) | null>(null);

  // Formulaire paramètres
  const [draft, setDraft] = useState(shop);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  // Abonnement & code d'accès
  const [subscription, setSubscription] = useState<PlatformSubscription | null>(null);
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [redeemingCode, setRedeemingCode] = useState(false);
  const [redeemFeedback, setRedeemFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  const handleAdminTripleClick = useTripleClick(onOpenAdmin);
  const isPlatformAdmin = Boolean(
    !isDemo && user && (user.email || '').toLowerCase() === PLATFORM_ADMIN_EMAIL
  );

  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    setDraft(shop);
  }, [shop]);

  const publicShopCard: PublicShop = useMemo(
    () => ({
      ownerId: shop.ownerId,
      shopId: shop.id,
      shopCode: shop.shopCode,
      name: shop.name,
      city: shop.city,
      district: shop.district,
      pin: shop.pin,
      bwA4Price: shop.bwA4Price,
      colorA4Price: shop.colorA4Price,
      bwA3Price: shop.bwA3Price,
      colorA3Price: shop.colorA3Price,
      idPhotoPrice: shop.idPhotoPrice,
      laminationPrice: shop.laminationPrice,
      bindingPrice: shop.bindingPrice,
    }),
    [shop]
  );

  // Synchroniser le shop actif sur le serveur relais pour que les scans QR répondent instantanément
  useEffect(() => {
    void fetch('/api/shops/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(publicShopCard),
    }).catch(() => {});
  }, [publicShopCard]);

  // Charger l'historique et les ventes POS pour un compte connecté (Google ou code d'accès)
  useEffect(() => {
    if (isDemo) return;
    let active = true;
    setRecordsLoading(true);
    Promise.all([
      sqlFetchPrintRecords(200, 0)
        .then((res) => res.records)
        .catch(() => (user ? fetchPrintRecords(user.uid, shop.id) : ([] as PrintRecord[]))),
      sqlFetchPosSales(200, 0)
        .then((res) => res.sales)
        .catch(() => [] as PosSale[]),
    ])
      .then(([recordList, salesList]) => {
        if (!active) return;
        setRecords(recordList);
        setPosSales(salesList);
      })
      .catch((err) => {
        console.error('Erreur chargement historique:', err);
      })
      .finally(() => {
        if (active) setRecordsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isDemo, user, shop.id]);

  // Charger l'abonnement actif du secrétariat
  const shopRef = useRef(shop);
  shopRef.current = shop;
  useEffect(() => {
    let active = true;
    const currentShop = shopRef.current;
    if (isDemo) {
      fetch('/api/admin/subscriptions')
        .then((res) => res.json())
        .then((data: { subscriptions?: PlatformSubscription[] }) => {
          if (!active) return;
          const match =
            data.subscriptions?.find((s) => s.shopId === currentShop.id) ||
            data.subscriptions?.[0] ||
            null;
          setSubscription(match);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
    sqlLoadOwnerSubscription()
      .then((sub) => {
        if (active) setSubscription(sub);
      })
      .catch(() =>
        user
          ? loadOrCreateShopSubscription(currentShop).then((sub) => {
              if (active) setSubscription(sub);
            })
          : undefined
      )
      .catch((err) => {
        console.error('Erreur chargement abonnement:', err);
      });
    return () => {
      active = false;
    };
  }, [isDemo, user, shop.id]);

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = accessCodeInput.trim().toUpperCase();
    if (!cleaned) return;
    setRedeemingCode(true);
    setRedeemFeedback(null);
    try {
      if (isDemo) {
        const res = await fetch('/api/access-codes/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: cleaned,
            shopId: shop.id,
            shopName: shop.name,
          }),
        });
        const data = (await res.json()) as {
          subscription?: PlatformSubscription;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Activation impossible.');
        if (data.subscription) setSubscription(data.subscription);
        setAccessCodeInput('');
        setRedeemFeedback({
          type: 'ok',
          text: `Code ${cleaned} activé avec succès.`,
        });
      } else {
        let nextSub: PlatformSubscription;
        try {
          nextSub = await sqlRedeemAccessCode(cleaned);
        } catch (sqlErr) {
          // Si le code n'existe que dans l'ancien stockage, tenter Firestore (compte Google uniquement)
          if (user && sqlErr instanceof Error && /introuvable/i.test(sqlErr.message)) {
            const currentSub = subscription || (await loadOrCreateShopSubscription(shop));
            const result = await redeemAccessCodeAtomic(shop, currentSub, cleaned);
            nextSub = result.subscription;
          } else {
            throw sqlErr;
          }
        }
        setSubscription(nextSub);
        setAccessCodeInput('');
        setRedeemFeedback({
          type: 'ok',
          text: `Forfait ${PLAN_META[nextSub.plan].label} activé jusqu’au ${formatShortDateFr(nextSub.expiresAtIso)}.`,
        });
      }
    } catch (err) {
      setRedeemFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Code invalide ou déjà utilisé.',
      });
    } finally {
      setRedeemingCode(false);
    }
  };

  // Connexion WebSocket temps réel (avec reconnexion automatique et gestion idempotente)
  useEffect(() => {
    let closedByUser = false;
    let reconnectTimer: number | null = null;
    let ws: WebSocket | null = null;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws?shopCode=${encodeURIComponent(
        shop.shopCode
      )}`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as
            | { type: 'jobs:init'; jobs: LivePrintJob[] }
            | { type: 'job:created'; job: LivePrintJob }
            | { type: 'job:updated'; job: LivePrintJob }
            | { type: 'job:deleted'; jobId: string };

          if (msg.type === 'jobs:init') {
            setJobs(msg.jobs);
          } else if (msg.type === 'job:created') {
            setJobs((prev) => {
              if (prev.some((j) => j.id === msg.job.id)) return prev;
              if (soundEnabledRef.current) playNotificationChime();
              return [msg.job, ...prev];
            });
          } else if (msg.type === 'job:updated') {
            setJobs((prev) =>
              prev.map((j) => (j.id === msg.job.id ? msg.job : j))
            );
            setPreviewJob((curr) => (curr?.id === msg.job.id ? msg.job : curr));
          } else if (msg.type === 'job:deleted') {
            setJobs((prev) => prev.filter((j) => j.id !== msg.jobId));
            setPreviewJob((curr) => (curr?.id === msg.jobId ? null : curr));
          }
        } catch {
          // Ignorer trames invalides
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();
    return () => {
      closedByUser = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [shop.shopCode]);

  const handleMarkPrintedAndPaid = useCallback(
    async (job: LivePrintJob, paymentMethod: PaymentMethod) => {
      setActionBusyId(job.id);
      try {
        const res = await fetch(`/api/print-jobs/${encodeURIComponent(job.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'printed',
            paymentMethod,
            autoDelete: shop.autoDeleteAfterPrint,
          }),
        });
        if (!res.ok) throw new Error('Échec mise à jour de la tâche.');
        const data = (await res.json()) as { job: LivePrintJob };

        const summary = job.files.map((f) => f.originalName).join(', ').slice(0, 200);
        if (!isDemo) {
          const payload = {
            jobCode: job.jobCode,
            customerName: job.customerName,
            fileCount: Math.max(1, job.files.length),
            fileNamesSummary: summary || 'Document',
            copies: job.copies,
            colorMode: job.colorMode,
            paperFormat: job.paperFormat,
            sides: job.sides,
            finishing: job.finishing,
            amountFcfa: job.amountFcfa,
            status: 'printed' as const,
            paymentMethod,
            source: job.source,
          };
          const saved = await sqlSavePrintRecord(payload).catch((err) => {
            if (user) return savePrintRecord(shop, payload);
            throw err;
          });
          setRecords((prev) => [saved, ...prev]);
        } else {
          setRecords((prev) => {
            if (prev.some((r) => r.jobCode === job.jobCode)) return prev;
            return [
              {
                id: `demo_${job.id}`,
                ownerId: shop.ownerId,
                shopId: shop.id,
                jobCode: job.jobCode,
                customerName: job.customerName,
                fileCount: Math.max(1, job.files.length),
                fileNamesSummary: summary || 'Document',
                copies: job.copies,
                colorMode: job.colorMode,
                paperFormat: job.paperFormat,
                sides: job.sides,
                finishing: job.finishing,
                amountFcfa: job.amountFcfa,
                status: 'printed',
                paymentMethod,
                source: job.source,
                createdAtIso: new Date().toISOString(),
              },
              ...prev,
            ];
          });
        }

        if (previewJob?.id === job.id) {
          setPreviewJob(data.job);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setActionBusyId(null);
      }
    },
    [shop, isDemo, user, previewJob]
  );

  const handleShredFiles = async (job: LivePrintJob) => {
    setActionBusyId(job.id);
    try {
      await fetch(`/api/print-jobs/${encodeURIComponent(job.id)}/files`, {
        method: 'DELETE',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancelJob = async (job: LivePrintJob) => {
    setActionBusyId(job.id);
    try {
      await fetch(`/api/print-jobs/${encodeURIComponent(job.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled', autoDelete: true }),
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const activePreviewFile = useMemo(() => {
    if (!previewJob || previewJob.filesDeleted) return null;
    return previewJob.files[previewFileIndex] || previewJob.files[0] || null;
  }, [previewJob, previewFileIndex]);

  useEffect(() => {
    if (!activePreviewFile) return;
    const isImage =
      activePreviewFile.mimeType.startsWith('image/') ||
      /\.(jpe?g|png|webp|gif)$/i.test(activePreviewFile.originalName);
    if (isImage) {
      setPrintImageAsset((prev) => {
        if (prev?.isBlob) URL.revokeObjectURL(prev.url);
        return { url: activePreviewFile.url, name: activePreviewFile.originalName, isBlob: false };
      });
    }
  }, [activePreviewFile]);

  useEffect(() => {
    return () => {
      activePrintCleanupRef.current?.();
    };
  }, []);

  const triggerMainWindowPrint = useCallback((mode: 'job' | 'poster', onDone?: () => void) => {
    document.body.dataset.printMode = mode;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      delete document.body.dataset.printMode;
      window.removeEventListener('afterprint', cleanup);
      onDone?.();
    };
    window.addEventListener('afterprint', cleanup);
    activePrintCleanupRef.current = cleanup;
    window.setTimeout(cleanup, 60000);
    window.print();
  }, []);

  const handleOpenPrintFile = useCallback(
    async (file: LivePrintFile, options?: { fromPreview?: boolean }) => {
      setPrintNotice(null);
      const lowerName = file.originalName.toLowerCase();
      const isPdf = file.mimeType === 'application/pdf' || lowerName.endsWith('.pdf');
      const isImage =
        file.mimeType.startsWith('image/') ||
        /\.(jpe?g|png|webp|gif)$/i.test(lowerName);
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

      // 1) IMAGE : utiliser window.print() avec le conteneur dédié #printable-job
      if (isImage) {
        if (
          options?.fromPreview &&
          previewImgRef.current?.complete &&
          previewImgRef.current.naturalWidth > 0 &&
          printImageAsset?.url === file.url &&
          printImgRef.current?.complete
        ) {
          try {
            triggerMainWindowPrint('job');
            setPrintNotice({
              type: 'info',
              text: `Fenêtre d’impression ouverte pour « ${file.originalName} ». Si rien ne s’affiche, utilisez « Ouvrir » ou « Télécharger ».`,
              file,
            });
            return;
          } catch {
            // Repli ci-dessous
          }
        }

        setPrintingFileId(file.id);
        try {
          const res = await fetch(file.url, { cache: 'no-store' });
          if (!res.ok) {
            throw new Error(
              res.status === 404
                ? 'Ce fichier a été supprimé ou n’est plus disponible sur le serveur.'
                : 'Impossible de charger ce fichier pour l’impression.'
            );
          }
          const blob = await res.blob();
          const blobUrl = URL.createObjectURL(blob);

          setPrintImageAsset((prev) => {
            if (prev?.isBlob) URL.revokeObjectURL(prev.url);
            return { url: blobUrl, name: file.originalName, isBlob: true };
          });

          await new Promise<void>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Image illisible pour l’impression.'));
            img.src = blobUrl;
          });

          // Laisser React peindre <img src={blobUrl} /> dans #printable-job
          await new Promise<void>((resolve) =>
            window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
          );

          triggerMainWindowPrint('job', () => {
            URL.revokeObjectURL(blobUrl);
            setPrintImageAsset((curr) => (curr?.url === blobUrl ? null : curr));
          });

          setPrintNotice({
            type: 'info',
            text: `Fenêtre d’impression ouverte pour « ${file.originalName} ». Si la boîte de dialogue ne s’affiche pas, utilisez « Ouvrir » ou « Télécharger ».`,
            file,
          });
        } catch (err) {
          setPrintNotice({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Impossible de lancer l’impression de cette image.',
            file,
          });
        } finally {
          setPrintingFileId(null);
        }
        return;
      }

      // 2) PDF : impression directe sur bureau ou ouverture/téléchargement sur mobile
      if (isPdf) {
        if (isMobile) {
          setPrintNotice({
            type: 'info',
            text: `Sur téléphone, ouvrez ou téléchargez « ${file.originalName} » pour l’imprimer via votre imprimante ou service d’impression.`,
            file,
          });
          return;
        }

        // Essai synchrone sur l'aperçu PDF déjà chargé (préserve le geste utilisateur)
        if (options?.fromPreview && pdfIframeRef.current?.contentWindow) {
          try {
            pdfIframeRef.current.contentWindow.focus();
            pdfIframeRef.current.contentWindow.print();
            setPrintNotice({
              type: 'info',
              text: `Impression demandée pour « ${file.originalName} ». Si rien ne s’affiche, cliquez sur « Ouvrir » ou « Télécharger » puis imprimez (Ctrl+P).`,
              file,
            });
            return;
          } catch {
            // Repli iframe blob ci-dessous
          }
        }

        setPrintingFileId(file.id);
        try {
          const res = await fetch(file.url, { cache: 'no-store' });
          if (!res.ok) {
            throw new Error(
              res.status === 404
                ? 'Ce PDF a été supprimé ou n’est plus disponible sur le serveur.'
                : 'Impossible de charger ce PDF pour l’impression.'
            );
          }
          const rawBlob = await res.blob();
          const pdfBlob =
            rawBlob.type === 'application/pdf'
              ? rawBlob
              : new Blob([rawBlob], { type: 'application/pdf' });
          const blobUrl = URL.createObjectURL(pdfBlob);

          // Iframe plein écran quasi invisible (évite le blocage Chrome des iframes 0x0)
          const iframe = document.createElement('iframe');
          iframe.style.position = 'fixed';
          iframe.style.inset = '0';
          iframe.style.width = '100vw';
          iframe.style.height = '100vh';
          iframe.style.border = '0';
          iframe.style.opacity = '0.01';
          iframe.style.pointerEvents = 'none';
          iframe.style.zIndex = '-1';
          iframe.setAttribute('aria-hidden', 'true');

          let removed = false;
          const cleanupIframe = () => {
            if (removed) return;
            removed = true;
            iframe.remove();
            URL.revokeObjectURL(blobUrl);
          };

          iframe.onload = () => {
            window.setTimeout(() => {
              try {
                iframe.contentWindow?.focus();
                iframe.contentWindow?.print();
              } catch {
                setPrintNotice({
                  type: 'error',
                  text: `Votre navigateur bloque l’impression intégrée de « ${file.originalName} ». Cliquez sur « Ouvrir » ou « Télécharger » puis imprimez (Ctrl+P).`,
                  file,
                });
              }
              window.setTimeout(cleanupIframe, 60000);
            }, 300);
          };

          iframe.src = blobUrl;
          document.body.appendChild(iframe);
          setPrintNotice({
            type: 'info',
            text: `Impression demandée pour « ${file.originalName} ». Si rien ne s’affiche, cliquez sur « Ouvrir » ou « Télécharger » puis imprimez (Ctrl+P).`,
            file,
          });
        } catch (err) {
          setPrintNotice({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Impossible de lancer l’impression de ce PDF.',
            file,
          });
        } finally {
          setPrintingFileId(null);
        }
        return;
      }

      // 3) Autre type : proposer ouverture / téléchargement
      setPrintNotice({
        type: 'info',
        text: `Ouvrez ou téléchargez « ${file.originalName} » pour l’imprimer.`,
        file,
      });
    },
    [printImageAsset?.url, triggerMainWindowPrint]
  );

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsFeedback(null);
    try {
      if (isDemo) {
        const updated: Shop = {
          ...shop,
          name: draft.name.trim() || shop.name,
          city: draft.city.trim() || shop.city,
          district: draft.district.trim() || shop.district,
          pin: /^[0-9]{6}$/.test(draft.pin) ? draft.pin : shop.pin,
          phoneDisplay: draft.phoneDisplay.trim(),
          autoDeleteAfterPrint: draft.autoDeleteAfterPrint,
          bwA4Price: Math.max(0, Number(draft.bwA4Price)),
          colorA4Price: Math.max(0, Number(draft.colorA4Price)),
          bwA3Price: Math.max(0, Number(draft.bwA3Price)),
          colorA3Price: Math.max(0, Number(draft.colorA3Price)),
          idPhotoPrice: Math.max(0, Number(draft.idPhotoPrice)),
          laminationPrice: Math.max(0, Number(draft.laminationPrice)),
          bindingPrice: Math.max(0, Number(draft.bindingPrice)),
        };
        onShopUpdated(updated);
        setSettingsFeedback({
          type: 'ok',
          text: 'Paramètres appliqués à la démo en direct. Connectez-vous avec Google pour les sauvegarder durablement.',
        });
      } else {
        const updated = await sqlUpdateOwnerShop({
          name: draft.name,
          city: draft.city,
          district: draft.district,
          pin: draft.pin,
          phoneDisplay: draft.phoneDisplay,
          autoDeleteAfterPrint: draft.autoDeleteAfterPrint,
          bwA4Price: Number(draft.bwA4Price),
          colorA4Price: Number(draft.colorA4Price),
          bwA3Price: Number(draft.bwA3Price),
          colorA3Price: Number(draft.colorA3Price),
          idPhotoPrice: Number(draft.idPhotoPrice),
          laminationPrice: Number(draft.laminationPrice),
          bindingPrice: Number(draft.bindingPrice),
        }).catch((err) => {
          if (user) return updateShopSettings(shop, draft);
          throw err;
        });
        onShopUpdated(updated);
        setSettingsFeedback({
          type: 'ok',
          text: 'Paramètres et tarifs FCFA enregistrés avec succès.',
        });
      }
    } catch (err) {
      setSettingsFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreatePosSales = useCallback(
    async (
      paymentMethod: PaymentMethod,
      items: {
        category: PosCategory;
        label: string;
        quantity: number;
        unitPriceFcfa: number;
      }[]
    ): Promise<PosSale[]> => {
      if (isDemo) {
        const ticketCode = `V-${Math.floor(100 + Math.random() * 900)}`;
        const nowIso = new Date().toISOString();
        const created: PosSale[] = items.map((item, idx) => ({
          id: `demo_pos_${Date.now()}_${idx}`,
          ownerId: shop.ownerId,
          shopId: shop.id,
          ticketCode,
          category: item.category,
          label: item.label,
          quantity: item.quantity,
          unitPriceFcfa: item.unitPriceFcfa,
          totalFcfa: item.quantity * item.unitPriceFcfa,
          paymentMethod,
          createdAtIso: nowIso,
        }));
        setPosSales((prev) => [...created, ...prev]);
        return created;
      }
      const created = await sqlCreatePosSales(paymentMethod, items);
      setPosSales((prev) => [...created, ...prev]);
      return created;
    },
    [isDemo, shop.ownerId, shop.id]
  );

  const handleDeletePosSale = useCallback(
    async (saleId: string) => {
      if (confirmDeleteSaleId !== saleId) {
        setConfirmDeleteSaleId(saleId);
        return;
      }
      setConfirmDeleteSaleId(null);
      if (isDemo) {
        setPosSales((prev) => prev.filter((s) => s.id !== saleId));
        return;
      }
      try {
        await sqlDeletePosSale(saleId);
        setPosSales((prev) => prev.filter((s) => s.id !== saleId));
      } catch (err) {
        console.error('Erreur suppression vente POS:', err);
      }
    },
    [confirmDeleteSaleId, isDemo]
  );

  const unifiedLedger = useMemo(() => {
    const printItems = records
      .filter((r) => r.status === 'printed')
      .map((r) => ({
        kind: 'print' as const,
        id: r.id,
        ticketCode: r.jobCode,
        createdAtIso: r.createdAtIso || '',
        title: r.customerName,
        detail: `${r.paperFormat} · ${r.colorMode === 'color' ? 'Couleur' : 'N&B'} · ${r.copies} ex.`,
        quantity: r.copies,
        unitPriceFcfa: r.copies > 0 ? Math.round(r.amountFcfa / r.copies) : r.amountFcfa,
        paymentMethod: r.paymentMethod,
        amountFcfa: r.amountFcfa,
      }));

    const posItems = posSales.map((s) => ({
      kind: 'pos' as const,
      id: s.id,
      ticketCode: s.ticketCode,
      createdAtIso: s.createdAtIso,
      title: s.label,
      detail: `${POS_CATEGORY_LABELS[s.category]} · ${s.quantity} × ${formatFcfa(s.unitPriceFcfa)}`,
      quantity: s.quantity,
      unitPriceFcfa: s.unitPriceFcfa,
      paymentMethod: s.paymentMethod,
      amountFcfa: s.totalFcfa,
    }));

    return [...printItems, ...posItems].sort(
      (a, b) =>
        new Date(b.createdAtIso || 0).getTime() - new Date(a.createdAtIso || 0).getTime()
    );
  }, [records, posSales]);

  const filteredLedger = useMemo(() => {
    return unifiedLedger.filter((entry) => {
      if (ledgerSourceFilter !== 'all' && entry.kind !== ledgerSourceFilter) return false;
      if (ledgerFilter !== 'all' && entry.paymentMethod !== ledgerFilter) return false;
      if (ledgerSearch.trim()) {
        const q = ledgerSearch.toLowerCase();
        return (
          entry.ticketCode.toLowerCase().includes(q) ||
          entry.title.toLowerCase().includes(q) ||
          entry.detail.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [unifiedLedger, ledgerSourceFilter, ledgerFilter, ledgerSearch]);

  const handleExportCsv = () => {
    const header = [
      'Ticket',
      'Source',
      'Date',
      'Client / Libellé',
      'Détail',
      'Quantité',
      'Prix unitaire (FCFA)',
      'Montant (FCFA)',
      'Paiement',
    ];
    const rows = filteredLedger.map((entry) => [
      entry.ticketCode,
      entry.kind === 'pos' ? 'POS / Autre' : 'Impression QR',
      entry.createdAtIso ? formatDateShort(entry.createdAtIso) : '',
      `"${entry.title.replace(/"/g, '""')}"`,
      `"${entry.detail.replace(/"/g, '""')}"`,
      String(entry.quantity),
      String(entry.unitPriceFcfa),
      String(entry.amountFcfa),
      PAYMENT_LABELS[entry.paymentMethod],
    ]);
    const csv = [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `caisse-${shop.shopCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const queuedCount = jobs.filter((j) => j.status === 'queued' || j.status === 'printing').length;

  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (statusFilter === 'queued' && job.status !== 'queued' && job.status !== 'printing') {
        return false;
      }
      if (statusFilter === 'printed' && job.status !== 'printed') {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          job.jobCode.toLowerCase().includes(q) ||
          job.customerName.toLowerCase().includes(q) ||
          job.files.some((f) => f.originalName.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [jobs, statusFilter, searchQuery]);

  const ledgerStats = useMemo(() => {
    const total = unifiedLedger.reduce((sum, r) => sum + r.amountFcfa, 0);
    const mobileMoney = unifiedLedger
      .filter((r) => ['orange_money', 'moov_money', 'wave'].includes(r.paymentMethod))
      .reduce((sum, r) => sum + r.amountFcfa, 0);

    const byMethod: { name: string; montant: number }[] = [
      {
        name: 'Espèces',
        montant: unifiedLedger
          .filter((r) => r.paymentMethod === 'cash')
          .reduce((s, r) => s + r.amountFcfa, 0),
      },
      {
        name: 'Orange Money',
        montant: unifiedLedger
          .filter((r) => r.paymentMethod === 'orange_money')
          .reduce((s, r) => s + r.amountFcfa, 0),
      },
      {
        name: 'Moov Money',
        montant: unifiedLedger
          .filter((r) => r.paymentMethod === 'moov_money')
          .reduce((s, r) => s + r.amountFcfa, 0),
      },
      {
        name: 'Wave',
        montant: unifiedLedger
          .filter((r) => r.paymentMethod === 'wave')
          .reduce((s, r) => s + r.amountFcfa, 0),
      },
    ];

    return {
      total,
      count: unifiedLedger.length,
      average: unifiedLedger.length > 0 ? Math.round(total / unifiedLedger.length) : 0,
      mobileShare: total > 0 ? Math.round((mobileMoney / total) * 100) : 0,
      byMethod,
    };
  }, [unifiedLedger]);

  const navItems: { id: TabKey; label: string; icon: typeof Inbox; count?: number }[] = [
    { id: 'queue', label: 'File d’impression', icon: Inbox, count: queuedCount },
    { id: 'poster', label: 'Mon QR & Affiche', icon: QrCode },
    { id: 'ledger', label: 'Caisse & Historique', icon: BarChart3 },
    { id: 'settings', label: 'Tarifs & Paramètres', icon: Settings },
  ];

  const activeTitle = navItems.find((n) => n.id === activeTab)?.label ?? '';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Sidebar desktop */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span
            onClick={handleAdminTripleClick}
            className="font-display text-xl font-bold tracking-tight text-slate-900 select-none cursor-default touch-manipulation"
          >
            FasoPrint
          </span>
        </div>

        <div className="px-4 py-4 border-b border-slate-100">
          <p className="text-sm font-semibold text-slate-900 truncate">{shop.name}</p>
          <p className="text-xs text-slate-500 truncate mt-0.5">
            {shop.district} · {shop.city}
          </p>
          <p className="text-[11px] font-mono text-[#1D4ED8] mt-1 tabular-nums">
            {shop.shopCode} · PIN {shop.pin}
          </p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5">
          <PWAInstallButton variant="compact" />
          {isPlatformAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Administration
            </button>
          )}
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#1D4ED8]" />
            Aide à l’utilisation
          </button>
          {isDemo && (
            <button
              type="button"
              onClick={onSignInFromDemo}
              className="w-full py-2 px-3 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
            >
              Sauvegarder avec Google
            </button>
          )}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Gérant'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <img
                  src="/src/assets/images/avatar_gerant_bf_1797945035457.jpg"
                  alt="Compte démo"
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 truncate">
                  {sessionCode
                    ? 'Accès par code'
                    : user?.displayName || 'Mode aperçu'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {isDemo
                    ? 'Non connecté'
                    : sessionCode
                      ? sessionCode
                      : 'Compte vérifié'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              title={isDemo ? 'Retour à l’accueil' : 'Se déconnecter'}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Menu mobile drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span
                onClick={() => {
                  handleAdminTripleClick();
                }}
                className="font-display text-lg font-bold text-slate-900 select-none cursor-default touch-manipulation"
              >
                FasoPrint
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span className="font-mono text-xs font-semibold tabular-nums">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2">
              <PWAInstallButton variant="compact" />
              {isPlatformAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAdmin();
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-blue-200 rounded-lg cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Administration
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setHelpOpen(true);
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 text-[#1D4ED8]" />
                Aide à l’utilisation
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                {isDemo ? 'Quitter l’aperçu' : 'Se déconnecter'}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Contenu principal */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-10 h-10 -ml-2 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Ouvrir le menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1
                onClick={handleAdminTripleClick}
                className="font-display text-lg font-semibold text-slate-900 truncate select-none cursor-default touch-manipulation"
              >
                {activeTitle}
              </h1>
              <p className="text-[11px] text-slate-500 truncate">
                {wsConnected ? 'Réception temps réel active' : 'Reconnexion en cours...'}
                {isDemo ? ' · Mode aperçu' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              title="Aide à l’utilisation"
              aria-label="Aide à l’utilisation"
              className="w-10 h-10 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? 'Désactiver le bip sonore' : 'Activer le bip sonore'}
              className="w-10 h-10 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setSenderModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span className="hidden sm:inline">Tester envoi client</span>
              <span className="sm:hidden">Envoyer</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {printNotice && !previewJob && (
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                printNotice.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-[#EFF6FF] border-blue-200 text-slate-800'
              }`}
            >
              <span className="leading-relaxed">{printNotice.text}</span>
              <div className="flex items-center gap-2 shrink-0">
                {printNotice.file && (
                  <>
                    <a
                      href={printNotice.file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-slate-200 text-slate-700 font-medium hover:bg-slate-50"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Ouvrir
                    </a>
                    <a
                      href={`${printNotice.file.url}?download=1`}
                      download={printNotice.file.originalName}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1D4ED8] text-white font-medium hover:bg-[#1E40AF]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Télécharger
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setPrintNotice(null)}
                  aria-label="Fermer le message"
                  className="p-1 rounded hover:bg-black/5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* ONGLET 1 : FILE D'IMPRESSION EN DIRECT */}
          {activeTab === 'queue' && (
            <div className="space-y-5">
              {/* Barre filtres + recherche */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
                  {([
                    ['all', `Toutes (${jobs.length})`],
                    ['queued', `En attente (${queuedCount})`],
                    ['printed', `Imprimées`],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStatusFilter(key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        statusFilter === key
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher ticket, nom ou fichier..."
                    className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              {filteredJobs.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
                  <div className="w-12 h-12 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center mx-auto">
                    <QrCode className="w-6 h-6" />
                  </div>
                  <div className="max-w-md mx-auto">
                    <h2 className="font-display text-lg font-semibold text-slate-900">
                      Aucun fichier en attente
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Dès qu’un client scanne votre affiche QR code ({shop.shopCode}) et envoie une photo ou un PDF, sa demande apparaît instantanément ici.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setSenderModalOpen(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
                    >
                      Simuler un envoi client
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('poster')}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      Voir l’affiche QR
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4">Ticket</th>
                          <th className="py-3 px-4">Client & fichiers</th>
                          <th className="py-3 px-4">Réglages</th>
                          <th className="py-3 px-4 text-right">Montant</th>
                          <th className="py-3 px-4">État</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredJobs.map((job) => (
                          <tr key={job.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <p className="font-mono font-semibold text-slate-900 tabular-nums">
                                {job.jobCode}
                              </p>
                              <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                                {formatTimeShort(job.createdAt)}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 min-w-[200px]">
                              <p className="font-medium text-slate-900 truncate max-w-[220px]">
                                {job.customerName}
                              </p>
                              <p className="text-xs text-slate-500 truncate max-w-[260px]">
                                {job.filesDeleted
                                  ? 'Fichiers supprimés (confidentialité)'
                                  : `${job.files.length} fichier(s) · ${job.files
                                      .map((f) => f.originalName)
                                      .join(', ')}`}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600 tabular-nums">
                              {job.paperFormat} · {job.colorMode === 'color' ? 'Couleur' : 'N&B'} ·{' '}
                              {job.sides === 'duplex' ? 'R/V' : 'Recto'} · {job.copies} ex.
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono font-semibold text-slate-900 tabular-nums">
                              {formatFcfa(job.amountFcfa)}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                              <span
                                className={
                                  job.status === 'printed'
                                    ? 'text-emerald-700 font-medium'
                                    : job.status === 'cancelled'
                                      ? 'text-red-600 font-medium'
                                      : 'text-amber-700 font-medium'
                                }
                              >
                                {STATUS_LABELS[job.status]}
                              </span>
                              {job.paymentMethod !== 'unpaid' && (
                                <span className="text-slate-400">
                                  {' '}
                                  · {PAYMENT_LABELS[job.paymentMethod]}
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewJob(job);
                                    setPreviewFileIndex(0);
                                    setSelectedPayment(
                                      job.paymentMethod === 'unpaid' ? 'cash' : job.paymentMethod
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Ouvrir
                                </button>
                                {!job.filesDeleted && job.files[0] && (
                                  <button
                                    type="button"
                                    disabled={printingFileId === job.files[0].id}
                                    onClick={() => handleOpenPrintFile(job.files[0])}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] cursor-pointer disabled:opacity-60"
                                  >
                                    {printingFileId === job.files[0].id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Printer className="w-3.5 h-3.5" />
                                    )}
                                    {printingFileId === job.files[0].id ? 'Chargement…' : 'Imprimer'}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ONGLET 2 : QR & AFFICHE IMPRIMABLE */}
          {activeTab === 'poster' && (
            <PosterPanel
              shop={publicShopCard}
              onOpenSenderPreview={() => setSenderModalOpen(true)}
            />
          )}

          {/* ONGLET 3 : CAISSE & HISTORIQUE */}
          {activeTab === 'ledger' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                <div className="p-5">
                  <p className="text-xs text-slate-500">Recette encaissée</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                    {formatFcfa(ledgerStats.total)}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">Transactions</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                    {ledgerStats.count}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">Panier moyen</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                    {formatFcfa(ledgerStats.average)}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">Part Mobile Money</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                    {ledgerStats.mobileShare} %
                  </p>
                </div>
              </div>

              {/* Caisse rapide (POS) pour photocopies, articles et autres services */}
              <PosPanel shop={shop} onSubmitSale={handleCreatePosSales} />

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
                  Répartition par mode de paiement (FCFA)
                </h2>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={ledgerStats.byMethod} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        formatter={(value: unknown) => [formatFcfa(Number(value)), 'Montant']}
                        contentStyle={{
                          borderRadius: '8px',
                          border: '1px solid #E2E8F0',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="montant" fill="#1D4ED8" radius={[6, 6, 0, 0]} maxBarSize={56} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                    {([
                      ['all', 'Tout'],
                      ['print', 'Impressions QR'],
                      ['pos', 'POS / Autres'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setLedgerSourceFilter(key)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          ledgerSourceFilter === key
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                    {([
                      ['all', 'Tous'],
                      ['cash', 'Espèces'],
                      ['orange_money', 'Orange'],
                      ['moov_money', 'Moov'],
                      ['wave', 'Wave'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setLedgerFilter(key)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          ledgerFilter === key
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-56">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={ledgerSearch}
                      onChange={(e) => setLedgerSearch(e.target.value)}
                      placeholder="Filtrer..."
                      className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={filteredLedger.length === 0}
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                </div>
              </div>

              {recordsLoading ? (
                <div className="space-y-2">
                  <div className="h-12 bg-slate-200 rounded-lg animate-pulse" />
                  <div className="h-12 bg-slate-200 rounded-lg animate-pulse" />
                </div>
              ) : filteredLedger.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
                  <p className="font-display text-base font-semibold text-slate-900">
                    Aucune transaction enregistrée
                  </p>
                  <p className="text-sm text-slate-500">
                    Encaissez une impression QR ou utilisez la caisse rapide POS ci-dessus pour enregistrer une vente.
                  </p>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4">Ticket</th>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Client / Libellé</th>
                          <th className="py-3 px-4">Détail</th>
                          <th className="py-3 px-4">Paiement</th>
                          <th className="py-3 px-4 text-right">Montant</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredLedger.map((entry) => (
                          <tr key={`${entry.kind}_${entry.id}`} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                              {entry.ticketCode}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                              {entry.createdAtIso ? formatDateShort(entry.createdAtIso) : '—'}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-900">
                              <span className="block">{entry.title}</span>
                              {entry.kind === 'pos' && (
                                <span className="text-[11px] text-[#1D4ED8] font-medium">
                                  POS comptoir
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                              {entry.detail}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                              {PAYMENT_LABELS[entry.paymentMethod]}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                              {formatFcfa(entry.amountFcfa)}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {entry.kind === 'pos' ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeletePosSale(entry.id)}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs cursor-pointer ${
                                    confirmDeleteSaleId === entry.id
                                      ? 'bg-red-600 text-white font-medium'
                                      : 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                                  }`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  {confirmDeleteSaleId === entry.id ? 'Confirmer' : ''}
                                </button>
                              ) : (
                                <span className="text-xs text-slate-300">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ONGLET 4 : TARIFS & PARAMÈTRES */}
          {activeTab === 'settings' && (
            <div className="space-y-6 max-w-3xl">
              {/* Abonnement & activation par code d'accès */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-900">
                      Abonnement & code d’accès
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Activez ou prolongez votre forfait à l’aide d’un code prépayé reçu après paiement Orange Money, Moov Money ou Wave.
                    </p>
                  </div>
                  {subscription && (
                    <div className="text-left sm:text-right shrink-0">
                      <p className="text-sm font-semibold text-[#1D4ED8]">
                        {PLAN_META[subscription.plan].label} · {SUB_STATUS_LABELS[subscription.status]}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Valable jusqu’au {formatShortDateFr(subscription.expiresAtIso)}
                      </p>
                    </div>
                  )}
                </div>

                <form onSubmit={handleRedeemCode} className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={accessCodeInput}
                    onChange={(e) => setAccessCodeInput(e.target.value.toUpperCase())}
                    placeholder="Ex. FP-PRO-5M9Q-8R3K"
                    maxLength={24}
                    className="flex-1 h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1D4ED8] focus:outline-none uppercase tabular-nums"
                  />
                  <button
                    type="submit"
                    disabled={redeemingCode || !accessCodeInput.trim()}
                    className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <KeyRound className="w-4 h-4" />
                    {redeemingCode ? 'Vérification...' : 'Activer le code'}
                  </button>
                </form>

                {redeemFeedback && (
                  <p
                    className={`text-xs ${
                      redeemFeedback.type === 'ok' ? 'text-emerald-700 font-medium' : 'text-red-600'
                    }`}
                  >
                    {redeemFeedback.text}
                  </p>
                )}

                <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    Abonnement ou renouvellement :{' '}
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {SUPPORT_PHONES_DISPLAY}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {SUPPORT_PHONES.map((phone) => (
                      <div key={phone.raw} className="inline-flex items-center gap-1">
                        <a
                          href={`tel:${phone.intl}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#1D4ED8] bg-[#EFF6FF] rounded-md hover:bg-blue-100 transition-colors tabular-nums"
                        >
                          <Phone className="w-3 h-3" />
                          {phone.label}
                        </a>
                        <a
                          href={`https://wa.me/${phone.wa}?text=${encodeURIComponent(
                            `Bonjour, je souhaite activer ou renouveler l'abonnement de ${shop.name} (${shop.shopCode}).`
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          title={`WhatsApp ${phone.label}`}
                          className="inline-flex items-center justify-center w-7 h-7 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 transition-colors"
                        >
                          <MessageCircle className="w-3 h-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <form onSubmit={handleSaveSettings} className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    Identité du secrétariat
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ces informations apparaissent sur votre affiche QR code et sur le téléphone du client.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 block">
                      Nom du secrétariat
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 block">Ville</label>
                    <select
                      value={draft.city}
                      onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                    >
                      {BURKINA_CITIES.map((city) => (
                        <option key={city} value={city}>
                          {city}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 block">
                      Quartier ou secteur
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={draft.district}
                      onChange={(e) => setDraft({ ...draft, district: e.target.value })}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 block">
                      Téléphone / Mobile Money (privé)
                    </label>
                    <input
                      type="text"
                      maxLength={24}
                      value={draft.phoneDisplay}
                      onChange={(e) => setDraft({ ...draft, phoneDisplay: e.target.value })}
                      placeholder="Ex. +226 70 00 00 00"
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 block">
                      Code PIN de vérification (6 chiffres)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={draft.pin}
                        className="flex-1 h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, pin: generatePin() })}
                        className="h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Renouveler
                      </button>
                    </div>
                  </div>
                </div>

                <label className="flex items-start gap-3 pt-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.autoDeleteAfterPrint}
                    onChange={(e) =>
                      setDraft({ ...draft, autoDeleteAfterPrint: e.target.checked })
                    }
                    className="mt-1 w-4 h-4 accent-[#1D4ED8]"
                  />
                  <span>
                    <span className="text-sm font-medium text-slate-900 block">
                      Supprimer automatiquement les fichiers après impression
                    </span>
                    <span className="text-xs text-slate-500">
                      Recommandé pour la confidentialité des CNIB, passeports, actes de naissance et relevés bancaires.
                    </span>
                  </span>
                </label>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    Grille tarifaire en FCFA
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Le prix estimé affiché sur le téléphone de vos clients est calculé automatiquement à partir de ces tarifs.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {([
                    ['bwA4Price', 'N&B A4 (par page)'],
                    ['colorA4Price', 'Couleur A4 (par page)'],
                    ['bwA3Price', 'N&B A3 (par page)'],
                    ['colorA3Price', 'Couleur A3 (par page)'],
                    ['idPhotoPrice', 'Photo d’identité (planche)'],
                    ['laminationPrice', 'Plastification A4'],
                    ['bindingPrice', 'Reliure spirale'],
                  ] as const).map(([key, label]) => (
                    <div key={key} className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 block">{label}</label>
                      <div className="relative">
                        <input
                          type="number"
                          min={0}
                          max={1000000}
                          step={25}
                          value={draft[key]}
                          onChange={(e) =>
                            setDraft({ ...draft, [key]: Number(e.target.value) })
                          }
                          className="w-full h-10 pl-3 pr-14 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none tabular-nums"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-slate-400">
                          FCFA
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {settingsFeedback && (
                <div
                  className={`p-3 rounded-lg text-sm border ${
                    settingsFeedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {settingsFeedback.text}
                </div>
              )}

              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                {savingSettings ? 'Enregistrement...' : 'Enregistrer les paramètres'}
              </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* MODAL APERÇU & ENCAISSEMENT */}
      {previewJob && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-slate-900 tabular-nums">
                  Ticket {previewJob.jobCode} · {previewJob.customerName}
                </h2>
                <p className="text-xs text-slate-500 tabular-nums">
                  {previewJob.paperFormat} · {previewJob.colorMode === 'color' ? 'Couleur' : 'N&B'} ·{' '}
                  {previewJob.sides === 'duplex' ? 'Recto-verso' : 'Recto'} · {previewJob.copies} copie(s) ·{' '}
                  {formatFcfa(previewJob.amountFcfa)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewJob(null)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
              {/* Aperçu du fichier */}
              <div className="lg:col-span-8 bg-slate-100 p-4 sm:p-6 flex flex-col gap-3 min-h-[320px]">
                {previewJob.filesDeleted ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-white rounded-xl border border-slate-200">
                    <ShieldCheck className="w-10 h-10 text-emerald-600 mb-3" />
                    <p className="font-display text-base font-semibold text-slate-900">
                      Fichiers supprimés pour confidentialité
                    </p>
                    <p className="text-xs text-slate-500 mt-1 max-w-sm">
                      Les pièces du client ont été définitivement retirées du serveur temporaire.
                    </p>
                  </div>
                ) : (
                  <>
                    {previewJob.files.length > 1 && (
                      <div className="flex flex-wrap gap-2">
                        {previewJob.files.map((f, idx) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setPreviewFileIndex(idx)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                              previewFileIndex === idx
                                ? 'bg-slate-900 text-white'
                                : 'bg-white text-slate-700 border border-slate-200'
                            }`}
                          >
                            {idx + 1}. {f.originalName}
                          </button>
                        ))}
                      </div>
                    )}
                    {(() => {
                      const activeFile = activePreviewFile;
                      if (!activeFile) return null;
                      const isPdf =
                        activeFile.mimeType === 'application/pdf' ||
                        activeFile.originalName.toLowerCase().endsWith('.pdf');
                      return (
                        <div className="flex-1 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                          <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-600">
                            <span className="flex items-center gap-1.5 truncate">
                              <FileText className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{activeFile.originalName}</span>
                            </span>
                            <span className="font-mono shrink-0 tabular-nums">
                              {formatFileSize(activeFile.sizeBytes)}
                            </span>
                          </div>
                          {isPdf ? (
                            <iframe
                              ref={pdfIframeRef}
                              src={activeFile.url}
                              title={activeFile.originalName}
                              className="w-full h-[420px] bg-white"
                            />
                          ) : (
                            <div className="p-4 flex items-center justify-center bg-slate-50 min-h-[300px]">
                              <img
                                ref={previewImgRef}
                                src={activeFile.url}
                                alt={activeFile.originalName}
                                className="max-h-[400px] max-w-full object-contain rounded"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </>
                )}
              </div>

              {/* Panneau d'action / paiement */}
              <div className="lg:col-span-4 p-5 space-y-5 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white">
                {activePreviewFile && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={printingFileId === activePreviewFile.id}
                      onClick={() =>
                        handleOpenPrintFile(activePreviewFile, { fromPreview: true })
                      }
                      className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] text-white text-sm font-medium hover:bg-[#1E40AF] cursor-pointer disabled:opacity-60"
                    >
                      {printingFileId === activePreviewFile.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Printer className="w-4 h-4" />
                      )}
                      {printingFileId === activePreviewFile.id
                        ? 'Préparation…'
                        : 'Lancer l’impression'}
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={activePreviewFile.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Ouvrir
                      </a>
                      <a
                        href={`${activePreviewFile.url}?download=1`}
                        download={activePreviewFile.originalName}
                        className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Télécharger
                      </a>
                    </div>
                    {printNotice && (
                      <div
                        className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
                          printNotice.type === 'error'
                            ? 'bg-red-50 border-red-200 text-red-700'
                            : 'bg-[#EFF6FF] border-blue-200 text-slate-700'
                        }`}
                      >
                        {printNotice.text}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <p className="text-xs font-medium text-slate-600">
                    Mode de paiement reçu
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {(['cash', 'orange_money', 'moov_money', 'wave'] as const).map((method) => (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setSelectedPayment(method)}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          selectedPayment === method
                            ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {PAYMENT_LABELS[method]}
                      </button>
                    ))}
                  </div>
                </div>

                {previewJob.status !== 'printed' && previewJob.status !== 'cancelled' && (
                  <button
                    type="button"
                    disabled={actionBusyId === previewJob.id}
                    onClick={() => handleMarkPrintedAndPaid(previewJob, selectedPayment)}
                    className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" />
                    Imprimé & encaissé · {formatFcfa(previewJob.amountFcfa)}
                  </button>
                )}

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  {!previewJob.filesDeleted && (
                    <button
                      type="button"
                      disabled={actionBusyId === previewJob.id}
                      onClick={() => handleShredFiles(previewJob)}
                      className="w-full h-9 inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Supprimer les fichiers maintenant
                    </button>
                  )}
                  {previewJob.status !== 'printed' && previewJob.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={actionBusyId === previewJob.id}
                      onClick={() => handleCancelJob(previewJob)}
                      className="w-full h-9 inline-flex items-center justify-center gap-2 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      Annuler le ticket
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TEST ENVOI CLIENT */}
      {senderModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-0 sm:p-4">
          <div className="bg-[#F8FAFC] w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-lg sm:rounded-2xl border border-slate-200 overflow-y-auto shadow-xl">
            <CustomerSenderPage
              shopCode={shop.shopCode}
              initialShop={publicShopCard}
              embedded
              onBack={() => setSenderModalOpen(false)}
              onJobSent={() => {
                setActiveTab('queue');
              }}
            />
          </div>
        </div>
      )}

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}

      {/* Zone dédiée à l'impression directe des images client */}
      <div id="printable-job" aria-hidden="true">
        {printImageAsset && (
          <img
            ref={printImgRef}
            src={printImageAsset.url}
            alt={printImageAsset.name}
          />
        )}
      </div>
    </div>
  );
}
