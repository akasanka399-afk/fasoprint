import type { PaymentMethod, PosCategory, PosSale, PrintRecord, Shop } from '../types';
import type {
  AccessCode,
  PlatformSubscription,
  SubscriptionPaymentMethod,
  SubscriptionPlan,
  SubscriptionStatus,
} from './plans';
import { authFetch } from './firebase';

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson
    ? ((await res.json().catch(() => ({}))) as T & { error?: string })
    : ({} as T & { error?: string });

  if (!res.ok) {
    if (data.error) {
      throw new Error(data.error);
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        'Le serveur est en cours de redémarrage. Patientez quelques secondes et réessayez.'
      );
    }
    if (res.status === 404 || res.status === 405) {
      throw new Error(
        'Cette fonction n’est pas encore active sur cette version. Rechargez ou republiez l’application.'
      );
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        'Accès refusé par le serveur. Vérifiez votre connexion puis réessayez.'
      );
    }
    throw new Error(`Erreur serveur (${res.status}). Réessayez dans un instant.`);
  }

  if (!isJson) {
    throw new Error(
      'Réponse inattendue du serveur. Rechargez l’application puis réessayez.'
    );
  }
  return data;
}

export async function sqlSyncOrLoadOwnerShop(
  initialShop?: Partial<Shop>
): Promise<Shop> {
  const res = await authFetch('/api/sql/shops/me', {
    method: 'POST',
    body: JSON.stringify({ initialShop }),
  });
  const data = await parseJsonOrThrow<{ shop: Shop }>(res);
  return data.shop;
}

export async function sqlUpdateOwnerShop(patch: Partial<Shop>): Promise<Shop> {
  const res = await authFetch('/api/sql/shops/me', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  const data = await parseJsonOrThrow<{ shop: Shop }>(res);
  return data.shop;
}

export async function sqlFetchPrintRecords(
  limit = 100,
  offset = 0
): Promise<{ total: number; records: PrintRecord[] }> {
  const res = await authFetch(
    `/api/sql/records?limit=${encodeURIComponent(limit)}&offset=${encodeURIComponent(offset)}`
  );
  return parseJsonOrThrow<{ total: number; records: PrintRecord[] }>(res);
}

export async function sqlSavePrintRecord(
  record: Omit<PrintRecord, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt' | 'createdAtIso'>
): Promise<PrintRecord> {
  const res = await authFetch('/api/sql/records', {
    method: 'POST',
    body: JSON.stringify(record),
  });
  const data = await parseJsonOrThrow<{ record: PrintRecord }>(res);
  return data.record;
}

export async function sqlUpdatePrintRecordPayment(
  recordId: string,
  paymentMethod: PaymentMethod
): Promise<void> {
  const res = await authFetch(
    `/api/sql/records/${encodeURIComponent(recordId)}/payment`,
    {
      method: 'PATCH',
      body: JSON.stringify({ paymentMethod }),
    }
  );
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function sqlLoadOwnerSubscription(): Promise<PlatformSubscription> {
  const res = await authFetch('/api/sql/subscriptions/me');
  const data = await parseJsonOrThrow<{ subscription: PlatformSubscription }>(res);
  return data.subscription;
}

export async function sqlRedeemAccessCode(
  code: string
): Promise<PlatformSubscription> {
  const res = await authFetch('/api/sql/access-codes/redeem', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
  const data = await parseJsonOrThrow<{ subscription: PlatformSubscription }>(res);
  return data.subscription;
}

export async function sqlFetchSubscriptionsAdmin(opts?: {
  limit?: number;
  offset?: number;
  search?: string;
}): Promise<{
  total: number;
  limit: number;
  offset: number;
  subscriptions: PlatformSubscription[];
}> {
  const params = new URLSearchParams();
  if (opts?.limit) params.set('limit', String(opts.limit));
  if (opts?.offset) params.set('offset', String(opts.offset));
  if (opts?.search) params.set('search', opts.search);
  const res = await authFetch(`/api/sql/admin/subscriptions?${params.toString()}`);
  return parseJsonOrThrow(res);
}

export async function sqlCreateSubscriptionAdmin(input: {
  shopName: string;
  city: string;
  district: string;
  plan: SubscriptionPlan;
  durationDays: number;
  paymentMethod: SubscriptionPaymentMethod;
  lastCodeUsed?: string;
}): Promise<PlatformSubscription> {
  const res = await authFetch('/api/sql/admin/subscriptions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<{ subscription: PlatformSubscription }>(res);
  return data.subscription;
}

export async function sqlUpdateSubscriptionAdmin(
  subId: string,
  patch: Partial<{
    plan: SubscriptionPlan;
    status: SubscriptionStatus;
    monthlyPriceFcfa: number;
    paymentMethod: SubscriptionPaymentMethod;
    expiresAtIso: string;
  }>
): Promise<PlatformSubscription> {
  const res = await authFetch(
    `/api/sql/admin/subscriptions/${encodeURIComponent(subId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  const data = await parseJsonOrThrow<{ subscription: PlatformSubscription }>(res);
  return data.subscription;
}

export async function sqlFetchAccessCodesAdmin(opts?: {
  limit?: number;
  offset?: number;
  status?: string;
}): Promise<{
  total: number;
  limit: number;
  offset: number;
  codes: AccessCode[];
}> {
  const params = new URLSearchParams();
  if (opts?.limit) params.set('limit', String(opts.limit));
  if (opts?.offset) params.set('offset', String(opts.offset));
  if (opts?.status) params.set('status', opts.status);
  const res = await authFetch(`/api/sql/admin/access-codes?${params.toString()}`);
  return parseJsonOrThrow(res);
}

export async function sqlCreateAccessCodesBatchAdmin(
  items: {
    code: string;
    plan: SubscriptionPlan;
    durationDays: number;
    priceFcfa: number;
    paymentMethod: SubscriptionPaymentMethod;
    note: string;
  }[]
): Promise<AccessCode[]> {
  const res = await authFetch('/api/sql/admin/access-codes', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
  const data = await parseJsonOrThrow<{ codes: AccessCode[] }>(res);
  return data.codes;
}

export async function sqlRevokeAccessCodeAdmin(code: string): Promise<void> {
  const res = await authFetch(
    `/api/sql/admin/access-codes/${encodeURIComponent(code)}/revoke`,
    { method: 'PATCH' }
  );
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function sqlSetAccessCodeStatusAdmin(
  code: string,
  status: 'available' | 'revoked'
): Promise<AccessCode> {
  const res = await authFetch(
    `/api/sql/admin/access-codes/${encodeURIComponent(code)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }
  );
  const data = await parseJsonOrThrow<{ code: AccessCode }>(res);
  return data.code;
}

export async function sqlFetchPosSales(
  limit = 200,
  offset = 0
): Promise<{ total: number; sales: PosSale[] }> {
  const res = await authFetch(
    `/api/sql/pos-sales?limit=${encodeURIComponent(limit)}&offset=${encodeURIComponent(offset)}`
  );
  return parseJsonOrThrow<{ total: number; sales: PosSale[] }>(res);
}

export async function sqlCreatePosSales(
  paymentMethod: PaymentMethod,
  items: {
    category: PosCategory;
    label: string;
    quantity: number;
    unitPriceFcfa: number;
  }[]
): Promise<PosSale[]> {
  const res = await authFetch('/api/sql/pos-sales', {
    method: 'POST',
    body: JSON.stringify({ paymentMethod, items }),
  });
  const data = await parseJsonOrThrow<{ sales: PosSale[] }>(res);
  return data.sales;
}

export async function sqlDeletePosSale(saleId: string): Promise<void> {
  const res = await authFetch(`/api/sql/pos-sales/${encodeURIComponent(saleId)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export interface AccessCodeSignInResult {
  token: string;
  code: string;
  isNew: boolean;
  shop: Shop;
  subscription: PlatformSubscription;
}

export async function sqlSignInWithAccessCode(input: {
  code: string;
  shopName?: string;
  city?: string;
  district?: string;
}): Promise<AccessCodeSignInResult> {
  const res = await fetch('/api/auth/access-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<AccessCodeSignInResult>(res);
}
