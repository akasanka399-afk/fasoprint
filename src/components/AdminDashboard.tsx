import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  BarChart3,
  Building2,
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  Menu,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldBan,
  ShieldCheck,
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
import { BURKINA_CITIES } from '../types';
import {
  createAccessCodesBatchAdmin,
  createSubscriptionAdmin,
  fetchAllAccessCodesAdmin,
  fetchAllSubscriptionsAdmin,
  updateAccessCodeStatusAdmin,
  updateSubscriptionAdmin,
} from '../lib/firebase';
import {
  sqlCreateAccessCodesBatchAdmin,
  sqlCreateSubscriptionAdmin,
  sqlFetchAccessCodesAdmin,
  sqlFetchSubscriptionsAdmin,
  sqlSetAccessCodeStatusAdmin,
  sqlUpdateSubscriptionAdmin,
} from '../lib/sql-api';
import {
  CODE_STATUS_LABELS,
  PLATFORM_ADMIN_EMAIL,
  PLAN_META,
  SUB_PAYMENT_LABELS,
  SUB_STATUS_LABELS,
  calculateCodePriceFcfa,
  daysUntil,
  formatShortDateFr,
  generateAccessCodeString,
  type AccessCode,
  type AccessCodeStatus,
  type PlatformSubscription,
  type SubscriptionPaymentMethod,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from '../lib/plans';
import { formatFcfa } from '../lib/pricing';

type AdminTab = 'subscriptions' | 'codes' | 'revenue';

interface AdminDashboardProps {
  user: User | null;
  isDemo: boolean;
  onBack: () => void;
  onLock: () => void;
  onSignInAdmin?: () => void;
}

export function AdminDashboard({
  user,
  isDemo,
  onBack,
  onLock,
  onSignInAdmin,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('subscriptions');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [subscriptions, setSubscriptions] = useState<PlatformSubscription[]>([]);
  const [subsTotal, setSubsTotal] = useState(0);
  const [codes, setCodes] = useState<AccessCode[]>([]);
  const [codesTotal, setCodesTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMoreSubs, setLoadingMoreSubs] = useState(false);
  const [loadingMoreCodes, setLoadingMoreCodes] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const useSqlAdmin =
    !isDemo &&
    !!user &&
    (user.email || '').toLowerCase() === PLATFORM_ADMIN_EMAIL &&
    user.emailVerified;

  const [subFilter, setSubFilter] = useState<'all' | SubscriptionStatus>('all');
  const [subSearch, setSubSearch] = useState('');

  const [codeFilter, setCodeFilter] = useState<'all' | AccessCodeStatus>('all');
  const [codeSearch, setCodeSearch] = useState('');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modales
  const [newSubOpen, setNewSubOpen] = useState(false);
  const [subForm, setSubForm] = useState({
    shopName: '',
    city: 'Ouagadougou',
    district: 'Centre-ville',
    plan: 'pro' as SubscriptionPlan,
    durationDays: 30,
    paymentMethod: 'orange_money' as SubscriptionPaymentMethod,
    generateCodeToo: true,
  });

  const [newCodeOpen, setNewCodeOpen] = useState(false);
  const [codeForm, setCodeForm] = useState({
    plan: 'pro' as SubscriptionPlan,
    durationDays: 30,
    quantity: 1,
    paymentMethod: 'orange_money' as SubscriptionPaymentMethod,
    note: '',
  });
  const [justGenerated, setJustGenerated] = useState<AccessCode[]>([]);
  const [createdSubNotice, setCreatedSubNotice] = useState<{
    shopName: string;
    code: string;
  } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSaving, setModalSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      if (isDemo || !user) {
        const [subRes, codeRes] = await Promise.all([
          fetch('/api/admin/subscriptions'),
          fetch('/api/admin/access-codes'),
        ]);
        const subJson = (await subRes.json()) as { subscriptions: PlatformSubscription[] };
        const codeJson = (await codeRes.json()) as { codes: AccessCode[] };
        const subs = subJson.subscriptions || [];
        const codeList = codeJson.codes || [];
        setSubscriptions(subs);
        setSubsTotal(subs.length);
        setCodes(codeList);
        setCodesTotal(codeList.length);
      } else if (useSqlAdmin) {
        const [subData, codeData] = await Promise.all([
          sqlFetchSubscriptionsAdmin({ limit: 50, offset: 0 }),
          sqlFetchAccessCodesAdmin({ limit: 100, offset: 0 }),
        ]);
        setSubscriptions(subData.subscriptions);
        setSubsTotal(subData.total);
        setCodes(codeData.codes);
        setCodesTotal(codeData.total);
      } else {
        const [subs, accessCodes] = await Promise.all([
          fetchAllSubscriptionsAdmin(),
          fetchAllAccessCodesAdmin(),
        ]);
        setSubscriptions(subs);
        setSubsTotal(subs.length);
        setCodes(accessCodes);
        setCodesTotal(accessCodes.length);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Impossible de charger les données d’administration.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLoadMoreSubs = async () => {
    if (!useSqlAdmin || loadingMoreSubs) return;
    setLoadingMoreSubs(true);
    try {
      const next = await sqlFetchSubscriptionsAdmin({
        limit: 50,
        offset: subscriptions.length,
      });
      setSubscriptions((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        return [...prev, ...next.subscriptions.filter((s) => !seen.has(s.id))];
      });
      setSubsTotal(next.total);
    } finally {
      setLoadingMoreSubs(false);
    }
  };

  const handleLoadMoreCodes = async () => {
    if (!useSqlAdmin || loadingMoreCodes) return;
    setLoadingMoreCodes(true);
    try {
      const next = await sqlFetchAccessCodesAdmin({
        limit: 100,
        offset: codes.length,
      });
      setCodes((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...next.codes.filter((c) => !seen.has(c.id))];
      });
      setCodesTotal(next.total);
    } finally {
      setLoadingMoreCodes(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo, user?.uid]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  const buildWhatsappMessage = (c: AccessCode) =>
    `Bonjour, voici votre code d’accès FasoPrint (${PLAN_META[c.plan].label} · ${c.durationDays} jours) : ${c.code}. Sur FasoPrint, cliquez sur « Entrer avec un code » pour ouvrir votre espace (ou Tarifs & Paramètres pour renouveler).`;

  const stats = useMemo(() => {
    const activeSubs = subscriptions.filter((s) => s.status === 'active');
    const mrr = activeSubs.reduce((sum, s) => sum + s.monthlyPriceFcfa, 0);
    const availableCodes = codes.filter((c) => c.status === 'available').length;
    const expiringSoon = subscriptions.filter((s) => {
      const d = daysUntil(s.expiresAtIso);
      return (s.status === 'active' || s.status === 'trial') && d >= 0 && d <= 7;
    }).length;

    const codeRevenueByMethod = (['orange_money', 'moov_money', 'wave', 'cash'] as const).map(
      (method) => ({
        name: SUB_PAYMENT_LABELS[method],
        montant: codes
          .filter((c) => c.status !== 'revoked' && c.paymentMethod === method)
          .reduce((sum, c) => sum + c.priceFcfa, 0),
      })
    );

    const totalCodeRevenue = codeRevenueByMethod.reduce((s, r) => s + r.montant, 0);
    const upcomingExpirations = subscriptions
      .filter((s) => {
        const d = daysUntil(s.expiresAtIso);
        return s.status !== 'suspended' && d <= 14;
      })
      .sort((a, b) => new Date(a.expiresAtIso).getTime() - new Date(b.expiresAtIso).getTime());

    return {
      mrr,
      activeCount: activeSubs.length,
      availableCodes,
      expiringSoon,
      codeRevenueByMethod,
      totalCodeRevenue,
      upcomingExpirations,
    };
  }, [subscriptions, codes]);

  const filteredSubs = useMemo(() => {
    return subscriptions.filter((s) => {
      if (subFilter !== 'all' && s.status !== subFilter) return false;
      if (subSearch.trim()) {
        const q = subSearch.toLowerCase();
        return (
          s.shopName.toLowerCase().includes(q) ||
          s.city.toLowerCase().includes(q) ||
          s.district.toLowerCase().includes(q) ||
          s.shopCode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [subscriptions, subFilter, subSearch]);

  const filteredCodes = useMemo(() => {
    return codes.filter((c) => {
      if (codeFilter !== 'all' && c.status !== codeFilter) return false;
      if (codeSearch.trim()) {
        const q = codeSearch.toLowerCase();
        return (
          c.code.toLowerCase().includes(q) ||
          c.note.toLowerCase().includes(q) ||
          c.redeemedByShopName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [codes, codeFilter, codeSearch]);

  const handleExtendSub = async (sub: PlatformSubscription, extraDays = 30) => {
    setBusyId(sub.id);
    try {
      const base = Math.max(Date.now(), new Date(sub.expiresAtIso).getTime());
      const nextIso = new Date(base + extraDays * 24 * 60 * 60 * 1000).toISOString();
      if (isDemo || !user) {
        const res = await fetch(`/api/admin/subscriptions/${encodeURIComponent(sub.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'active', expiresAtIso: nextIso }),
        });
        if (!res.ok) throw new Error('Mise à jour échouée');
      } else if (useSqlAdmin) {
        await sqlUpdateSubscriptionAdmin(sub.id, { status: 'active', expiresAtIso: nextIso });
      } else {
        await updateSubscriptionAdmin(sub.id, { status: 'active', expiresAtIso: nextIso });
      }
      setSubscriptions((prev) =>
        prev.map((item) =>
          item.id === sub.id ? { ...item, status: 'active', expiresAtIso: nextIso } : item
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSuspendSub = async (sub: PlatformSubscription) => {
    const nextStatus: SubscriptionStatus = sub.status === 'suspended' ? 'active' : 'suspended';
    setBusyId(sub.id);
    try {
      if (isDemo || !user) {
        await fetch(`/api/admin/subscriptions/${encodeURIComponent(sub.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        });
      } else if (useSqlAdmin) {
        await sqlUpdateSubscriptionAdmin(sub.id, { status: nextStatus });
      } else {
        await updateSubscriptionAdmin(sub.id, { status: nextStatus });
      }
      setSubscriptions((prev) =>
        prev.map((item) => (item.id === sub.id ? { ...item, status: nextStatus } : item))
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleChangePlanSub = async (sub: PlatformSubscription, nextPlan: SubscriptionPlan) => {
    setBusyId(sub.id);
    const nextPrice = PLAN_META[nextPlan].monthlyPriceFcfa;
    try {
      if (isDemo || !user) {
        await fetch(`/api/admin/subscriptions/${encodeURIComponent(sub.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ plan: nextPlan, monthlyPriceFcfa: nextPrice }),
        });
      } else if (useSqlAdmin) {
        await sqlUpdateSubscriptionAdmin(sub.id, { plan: nextPlan, monthlyPriceFcfa: nextPrice });
      } else {
        await updateSubscriptionAdmin(sub.id, { plan: nextPlan, monthlyPriceFcfa: nextPrice });
      }
      setSubscriptions((prev) =>
        prev.map((item) =>
          item.id === sub.id ? { ...item, plan: nextPlan, monthlyPriceFcfa: nextPrice } : item
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalSaving(true);
    setModalError(null);
    try {
      let generatedCode = '';
      if (subForm.generateCodeToo) {
        generatedCode = generateAccessCodeString(subForm.plan);
      }

      if (isDemo || !user) {
        const res = await fetch('/api/admin/subscriptions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shopName: subForm.shopName,
            city: subForm.city,
            district: subForm.district,
            plan: subForm.plan,
            durationDays: subForm.durationDays,
            paymentMethod: subForm.paymentMethod,
            lastCodeUsed: generatedCode,
          }),
        });
        const data = (await res.json()) as { subscription?: PlatformSubscription; error?: string };
        if (!res.ok || !data.subscription) throw new Error(data.error || 'Création impossible.');
        setSubscriptions((prev) => [data.subscription!, ...prev]);

        if (generatedCode) {
          const codeRes = await fetch('/api/admin/access-codes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              items: [
                {
                  code: generatedCode,
                  plan: subForm.plan,
                  durationDays: subForm.durationDays,
                  priceFcfa:
                    subForm.paymentMethod === 'free'
                      ? 0
                      : calculateCodePriceFcfa(subForm.plan, subForm.durationDays),
                  paymentMethod: subForm.paymentMethod,
                  note: `Inscription ${subForm.shopName}`,
                },
              ],
            }),
          });
          const codeJson = (await codeRes.json()) as { codes?: AccessCode[] };
          if (codeJson.codes?.length) {
            setCodes((prev) => [...codeJson.codes!, ...prev]);
          }
        }
      } else if (useSqlAdmin) {
        const created = await sqlCreateSubscriptionAdmin({
          shopName: subForm.shopName,
          city: subForm.city,
          district: subForm.district,
          plan: subForm.plan,
          durationDays: subForm.durationDays,
          paymentMethod: subForm.paymentMethod,
          lastCodeUsed: generatedCode,
        });
        setSubscriptions((prev) => [created, ...prev]);
        setSubsTotal((t) => t + 1);

        if (generatedCode) {
          const createdCodes = await sqlCreateAccessCodesBatchAdmin([
            {
              code: generatedCode,
              plan: subForm.plan,
              durationDays: subForm.durationDays,
              priceFcfa:
                subForm.paymentMethod === 'free'
                  ? 0
                  : calculateCodePriceFcfa(subForm.plan, subForm.durationDays),
              paymentMethod: subForm.paymentMethod,
              note: `Inscription ${subForm.shopName}`,
            },
          ]);
          setCodes((prev) => [...createdCodes, ...prev]);
          setCodesTotal((t) => t + createdCodes.length);
        }
      } else {
        const created = await createSubscriptionAdmin({
          shopName: subForm.shopName,
          city: subForm.city,
          district: subForm.district,
          plan: subForm.plan,
          durationDays: subForm.durationDays,
          paymentMethod: subForm.paymentMethod,
          adminUid: user.uid,
          lastCodeUsed: generatedCode,
        });
        setSubscriptions((prev) => [created, ...prev]);
        setSubsTotal((t) => t + 1);

        if (generatedCode) {
          const createdCodes = await createAccessCodesBatchAdmin(user.uid, [
            {
              code: generatedCode,
              plan: subForm.plan,
              durationDays: subForm.durationDays,
              priceFcfa:
                subForm.paymentMethod === 'free'
                  ? 0
                  : calculateCodePriceFcfa(subForm.plan, subForm.durationDays),
              paymentMethod: subForm.paymentMethod,
              note: `Inscription ${subForm.shopName}`,
            },
          ]);
          setCodes((prev) => [...createdCodes, ...prev]);
          setCodesTotal((t) => t + createdCodes.length);
        }
      }

      const createdShopName = subForm.shopName.trim();
      setSubForm({
        shopName: '',
        city: 'Ouagadougou',
        district: 'Centre-ville',
        plan: 'pro',
        durationDays: 30,
        paymentMethod: 'orange_money',
        generateCodeToo: true,
      });
      setCreatedSubNotice({ shopName: createdShopName, code: generatedCode });
      setActiveTab('subscriptions');
      setNewSubOpen(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    } finally {
      setModalSaving(false);
    }
  };

  const handleGenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalSaving(true);
    setModalError(null);
    setJustGenerated([]);

    try {
      const qty = Math.max(1, Math.min(25, codeForm.quantity));
      const priceFcfa =
        codeForm.paymentMethod === 'free'
          ? 0
          : calculateCodePriceFcfa(codeForm.plan, codeForm.durationDays);

      const existingSet = new Set(codes.map((c) => c.code));
      const items: {
        code: string;
        plan: SubscriptionPlan;
        durationDays: number;
        priceFcfa: number;
        paymentMethod: SubscriptionPaymentMethod;
        note: string;
      }[] = [];

      while (items.length < qty) {
        const candidate = generateAccessCodeString(codeForm.plan);
        if (existingSet.has(candidate)) continue;
        existingSet.add(candidate);
        items.push({
          code: candidate,
          plan: codeForm.plan,
          durationDays: codeForm.durationDays,
          priceFcfa,
          paymentMethod: codeForm.paymentMethod,
          note: codeForm.note.trim() || `Lot ${PLAN_META[codeForm.plan].shortLabel}`,
        });
      }

      let created: AccessCode[] = [];
      if (isDemo || !user) {
        const res = await fetch('/api/admin/access-codes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items }),
        });
        const data = (await res.json()) as { codes?: AccessCode[]; error?: string };
        if (!res.ok || !data.codes) throw new Error(data.error || 'Génération impossible.');
        created = data.codes;
      } else if (useSqlAdmin) {
        created = await sqlCreateAccessCodesBatchAdmin(items);
      } else {
        created = await createAccessCodesBatchAdmin(user.uid, items);
      }

      setCodes((prev) => [...created, ...prev]);
      setCodesTotal((t) => t + created.length);
      setJustGenerated(created);
      setActiveTab('codes');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erreur lors de la génération.');
    } finally {
      setModalSaving(false);
    }
  };

  const handleToggleCodeStatus = async (item: AccessCode) => {
    if (item.status === 'used') return;
    const nextStatus: AccessCodeStatus = item.status === 'revoked' ? 'available' : 'revoked';
    setBusyId(item.id);
    try {
      if (isDemo || !user) {
        await fetch(`/api/admin/access-codes/${encodeURIComponent(item.code)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        });
      } else if (useSqlAdmin) {
        await sqlSetAccessCodeStatusAdmin(
          item.code,
          nextStatus === 'available' ? 'available' : 'revoked'
        );
      } else {
        await updateAccessCodeStatusAdmin(item.id, nextStatus);
      }
      setCodes((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, status: nextStatus } : c))
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickRenewalCode = (sub: PlatformSubscription) => {
    setCodeForm({
      plan: sub.plan === 'essential' ? 'pro' : sub.plan,
      durationDays: 30,
      quantity: 1,
      paymentMethod: sub.paymentMethod === 'free' ? 'orange_money' : sub.paymentMethod,
      note: `Renouvellement ${sub.shopName}`,
    });
    setJustGenerated([]);
    setModalError(null);
    setNewCodeOpen(true);
  };

  const handleExportCodesCsv = () => {
    const header = ['Code', 'Forfait', 'Durée (j)', 'Montant (FCFA)', 'Paiement', 'État', 'Note', 'Utilisé par'];
    const rows = filteredCodes.map((c) => [
      c.code,
      PLAN_META[c.plan].label,
      String(c.durationDays),
      String(c.priceFcfa),
      SUB_PAYMENT_LABELS[c.paymentMethod],
      CODE_STATUS_LABELS[c.status],
      `"${c.note.replace(/"/g, '""')}"`,
      `"${c.redeemedByShopName.replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'codes-acces-fasoprint.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const navItems: { id: AdminTab; label: string; icon: typeof Building2 }[] = [
    { id: 'subscriptions', label: 'Abonnements', icon: Building2 },
    { id: 'codes', label: 'Codes d’accès', icon: KeyRound },
    { id: 'revenue', label: 'Revenus & Échéances', icon: BarChart3 },
  ];

  const activeTitle = navItems.find((n) => n.id === activeTab)?.label ?? 'Administration';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Sidebar desktop */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200">
          <span className="font-display text-xl font-bold tracking-tight text-slate-900">
            FasoPrint
          </span>
        </div>

        <div className="px-4 py-4 border-b border-slate-100">
          <p className="text-sm font-semibold text-slate-900">Console plateforme</p>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {isDemo ? 'Mode aperçu administrateur' : user?.email}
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
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2">
          <button
            type="button"
            onClick={onLock}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] rounded-lg hover:bg-blue-100 transition-colors cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Verrouiller l’accès
          </button>
          <button
            type="button"
            onClick={onBack}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Retour au secrétariat
          </button>
        </div>
      </aside>

      {/* Menu mobile */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/40" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold text-slate-900">FasoPrint</span>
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
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      activeTab === item.id ? 'bg-[#EFF6FF] text-[#1D4ED8]' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2">
              <button
                type="button"
                onClick={onLock}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] rounded-lg cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                Verrouiller l’accès
              </button>
              <button
                type="button"
                onClick={onBack}
                className="w-full py-2.5 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Retour au secrétariat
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
              <h1 className="font-display text-lg font-semibold text-slate-900 truncate">
                {activeTitle}
              </h1>
              <p className="text-[11px] text-slate-500 truncate">
                Gestion des abonnements et licences prépayées ·{' '}
                {isDemo ? 'Mode aperçu temporaire' : 'Compte administrateur connecté'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setNewSubOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden md:inline">Nouveau secrétariat</span>
              <span className="md:hidden">Secrétariat</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setJustGenerated([]);
                setModalError(null);
                setNewCodeOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span className="hidden sm:inline">Générer un code</span>
              <span className="sm:hidden">Code</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {isDemo && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 text-sm text-amber-950">
                <p className="font-semibold">
                  Mode aperçu temporaire — codes non utilisables pour se connecter
                </p>
                <p className="text-xs text-amber-900 leading-relaxed">
                  Connectez-vous avec votre compte Google administrateur pour créer de vrais secrétariats et générer des codes d’accès valides.
                </p>
              </div>
              {onSignInAdmin && (
                <button
                  type="button"
                  onClick={onSignInAdmin}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Connexion Google admin
                </button>
              )}
            </div>
          )}

          {/* KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-5">
              <p className="text-xs text-slate-500">Revenus récurrents (MRR)</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatFcfa(stats.mrr)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Abonnements actifs</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {stats.activeCount}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Codes disponibles</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {stats.availableCodes}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Expirent sous 7 jours</p>
              <p
                className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                  stats.expiringSoon > 0 ? 'text-amber-600' : 'text-slate-900'
                }`}
              >
                {stats.expiringSoon}
              </p>
            </div>
          </div>

          {createdSubNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-sm text-emerald-900">
              <div className="min-w-0">
                <p className="font-medium">
                  Secrétariat « {createdSubNotice.shopName} » créé avec succès.
                </p>
                {createdSubNotice.code && (
                  <p className="text-xs text-emerald-800 mt-0.5 tabular-nums">
                    Code de connexion &amp; d’accès :{' '}
                    <span className="font-mono font-semibold">{createdSubNotice.code}</span>
                    {' — '}à transmettre au gérant pour ouvrir son espace.
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {createdSubNotice.code && (
                  <button
                    type="button"
                    onClick={() => copyText('created-sub-code', createdSubNotice.code)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100 cursor-pointer"
                  >
                    {copiedKey === 'created-sub-code' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Copié
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copier le code
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCreatedSubNotice(null)}
                  aria-label="Fermer la confirmation"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {loadError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {loadError}
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              <div className="h-12 bg-slate-200 rounded-lg animate-pulse" />
              <div className="h-16 bg-slate-200 rounded-lg animate-pulse" />
              <div className="h-16 bg-slate-200 rounded-lg animate-pulse" />
            </div>
          ) : (
            <>
              {/* ONGLET 1 : ABONNEMENTS */}
              {activeTab === 'subscriptions' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
                      {([
                        ['all', `Tous (${subscriptions.length})`],
                        ['active', 'Actifs'],
                        ['trial', 'Essai'],
                        ['expired', 'Expirés'],
                        ['suspended', 'Suspendus'],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setSubFilter(key)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            subFilter === key
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 sm:w-64">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={subSearch}
                          onChange={(e) => setSubSearch(e.target.value)}
                          placeholder="Nom, ville, code QR..."
                          className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setNewSubOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Nouveau secrétariat
                      </button>
                    </div>
                  </div>

                  {filteredSubs.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                      <p className="font-display text-base font-semibold text-slate-900">
                        Aucun abonnement trouvé
                      </p>
                      <p className="text-sm text-slate-500">
                        Ajoutez un secrétariat ou modifiez vos filtres de recherche.
                      </p>
                    </div>
                  ) : (
                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                              <th className="py-3 px-4">Secrétariat</th>
                              <th className="py-3 px-4">Forfait</th>
                              <th className="py-3 px-4">État</th>
                              <th className="py-3 px-4">Échéance</th>
                              <th className="py-3 px-4 text-right">Mensuel</th>
                              <th className="py-3 px-4 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-sm">
                            {filteredSubs.map((sub) => {
                              const daysLeft = daysUntil(sub.expiresAtIso);
                              return (
                                <tr key={sub.id} className="hover:bg-slate-50/70">
                                  <td className="py-3.5 px-4 min-w-[210px]">
                                    <p className="font-medium text-slate-900">{sub.shopName}</p>
                                    <p className="text-xs text-slate-500 tabular-nums">
                                      {sub.district} · {sub.city} · <span className="font-mono">{sub.shopCode}</span>
                                    </p>
                                  </td>
                                  <td className="py-3.5 px-4 whitespace-nowrap">
                                    <select
                                      aria-label={`Forfait ${sub.shopName}`}
                                      disabled={busyId === sub.id}
                                      value={sub.plan}
                                      onChange={(e) =>
                                        handleChangePlanSub(sub, e.target.value as SubscriptionPlan)
                                      }
                                      className="h-8 px-2 text-xs font-medium bg-white border border-slate-200 rounded-md text-slate-800 focus:border-[#1D4ED8] focus:outline-none cursor-pointer"
                                    >
                                      <option value="essential">Essentiel</option>
                                      <option value="pro">Secrétariat Pro</option>
                                      <option value="network">Multi-agences</option>
                                    </select>
                                  </td>
                                  <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                                    <span
                                      className={
                                        sub.status === 'active'
                                          ? 'text-emerald-700 font-medium'
                                          : sub.status === 'trial'
                                            ? 'text-[#1D4ED8] font-medium'
                                            : sub.status === 'suspended'
                                              ? 'text-red-600 font-medium'
                                              : 'text-amber-700 font-medium'
                                      }
                                    >
                                      {SUB_STATUS_LABELS[sub.status]}
                                    </span>
                                    <span className="text-slate-400">
                                      {' '}
                                      · {SUB_PAYMENT_LABELS[sub.paymentMethod]}
                                    </span>
                                  </td>
                                  <td className="py-3.5 px-4 whitespace-nowrap text-xs tabular-nums">
                                    <p className="text-slate-900">{formatShortDateFr(sub.expiresAtIso)}</p>
                                    <p
                                      className={
                                        daysLeft < 0
                                          ? 'text-red-600'
                                          : daysLeft <= 7
                                            ? 'text-amber-600'
                                            : 'text-slate-500'
                                      }
                                    >
                                      {daysLeft < 0
                                        ? `Expiré (${Math.abs(daysLeft)} j)`
                                        : `Dans ${daysLeft} j`}
                                    </p>
                                  </td>
                                  <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono font-semibold text-slate-900 tabular-nums">
                                    {formatFcfa(sub.monthlyPriceFcfa)}
                                  </td>
                                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={busyId === sub.id}
                                        onClick={() => handleExtendSub(sub, 30)}
                                        className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] cursor-pointer disabled:opacity-50"
                                      >
                                        +30 j
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busyId === sub.id}
                                        onClick={() => handleToggleSuspendSub(sub)}
                                        title={sub.status === 'suspended' ? 'Réactiver' : 'Suspendre'}
                                        className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                                      >
                                        {sub.status === 'suspended' ? (
                                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                                        ) : (
                                          <ShieldBan className="w-3.5 h-3.5 text-red-600" />
                                        )}
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {useSqlAdmin && subscriptions.length < subsTotal && (
                        <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                          <span className="tabular-nums">
                            {subscriptions.length} sur {subsTotal} abonnements affichés
                          </span>
                          <button
                            type="button"
                            disabled={loadingMoreSubs}
                            onClick={handleLoadMoreSubs}
                            className="px-3 py-1.5 font-medium text-[#1D4ED8] bg-[#EFF6FF] rounded-md hover:bg-blue-100 cursor-pointer disabled:opacity-50"
                          >
                            {loadingMoreSubs ? 'Chargement…' : 'Charger plus'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ONGLET 2 : CODES D'ACCÈS */}
              {activeTab === 'codes' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
                      {([
                        ['all', `Tous (${codes.length})`],
                        ['available', 'Disponibles'],
                        ['used', 'Utilisés'],
                        ['revoked', 'Révoqués'],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setCodeFilter(key)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            codeFilter === key
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 sm:w-60">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={codeSearch}
                          onChange={(e) => setCodeSearch(e.target.value)}
                          placeholder="Rechercher code ou note..."
                          className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleExportCodesCsv}
                        disabled={filteredCodes.length === 0}
                        className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export CSV
                      </button>
                    </div>
                  </div>

                  {filteredCodes.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                      <p className="font-display text-base font-semibold text-slate-900">
                        Aucun code d’accès dans cette vue
                      </p>
                      <button
                        type="button"
                        onClick={() => setNewCodeOpen(true)}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Générer des codes
                      </button>
                    </div>
                  ) : (
                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                              <th className="py-3 px-4">Code d’accès</th>
                              <th className="py-3 px-4">Forfait & durée</th>
                              <th className="py-3 px-4">État</th>
                              <th className="py-3 px-4">Attribution</th>
                              <th className="py-3 px-4 text-right">Prix</th>
                              <th className="py-3 px-4 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-sm">
                            {filteredCodes.map((c) => (
                              <tr key={c.id} className="hover:bg-slate-50/70">
                                <td className="py-3.5 px-4 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => copyText(c.id, c.code)}
                                    className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-slate-900 hover:text-[#1D4ED8] cursor-pointer tabular-nums"
                                    title="Copier le code"
                                  >
                                    {c.code}
                                    {copiedKey === c.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                                    )}
                                  </button>
                                </td>
                                <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-700 tabular-nums">
                                  {PLAN_META[c.plan].label} · {c.durationDays} j
                                </td>
                                <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                                  <span
                                    className={
                                      c.status === 'available'
                                        ? 'text-emerald-700 font-medium'
                                        : c.status === 'used'
                                          ? 'text-slate-600 font-medium'
                                          : 'text-red-600 font-medium'
                                    }
                                  >
                                    {CODE_STATUS_LABELS[c.status]}
                                  </span>
                                  <span className="text-slate-400">
                                    {' '}
                                    · {SUB_PAYMENT_LABELS[c.paymentMethod]}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 min-w-[180px] text-xs">
                                  <p className="text-slate-800 truncate max-w-[220px]">
                                    {c.redeemedByShopName || c.note || '—'}
                                  </p>
                                  <p className="text-[11px] text-slate-400 tabular-nums">
                                    {c.redeemedByShopName
                                      ? 'Activé'
                                      : `Créé le ${formatShortDateFr(c.createdAtIso)}`}
                                  </p>
                                </td>
                                <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono font-semibold text-slate-900 tabular-nums">
                                  {c.priceFcfa === 0 ? 'Offert' : formatFcfa(c.priceFcfa)}
                                </td>
                                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    {c.status === 'available' && (
                                      <button
                                        type="button"
                                        onClick={() => copyText(`wa_${c.id}`, buildWhatsappMessage(c))}
                                        title="Copier le message prêt pour WhatsApp / SMS"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 rounded-md hover:bg-emerald-100 cursor-pointer"
                                      >
                                        {copiedKey === `wa_${c.id}` ? (
                                          <Check className="w-3.5 h-3.5" />
                                        ) : (
                                          <MessageCircle className="w-3.5 h-3.5" />
                                        )}
                                        {copiedKey === `wa_${c.id}` ? 'Copié' : 'WhatsApp'}
                                      </button>
                                    )}
                                    {c.status !== 'used' && (
                                      <button
                                        type="button"
                                        disabled={busyId === c.id}
                                        onClick={() => handleToggleCodeStatus(c)}
                                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                                      >
                                        {c.status === 'revoked' ? 'Réactiver' : 'Révoquer'}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {useSqlAdmin && codes.length < codesTotal && (
                        <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                          <span className="tabular-nums">
                            {codes.length} sur {codesTotal} codes affichés
                          </span>
                          <button
                            type="button"
                            disabled={loadingMoreCodes}
                            onClick={handleLoadMoreCodes}
                            className="px-3 py-1.5 font-medium text-[#1D4ED8] bg-[#EFF6FF] rounded-md hover:bg-blue-100 cursor-pointer disabled:opacity-50"
                          >
                            {loadingMoreCodes ? 'Chargement…' : 'Charger plus'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ONGLET 3 : REVENUS & ÉCHÉANCES */}
              {activeTab === 'revenue' && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
                      <div>
                        <h2 className="font-display text-base font-semibold text-slate-900">
                          Volume des codes émis par moyen de paiement
                        </h2>
                        <p className="text-xs text-slate-500">
                          Total cumulé (hors codes révoqués) :{' '}
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatFcfa(stats.totalCodeRevenue)}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={stats.codeRevenueByMethod}
                          margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis
                            dataKey="name"
                            tick={{ fontSize: 12, fill: '#475569' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            tick={{ fontSize: 12, fill: '#64748B' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            formatter={(val: unknown) => [formatFcfa(Number(val)), 'Montant']}
                            contentStyle={{
                              borderRadius: '8px',
                              border: '1px solid #E2E8F0',
                              fontSize: '12px',
                            }}
                          />
                          <Bar dataKey="montant" fill="#1D4ED8" radius={[6, 6, 0, 0]} maxBarSize={64} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      Renouvellements à suivre (≤ 14 jours ou expirés)
                    </h2>

                    {stats.upcomingExpirations.length === 0 ? (
                      <p className="text-sm text-slate-500">
                        Tous les abonnements sont à jour au-delà de 14 jours.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {stats.upcomingExpirations.map((sub) => {
                          const d = daysUntil(sub.expiresAtIso);
                          return (
                            <div
                              key={sub.id}
                              className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div>
                                <p className="text-sm font-medium text-slate-900">{sub.shopName}</p>
                                <p className="text-xs text-slate-500 tabular-nums">
                                  {sub.city} · {PLAN_META[sub.plan].label} ·{' '}
                                  <span className={d < 0 ? 'text-red-600 font-medium' : 'text-amber-600 font-medium'}>
                                    {d < 0 ? `Expiré depuis ${Math.abs(d)} j` : `Expire dans ${d} j`}
                                  </span>
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleQuickRenewalCode(sub)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] rounded-lg hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                  Générer un code
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === sub.id}
                                  onClick={() => handleExtendSub(sub, 30)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  Prolonger +30 j
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* MODAL : NOUVEL ABONNEMENT */}
      {newSubOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateSubscription}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Ajouter un secrétariat
              </h2>
              <button
                type="button"
                onClick={() => setNewSubOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isDemo && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Mode aperçu : cet enregistrement ne sera pas sauvegardé durablement tant que vous n’êtes pas connecté avec votre compte Google administrateur.
              </div>
            )}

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
                  value={subForm.shopName}
                  onChange={(e) => setSubForm({ ...subForm, shopName: e.target.value })}
                  placeholder="Ex. Secrétariat Étoile du Faso"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 block">Ville</label>
                <select
                  value={subForm.city}
                  onChange={(e) => setSubForm({ ...subForm, city: e.target.value })}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  {BURKINA_CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 block">Quartier</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={subForm.district}
                  onChange={(e) => setSubForm({ ...subForm, district: e.target.value })}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 block">Forfait</label>
                <select
                  value={subForm.plan}
                  onChange={(e) =>
                    setSubForm({ ...subForm, plan: e.target.value as SubscriptionPlan })
                  }
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option value="essential">Essentiel (Gratuit)</option>
                  <option value="pro">Secrétariat Pro (5 000 FCFA)</option>
                  <option value="network">Multi-agences (15 000 FCFA)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 block">Durée</label>
                <select
                  value={subForm.durationDays}
                  onChange={(e) => setSubForm({ ...subForm, durationDays: Number(e.target.value) })}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option value={30}>1 mois (30 jours)</option>
                  <option value={90}>3 mois (90 jours)</option>
                  <option value={180}>6 mois (180 jours · -10%)</option>
                  <option value={365}>12 mois (365 jours · -15%)</option>
                </select>
              </div>
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-medium text-slate-700 block">Paiement reçu</label>
                <select
                  value={subForm.paymentMethod}
                  onChange={(e) =>
                    setSubForm({
                      ...subForm,
                      paymentMethod: e.target.value as SubscriptionPaymentMethod,
                    })
                  }
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option value="orange_money">Orange Money</option>
                  <option value="moov_money">Moov Money</option>
                  <option value="wave">Wave</option>
                  <option value="cash">Espèces</option>
                  <option value="free">Offert / Essai</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={subForm.generateCodeToo}
                onChange={(e) => setSubForm({ ...subForm, generateCodeToo: e.target.checked })}
                className="w-4 h-4 accent-[#1D4ED8]"
              />
              Générer également un code d’accès associé
            </label>

            {modalError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewSubOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={modalSaving}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer disabled:opacity-60"
              >
                {modalSaving ? 'Création...' : 'Créer l’abonnement'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL : GÉNÉRER DES CODES D'ACCÈS */}
      {newCodeOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Générer des codes d’accès
              </h2>
              <button
                type="button"
                onClick={() => setNewCodeOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isDemo && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Mode aperçu : les codes générés ici ne fonctionneront pas sur « Entrer avec un code ». Connectez-vous avec votre compte Google administrateur d’abord.
              </div>
            )}

            {justGenerated.length > 0 ? (
              <div className="space-y-4">
                <p className="text-sm text-emerald-700 font-medium">
                  {justGenerated.length} code(s) prêt(s) à être envoyé(s) à vos clients :
                </p>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {justGenerated.map((c) => (
                    <div
                      key={c.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 bg-slate-50/50"
                    >
                      <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {c.code}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyText(`gen_${c.id}`, c.code)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          {copiedKey === `gen_${c.id}` ? 'Copié' : 'Copier'}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(`genwa_${c.id}`, buildWhatsappMessage(c))}
                          className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 rounded-md hover:bg-emerald-100 cursor-pointer"
                        >
                          {copiedKey === `genwa_${c.id}` ? 'Message copié' : 'WhatsApp'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setNewCodeOpen(false)}
                  className="w-full py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                >
                  Fermer
                </button>
              </div>
            ) : (
              <form onSubmit={handleGenerateCodes} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 block">Forfait</label>
                    <select
                      value={codeForm.plan}
                      onChange={(e) =>
                        setCodeForm({ ...codeForm, plan: e.target.value as SubscriptionPlan })
                      }
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="pro">Secrétariat Pro</option>
                      <option value="network">Multi-agences</option>
                      <option value="essential">Essentiel</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 block">Durée</label>
                    <select
                      value={codeForm.durationDays}
                      onChange={(e) =>
                        setCodeForm({ ...codeForm, durationDays: Number(e.target.value) })
                      }
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                    >
                      <option value={30}>30 jours (1 mois)</option>
                      <option value={90}>90 jours (3 mois)</option>
                      <option value={180}>180 jours (6 mois · -10%)</option>
                      <option value={365}>365 jours (1 an · -15%)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 block">Quantité</label>
                    <select
                      value={codeForm.quantity}
                      onChange={(e) =>
                        setCodeForm({ ...codeForm, quantity: Number(e.target.value) })
                      }
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                    >
                      <option value={1}>1 code</option>
                      <option value={5}>Lot de 5 codes</option>
                      <option value={10}>Lot de 10 codes</option>
                      <option value={25}>Lot de 25 codes</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 block">
                      Mode de paiement
                    </label>
                    <select
                      value={codeForm.paymentMethod}
                      onChange={(e) =>
                        setCodeForm({
                          ...codeForm,
                          paymentMethod: e.target.value as SubscriptionPaymentMethod,
                        })
                      }
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="orange_money">Orange Money</option>
                      <option value="moov_money">Moov Money</option>
                      <option value="wave">Wave</option>
                      <option value="cash">Espèces</option>
                      <option value="free">Offert (promo)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 block">
                      Note ou bénéficiaire
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={codeForm.note}
                      onChange={(e) => setCodeForm({ ...codeForm, note: e.target.value })}
                      placeholder="Ex. Secrétariat Gounghin ou revendeur Bobo"
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-[#EFF6FF] flex items-center justify-between text-sm">
                  <span className="text-slate-700">Valeur totale du lot</span>
                  <span className="font-mono font-bold text-[#1D4ED8] tabular-nums">
                    {codeForm.paymentMethod === 'free'
                      ? 'Offert (0 FCFA)'
                      : formatFcfa(
                          calculateCodePriceFcfa(codeForm.plan, codeForm.durationDays) *
                            codeForm.quantity
                        )}
                  </span>
                </div>

                {modalError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {modalError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setNewCodeOpen(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={modalSaving}
                    className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer disabled:opacity-60"
                  >
                    {modalSaving ? 'Génération...' : 'Générer maintenant'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
