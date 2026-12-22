export type SubscriptionPlan = 'essential' | 'pro' | 'network';
export type SubscriptionStatus = 'active' | 'trial' | 'expired' | 'suspended';
export type SubscriptionPaymentMethod =
  | 'cash'
  | 'orange_money'
  | 'moov_money'
  | 'wave'
  | 'free';
export type AccessCodeStatus = 'available' | 'used' | 'revoked';

export interface PlatformSubscription {
  id: string;
  ownerId: string;
  shopId: string;
  shopCode: string;
  shopName: string;
  city: string;
  district: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  monthlyPriceFcfa: number;
  paymentMethod: SubscriptionPaymentMethod;
  lastCodeUsed: string;
  expiresAtIso: string;
  createdAtIso: string;
  updatedAtIso?: string;
}

export interface AccessCode {
  id: string;
  code: string;
  plan: SubscriptionPlan;
  durationDays: number;
  priceFcfa: number;
  status: AccessCodeStatus;
  paymentMethod: SubscriptionPaymentMethod;
  note: string;
  createdBy: string;
  redeemedByShopId: string;
  redeemedByShopName: string;
  createdAtIso: string;
  updatedAtIso?: string;
}

export const PLATFORM_ADMIN_EMAIL = 'akasanka399@gmail.com';

export const SUPPORT_PHONES = [
  { label: '70 47 83 22', raw: '70478322', intl: '+22670478322', wa: '22670478322' },
  { label: '76 12 78 09', raw: '76127809', intl: '+22676127809', wa: '22676127809' },
] as const;

export const SUPPORT_PHONES_DISPLAY = '70 47 83 22 / 76 12 78 09';

export const PLAN_META: Record<
  SubscriptionPlan,
  { label: string; shortLabel: string; codeTag: string; monthlyPriceFcfa: number; limitLabel: string }
> = {
  essential: {
    label: 'Essentiel',
    shortLabel: 'Essentiel',
    codeTag: 'ESS',
    monthlyPriceFcfa: 0,
    limitLabel: '100 travaux / mois',
  },
  pro: {
    label: 'Secrétariat Pro',
    shortLabel: 'Pro',
    codeTag: 'PRO',
    monthlyPriceFcfa: 5000,
    limitLabel: 'Illimité · 1 point',
  },
  network: {
    label: 'Multi-agences',
    shortLabel: 'Réseau',
    codeTag: 'NET',
    monthlyPriceFcfa: 15000,
    limitLabel: 'Jusqu’à 5 points',
  },
};

export const SUB_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  active: 'Actif',
  trial: 'Essai',
  expired: 'Expiré',
  suspended: 'Suspendu',
};

export const CODE_STATUS_LABELS: Record<AccessCodeStatus, string> = {
  available: 'Disponible',
  used: 'Utilisé',
  revoked: 'Révoqué',
};

export const SUB_PAYMENT_LABELS: Record<SubscriptionPaymentMethod, string> = {
  cash: 'Espèces',
  orange_money: 'Orange Money',
  moov_money: 'Moov Money',
  wave: 'Wave',
  free: 'Offert',
};

export const ACCESS_CODE_REGEX = /^FP-[A-Z]{3}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function calculateCodePriceFcfa(plan: SubscriptionPlan, durationDays: number): number {
  const monthly = PLAN_META[plan].monthlyPriceFcfa;
  if (monthly === 0) return 0;
  const months = durationDays / 30;
  // Remise légère pour 6 et 12 mois
  const discount = durationDays >= 360 ? 0.85 : durationDays >= 180 ? 0.9 : 1;
  return Math.round((monthly * months * discount) / 500) * 500;
}

export function generateAccessCodeString(plan: SubscriptionPlan): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const chunk = () =>
    Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  return `FP-${PLAN_META[plan].codeTag}-${chunk()}-${chunk()}`;
}

export function daysUntil(isoDate: string): number {
  const diff = new Date(isoDate).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function formatShortDateFr(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}
