import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  initializeFirestore,
  limit,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { PrintRecord, PublicShop, Shop } from '../types';
import { DEFAULT_TARIFFS, FIELD_LIMITS } from '../types';
import type {
  AccessCode,
  AccessCodeStatus,
  PlatformSubscription,
  SubscriptionPaymentMethod,
  SubscriptionPlan,
  SubscriptionStatus,
} from './plans';
import { ACCESS_CODE_REGEX, PLAN_META } from './plans';
import { generatePin, generateShopCode } from './pricing';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  {
    experimentalAutoDetectLongPolling: true,
    experimentalLongPollingOptions: { timeoutSeconds: 20 },
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Connexion Firestore lente ou hors ligne — le cache local reste actif.');
    }
  }
}
void testConnection();

export async function signInWithGoogleAccount() {
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function completeGoogleRedirectSignIn() {
  return getRedirectResult(auth);
}

export async function signOutAccount() {
  return signOut(auth);
}

let customSessionToken: string | null = null;

export function setCustomSessionToken(token: string | null): void {
  customSessionToken = token;
}

export function getCustomSessionToken(): string | null {
  return customSessionToken;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  let token: string | null = null;
  if (user) {
    token = await user.getIdToken();
  } else if (customSessionToken) {
    token = customSessionToken;
  }
  if (!token) {
    throw new Error('Connexion requise.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

function sanitizeText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function clampPrice(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(FIELD_LIMITS.maxPrice, Math.round(value)));
}

export async function syncPublicShopToServer(shop: PublicShop): Promise<void> {
  try {
    await fetch('/api/shops/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(shop),
    });
  } catch (err) {
    console.warn('Synchronisation relais temps réel ignorée:', err);
  }
}

export async function loadOrCreateUserShop(
  uid: string,
  displayName?: string | null
): Promise<Shop> {
  const shopsPath = 'shops';
  try {
    const q = query(
      collection(db, shopsPath),
      where('ownerId', '==', uid),
      limit(1)
    );
    const snap = await getDocs(q);

    if (!snap.empty) {
      const existingDoc = snap.docs[0];
      const data = existingDoc.data() as Omit<Shop, 'id'>;
      const loaded: Shop = { id: existingDoc.id, ...data };
      await syncPublicShopToServer({
        ownerId: loaded.ownerId,
        shopId: loaded.id,
        shopCode: loaded.shopCode,
        name: loaded.name,
        city: loaded.city,
        district: loaded.district,
        pin: loaded.pin,
        bwA4Price: loaded.bwA4Price,
        colorA4Price: loaded.colorA4Price,
        bwA3Price: loaded.bwA3Price,
        colorA3Price: loaded.colorA3Price,
        idPhotoPrice: loaded.idPhotoPrice,
        laminationPrice: loaded.laminationPrice,
        bindingPrice: loaded.bindingPrice,
      });
      return loaded;
    }

    const shopId = `shop_${uid.slice(0, 20)}`;
    const city = 'Ouagadougou';
    const shopCode = generateShopCode(city);
    const pin = generatePin();
    const defaultName = displayName
      ? sanitizeText(`Secrétariat ${displayName.split(' ')[0]}`, FIELD_LIMITS.nameMax)
      : 'Secrétariat FasoPrint';

    const newShopPayload = {
      ownerId: uid,
      shopCode,
      name: defaultName.length >= 2 ? defaultName : 'Secrétariat FasoPrint',
      city,
      district: 'Centre-ville',
      pin,
      phoneDisplay: '',
      autoDeleteAfterPrint: true,
      ...DEFAULT_TARIFFS,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'shops', shopId), newShopPayload);

    const publicPayload = {
      ownerId: uid,
      shopId,
      shopCode,
      name: newShopPayload.name,
      city: newShopPayload.city,
      district: newShopPayload.district,
      pin: newShopPayload.pin,
      ...DEFAULT_TARIFFS,
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'publicShops', shopCode), publicPayload);

    const created: Shop = {
      id: shopId,
      ...newShopPayload,
    };

    await syncPublicShopToServer({
      ownerId: created.ownerId,
      shopId: created.id,
      shopCode: created.shopCode,
      name: created.name,
      city: created.city,
      district: created.district,
      pin: created.pin,
      ...DEFAULT_TARIFFS,
    });

    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, shopsPath);
  }
}

export async function updateShopSettings(
  shop: Shop,
  patch: Pick<
    Shop,
    | 'name'
    | 'city'
    | 'district'
    | 'pin'
    | 'phoneDisplay'
    | 'autoDeleteAfterPrint'
    | 'bwA4Price'
    | 'colorA4Price'
    | 'bwA3Price'
    | 'colorA3Price'
    | 'idPhotoPrice'
    | 'laminationPrice'
    | 'bindingPrice'
  >
): Promise<Shop> {
  const cleanName = sanitizeText(patch.name, FIELD_LIMITS.nameMax);
  const cleanCity = sanitizeText(patch.city, FIELD_LIMITS.cityMax);
  const cleanDistrict = sanitizeText(patch.district, FIELD_LIMITS.districtMax);
  const cleanPhone = sanitizeText(patch.phoneDisplay, FIELD_LIMITS.phoneMax);
  const cleanPin = FIELD_LIMITS.pinRegex.test(patch.pin) ? patch.pin : shop.pin;

  if (cleanName.length < 2 || cleanCity.length < 2 || cleanDistrict.length < 2) {
    throw new Error('Le nom, la ville et le quartier doivent comporter au moins 2 caractères.');
  }

  const normalizedPatch = {
    name: cleanName,
    city: cleanCity,
    district: cleanDistrict,
    pin: cleanPin,
    phoneDisplay: cleanPhone,
    autoDeleteAfterPrint: Boolean(patch.autoDeleteAfterPrint),
    bwA4Price: clampPrice(patch.bwA4Price),
    colorA4Price: clampPrice(patch.colorA4Price),
    bwA3Price: clampPrice(patch.bwA3Price),
    colorA3Price: clampPrice(patch.colorA3Price),
    idPhotoPrice: clampPrice(patch.idPhotoPrice),
    laminationPrice: clampPrice(patch.laminationPrice),
    bindingPrice: clampPrice(patch.bindingPrice),
  };

  try {
    await updateDoc(doc(db, 'shops', shop.id), {
      ...normalizedPatch,
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'publicShops', shop.shopCode), {
      name: normalizedPatch.name,
      city: normalizedPatch.city,
      district: normalizedPatch.district,
      pin: normalizedPatch.pin,
      bwA4Price: normalizedPatch.bwA4Price,
      colorA4Price: normalizedPatch.colorA4Price,
      bwA3Price: normalizedPatch.bwA3Price,
      colorA3Price: normalizedPatch.colorA3Price,
      idPhotoPrice: normalizedPatch.idPhotoPrice,
      laminationPrice: normalizedPatch.laminationPrice,
      bindingPrice: normalizedPatch.bindingPrice,
      updatedAt: serverTimestamp(),
    });

    const updated: Shop = { ...shop, ...normalizedPatch };
    await syncPublicShopToServer({
      ownerId: updated.ownerId,
      shopId: updated.id,
      shopCode: updated.shopCode,
      name: updated.name,
      city: updated.city,
      district: updated.district,
      pin: updated.pin,
      bwA4Price: updated.bwA4Price,
      colorA4Price: updated.colorA4Price,
      bwA3Price: updated.bwA3Price,
      colorA3Price: updated.colorA3Price,
      idPhotoPrice: updated.idPhotoPrice,
      laminationPrice: updated.laminationPrice,
      bindingPrice: updated.bindingPrice,
    });
    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `shops/${shop.id}`);
  }
}

export async function fetchPublicShopFromFirestore(
  shopCode: string
): Promise<PublicShop | null> {
  const normalized = shopCode.trim().toUpperCase();
  if (!FIELD_LIMITS.shopCodeRegex.test(normalized)) return null;
  try {
    const snap = await getDoc(doc(db, 'publicShops', normalized));
    if (!snap.exists()) return null;
    return snap.data() as PublicShop;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `publicShops/${normalized}`);
  }
}

export async function savePrintRecord(
  shop: Shop,
  record: Omit<PrintRecord, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt' | 'createdAtIso'>
): Promise<PrintRecord> {
  const recordId = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `shops/${shop.id}/records/${recordId}`;

  const safeJobCode = record.jobCode
    .toUpperCase()
    .replace(/[^A-Z0-9#-]/g, '')
    .slice(0, 16) || '#001';
  const safeCustomerName =
    sanitizeText(record.customerName, FIELD_LIMITS.customerNameMax) || 'Client';
  const safeFileNamesSummary =
    sanitizeText(record.fileNamesSummary, 200) || 'Document';

  const payload = {
    ownerId: shop.ownerId,
    shopId: shop.id,
    jobCode: safeJobCode,
    customerName: safeCustomerName,
    fileCount: Math.max(1, Math.min(50, Math.round(record.fileCount))),
    fileNamesSummary: safeFileNamesSummary,
    copies: Math.max(1, Math.min(500, Math.round(record.copies))),
    colorMode: record.colorMode,
    paperFormat: record.paperFormat,
    sides: record.sides,
    finishing: record.finishing,
    amountFcfa: clampPrice(record.amountFcfa),
    status: record.status,
    paymentMethod: record.paymentMethod,
    source: record.source,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'shops', shop.id, 'records', recordId), payload);
    return {
      id: recordId,
      ...payload,
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchPrintRecords(
  uid: string,
  shopId: string
): Promise<PrintRecord[]> {
  const path = `shops/${shopId}/records`;
  try {
    const q = query(
      collection(db, 'shops', shopId, 'records'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const ts = data.createdAt;
      let createdAtIso = new Date().toISOString();
      if (ts instanceof Timestamp) {
        createdAtIso = ts.toDate().toISOString();
      }
      return {
        id: d.id,
        ...(data as Omit<PrintRecord, 'id'>),
        createdAtIso,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updatePrintRecordPayment(
  shopId: string,
  recordId: string,
  paymentMethod: PrintRecord['paymentMethod']
): Promise<void> {
  const path = `shops/${shopId}/records/${recordId}`;
  try {
    await updateDoc(doc(db, 'shops', shopId, 'records', recordId), {
      paymentMethod,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- Abonnements & Codes d'accès Plateforme ----------

function mapSubscriptionDoc(id: string, data: Record<string, unknown>): PlatformSubscription {
  const toIso = (val: unknown) =>
    val instanceof Timestamp ? val.toDate().toISOString() : new Date().toISOString();
  return {
    id,
    ownerId: String(data.ownerId || ''),
    shopId: String(data.shopId || ''),
    shopCode: String(data.shopCode || ''),
    shopName: String(data.shopName || ''),
    city: String(data.city || ''),
    district: String(data.district || ''),
    plan: (data.plan as SubscriptionPlan) || 'essential',
    status: (data.status as SubscriptionStatus) || 'trial',
    monthlyPriceFcfa: Number(data.monthlyPriceFcfa || 0),
    paymentMethod: (data.paymentMethod as SubscriptionPaymentMethod) || 'free',
    lastCodeUsed: String(data.lastCodeUsed || ''),
    expiresAtIso: toIso(data.expiresAt),
    createdAtIso: toIso(data.createdAt),
    updatedAtIso: toIso(data.updatedAt),
  };
}

function mapAccessCodeDoc(id: string, data: Record<string, unknown>): AccessCode {
  const toIso = (val: unknown) =>
    val instanceof Timestamp ? val.toDate().toISOString() : new Date().toISOString();
  return {
    id,
    code: String(data.code || id),
    plan: (data.plan as SubscriptionPlan) || 'pro',
    durationDays: Number(data.durationDays || 30),
    priceFcfa: Number(data.priceFcfa || 0),
    status: (data.status as AccessCodeStatus) || 'available',
    paymentMethod: (data.paymentMethod as SubscriptionPaymentMethod) || 'orange_money',
    note: String(data.note || ''),
    createdBy: String(data.createdBy || ''),
    redeemedByShopId: String(data.redeemedByShopId || ''),
    redeemedByShopName: String(data.redeemedByShopName || ''),
    createdAtIso: toIso(data.createdAt),
    updatedAtIso: toIso(data.updatedAt),
  };
}

export async function loadOrCreateShopSubscription(shop: Shop): Promise<PlatformSubscription> {
  const subId = `sub_${shop.id}`;
  const path = `subscriptions/${subId}`;

  let existingDoc: { id: string; data: () => Record<string, unknown> } | undefined;
  try {
    const q = query(
      collection(db, 'subscriptions'),
      where('ownerId', '==', shop.ownerId),
      limit(20)
    );
    const snap = await getDocs(q);
    const match = snap.docs.find((d) => d.id === subId || d.data().shopId === shop.id);
    if (match) {
      existingDoc = {
        id: match.id,
        data: () => match.data() as Record<string, unknown>,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'subscriptions');
  }

  if (existingDoc) {
    return mapSubscriptionDoc(existingDoc.id, existingDoc.data());
  }

  const expiresDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const cleanShopName = sanitizeText(shop.name, FIELD_LIMITS.nameMax);
  const cleanCity = sanitizeText(shop.city, FIELD_LIMITS.cityMax);
  const cleanDistrict = sanitizeText(shop.district, FIELD_LIMITS.districtMax);

  const payload = {
    ownerId: shop.ownerId,
    shopId: shop.id,
    shopCode: shop.shopCode,
    shopName: cleanShopName.length >= 2 ? cleanShopName : 'Secrétariat FasoPrint',
    city: cleanCity.length >= 2 ? cleanCity : 'Ouagadougou',
    district: cleanDistrict.length >= 2 ? cleanDistrict : 'Centre-ville',
    plan: 'essential' as SubscriptionPlan,
    status: 'trial' as SubscriptionStatus,
    monthlyPriceFcfa: 0,
    paymentMethod: 'free' as SubscriptionPaymentMethod,
    lastCodeUsed: '',
    expiresAt: Timestamp.fromDate(expiresDate),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'subscriptions', subId), payload);
    return {
      id: subId,
      ...payload,
      expiresAtIso: expiresDate.toISOString(),
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAllSubscriptionsAdmin(): Promise<PlatformSubscription[]> {
  const path = 'subscriptions';
  try {
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapSubscriptionDoc(d.id, d.data() as Record<string, unknown>)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSubscriptionAdmin(input: {
  shopName: string;
  city: string;
  district: string;
  plan: SubscriptionPlan;
  durationDays: number;
  paymentMethod: SubscriptionPaymentMethod;
  adminUid: string;
  lastCodeUsed?: string;
}): Promise<PlatformSubscription> {
  const cleanName = sanitizeText(input.shopName, FIELD_LIMITS.nameMax);
  const cleanCity = sanitizeText(input.city, FIELD_LIMITS.cityMax);
  const cleanDistrict = sanitizeText(input.district, FIELD_LIMITS.districtMax);
  if (cleanName.length < 2 || cleanCity.length < 2 || cleanDistrict.length < 2) {
    throw new Error('Renseignez le nom, la ville et le quartier du secrétariat.');
  }

  const shopCode = generateShopCode(cleanCity);
  const shopId = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const subId = `sub_${shopId}`;
  const expiresDate = new Date(Date.now() + Math.max(1, input.durationDays) * 24 * 60 * 60 * 1000);
  const monthlyPriceFcfa = PLAN_META[input.plan].monthlyPriceFcfa;

  const payload = {
    ownerId: input.adminUid,
    shopId,
    shopCode,
    shopName: cleanName,
    city: cleanCity,
    district: cleanDistrict,
    plan: input.plan,
    status: (input.paymentMethod === 'free' && input.plan === 'essential' ? 'trial' : 'active') as SubscriptionStatus,
    monthlyPriceFcfa,
    paymentMethod: input.paymentMethod,
    lastCodeUsed: sanitizeText(input.lastCodeUsed || '', 32),
    expiresAt: Timestamp.fromDate(expiresDate),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'subscriptions', subId), payload);
    return {
      id: subId,
      ...payload,
      expiresAtIso: expiresDate.toISOString(),
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `subscriptions/${subId}`);
  }
}

export async function updateSubscriptionAdmin(
  subId: string,
  patch: Partial<{
    plan: SubscriptionPlan;
    status: SubscriptionStatus;
    monthlyPriceFcfa: number;
    paymentMethod: SubscriptionPaymentMethod;
    expiresAtIso: string;
  }>
): Promise<void> {
  const path = `subscriptions/${subId}`;
  const updateBody: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.plan) updateBody.plan = patch.plan;
  if (patch.status) updateBody.status = patch.status;
  if (typeof patch.monthlyPriceFcfa === 'number') {
    updateBody.monthlyPriceFcfa = clampPrice(patch.monthlyPriceFcfa);
  }
  if (patch.paymentMethod) updateBody.paymentMethod = patch.paymentMethod;
  if (patch.expiresAtIso) {
    updateBody.expiresAt = Timestamp.fromDate(new Date(patch.expiresAtIso));
  }

  try {
    await updateDoc(doc(db, 'subscriptions', subId), updateBody);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllAccessCodesAdmin(): Promise<AccessCode[]> {
  const path = 'accessCodes';
  try {
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapAccessCodeDoc(d.id, d.data() as Record<string, unknown>)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAccessCodesBatchAdmin(
  adminUid: string,
  items: {
    code: string;
    plan: SubscriptionPlan;
    durationDays: number;
    priceFcfa: number;
    paymentMethod: SubscriptionPaymentMethod;
    note: string;
  }[]
): Promise<AccessCode[]> {
  const path = 'accessCodes';
  try {
    const batch = writeBatch(db);
    const nowIso = new Date().toISOString();
    const created: AccessCode[] = [];

    for (const item of items) {
      const code = item.code.trim().toUpperCase();
      if (!ACCESS_CODE_REGEX.test(code)) {
        throw new Error(`Format de code invalide : ${code}`);
      }
      const ref = doc(db, path, code);
      const safeNote = sanitizeText(item.note, 120);
      const payload = {
        code,
        plan: item.plan,
        durationDays: Math.max(1, Math.min(730, Math.round(item.durationDays))),
        priceFcfa: clampPrice(item.priceFcfa),
        status: 'available' as AccessCodeStatus,
        paymentMethod: item.paymentMethod,
        note: safeNote,
        createdBy: adminUid,
        redeemedByShopId: '',
        redeemedByShopName: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(ref, payload);
      created.push({
        id: code,
        ...payload,
        createdAtIso: nowIso,
      });
    }

    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAccessCodeStatusAdmin(
  codeId: string,
  status: AccessCodeStatus
): Promise<void> {
  const path = `accessCodes/${codeId}`;
  try {
    await updateDoc(doc(db, 'accessCodes', codeId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function redeemAccessCodeAtomic(
  shop: Shop,
  currentSub: PlatformSubscription,
  rawCode: string
): Promise<{ subscription: PlatformSubscription; code: AccessCode }> {
  const code = rawCode.trim().toUpperCase();
  if (!ACCESS_CODE_REGEX.test(code)) {
    throw new Error('Format invalide. Utilisez un code de type FP-PRO-XXXX-XXXX.');
  }

  const codeRef = doc(db, 'accessCodes', code);
  const subRef = doc(db, 'subscriptions', currentSub.id);

  try {
    const codeSnap = await getDoc(codeRef);
    if (!codeSnap.exists()) {
      throw new Error('Ce code d’accès est introuvable. Vérifiez la saisie.');
    }
    const codeData = mapAccessCodeDoc(codeSnap.id, codeSnap.data() as Record<string, unknown>);
    if (codeData.status === 'used') {
      throw new Error('Ce code a déjà été utilisé par un autre secrétariat.');
    }
    if (codeData.status === 'revoked') {
      throw new Error('Ce code a été révoqué par l’administrateur.');
    }

    const baseTime = Math.max(Date.now(), new Date(currentSub.expiresAtIso).getTime());
    const newExpires = new Date(baseTime + codeData.durationDays * 24 * 60 * 60 * 1000);
    const nextMonthly = PLAN_META[codeData.plan].monthlyPriceFcfa;

    const batch = writeBatch(db);
    batch.update(codeRef, {
      status: 'used',
      redeemedByShopId: shop.id,
      redeemedByShopName: sanitizeText(shop.name, FIELD_LIMITS.nameMax),
      updatedAt: serverTimestamp(),
    });
    batch.update(subRef, {
      plan: codeData.plan,
      status: 'active',
      monthlyPriceFcfa: nextMonthly,
      paymentMethod: codeData.paymentMethod,
      lastCodeUsed: code,
      expiresAt: Timestamp.fromDate(newExpires),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      subscription: {
        ...currentSub,
        plan: codeData.plan,
        status: 'active',
        monthlyPriceFcfa: nextMonthly,
        paymentMethod: codeData.paymentMethod,
        lastCodeUsed: code,
        expiresAtIso: newExpires.toISOString(),
      },
      code: {
        ...codeData,
        status: 'used',
        redeemedByShopId: shop.id,
        redeemedByShopName: shop.name,
      },
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Format invalide') ||
        error.message.includes('introuvable') ||
        error.message.includes('déjà été utilisé') ||
        error.message.includes('révoqué'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `accessCodes/${code}`);
  }
}
