import crypto from 'crypto';
import { and, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  accessCodes,
  posSales,
  printRecords,
  shops,
  subscriptions,
  users,
} from './schema.ts';

export type PosCategoryKey =
  | 'photocopie'
  | 'article'
  | 'plastification'
  | 'reliure'
  | 'saisie'
  | 'autre';

export type PlanKey = 'essential' | 'pro' | 'network';
export type SubStatusKey = 'active' | 'trial' | 'expired' | 'suspended';
export type SubPayKey = 'cash' | 'orange_money' | 'moov_money' | 'wave' | 'free';
export type CodeStatusKey = 'available' | 'used' | 'revoked';
export type PaymentKey = 'cash' | 'orange_money' | 'moov_money' | 'wave' | 'unpaid';

const PLAN_PRICES: Record<PlanKey, number> = {
  essential: 0,
  pro: 5000,
  network: 15000,
};

const ACCESS_CODE_REGEX = /^FP-[A-Z]{3}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

function clampInt(value: unknown, fallback: number, min = 0, max = 1_000_000): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function cleanText(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function makeShopCode(city: string): string {
  const prefix =
    city
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 5) || 'OUAGA';
  const digits = String(crypto.randomInt(1000, 9999));
  return `BF-${prefix}-${digits}`;
}

function makePin(): string {
  return String(crypto.randomInt(100000, 999999));
}

function handleDbError(context: string, error: unknown): never {
  console.error(`Database error (${context}):`, error);
  throw new Error('Une erreur de base de données est survenue. Veuillez réessayer.', {
    cause: error,
  });
}

export async function getOrCreateUser(uid: string, email: string, displayName = '') {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email: cleanText(email, 160),
        displayName: cleanText(displayName, 100),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanText(email, 160),
          displayName: cleanText(displayName, 100),
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    handleDbError('getOrCreateUser', error);
  }
}

export function mapShopRow(row: typeof shops.$inferSelect) {
  return {
    id: row.shopId,
    ownerId: row.ownerUid,
    shopCode: row.shopCode,
    name: row.name,
    city: row.city,
    district: row.district,
    pin: row.pin,
    phoneDisplay: row.phoneDisplay,
    autoDeleteAfterPrint: row.autoDeleteAfterPrint,
    bwA4Price: row.bwA4Price,
    colorA4Price: row.colorA4Price,
    bwA3Price: row.bwA3Price,
    colorA3Price: row.colorA3Price,
    idPhotoPrice: row.idPhotoPrice,
    laminationPrice: row.laminationPrice,
    bindingPrice: row.bindingPrice,
    createdAtIso: row.createdAt.toISOString(),
  };
}

export function mapSubRow(row: typeof subscriptions.$inferSelect) {
  return {
    id: row.subId,
    ownerId: row.ownerUid,
    shopId: row.shopId,
    shopCode: row.shopCode,
    shopName: row.shopName,
    city: row.city,
    district: row.district,
    plan: row.plan as PlanKey,
    status: row.status as SubStatusKey,
    monthlyPriceFcfa: row.monthlyPriceFcfa,
    paymentMethod: row.paymentMethod as SubPayKey,
    lastCodeUsed: row.lastCodeUsed,
    expiresAtIso: row.expiresAt.toISOString(),
    createdAtIso: row.createdAt.toISOString(),
  };
}

export function mapCodeRow(row: typeof accessCodes.$inferSelect) {
  return {
    id: row.code,
    code: row.code,
    plan: row.plan as PlanKey,
    durationDays: row.durationDays,
    priceFcfa: row.priceFcfa,
    paymentMethod: row.paymentMethod as SubPayKey,
    status: row.status as CodeStatusKey,
    note: row.note,
    createdBy: row.createdByUid,
    redeemedByShopId: row.usedByShopId,
    redeemedByShopName: row.usedByShopName,
    usedAtIso: row.usedAt ? row.usedAt.toISOString() : '',
    createdAtIso: row.createdAt.toISOString(),
  };
}

export async function getPublicShopByCodeFromSql(shopCode: string) {
  try {
    const cleaned = cleanText(shopCode, 24).toUpperCase();
    if (!cleaned) return null;
    const rows = await db
      .select()
      .from(shops)
      .where(eq(shops.shopCode, cleaned))
      .limit(1);
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      ownerId: r.ownerUid,
      shopId: r.shopId,
      shopCode: r.shopCode,
      name: r.name,
      city: r.city,
      district: r.district,
      pin: r.pin,
      bwA4Price: r.bwA4Price,
      colorA4Price: r.colorA4Price,
      bwA3Price: r.bwA3Price,
      colorA3Price: r.colorA3Price,
      idPhotoPrice: r.idPhotoPrice,
      laminationPrice: r.laminationPrice,
      bindingPrice: r.bindingPrice,
    };
  } catch (error) {
    console.error('SQL lookup for public shop failed:', error);
    return null;
  }
}

export async function syncOrLoadOwnerShop(
  uid: string,
  email: string,
  displayName: string,
  initialShop?: Partial<{
    shopId: string;
    shopCode: string;
    name: string;
    city: string;
    district: string;
    pin: string;
    phoneDisplay: string;
    autoDeleteAfterPrint: boolean;
    bwA4Price: number;
    colorA4Price: number;
    bwA3Price: number;
    colorA3Price: number;
    idPhotoPrice: number;
    laminationPrice: number;
    bindingPrice: number;
  }>
) {
  try {
    const userRow = await getOrCreateUser(uid, email, displayName);
    const existing = await db
      .select()
      .from(shops)
      .where(eq(shops.ownerUserId, userRow.id))
      .limit(1);

    if (existing[0]) {
      return mapShopRow(existing[0]);
    }

    const city = cleanText(initialShop?.city, 60) || 'Ouagadougou';
    const shopId =
      cleanText(initialShop?.shopId, 128) || `shop_${crypto.randomBytes(10).toString('hex')}`;
    const shopCode =
      cleanText(initialShop?.shopCode, 24).toUpperCase() || makeShopCode(city);
    const pin = /^[0-9]{6}$/.test(String(initialShop?.pin || ''))
      ? String(initialShop?.pin)
      : makePin();
    const rawName = cleanText(initialShop?.name, 80);
    const name =
      rawName.length >= 2
        ? rawName
        : displayName
          ? `Secrétariat ${cleanText(displayName, 40)}`
          : 'Secrétariat FasoPrint';

    const inserted = await db
      .insert(shops)
      .values({
        shopId,
        ownerUserId: userRow.id,
        ownerUid: uid,
        shopCode,
        name,
        city,
        district: cleanText(initialShop?.district, 80) || 'Centre-ville',
        pin,
        phoneDisplay: cleanText(initialShop?.phoneDisplay, 32),
        autoDeleteAfterPrint:
          typeof initialShop?.autoDeleteAfterPrint === 'boolean'
            ? initialShop.autoDeleteAfterPrint
            : true,
        bwA4Price: clampInt(initialShop?.bwA4Price, 50),
        colorA4Price: clampInt(initialShop?.colorA4Price, 200),
        bwA3Price: clampInt(initialShop?.bwA3Price, 100),
        colorA3Price: clampInt(initialShop?.colorA3Price, 500),
        idPhotoPrice: clampInt(initialShop?.idPhotoPrice, 1000),
        laminationPrice: clampInt(initialShop?.laminationPrice, 300),
        bindingPrice: clampInt(initialShop?.bindingPrice, 750),
      })
      .onConflictDoNothing()
      .returning();

    if (inserted[0]) return mapShopRow(inserted[0]);

    const refetched = await db
      .select()
      .from(shops)
      .where(eq(shops.ownerUserId, userRow.id))
      .limit(1);
    if (!refetched[0]) {
      throw new Error('Impossible de créer ou charger le secrétariat.');
    }
    return mapShopRow(refetched[0]);
  } catch (error) {
    handleDbError('syncOrLoadOwnerShop', error);
  }
}

export async function updateOwnerShopInSql(
  uid: string,
  patch: Partial<{
    name: string;
    city: string;
    district: string;
    pin: string;
    phoneDisplay: string;
    autoDeleteAfterPrint: boolean;
    bwA4Price: number;
    colorA4Price: number;
    bwA3Price: number;
    colorA3Price: number;
    idPhotoPrice: number;
    laminationPrice: number;
    bindingPrice: number;
  }>
) {
  try {
    const existing = await db
      .select()
      .from(shops)
      .where(eq(shops.ownerUid, uid))
      .limit(1);
    if (!existing[0]) return null;
    const current = existing[0];

    const updated = await db
      .update(shops)
      .set({
        name: cleanText(patch.name, 80).length >= 2 ? cleanText(patch.name, 80) : current.name,
        city: cleanText(patch.city, 60) || current.city,
        district: cleanText(patch.district, 80) || current.district,
        pin: /^[0-9]{6}$/.test(String(patch.pin || '')) ? String(patch.pin) : current.pin,
        phoneDisplay:
          typeof patch.phoneDisplay === 'string'
            ? cleanText(patch.phoneDisplay, 32)
            : current.phoneDisplay,
        autoDeleteAfterPrint:
          typeof patch.autoDeleteAfterPrint === 'boolean'
            ? patch.autoDeleteAfterPrint
            : current.autoDeleteAfterPrint,
        bwA4Price: clampInt(patch.bwA4Price, current.bwA4Price),
        colorA4Price: clampInt(patch.colorA4Price, current.colorA4Price),
        bwA3Price: clampInt(patch.bwA3Price, current.bwA3Price),
        colorA3Price: clampInt(patch.colorA3Price, current.colorA3Price),
        idPhotoPrice: clampInt(patch.idPhotoPrice, current.idPhotoPrice),
        laminationPrice: clampInt(patch.laminationPrice, current.laminationPrice),
        bindingPrice: clampInt(patch.bindingPrice, current.bindingPrice),
        updatedAt: new Date(),
      })
      .where(eq(shops.id, current.id))
      .returning();

    return mapShopRow(updated[0]);
  } catch (error) {
    handleDbError('updateOwnerShopInSql', error);
  }
}

export async function createPrintRecordInSql(
  uid: string,
  input: {
    recordId?: string;
    shopId?: string;
    jobCode: string;
    customerName: string;
    fileCount: number;
    fileNamesSummary: string;
    copies: number;
    colorMode: 'bw' | 'color';
    paperFormat: 'A4' | 'A3' | 'ID';
    sides: 'single' | 'duplex';
    finishing: 'none' | 'lamination' | 'binding';
    amountFcfa: number;
    status: 'printed' | 'cancelled';
    paymentMethod: PaymentKey;
    source: 'qr' | 'counter';
  }
) {
  try {
    const owned = await db
      .select()
      .from(shops)
      .where(eq(shops.ownerUid, uid))
      .limit(1);
    if (!owned[0]) return null;

    const recordId =
      cleanText(input.recordId, 128) || `rec_${crypto.randomBytes(10).toString('hex')}`;

    const rows = await db
      .insert(printRecords)
      .values({
        recordId,
        shopRefId: owned[0].id,
        shopId: owned[0].shopId,
        ownerUid: uid,
        jobCode: cleanText(input.jobCode, 20) || '#0',
        customerName: cleanText(input.customerName, 60) || 'Client au comptoir',
        fileCount: clampInt(input.fileCount, 1, 1, 50),
        fileNamesSummary: cleanText(input.fileNamesSummary, 200) || 'Document',
        copies: clampInt(input.copies, 1, 1, 500),
        colorMode: input.colorMode === 'color' ? 'color' : 'bw',
        paperFormat:
          input.paperFormat === 'A3' || input.paperFormat === 'ID' ? input.paperFormat : 'A4',
        sides: input.sides === 'duplex' ? 'duplex' : 'single',
        finishing:
          input.finishing === 'lamination' || input.finishing === 'binding'
            ? input.finishing
            : 'none',
        amountFcfa: clampInt(input.amountFcfa, 0),
        status: input.status === 'cancelled' ? 'cancelled' : 'printed',
        paymentMethod: ['cash', 'orange_money', 'moov_money', 'wave', 'unpaid'].includes(
          input.paymentMethod
        )
          ? input.paymentMethod
          : 'cash',
        source: input.source === 'counter' ? 'counter' : 'qr',
      })
      .onConflictDoNothing()
      .returning();

    const row =
      rows[0] ||
      (
        await db
          .select()
          .from(printRecords)
          .where(eq(printRecords.recordId, recordId))
          .limit(1)
      )[0];

    return {
      id: row.recordId,
      ownerId: row.ownerUid,
      shopId: row.shopId,
      jobCode: row.jobCode,
      customerName: row.customerName,
      fileCount: row.fileCount,
      fileNamesSummary: row.fileNamesSummary,
      copies: row.copies,
      colorMode: row.colorMode as 'bw' | 'color',
      paperFormat: row.paperFormat as 'A4' | 'A3' | 'ID',
      sides: row.sides as 'single' | 'duplex',
      finishing: row.finishing as 'none' | 'lamination' | 'binding',
      amountFcfa: row.amountFcfa,
      status: row.status as 'printed' | 'cancelled',
      paymentMethod: row.paymentMethod as PaymentKey,
      source: row.source as 'qr' | 'counter',
      createdAtIso: row.createdAt.toISOString(),
    };
  } catch (error) {
    handleDbError('createPrintRecordInSql', error);
  }
}

export async function listOwnerPrintRecords(uid: string, pageLimit = 100, offset = 0) {
  try {
    const safeLimit = clampInt(pageLimit, 100, 1, 500);
    const safeOffset = clampInt(offset, 0, 0, 100_000);
    const rows = await db
      .select()
      .from(printRecords)
      .where(eq(printRecords.ownerUid, uid))
      .orderBy(desc(printRecords.createdAt))
      .limit(safeLimit)
      .offset(safeOffset);

    const totalRes = await db
      .select({ total: count() })
      .from(printRecords)
      .where(eq(printRecords.ownerUid, uid));

    return {
      total: Number(totalRes[0]?.total ?? 0),
      records: rows.map((row) => ({
        id: row.recordId,
        ownerId: row.ownerUid,
        shopId: row.shopId,
        jobCode: row.jobCode,
        customerName: row.customerName,
        fileCount: row.fileCount,
        fileNamesSummary: row.fileNamesSummary,
        copies: row.copies,
        colorMode: row.colorMode as 'bw' | 'color',
        paperFormat: row.paperFormat as 'A4' | 'A3' | 'ID',
        sides: row.sides as 'single' | 'duplex',
        finishing: row.finishing as 'none' | 'lamination' | 'binding',
        amountFcfa: row.amountFcfa,
        status: row.status as 'printed' | 'cancelled',
        paymentMethod: row.paymentMethod as PaymentKey,
        source: row.source as 'qr' | 'counter',
        createdAtIso: row.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    handleDbError('listOwnerPrintRecords', error);
  }
}

export async function updatePrintRecordPaymentInSql(
  uid: string,
  recordId: string,
  paymentMethod: PaymentKey
) {
  try {
    if (!['cash', 'orange_money', 'moov_money', 'wave', 'unpaid'].includes(paymentMethod)) {
      throw new Error('Mode de paiement invalide.');
    }
    const updated = await db
      .update(printRecords)
      .set({ paymentMethod, updatedAt: new Date() })
      .where(and(eq(printRecords.recordId, recordId), eq(printRecords.ownerUid, uid)))
      .returning();
    return Boolean(updated[0]);
  } catch (error) {
    handleDbError('updatePrintRecordPaymentInSql', error);
  }
}

export async function getOrCreateOwnerSubscriptionInSql(
  uid: string,
  email: string,
  displayName: string
) {
  try {
    const shop = await syncOrLoadOwnerShop(uid, email, displayName);
    const existing = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.ownerUid, uid))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);

    if (existing[0]) {
      return mapSubRow(existing[0]);
    }

    const shopRows = await db
      .select({ id: shops.id })
      .from(shops)
      .where(eq(shops.shopId, shop.id))
      .limit(1);

    const subId = `sub_${shop.id}`;
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const inserted = await db
      .insert(subscriptions)
      .values({
        subId,
        shopRefId: shopRows[0]?.id ?? null,
        shopId: shop.id,
        ownerUid: uid,
        shopCode: shop.shopCode,
        shopName: shop.name,
        city: shop.city,
        district: shop.district,
        plan: 'essential',
        status: 'trial',
        monthlyPriceFcfa: 0,
        paymentMethod: 'free',
        lastCodeUsed: '',
        expiresAt,
      })
      .onConflictDoNothing()
      .returning();

    const row =
      inserted[0] ||
      (
        await db
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.subId, subId))
          .limit(1)
      )[0];

    return mapSubRow(row);
  } catch (error) {
    handleDbError('getOrCreateOwnerSubscriptionInSql', error);
  }
}

export async function redeemAccessCodeInSql(
  uid: string,
  email: string,
  displayName: string,
  rawCode: string
) {
  const code = cleanText(rawCode, 32).toUpperCase();
  if (!ACCESS_CODE_REGEX.test(code)) {
    throw new Error('Format de code invalide (ex. FP-PRO-XXXX-XXXX).');
  }

  try {
    const shop = await syncOrLoadOwnerShop(uid, email, displayName);
    const currentSub = await getOrCreateOwnerSubscriptionInSql(uid, email, displayName);

    const result = await db.transaction(async (tx) => {
      const codeRows = await tx
        .select()
        .from(accessCodes)
        .where(eq(accessCodes.code, code))
        .limit(1);

      const found = codeRows[0];
      if (!found) {
        throw new Error('Code d’accès introuvable.');
      }
      if (found.status !== 'available') {
        throw new Error(
          found.status === 'used'
            ? 'Ce code d’accès a déjà été utilisé.'
            : 'Ce code d’accès a été révoqué.'
        );
      }

      const baseMs = Math.max(Date.now(), new Date(currentSub.expiresAtIso).getTime());
      const nextExpiry = new Date(baseMs + found.durationDays * 24 * 60 * 60 * 1000);
      const plan = (found.plan in PLAN_PRICES ? found.plan : 'essential') as PlanKey;

      const updatedCode = await tx
        .update(accessCodes)
        .set({
          status: 'used',
          usedByShopId: shop.id,
          usedByShopName: shop.name,
          usedByUid: uid,
          usedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(accessCodes.id, found.id), eq(accessCodes.status, 'available')))
        .returning();

      if (!updatedCode[0]) {
        throw new Error('Ce code d’accès vient d’être utilisé.');
      }

      const updatedSub = await tx
        .update(subscriptions)
        .set({
          plan,
          status: 'active',
          monthlyPriceFcfa: PLAN_PRICES[plan],
          lastCodeUsed: code,
          expiresAt: nextExpiry,
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.subId, currentSub.id))
        .returning();

      return mapSubRow(updatedSub[0]);
    });

    return result;
  } catch (error) {
    if (error instanceof Error && /code d’accès|Format de code/i.test(error.message)) {
      throw error;
    }
    handleDbError('redeemAccessCodeInSql', error);
  }
}

export async function listSubscriptionsAdminSql(opts: {
  limit?: number;
  offset?: number;
  search?: string;
}) {
  try {
    const safeLimit = clampInt(opts.limit, 50, 1, 200);
    const safeOffset = clampInt(opts.offset, 0, 0, 1_000_000);
    const term = cleanText(opts.search, 80);

    const whereClause = term
      ? or(
          ilike(subscriptions.shopName, `%${term}%`),
          ilike(subscriptions.shopCode, `%${term}%`),
          ilike(subscriptions.city, `%${term}%`),
          ilike(subscriptions.district, `%${term}%`)
        )
      : undefined;

    const rows = whereClause
      ? await db
          .select()
          .from(subscriptions)
          .where(whereClause)
          .orderBy(desc(subscriptions.createdAt))
          .limit(safeLimit)
          .offset(safeOffset)
      : await db
          .select()
          .from(subscriptions)
          .orderBy(desc(subscriptions.createdAt))
          .limit(safeLimit)
          .offset(safeOffset);

    const totalRes = whereClause
      ? await db.select({ total: count() }).from(subscriptions).where(whereClause)
      : await db.select({ total: count() }).from(subscriptions);

    return {
      total: Number(totalRes[0]?.total ?? 0),
      limit: safeLimit,
      offset: safeOffset,
      subscriptions: rows.map(mapSubRow),
    };
  } catch (error) {
    handleDbError('listSubscriptionsAdminSql', error);
  }
}

export async function createSubscriptionAdminSql(
  adminUid: string,
  input: {
    shopName: string;
    city: string;
    district: string;
    plan: PlanKey;
    durationDays: number;
    paymentMethod: SubPayKey;
    lastCodeUsed?: string;
  }
) {
  const shopName = cleanText(input.shopName, 80);
  const city = cleanText(input.city, 60);
  const district = cleanText(input.district, 80);
  if (shopName.length < 2 || city.length < 2 || district.length < 2) {
    throw new Error('Renseignez le nom, la ville et le quartier du secrétariat.');
  }

  const plan: PlanKey = input.plan in PLAN_PRICES ? input.plan : 'essential';
  const durationDays = clampInt(input.durationDays, 30, 1, 1095);
  const paymentMethod: SubPayKey = [
    'cash',
    'orange_money',
    'moov_money',
    'wave',
    'free',
  ].includes(input.paymentMethod)
    ? input.paymentMethod
    : 'orange_money';
  const shopId = `manual_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const subId = `sub_${shopId}`;
  const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

  try {
    const inserted = await db
      .insert(subscriptions)
      .values({
        subId,
        shopRefId: null,
        shopId,
        ownerUid: adminUid,
        shopCode: makeShopCode(city),
        shopName,
        city,
        district,
        plan,
        status: paymentMethod === 'free' && plan === 'essential' ? 'trial' : 'active',
        monthlyPriceFcfa: PLAN_PRICES[plan],
        paymentMethod,
        lastCodeUsed: cleanText(input.lastCodeUsed, 32),
        expiresAt,
      })
      .returning();

    return mapSubRow(inserted[0]);
  } catch (error) {
    handleDbError('createSubscriptionAdminSql', error);
  }
}

export async function updateSubscriptionAdminSql(
  subId: string,
  patch: Partial<{
    plan: PlanKey;
    status: SubStatusKey;
    monthlyPriceFcfa: number;
    paymentMethod: SubPayKey;
    expiresAtIso: string;
  }>
) {
  try {
    const existing = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.subId, subId))
      .limit(1);
    if (!existing[0]) return null;
    const curr = existing[0];

    const updated = await db
      .update(subscriptions)
      .set({
        plan: patch.plan && patch.plan in PLAN_PRICES ? patch.plan : curr.plan,
        status:
          patch.status && ['active', 'trial', 'expired', 'suspended'].includes(patch.status)
            ? patch.status
            : curr.status,
        monthlyPriceFcfa:
          typeof patch.monthlyPriceFcfa === 'number'
            ? clampInt(patch.monthlyPriceFcfa, curr.monthlyPriceFcfa)
            : curr.monthlyPriceFcfa,
        paymentMethod:
          patch.paymentMethod &&
          ['cash', 'orange_money', 'moov_money', 'wave', 'free'].includes(patch.paymentMethod)
            ? patch.paymentMethod
            : curr.paymentMethod,
        expiresAt: patch.expiresAtIso ? new Date(patch.expiresAtIso) : curr.expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.id, curr.id))
      .returning();

    return mapSubRow(updated[0]);
  } catch (error) {
    handleDbError('updateSubscriptionAdminSql', error);
  }
}

export async function listAccessCodesAdminSql(opts: {
  limit?: number;
  offset?: number;
  status?: string;
}) {
  try {
    const safeLimit = clampInt(opts.limit, 100, 1, 500);
    const safeOffset = clampInt(opts.offset, 0, 0, 1_000_000);
    const statusFilter =
      opts.status && ['available', 'used', 'revoked'].includes(opts.status)
        ? opts.status
        : undefined;

    const rows = statusFilter
      ? await db
          .select()
          .from(accessCodes)
          .where(eq(accessCodes.status, statusFilter))
          .orderBy(desc(accessCodes.createdAt))
          .limit(safeLimit)
          .offset(safeOffset)
      : await db
          .select()
          .from(accessCodes)
          .orderBy(desc(accessCodes.createdAt))
          .limit(safeLimit)
          .offset(safeOffset);

    const totalRes = statusFilter
      ? await db
          .select({ total: count() })
          .from(accessCodes)
          .where(eq(accessCodes.status, statusFilter))
      : await db.select({ total: count() }).from(accessCodes);

    return {
      total: Number(totalRes[0]?.total ?? 0),
      limit: safeLimit,
      offset: safeOffset,
      codes: rows.map(mapCodeRow),
    };
  } catch (error) {
    handleDbError('listAccessCodesAdminSql', error);
  }
}

export async function createAccessCodesBatchAdminSql(
  adminUid: string,
  items: {
    code: string;
    plan: PlanKey;
    durationDays: number;
    priceFcfa: number;
    paymentMethod?: SubPayKey;
    note: string;
  }[]
) {
  try {
    const values = items
      .map((item) => ({
        code: cleanText(item.code, 32).toUpperCase(),
        plan: item.plan in PLAN_PRICES ? item.plan : 'essential',
        durationDays: clampInt(item.durationDays, 30, 1, 1095),
        priceFcfa: clampInt(item.priceFcfa, PLAN_PRICES[item.plan in PLAN_PRICES ? item.plan : 'essential']),
        paymentMethod: ['cash', 'orange_money', 'moov_money', 'wave', 'free'].includes(
          String(item.paymentMethod)
        )
          ? String(item.paymentMethod)
          : 'orange_money',
        status: 'available',
        note: cleanText(item.note, 120),
        createdByUid: adminUid,
      }))
      .filter((v) => ACCESS_CODE_REGEX.test(v.code));

    if (values.length === 0) return [];

    const inserted = await db
      .insert(accessCodes)
      .values(values)
      .onConflictDoNothing()
      .returning();

    return inserted.map(mapCodeRow);
  } catch (error) {
    handleDbError('createAccessCodesBatchAdminSql', error);
  }
}

export async function revokeAccessCodeAdminSql(rawCode: string) {
  const code = cleanText(rawCode, 32).toUpperCase();
  try {
    const updated = await db
      .update(accessCodes)
      .set({ status: 'revoked', updatedAt: new Date() })
      .where(and(eq(accessCodes.code, code), eq(accessCodes.status, 'available')))
      .returning();
    return Boolean(updated[0]);
  } catch (error) {
    handleDbError('revokeAccessCodeAdminSql', error);
  }
}

export async function setAccessCodeStatusAdminSql(
  rawCode: string,
  nextStatus: 'available' | 'revoked'
) {
  const code = cleanText(rawCode, 32).toUpperCase();
  if (nextStatus !== 'available' && nextStatus !== 'revoked') {
    throw new Error('Statut invalide.');
  }
  try {
    const existing = await db
      .select()
      .from(accessCodes)
      .where(eq(accessCodes.code, code))
      .limit(1);
    if (!existing[0] || existing[0].status === 'used') {
      return null;
    }
    const updated = await db
      .update(accessCodes)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(accessCodes.id, existing[0].id))
      .returning();
    return mapCodeRow(updated[0]);
  } catch (error) {
    handleDbError('setAccessCodeStatusAdminSql', error);
  }
}

export async function getAdminStatsSql() {
  try {
    const [shopCount] = await db.select({ total: count() }).from(shops);
    const [subCount] = await db.select({ total: count() }).from(subscriptions);
    const [activeSubCount] = await db
      .select({ total: count() })
      .from(subscriptions)
      .where(eq(subscriptions.status, 'active'));
    const [availableCodesCount] = await db
      .select({ total: count() })
      .from(accessCodes)
      .where(eq(accessCodes.status, 'available'));
    const [recordTotals] = await db
      .select({
        count: count(),
        revenue: sql<number>`coalesce(sum(${printRecords.amountFcfa}), 0)`,
      })
      .from(printRecords);

    return {
      shopsTotal: Number(shopCount?.total ?? 0),
      subscriptionsTotal: Number(subCount?.total ?? 0),
      activeSubscriptions: Number(activeSubCount?.total ?? 0),
      availableCodes: Number(availableCodesCount?.total ?? 0),
      printRecordsTotal: Number(recordTotals?.count ?? 0),
      printRevenueFcfa: Number(recordTotals?.revenue ?? 0),
    };
  } catch (error) {
    handleDbError('getAdminStatsSql', error);
  }
}

const VALID_POS_CATEGORIES: PosCategoryKey[] = [
  'photocopie',
  'article',
  'plastification',
  'reliure',
  'saisie',
  'autre',
];

function mapPosSaleRow(row: typeof posSales.$inferSelect) {
  return {
    id: row.saleId,
    ownerId: row.ownerUid,
    shopId: row.shopId,
    ticketCode: row.ticketCode,
    category: (VALID_POS_CATEGORIES.includes(row.category as PosCategoryKey)
      ? row.category
      : 'autre') as PosCategoryKey,
    label: row.label,
    quantity: row.quantity,
    unitPriceFcfa: row.unitPriceFcfa,
    totalFcfa: row.totalFcfa,
    paymentMethod: row.paymentMethod as PaymentKey,
    createdAtIso: row.createdAt.toISOString(),
  };
}

export async function listOwnerPosSales(uid: string, pageLimit = 200, offset = 0) {
  try {
    const safeLimit = clampInt(pageLimit, 200, 1, 500);
    const safeOffset = clampInt(offset, 0, 0, 100_000);
    const rows = await db
      .select()
      .from(posSales)
      .where(eq(posSales.ownerUid, uid))
      .orderBy(desc(posSales.createdAt))
      .limit(safeLimit)
      .offset(safeOffset);

    const totalRes = await db
      .select({ total: count() })
      .from(posSales)
      .where(eq(posSales.ownerUid, uid));

    return {
      total: Number(totalRes[0]?.total ?? 0),
      sales: rows.map(mapPosSaleRow),
    };
  } catch (error) {
    handleDbError('listOwnerPosSales', error);
  }
}

export async function createPosSalesBatchInSql(
  uid: string,
  paymentMethod: PaymentKey,
  items: {
    category?: PosCategoryKey;
    label: string;
    quantity: number;
    unitPriceFcfa: number;
  }[]
) {
  const safePayment: PaymentKey = [
    'cash',
    'orange_money',
    'moov_money',
    'wave',
  ].includes(paymentMethod)
    ? paymentMethod
    : 'cash';

  const cleanedItems = items
    .slice(0, 30)
    .map((item) => {
      const label = cleanText(item.label, 120);
      const quantity = clampInt(item.quantity, 1, 1, 10_000);
      const unitPriceFcfa = clampInt(item.unitPriceFcfa, 0, 0, 10_000_000);
      const category: PosCategoryKey =
        item.category && VALID_POS_CATEGORIES.includes(item.category)
          ? item.category
          : 'autre';
      return {
        category,
        label,
        quantity,
        unitPriceFcfa,
        totalFcfa: quantity * unitPriceFcfa,
      };
    })
    .filter((i) => i.label.length >= 1 && i.totalFcfa >= 0);

  if (cleanedItems.length === 0) {
    throw new Error('Ajoutez au moins un article ou service avec un libellé.');
  }

  try {
    const owned = await db
      .select()
      .from(shops)
      .where(eq(shops.ownerUid, uid))
      .limit(1);
    if (!owned[0]) return null;

    const ticketCode = `V-${crypto.randomInt(100, 999)}`;
    const inserted = await db.transaction(async (tx) => {
      return tx
        .insert(posSales)
        .values(
          cleanedItems.map((item) => ({
            saleId: `pos_${crypto.randomBytes(8).toString('hex')}`,
            shopRefId: owned[0].id,
            shopId: owned[0].shopId,
            ownerUid: uid,
            ticketCode,
            category: item.category,
            label: item.label,
            quantity: item.quantity,
            unitPriceFcfa: item.unitPriceFcfa,
            totalFcfa: item.totalFcfa,
            paymentMethod: safePayment,
          }))
        )
        .returning();
    });

    return inserted.map(mapPosSaleRow);
  } catch (error) {
    handleDbError('createPosSalesBatchInSql', error);
  }
}

export async function deletePosSaleInSql(uid: string, saleId: string) {
  try {
    const deleted = await db
      .delete(posSales)
      .where(and(eq(posSales.saleId, saleId), eq(posSales.ownerUid, uid)))
      .returning();
    return Boolean(deleted[0]);
  } catch (error) {
    handleDbError('deletePosSaleInSql', error);
  }
}

export async function isCodeSessionActiveInSql(uid: string, subId: string): Promise<boolean> {
  if (!uid.startsWith('code_') || !subId) return false;
  try {
    const rows = await db
      .select({
        status: subscriptions.status,
        expiresAt: subscriptions.expiresAt,
      })
      .from(subscriptions)
      .where(and(eq(subscriptions.subId, subId), eq(subscriptions.ownerUid, uid)))
      .limit(1);
    const row = rows[0];
    if (!row) return false;
    if (row.status === 'suspended' || row.status === 'expired') return false;
    if (row.expiresAt.getTime() <= Date.now()) return false;
    return true;
  } catch (error) {
    console.error('Database error (isCodeSessionActiveInSql):', error);
    return false;
  }
}

export class AccessCodeAuthError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function signInWithAccessCodeInSql(
  rawCode: string,
  shopDetails?: { shopName?: string; city?: string; district?: string }
) {
  const code = cleanText(rawCode, 32).toUpperCase();
  if (!ACCESS_CODE_REGEX.test(code)) {
    throw new AccessCodeAuthError(
      'Format de code invalide (ex. FP-PRO-XXXX-XXXX).',
      400
    );
  }

  try {
    return await db.transaction(async (tx) => {
      const codeRows = await tx
        .select()
        .from(accessCodes)
        .where(eq(accessCodes.code, code))
        .limit(1);

      const found = codeRows[0];
      if (!found) {
        throw new AccessCodeAuthError(
          'Code d’accès introuvable. Vérifiez la saisie ou assurez-vous que ce code a été généré depuis votre compte administrateur connecté.',
          404
        );
      }
      if (found.status === 'revoked') {
        throw new AccessCodeAuthError(
          'Ce code d’accès a été révoqué par l’administration.',
          403
        );
      }

      // Connexion récurrente avec un code déjà lié à un espace créé par code
      if (found.status === 'used') {
        if (!found.usedByUid || !found.usedByUid.startsWith('code_')) {
          throw new AccessCodeAuthError(
            'Ce code a déjà été utilisé sur un compte Google. Connectez-vous avec Google ou demandez un code de connexion à l’administration.',
            409
          );
        }

        const existingShopRows = await tx
          .select()
          .from(shops)
          .where(eq(shops.ownerUid, found.usedByUid))
          .limit(1);
        const existingShop = existingShopRows[0];
        if (!existingShop) {
          throw new AccessCodeAuthError(
            'Secrétariat associé introuvable. Contactez l’administration.',
            404
          );
        }

        const subRows = await tx
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.ownerUid, found.usedByUid))
          .orderBy(desc(subscriptions.createdAt))
          .limit(1);
        const sub = subRows[0];
        if (!sub) {
          throw new AccessCodeAuthError(
            'Abonnement associé introuvable. Contactez l’administration.',
            404
          );
        }
        if (sub.status === 'suspended') {
          throw new AccessCodeAuthError(
            'Votre abonnement est suspendu. Contactez le 70 47 83 22 / 76 12 78 09.',
            403
          );
        }
        if (sub.status === 'expired' || sub.expiresAt.getTime() <= Date.now()) {
          throw new AccessCodeAuthError(
            'Votre abonnement a expiré. Contactez le 70 47 83 22 / 76 12 78 09 pour le renouveler.',
            403
          );
        }

        return {
          uid: found.usedByUid,
          code,
          isNew: false,
          shop: mapShopRow(existingShop),
          subscription: mapSubRow(sub),
        };
      }

      // Première connexion avec un code disponible
      const linkedSubRows = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.lastCodeUsed, code))
        .orderBy(desc(subscriptions.createdAt))
        .limit(1);
      const linkedSub = linkedSubRows[0];

      if (linkedSub) {
        if (linkedSub.status === 'suspended') {
          throw new AccessCodeAuthError(
            'Cet abonnement est suspendu. Contactez le 70 47 83 22 / 76 12 78 09.',
            403
          );
        }
        if (
          linkedSub.status === 'expired' ||
          linkedSub.expiresAt.getTime() <= Date.now()
        ) {
          throw new AccessCodeAuthError(
            'Cet abonnement a expiré. Contactez le 70 47 83 22 / 76 12 78 09.',
            403
          );
        }
      }

      const codeHash = crypto.createHash('sha256').update(code).digest('hex').slice(0, 20);
      const ownerUid = `code_${codeHash}`;

      const city =
        linkedSub?.city || cleanText(shopDetails?.city, 60) || 'Ouagadougou';
      const district =
        linkedSub?.district || cleanText(shopDetails?.district, 80) || 'Centre-ville';
      const requestedName = cleanText(shopDetails?.shopName, 80);
      const shopName =
        linkedSub?.shopName ||
        (requestedName.length >= 2 ? requestedName : 'Secrétariat FasoPrint');
      const shopId =
        linkedSub?.shopId || `shop_${crypto.randomBytes(8).toString('hex')}`;
      const shopCode = linkedSub?.shopCode || makeShopCode(city);
      const plan: PlanKey = (
        (linkedSub?.plan || found.plan) in PLAN_PRICES
          ? linkedSub?.plan || found.plan
          : 'essential'
      ) as PlanKey;

      const userRows = await tx
        .insert(users)
        .values({
          uid: ownerUid,
          email: '',
          displayName: shopName,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            displayName: shopName,
            updatedAt: new Date(),
          },
        })
        .returning();
      const userRow = userRows[0];

      const shopRows = await tx
        .insert(shops)
        .values({
          shopId,
          ownerUserId: userRow.id,
          ownerUid,
          shopCode,
          name: shopName,
          city,
          district,
          pin: makePin(),
          phoneDisplay: '',
          autoDeleteAfterPrint: true,
        })
        .returning();
      const createdShop = shopRows[0];

      // Verrouillage atomique du code pour empêcher une double création concurrente
      const claimedCode = await tx
        .update(accessCodes)
        .set({
          status: 'used',
          usedByShopId: createdShop.shopId,
          usedByShopName: createdShop.name,
          usedByUid: ownerUid,
          usedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(accessCodes.id, found.id), eq(accessCodes.status, 'available')))
        .returning();

      if (!claimedCode[0]) {
        throw new AccessCodeAuthError(
          'Ce code vient d’être activé. Réessayez pour ouvrir votre espace.',
          409
        );
      }

      let finalSub: typeof subscriptions.$inferSelect;
      if (linkedSub) {
        const updatedSubs = await tx
          .update(subscriptions)
          .set({
            shopRefId: createdShop.id,
            shopId: createdShop.shopId,
            ownerUid,
            shopCode: createdShop.shopCode,
            shopName: createdShop.name,
            updatedAt: new Date(),
          })
          .where(eq(subscriptions.id, linkedSub.id))
          .returning();
        finalSub = updatedSubs[0];
      } else {
        const expiresAt = new Date(
          Date.now() + found.durationDays * 24 * 60 * 60 * 1000
        );
        const insertedSubs = await tx
          .insert(subscriptions)
          .values({
            subId: `sub_${createdShop.shopId}`,
            shopRefId: createdShop.id,
            shopId: createdShop.shopId,
            ownerUid,
            shopCode: createdShop.shopCode,
            shopName: createdShop.name,
            city: createdShop.city,
            district: createdShop.district,
            plan,
            status: 'active',
            monthlyPriceFcfa: PLAN_PRICES[plan],
            paymentMethod: found.paymentMethod,
            lastCodeUsed: code,
            expiresAt,
          })
          .returning();
        finalSub = insertedSubs[0];
      }

      return {
        uid: ownerUid,
        code,
        isNew: true,
        shop: mapShopRow(createdShop),
        subscription: mapSubRow(finalSub),
      };
    });
  } catch (error) {
    if (error instanceof AccessCodeAuthError) {
      throw error;
    }
    handleDbError('signInWithAccessCodeInSql', error);
  }
}
