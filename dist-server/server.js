var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server.ts
import crypto3 from "crypto";
import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import http from "http";
import multer from "multer";
import path from "path";
import { WebSocket, WebSocketServer } from "ws";

// src/lib/firebase-admin.ts
import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "formidable-bruin-s41j7",
  appId: "1:921712169194:web:d13ee2a651c17351144793",
  apiKey: "AIzaSyAzunGVd8EsINWXPLxSrydrb59jKp1FUBk",
  authDomain: "formidable-bruin-s41j7.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-cefb1f0f-7146-43c6-bb8c-ac4dc4298c52",
  storageBucket: "formidable-bruin-s41j7.firebasestorage.app",
  messagingSenderId: "921712169194",
  measurementId: "",
  oAuthClientId: "921712169194-8mi51lijnljujotjhaigb5gigt5dsrjn.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// src/lib/firebase-admin.ts
var adminApp = getApps().length ? getApp() : initializeApp({
  projectId: firebase_applet_config_default.projectId
});
var adminAuth = getAuth(adminApp);

// src/lib/session-token.ts
import crypto from "crypto";
var TOKEN_PREFIX = "fpc.";
var SESSION_TTL_MS = 12 * 60 * 60 * 1e3;
var EPHEMERAL_SECRET = crypto.randomBytes(32).toString("hex");
function getSigningSecret() {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}
function sign(encodedPayload) {
  return crypto.createHmac("sha256", getSigningSecret()).update(encodedPayload).digest("base64url");
}
function createCodeSessionToken(input) {
  const payload = {
    uid: input.uid,
    shopId: input.shopId,
    subId: input.subId,
    code: input.code,
    name: input.name.slice(0, 80),
    exp: Date.now() + SESSION_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = sign(encoded);
  return `${TOKEN_PREFIX}${encoded}.${signature}`;
}
function isCodeSessionToken(token) {
  return token.startsWith(TOKEN_PREFIX);
}
function verifyCodeSessionToken(token) {
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const body = token.slice(TOKEN_PREFIX.length);
  const dotIdx = body.indexOf(".");
  if (dotIdx <= 0) return null;
  const encoded = body.slice(0, dotIdx);
  const receivedSig = body.slice(dotIdx + 1);
  if (!encoded || !receivedSig) return null;
  const expectedSig = sign(encoded);
  const a = Buffer.from(receivedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    );
    if (typeof parsed.uid !== "string" || !parsed.uid.startsWith("code_") || typeof parsed.shopId !== "string" || typeof parsed.subId !== "string" || typeof parsed.code !== "string" || typeof parsed.exp !== "number" || parsed.exp <= Date.now()) {
      return null;
    }
    return {
      uid: parsed.uid,
      shopId: parsed.shopId,
      subId: parsed.subId,
      code: parsed.code,
      name: typeof parsed.name === "string" ? parsed.name : "Secr\xE9tariat",
      exp: parsed.exp
    };
  } catch {
    return null;
  }
}

// src/db/repository.ts
import crypto2 from "crypto";
import { and, count, desc, eq, ilike, or, sql } from "drizzle-orm";

// src/db/index.ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  accessCodes: () => accessCodes,
  posSales: () => posSales,
  posSalesRelations: () => posSalesRelations,
  printRecords: () => printRecords,
  printRecordsRelations: () => printRecordsRelations,
  shops: () => shops,
  shopsRelations: () => shopsRelations,
  subscriptions: () => subscriptions,
  subscriptionsRelations: () => subscriptionsRelations,
  users: () => users,
  usersRelations: () => usersRelations
});
import { relations } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp
} from "drizzle-orm/pg-core";
var users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  email: text("email").notNull(),
  displayName: text("display_name").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var shops = pgTable(
  "shops",
  {
    id: serial("id").primaryKey(),
    shopId: text("shop_id").notNull().unique(),
    ownerUserId: integer("owner_user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
    ownerUid: text("owner_uid").notNull(),
    shopCode: text("shop_code").notNull().unique(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    district: text("district").notNull(),
    pin: text("pin").notNull(),
    phoneDisplay: text("phone_display").notNull().default(""),
    autoDeleteAfterPrint: boolean("auto_delete_after_print").notNull().default(true),
    bwA4Price: integer("bw_a4_price").notNull().default(50),
    colorA4Price: integer("color_a4_price").notNull().default(200),
    bwA3Price: integer("bw_a3_price").notNull().default(100),
    colorA3Price: integer("color_a3_price").notNull().default(500),
    idPhotoPrice: integer("id_photo_price").notNull().default(1e3),
    laminationPrice: integer("lamination_price").notNull().default(300),
    bindingPrice: integer("binding_price").notNull().default(750),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull()
  },
  (table) => [index("shops_owner_uid_idx").on(table.ownerUid)]
);
var printRecords = pgTable(
  "print_records",
  {
    id: serial("id").primaryKey(),
    recordId: text("record_id").notNull().unique(),
    shopRefId: integer("shop_ref_id").references(() => shops.id, { onDelete: "cascade" }).notNull(),
    shopId: text("shop_id").notNull(),
    ownerUid: text("owner_uid").notNull(),
    jobCode: text("job_code").notNull(),
    customerName: text("customer_name").notNull(),
    fileCount: integer("file_count").notNull().default(1),
    fileNamesSummary: text("file_names_summary").notNull(),
    copies: integer("copies").notNull().default(1),
    colorMode: text("color_mode").notNull().default("bw"),
    paperFormat: text("paper_format").notNull().default("A4"),
    sides: text("sides").notNull().default("single"),
    finishing: text("finishing").notNull().default("none"),
    amountFcfa: integer("amount_fcfa").notNull().default(0),
    status: text("status").notNull().default("printed"),
    paymentMethod: text("payment_method").notNull().default("cash"),
    source: text("source").notNull().default("qr"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull()
  },
  (table) => [
    index("print_records_shop_id_idx").on(table.shopId),
    index("print_records_owner_uid_idx").on(table.ownerUid),
    index("print_records_created_at_idx").on(table.createdAt)
  ]
);
var subscriptions = pgTable(
  "subscriptions",
  {
    id: serial("id").primaryKey(),
    subId: text("sub_id").notNull().unique(),
    shopRefId: integer("shop_ref_id").references(() => shops.id, {
      onDelete: "set null"
    }),
    shopId: text("shop_id").notNull(),
    ownerUid: text("owner_uid").notNull(),
    shopCode: text("shop_code").notNull(),
    shopName: text("shop_name").notNull(),
    city: text("city").notNull(),
    district: text("district").notNull(),
    plan: text("plan").notNull().default("essential"),
    status: text("status").notNull().default("trial"),
    monthlyPriceFcfa: integer("monthly_price_fcfa").notNull().default(0),
    paymentMethod: text("payment_method").notNull().default("free"),
    lastCodeUsed: text("last_code_used").notNull().default(""),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull()
  },
  (table) => [
    index("subscriptions_owner_uid_idx").on(table.ownerUid),
    index("subscriptions_shop_id_idx").on(table.shopId),
    index("subscriptions_created_at_idx").on(table.createdAt)
  ]
);
var accessCodes = pgTable(
  "access_codes",
  {
    id: serial("id").primaryKey(),
    code: text("code").notNull().unique(),
    plan: text("plan").notNull().default("essential"),
    durationDays: integer("duration_days").notNull().default(30),
    priceFcfa: integer("price_fcfa").notNull().default(5e3),
    paymentMethod: text("payment_method").notNull().default("orange_money"),
    status: text("status").notNull().default("available"),
    note: text("note").notNull().default(""),
    usedByShopId: text("used_by_shop_id").notNull().default(""),
    usedByShopName: text("used_by_shop_name").notNull().default(""),
    usedByUid: text("used_by_uid").notNull().default(""),
    usedAt: timestamp("used_at"),
    createdByUid: text("created_by_uid").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull()
  },
  (table) => [
    index("access_codes_status_idx").on(table.status),
    index("access_codes_created_at_idx").on(table.createdAt)
  ]
);
var posSales = pgTable(
  "pos_sales",
  {
    id: serial("id").primaryKey(),
    saleId: text("sale_id").notNull().unique(),
    shopRefId: integer("shop_ref_id").references(() => shops.id, { onDelete: "cascade" }).notNull(),
    shopId: text("shop_id").notNull(),
    ownerUid: text("owner_uid").notNull(),
    ticketCode: text("ticket_code").notNull(),
    category: text("category").notNull().default("autre"),
    label: text("label").notNull(),
    quantity: integer("quantity").notNull().default(1),
    unitPriceFcfa: integer("unit_price_fcfa").notNull().default(0),
    totalFcfa: integer("total_fcfa").notNull().default(0),
    paymentMethod: text("payment_method").notNull().default("cash"),
    createdAt: timestamp("created_at").defaultNow().notNull()
  },
  (table) => [
    index("pos_sales_shop_id_idx").on(table.shopId),
    index("pos_sales_owner_uid_idx").on(table.ownerUid),
    index("pos_sales_created_at_idx").on(table.createdAt)
  ]
);
var usersRelations = relations(users, ({ many }) => ({
  shops: many(shops)
}));
var shopsRelations = relations(shops, ({ one, many }) => ({
  owner: one(users, {
    fields: [shops.ownerUserId],
    references: [users.id]
  }),
  printRecords: many(printRecords),
  subscriptions: many(subscriptions),
  posSales: many(posSales)
}));
var posSalesRelations = relations(posSales, ({ one }) => ({
  shop: one(shops, {
    fields: [posSales.shopRefId],
    references: [shops.id]
  })
}));
var printRecordsRelations = relations(printRecords, ({ one }) => ({
  shop: one(shops, {
    fields: [printRecords.shopRefId],
    references: [shops.id]
  })
}));
var subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  shop: one(shops, {
    fields: [subscriptions.shopRefId],
    references: [shops.id]
  })
}));

// src/db/index.ts
var createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = process.env["DATABASE_URL"]?.trim();
    if (databaseUrl) {
      const isLocal = /localhost|127\.0\.0\.1|sslmode=disable/i.test(databaseUrl);
      global._postgresPool = new Pool({
        connectionString: databaseUrl,
        ssl: isLocal ? false : { rejectUnauthorized: false },
        max: 10,
        connectionTimeoutMillis: 15e3
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env["SQL_HOST"],
        user: process.env["SQL_USER"],
        password: process.env["SQL_PASSWORD"],
        database: process.env["SQL_DB_NAME"],
        max: 10,
        connectionTimeoutMillis: 15e3
      });
    }
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db = drizzle(pool, { schema: schema_exports });

// src/db/repository.ts
var PLAN_PRICES = {
  essential: 0,
  pro: 5e3,
  network: 15e3
};
var ACCESS_CODE_REGEX = /^FP-[A-Z]{3}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
function clampInt(value, fallback, min = 0, max = 1e6) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}
function cleanText(value, maxLen) {
  return String(value ?? "").trim().slice(0, maxLen);
}
function makeShopCode(city) {
  const prefix = city.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "OUAGA";
  const digits = String(crypto2.randomInt(1e3, 9999));
  return `BF-${prefix}-${digits}`;
}
function makePin() {
  return String(crypto2.randomInt(1e5, 999999));
}
function handleDbError(context, error) {
  console.error(`Database error (${context}):`, error);
  throw new Error("Une erreur de base de donn\xE9es est survenue. Veuillez r\xE9essayer.", {
    cause: error
  });
}
async function getOrCreateUser(uid, email, displayName = "") {
  try {
    const result = await db.insert(users).values({
      uid,
      email: cleanText(email, 160),
      displayName: cleanText(displayName, 100)
    }).onConflictDoUpdate({
      target: users.uid,
      set: {
        email: cleanText(email, 160),
        displayName: cleanText(displayName, 100),
        updatedAt: /* @__PURE__ */ new Date()
      }
    }).returning();
    return result[0];
  } catch (error) {
    handleDbError("getOrCreateUser", error);
  }
}
function mapShopRow(row) {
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
    createdAtIso: row.createdAt.toISOString()
  };
}
function mapSubRow(row) {
  return {
    id: row.subId,
    ownerId: row.ownerUid,
    shopId: row.shopId,
    shopCode: row.shopCode,
    shopName: row.shopName,
    city: row.city,
    district: row.district,
    plan: row.plan,
    status: row.status,
    monthlyPriceFcfa: row.monthlyPriceFcfa,
    paymentMethod: row.paymentMethod,
    lastCodeUsed: row.lastCodeUsed,
    expiresAtIso: row.expiresAt.toISOString(),
    createdAtIso: row.createdAt.toISOString()
  };
}
function mapCodeRow(row) {
  return {
    id: row.code,
    code: row.code,
    plan: row.plan,
    durationDays: row.durationDays,
    priceFcfa: row.priceFcfa,
    paymentMethod: row.paymentMethod,
    status: row.status,
    note: row.note,
    createdBy: row.createdByUid,
    redeemedByShopId: row.usedByShopId,
    redeemedByShopName: row.usedByShopName,
    usedAtIso: row.usedAt ? row.usedAt.toISOString() : "",
    createdAtIso: row.createdAt.toISOString()
  };
}
async function getPublicShopByCodeFromSql(shopCode) {
  try {
    const cleaned = cleanText(shopCode, 24).toUpperCase();
    if (!cleaned) return null;
    const rows = await db.select().from(shops).where(eq(shops.shopCode, cleaned)).limit(1);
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
      bindingPrice: r.bindingPrice
    };
  } catch (error) {
    console.error("SQL lookup for public shop failed:", error);
    return null;
  }
}
async function syncOrLoadOwnerShop(uid, email, displayName, initialShop) {
  try {
    const userRow = await getOrCreateUser(uid, email, displayName);
    const existing = await db.select().from(shops).where(eq(shops.ownerUserId, userRow.id)).limit(1);
    if (existing[0]) {
      return mapShopRow(existing[0]);
    }
    const city = cleanText(initialShop?.city, 60) || "Ouagadougou";
    const shopId = cleanText(initialShop?.shopId, 128) || `shop_${crypto2.randomBytes(10).toString("hex")}`;
    const shopCode = cleanText(initialShop?.shopCode, 24).toUpperCase() || makeShopCode(city);
    const pin = /^[0-9]{6}$/.test(String(initialShop?.pin || "")) ? String(initialShop?.pin) : makePin();
    const rawName = cleanText(initialShop?.name, 80);
    const name = rawName.length >= 2 ? rawName : displayName ? `Secr\xE9tariat ${cleanText(displayName, 40)}` : "Secr\xE9tariat FasoPrint";
    const inserted = await db.insert(shops).values({
      shopId,
      ownerUserId: userRow.id,
      ownerUid: uid,
      shopCode,
      name,
      city,
      district: cleanText(initialShop?.district, 80) || "Centre-ville",
      pin,
      phoneDisplay: cleanText(initialShop?.phoneDisplay, 32),
      autoDeleteAfterPrint: typeof initialShop?.autoDeleteAfterPrint === "boolean" ? initialShop.autoDeleteAfterPrint : true,
      bwA4Price: clampInt(initialShop?.bwA4Price, 50),
      colorA4Price: clampInt(initialShop?.colorA4Price, 200),
      bwA3Price: clampInt(initialShop?.bwA3Price, 100),
      colorA3Price: clampInt(initialShop?.colorA3Price, 500),
      idPhotoPrice: clampInt(initialShop?.idPhotoPrice, 1e3),
      laminationPrice: clampInt(initialShop?.laminationPrice, 300),
      bindingPrice: clampInt(initialShop?.bindingPrice, 750)
    }).onConflictDoNothing().returning();
    if (inserted[0]) return mapShopRow(inserted[0]);
    const refetched = await db.select().from(shops).where(eq(shops.ownerUserId, userRow.id)).limit(1);
    if (!refetched[0]) {
      throw new Error("Impossible de cr\xE9er ou charger le secr\xE9tariat.");
    }
    return mapShopRow(refetched[0]);
  } catch (error) {
    handleDbError("syncOrLoadOwnerShop", error);
  }
}
async function updateOwnerShopInSql(uid, patch) {
  try {
    const existing = await db.select().from(shops).where(eq(shops.ownerUid, uid)).limit(1);
    if (!existing[0]) return null;
    const current = existing[0];
    const updated = await db.update(shops).set({
      name: cleanText(patch.name, 80).length >= 2 ? cleanText(patch.name, 80) : current.name,
      city: cleanText(patch.city, 60) || current.city,
      district: cleanText(patch.district, 80) || current.district,
      pin: /^[0-9]{6}$/.test(String(patch.pin || "")) ? String(patch.pin) : current.pin,
      phoneDisplay: typeof patch.phoneDisplay === "string" ? cleanText(patch.phoneDisplay, 32) : current.phoneDisplay,
      autoDeleteAfterPrint: typeof patch.autoDeleteAfterPrint === "boolean" ? patch.autoDeleteAfterPrint : current.autoDeleteAfterPrint,
      bwA4Price: clampInt(patch.bwA4Price, current.bwA4Price),
      colorA4Price: clampInt(patch.colorA4Price, current.colorA4Price),
      bwA3Price: clampInt(patch.bwA3Price, current.bwA3Price),
      colorA3Price: clampInt(patch.colorA3Price, current.colorA3Price),
      idPhotoPrice: clampInt(patch.idPhotoPrice, current.idPhotoPrice),
      laminationPrice: clampInt(patch.laminationPrice, current.laminationPrice),
      bindingPrice: clampInt(patch.bindingPrice, current.bindingPrice),
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq(shops.id, current.id)).returning();
    return mapShopRow(updated[0]);
  } catch (error) {
    handleDbError("updateOwnerShopInSql", error);
  }
}
async function createPrintRecordInSql(uid, input) {
  try {
    const owned = await db.select().from(shops).where(eq(shops.ownerUid, uid)).limit(1);
    if (!owned[0]) return null;
    const recordId = cleanText(input.recordId, 128) || `rec_${crypto2.randomBytes(10).toString("hex")}`;
    const rows = await db.insert(printRecords).values({
      recordId,
      shopRefId: owned[0].id,
      shopId: owned[0].shopId,
      ownerUid: uid,
      jobCode: cleanText(input.jobCode, 20) || "#0",
      customerName: cleanText(input.customerName, 60) || "Client au comptoir",
      fileCount: clampInt(input.fileCount, 1, 1, 50),
      fileNamesSummary: cleanText(input.fileNamesSummary, 200) || "Document",
      copies: clampInt(input.copies, 1, 1, 500),
      colorMode: input.colorMode === "color" ? "color" : "bw",
      paperFormat: input.paperFormat === "A3" || input.paperFormat === "ID" ? input.paperFormat : "A4",
      sides: input.sides === "duplex" ? "duplex" : "single",
      finishing: input.finishing === "lamination" || input.finishing === "binding" ? input.finishing : "none",
      amountFcfa: clampInt(input.amountFcfa, 0),
      status: input.status === "cancelled" ? "cancelled" : "printed",
      paymentMethod: ["cash", "orange_money", "moov_money", "wave", "unpaid"].includes(
        input.paymentMethod
      ) ? input.paymentMethod : "cash",
      source: input.source === "counter" ? "counter" : "qr"
    }).onConflictDoNothing().returning();
    const row = rows[0] || (await db.select().from(printRecords).where(eq(printRecords.recordId, recordId)).limit(1))[0];
    return {
      id: row.recordId,
      ownerId: row.ownerUid,
      shopId: row.shopId,
      jobCode: row.jobCode,
      customerName: row.customerName,
      fileCount: row.fileCount,
      fileNamesSummary: row.fileNamesSummary,
      copies: row.copies,
      colorMode: row.colorMode,
      paperFormat: row.paperFormat,
      sides: row.sides,
      finishing: row.finishing,
      amountFcfa: row.amountFcfa,
      status: row.status,
      paymentMethod: row.paymentMethod,
      source: row.source,
      createdAtIso: row.createdAt.toISOString()
    };
  } catch (error) {
    handleDbError("createPrintRecordInSql", error);
  }
}
async function listOwnerPrintRecords(uid, pageLimit = 100, offset = 0) {
  try {
    const safeLimit = clampInt(pageLimit, 100, 1, 500);
    const safeOffset = clampInt(offset, 0, 0, 1e5);
    const rows = await db.select().from(printRecords).where(eq(printRecords.ownerUid, uid)).orderBy(desc(printRecords.createdAt)).limit(safeLimit).offset(safeOffset);
    const totalRes = await db.select({ total: count() }).from(printRecords).where(eq(printRecords.ownerUid, uid));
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
        colorMode: row.colorMode,
        paperFormat: row.paperFormat,
        sides: row.sides,
        finishing: row.finishing,
        amountFcfa: row.amountFcfa,
        status: row.status,
        paymentMethod: row.paymentMethod,
        source: row.source,
        createdAtIso: row.createdAt.toISOString()
      }))
    };
  } catch (error) {
    handleDbError("listOwnerPrintRecords", error);
  }
}
async function updatePrintRecordPaymentInSql(uid, recordId, paymentMethod) {
  try {
    if (!["cash", "orange_money", "moov_money", "wave", "unpaid"].includes(paymentMethod)) {
      throw new Error("Mode de paiement invalide.");
    }
    const updated = await db.update(printRecords).set({ paymentMethod, updatedAt: /* @__PURE__ */ new Date() }).where(and(eq(printRecords.recordId, recordId), eq(printRecords.ownerUid, uid))).returning();
    return Boolean(updated[0]);
  } catch (error) {
    handleDbError("updatePrintRecordPaymentInSql", error);
  }
}
async function getOrCreateOwnerSubscriptionInSql(uid, email, displayName) {
  try {
    const shop = await syncOrLoadOwnerShop(uid, email, displayName);
    const existing = await db.select().from(subscriptions).where(eq(subscriptions.ownerUid, uid)).orderBy(desc(subscriptions.createdAt)).limit(1);
    if (existing[0]) {
      return mapSubRow(existing[0]);
    }
    const shopRows = await db.select({ id: shops.id }).from(shops).where(eq(shops.shopId, shop.id)).limit(1);
    const subId = `sub_${shop.id}`;
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1e3);
    const inserted = await db.insert(subscriptions).values({
      subId,
      shopRefId: shopRows[0]?.id ?? null,
      shopId: shop.id,
      ownerUid: uid,
      shopCode: shop.shopCode,
      shopName: shop.name,
      city: shop.city,
      district: shop.district,
      plan: "essential",
      status: "trial",
      monthlyPriceFcfa: 0,
      paymentMethod: "free",
      lastCodeUsed: "",
      expiresAt
    }).onConflictDoNothing().returning();
    const row = inserted[0] || (await db.select().from(subscriptions).where(eq(subscriptions.subId, subId)).limit(1))[0];
    return mapSubRow(row);
  } catch (error) {
    handleDbError("getOrCreateOwnerSubscriptionInSql", error);
  }
}
async function redeemAccessCodeInSql(uid, email, displayName, rawCode) {
  const code = cleanText(rawCode, 32).toUpperCase();
  if (!ACCESS_CODE_REGEX.test(code)) {
    throw new Error("Format de code invalide (ex. FP-PRO-XXXX-XXXX).");
  }
  try {
    const shop = await syncOrLoadOwnerShop(uid, email, displayName);
    const currentSub = await getOrCreateOwnerSubscriptionInSql(uid, email, displayName);
    const result = await db.transaction(async (tx) => {
      const codeRows = await tx.select().from(accessCodes).where(eq(accessCodes.code, code)).limit(1);
      const found = codeRows[0];
      if (!found) {
        throw new Error("Code d\u2019acc\xE8s introuvable.");
      }
      if (found.status !== "available") {
        throw new Error(
          found.status === "used" ? "Ce code d\u2019acc\xE8s a d\xE9j\xE0 \xE9t\xE9 utilis\xE9." : "Ce code d\u2019acc\xE8s a \xE9t\xE9 r\xE9voqu\xE9."
        );
      }
      const baseMs = Math.max(Date.now(), new Date(currentSub.expiresAtIso).getTime());
      const nextExpiry = new Date(baseMs + found.durationDays * 24 * 60 * 60 * 1e3);
      const plan = found.plan in PLAN_PRICES ? found.plan : "essential";
      const updatedCode = await tx.update(accessCodes).set({
        status: "used",
        usedByShopId: shop.id,
        usedByShopName: shop.name,
        usedByUid: uid,
        usedAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      }).where(and(eq(accessCodes.id, found.id), eq(accessCodes.status, "available"))).returning();
      if (!updatedCode[0]) {
        throw new Error("Ce code d\u2019acc\xE8s vient d\u2019\xEAtre utilis\xE9.");
      }
      const updatedSub = await tx.update(subscriptions).set({
        plan,
        status: "active",
        monthlyPriceFcfa: PLAN_PRICES[plan],
        lastCodeUsed: code,
        expiresAt: nextExpiry,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq(subscriptions.subId, currentSub.id)).returning();
      return mapSubRow(updatedSub[0]);
    });
    return result;
  } catch (error) {
    if (error instanceof Error && /code d’accès|Format de code/i.test(error.message)) {
      throw error;
    }
    handleDbError("redeemAccessCodeInSql", error);
  }
}
async function listSubscriptionsAdminSql(opts) {
  try {
    const safeLimit = clampInt(opts.limit, 50, 1, 200);
    const safeOffset = clampInt(opts.offset, 0, 0, 1e6);
    const term = cleanText(opts.search, 80);
    const whereClause = term ? or(
      ilike(subscriptions.shopName, `%${term}%`),
      ilike(subscriptions.shopCode, `%${term}%`),
      ilike(subscriptions.city, `%${term}%`),
      ilike(subscriptions.district, `%${term}%`)
    ) : void 0;
    const rows = whereClause ? await db.select().from(subscriptions).where(whereClause).orderBy(desc(subscriptions.createdAt)).limit(safeLimit).offset(safeOffset) : await db.select().from(subscriptions).orderBy(desc(subscriptions.createdAt)).limit(safeLimit).offset(safeOffset);
    const totalRes = whereClause ? await db.select({ total: count() }).from(subscriptions).where(whereClause) : await db.select({ total: count() }).from(subscriptions);
    return {
      total: Number(totalRes[0]?.total ?? 0),
      limit: safeLimit,
      offset: safeOffset,
      subscriptions: rows.map(mapSubRow)
    };
  } catch (error) {
    handleDbError("listSubscriptionsAdminSql", error);
  }
}
async function createSubscriptionAdminSql(adminUid, input) {
  const shopName = cleanText(input.shopName, 80);
  const city = cleanText(input.city, 60);
  const district = cleanText(input.district, 80);
  if (shopName.length < 2 || city.length < 2 || district.length < 2) {
    throw new Error("Renseignez le nom, la ville et le quartier du secr\xE9tariat.");
  }
  const plan = input.plan in PLAN_PRICES ? input.plan : "essential";
  const durationDays = clampInt(input.durationDays, 30, 1, 1095);
  const paymentMethod = [
    "cash",
    "orange_money",
    "moov_money",
    "wave",
    "free"
  ].includes(input.paymentMethod) ? input.paymentMethod : "orange_money";
  const shopId = `manual_${Date.now()}_${crypto2.randomBytes(3).toString("hex")}`;
  const subId = `sub_${shopId}`;
  const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1e3);
  try {
    const inserted = await db.insert(subscriptions).values({
      subId,
      shopRefId: null,
      shopId,
      ownerUid: adminUid,
      shopCode: makeShopCode(city),
      shopName,
      city,
      district,
      plan,
      status: paymentMethod === "free" && plan === "essential" ? "trial" : "active",
      monthlyPriceFcfa: PLAN_PRICES[plan],
      paymentMethod,
      lastCodeUsed: cleanText(input.lastCodeUsed, 32),
      expiresAt
    }).returning();
    return mapSubRow(inserted[0]);
  } catch (error) {
    handleDbError("createSubscriptionAdminSql", error);
  }
}
async function updateSubscriptionAdminSql(subId, patch) {
  try {
    const existing = await db.select().from(subscriptions).where(eq(subscriptions.subId, subId)).limit(1);
    if (!existing[0]) return null;
    const curr = existing[0];
    const updated = await db.update(subscriptions).set({
      plan: patch.plan && patch.plan in PLAN_PRICES ? patch.plan : curr.plan,
      status: patch.status && ["active", "trial", "expired", "suspended"].includes(patch.status) ? patch.status : curr.status,
      monthlyPriceFcfa: typeof patch.monthlyPriceFcfa === "number" ? clampInt(patch.monthlyPriceFcfa, curr.monthlyPriceFcfa) : curr.monthlyPriceFcfa,
      paymentMethod: patch.paymentMethod && ["cash", "orange_money", "moov_money", "wave", "free"].includes(patch.paymentMethod) ? patch.paymentMethod : curr.paymentMethod,
      expiresAt: patch.expiresAtIso ? new Date(patch.expiresAtIso) : curr.expiresAt,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq(subscriptions.id, curr.id)).returning();
    return mapSubRow(updated[0]);
  } catch (error) {
    handleDbError("updateSubscriptionAdminSql", error);
  }
}
async function listAccessCodesAdminSql(opts) {
  try {
    const safeLimit = clampInt(opts.limit, 100, 1, 500);
    const safeOffset = clampInt(opts.offset, 0, 0, 1e6);
    const statusFilter = opts.status && ["available", "used", "revoked"].includes(opts.status) ? opts.status : void 0;
    const rows = statusFilter ? await db.select().from(accessCodes).where(eq(accessCodes.status, statusFilter)).orderBy(desc(accessCodes.createdAt)).limit(safeLimit).offset(safeOffset) : await db.select().from(accessCodes).orderBy(desc(accessCodes.createdAt)).limit(safeLimit).offset(safeOffset);
    const totalRes = statusFilter ? await db.select({ total: count() }).from(accessCodes).where(eq(accessCodes.status, statusFilter)) : await db.select({ total: count() }).from(accessCodes);
    return {
      total: Number(totalRes[0]?.total ?? 0),
      limit: safeLimit,
      offset: safeOffset,
      codes: rows.map(mapCodeRow)
    };
  } catch (error) {
    handleDbError("listAccessCodesAdminSql", error);
  }
}
async function createAccessCodesBatchAdminSql(adminUid, items) {
  try {
    const values = items.map((item) => ({
      code: cleanText(item.code, 32).toUpperCase(),
      plan: item.plan in PLAN_PRICES ? item.plan : "essential",
      durationDays: clampInt(item.durationDays, 30, 1, 1095),
      priceFcfa: clampInt(item.priceFcfa, PLAN_PRICES[item.plan in PLAN_PRICES ? item.plan : "essential"]),
      paymentMethod: ["cash", "orange_money", "moov_money", "wave", "free"].includes(
        String(item.paymentMethod)
      ) ? String(item.paymentMethod) : "orange_money",
      status: "available",
      note: cleanText(item.note, 120),
      createdByUid: adminUid
    })).filter((v) => ACCESS_CODE_REGEX.test(v.code));
    if (values.length === 0) return [];
    const inserted = await db.insert(accessCodes).values(values).onConflictDoNothing().returning();
    return inserted.map(mapCodeRow);
  } catch (error) {
    handleDbError("createAccessCodesBatchAdminSql", error);
  }
}
async function revokeAccessCodeAdminSql(rawCode) {
  const code = cleanText(rawCode, 32).toUpperCase();
  try {
    const updated = await db.update(accessCodes).set({ status: "revoked", updatedAt: /* @__PURE__ */ new Date() }).where(and(eq(accessCodes.code, code), eq(accessCodes.status, "available"))).returning();
    return Boolean(updated[0]);
  } catch (error) {
    handleDbError("revokeAccessCodeAdminSql", error);
  }
}
async function setAccessCodeStatusAdminSql(rawCode, nextStatus) {
  const code = cleanText(rawCode, 32).toUpperCase();
  if (nextStatus !== "available" && nextStatus !== "revoked") {
    throw new Error("Statut invalide.");
  }
  try {
    const existing = await db.select().from(accessCodes).where(eq(accessCodes.code, code)).limit(1);
    if (!existing[0] || existing[0].status === "used") {
      return null;
    }
    const updated = await db.update(accessCodes).set({ status: nextStatus, updatedAt: /* @__PURE__ */ new Date() }).where(eq(accessCodes.id, existing[0].id)).returning();
    return mapCodeRow(updated[0]);
  } catch (error) {
    handleDbError("setAccessCodeStatusAdminSql", error);
  }
}
async function getAdminStatsSql() {
  try {
    const [shopCount] = await db.select({ total: count() }).from(shops);
    const [subCount] = await db.select({ total: count() }).from(subscriptions);
    const [activeSubCount] = await db.select({ total: count() }).from(subscriptions).where(eq(subscriptions.status, "active"));
    const [availableCodesCount] = await db.select({ total: count() }).from(accessCodes).where(eq(accessCodes.status, "available"));
    const [recordTotals] = await db.select({
      count: count(),
      revenue: sql`coalesce(sum(${printRecords.amountFcfa}), 0)`
    }).from(printRecords);
    return {
      shopsTotal: Number(shopCount?.total ?? 0),
      subscriptionsTotal: Number(subCount?.total ?? 0),
      activeSubscriptions: Number(activeSubCount?.total ?? 0),
      availableCodes: Number(availableCodesCount?.total ?? 0),
      printRecordsTotal: Number(recordTotals?.count ?? 0),
      printRevenueFcfa: Number(recordTotals?.revenue ?? 0)
    };
  } catch (error) {
    handleDbError("getAdminStatsSql", error);
  }
}
var VALID_POS_CATEGORIES = [
  "photocopie",
  "article",
  "plastification",
  "reliure",
  "saisie",
  "autre"
];
function mapPosSaleRow(row) {
  return {
    id: row.saleId,
    ownerId: row.ownerUid,
    shopId: row.shopId,
    ticketCode: row.ticketCode,
    category: VALID_POS_CATEGORIES.includes(row.category) ? row.category : "autre",
    label: row.label,
    quantity: row.quantity,
    unitPriceFcfa: row.unitPriceFcfa,
    totalFcfa: row.totalFcfa,
    paymentMethod: row.paymentMethod,
    createdAtIso: row.createdAt.toISOString()
  };
}
async function listOwnerPosSales(uid, pageLimit = 200, offset = 0) {
  try {
    const safeLimit = clampInt(pageLimit, 200, 1, 500);
    const safeOffset = clampInt(offset, 0, 0, 1e5);
    const rows = await db.select().from(posSales).where(eq(posSales.ownerUid, uid)).orderBy(desc(posSales.createdAt)).limit(safeLimit).offset(safeOffset);
    const totalRes = await db.select({ total: count() }).from(posSales).where(eq(posSales.ownerUid, uid));
    return {
      total: Number(totalRes[0]?.total ?? 0),
      sales: rows.map(mapPosSaleRow)
    };
  } catch (error) {
    handleDbError("listOwnerPosSales", error);
  }
}
async function createPosSalesBatchInSql(uid, paymentMethod, items) {
  const safePayment = [
    "cash",
    "orange_money",
    "moov_money",
    "wave"
  ].includes(paymentMethod) ? paymentMethod : "cash";
  const cleanedItems = items.slice(0, 30).map((item) => {
    const label = cleanText(item.label, 120);
    const quantity = clampInt(item.quantity, 1, 1, 1e4);
    const unitPriceFcfa = clampInt(item.unitPriceFcfa, 0, 0, 1e7);
    const category = item.category && VALID_POS_CATEGORIES.includes(item.category) ? item.category : "autre";
    return {
      category,
      label,
      quantity,
      unitPriceFcfa,
      totalFcfa: quantity * unitPriceFcfa
    };
  }).filter((i) => i.label.length >= 1 && i.totalFcfa >= 0);
  if (cleanedItems.length === 0) {
    throw new Error("Ajoutez au moins un article ou service avec un libell\xE9.");
  }
  try {
    const owned = await db.select().from(shops).where(eq(shops.ownerUid, uid)).limit(1);
    if (!owned[0]) return null;
    const ticketCode = `V-${crypto2.randomInt(100, 999)}`;
    const inserted = await db.transaction(async (tx) => {
      return tx.insert(posSales).values(
        cleanedItems.map((item) => ({
          saleId: `pos_${crypto2.randomBytes(8).toString("hex")}`,
          shopRefId: owned[0].id,
          shopId: owned[0].shopId,
          ownerUid: uid,
          ticketCode,
          category: item.category,
          label: item.label,
          quantity: item.quantity,
          unitPriceFcfa: item.unitPriceFcfa,
          totalFcfa: item.totalFcfa,
          paymentMethod: safePayment
        }))
      ).returning();
    });
    return inserted.map(mapPosSaleRow);
  } catch (error) {
    handleDbError("createPosSalesBatchInSql", error);
  }
}
async function deletePosSaleInSql(uid, saleId) {
  try {
    const deleted = await db.delete(posSales).where(and(eq(posSales.saleId, saleId), eq(posSales.ownerUid, uid))).returning();
    return Boolean(deleted[0]);
  } catch (error) {
    handleDbError("deletePosSaleInSql", error);
  }
}
async function isCodeSessionActiveInSql(uid, subId) {
  if (!uid.startsWith("code_") || !subId) return false;
  try {
    const rows = await db.select({
      status: subscriptions.status,
      expiresAt: subscriptions.expiresAt
    }).from(subscriptions).where(and(eq(subscriptions.subId, subId), eq(subscriptions.ownerUid, uid))).limit(1);
    const row = rows[0];
    if (!row) return false;
    if (row.status === "suspended" || row.status === "expired") return false;
    if (row.expiresAt.getTime() <= Date.now()) return false;
    return true;
  } catch (error) {
    console.error("Database error (isCodeSessionActiveInSql):", error);
    return false;
  }
}
var AccessCodeAuthError = class extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
};
async function signInWithAccessCodeInSql(rawCode, shopDetails) {
  const code = cleanText(rawCode, 32).toUpperCase();
  if (!ACCESS_CODE_REGEX.test(code)) {
    throw new AccessCodeAuthError(
      "Format de code invalide (ex. FP-PRO-XXXX-XXXX).",
      400
    );
  }
  try {
    return await db.transaction(async (tx) => {
      const codeRows = await tx.select().from(accessCodes).where(eq(accessCodes.code, code)).limit(1);
      const found = codeRows[0];
      if (!found) {
        throw new AccessCodeAuthError(
          "Code d\u2019acc\xE8s introuvable. V\xE9rifiez la saisie ou assurez-vous que ce code a \xE9t\xE9 g\xE9n\xE9r\xE9 depuis votre compte administrateur connect\xE9.",
          404
        );
      }
      if (found.status === "revoked") {
        throw new AccessCodeAuthError(
          "Ce code d\u2019acc\xE8s a \xE9t\xE9 r\xE9voqu\xE9 par l\u2019administration.",
          403
        );
      }
      if (found.status === "used") {
        if (!found.usedByUid || !found.usedByUid.startsWith("code_")) {
          throw new AccessCodeAuthError(
            "Ce code a d\xE9j\xE0 \xE9t\xE9 utilis\xE9 sur un compte Google. Connectez-vous avec Google ou demandez un code de connexion \xE0 l\u2019administration.",
            409
          );
        }
        const existingShopRows = await tx.select().from(shops).where(eq(shops.ownerUid, found.usedByUid)).limit(1);
        const existingShop = existingShopRows[0];
        if (!existingShop) {
          throw new AccessCodeAuthError(
            "Secr\xE9tariat associ\xE9 introuvable. Contactez l\u2019administration.",
            404
          );
        }
        const subRows = await tx.select().from(subscriptions).where(eq(subscriptions.ownerUid, found.usedByUid)).orderBy(desc(subscriptions.createdAt)).limit(1);
        const sub = subRows[0];
        if (!sub) {
          throw new AccessCodeAuthError(
            "Abonnement associ\xE9 introuvable. Contactez l\u2019administration.",
            404
          );
        }
        if (sub.status === "suspended") {
          throw new AccessCodeAuthError(
            "Votre abonnement est suspendu. Contactez le 70 47 83 22 / 76 12 78 09.",
            403
          );
        }
        if (sub.status === "expired" || sub.expiresAt.getTime() <= Date.now()) {
          throw new AccessCodeAuthError(
            "Votre abonnement a expir\xE9. Contactez le 70 47 83 22 / 76 12 78 09 pour le renouveler.",
            403
          );
        }
        return {
          uid: found.usedByUid,
          code,
          isNew: false,
          shop: mapShopRow(existingShop),
          subscription: mapSubRow(sub)
        };
      }
      const linkedSubRows = await tx.select().from(subscriptions).where(eq(subscriptions.lastCodeUsed, code)).orderBy(desc(subscriptions.createdAt)).limit(1);
      const linkedSub = linkedSubRows[0];
      if (linkedSub) {
        if (linkedSub.status === "suspended") {
          throw new AccessCodeAuthError(
            "Cet abonnement est suspendu. Contactez le 70 47 83 22 / 76 12 78 09.",
            403
          );
        }
        if (linkedSub.status === "expired" || linkedSub.expiresAt.getTime() <= Date.now()) {
          throw new AccessCodeAuthError(
            "Cet abonnement a expir\xE9. Contactez le 70 47 83 22 / 76 12 78 09.",
            403
          );
        }
      }
      const codeHash = crypto2.createHash("sha256").update(code).digest("hex").slice(0, 20);
      const ownerUid = `code_${codeHash}`;
      const city = linkedSub?.city || cleanText(shopDetails?.city, 60) || "Ouagadougou";
      const district = linkedSub?.district || cleanText(shopDetails?.district, 80) || "Centre-ville";
      const requestedName = cleanText(shopDetails?.shopName, 80);
      const shopName = linkedSub?.shopName || (requestedName.length >= 2 ? requestedName : "Secr\xE9tariat FasoPrint");
      const shopId = linkedSub?.shopId || `shop_${crypto2.randomBytes(8).toString("hex")}`;
      const shopCode = linkedSub?.shopCode || makeShopCode(city);
      const plan = (linkedSub?.plan || found.plan) in PLAN_PRICES ? linkedSub?.plan || found.plan : "essential";
      const userRows = await tx.insert(users).values({
        uid: ownerUid,
        email: "",
        displayName: shopName
      }).onConflictDoUpdate({
        target: users.uid,
        set: {
          displayName: shopName,
          updatedAt: /* @__PURE__ */ new Date()
        }
      }).returning();
      const userRow = userRows[0];
      const shopRows = await tx.insert(shops).values({
        shopId,
        ownerUserId: userRow.id,
        ownerUid,
        shopCode,
        name: shopName,
        city,
        district,
        pin: makePin(),
        phoneDisplay: "",
        autoDeleteAfterPrint: true
      }).returning();
      const createdShop = shopRows[0];
      const claimedCode = await tx.update(accessCodes).set({
        status: "used",
        usedByShopId: createdShop.shopId,
        usedByShopName: createdShop.name,
        usedByUid: ownerUid,
        usedAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      }).where(and(eq(accessCodes.id, found.id), eq(accessCodes.status, "available"))).returning();
      if (!claimedCode[0]) {
        throw new AccessCodeAuthError(
          "Ce code vient d\u2019\xEAtre activ\xE9. R\xE9essayez pour ouvrir votre espace.",
          409
        );
      }
      let finalSub;
      if (linkedSub) {
        const updatedSubs = await tx.update(subscriptions).set({
          shopRefId: createdShop.id,
          shopId: createdShop.shopId,
          ownerUid,
          shopCode: createdShop.shopCode,
          shopName: createdShop.name,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq(subscriptions.id, linkedSub.id)).returning();
        finalSub = updatedSubs[0];
      } else {
        const expiresAt = new Date(
          Date.now() + found.durationDays * 24 * 60 * 60 * 1e3
        );
        const insertedSubs = await tx.insert(subscriptions).values({
          subId: `sub_${createdShop.shopId}`,
          shopRefId: createdShop.id,
          shopId: createdShop.shopId,
          ownerUid,
          shopCode: createdShop.shopCode,
          shopName: createdShop.name,
          city: createdShop.city,
          district: createdShop.district,
          plan,
          status: "active",
          monthlyPriceFcfa: PLAN_PRICES[plan],
          paymentMethod: found.paymentMethod,
          lastCodeUsed: code,
          expiresAt
        }).returning();
        finalSub = insertedSubs[0];
      }
      return {
        uid: ownerUid,
        code,
        isNew: true,
        shop: mapShopRow(createdShop),
        subscription: mapSubRow(finalSub)
      };
    });
  } catch (error) {
    if (error instanceof AccessCodeAuthError) {
      throw error;
    }
    handleDbError("signInWithAccessCodeInSql", error);
  }
}

// src/middleware/auth.ts
var PLATFORM_ADMIN_EMAIL = "akasanka399@gmail.com";
var requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentification requise." });
    return;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    res.status(401).json({ error: "Jeton d\u2019authentification manquant." });
    return;
  }
  if (isCodeSessionToken(token)) {
    const payload = verifyCodeSessionToken(token);
    if (!payload) {
      res.status(401).json({ error: "Session par code invalide ou expir\xE9e." });
      return;
    }
    try {
      const active = await isCodeSessionActiveInSql(payload.uid, payload.subId);
      if (!active) {
        res.status(403).json({
          error: "Acc\xE8s suspendu ou expir\xE9. Contactez le 70 47 83 22 / 76 12 78 09."
        });
        return;
      }
      req.isCodeSession = true;
      req.user = {
        uid: payload.uid,
        email: "",
        email_verified: false,
        name: payload.name
      };
      next();
    } catch (error) {
      console.error("Error verifying code session:", error);
      res.status(500).json({ error: "V\xE9rification de session impossible." });
    }
    return;
  }
  try {
    req.isCodeSession = false;
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error("Error verifying Firebase ID token:", error);
    res.status(401).json({ error: "Session invalide ou expir\xE9e." });
  }
};
var requireAdmin = (req, res, next) => {
  if (req.isCodeSession) {
    res.status(403).json({ error: "Acc\xE8s r\xE9serv\xE9 \xE0 l\u2019administrateur." });
    return;
  }
  const email = (req.user?.email || "").toLowerCase();
  const verified = req.user?.email_verified === true;
  if (!verified || email !== PLATFORM_ADMIN_EMAIL) {
    res.status(403).json({ error: "Acc\xE8s r\xE9serv\xE9 \xE0 l\u2019administrateur." });
    return;
  }
  next();
};

// server.ts
dotenv.config();
var PORT = Number(process.env.PORT || 3e3);
var UPLOAD_DIR = path.resolve("/tmp/fasoprint-uploads");
var MAX_FILE_BYTES = 20 * 1024 * 1024;
var JOB_TTL_MS = 2 * 60 * 60 * 1e3;
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}
var shops2 = /* @__PURE__ */ new Map();
var jobs = /* @__PURE__ */ new Map();
var fileIndex = /* @__PURE__ */ new Map();
var wsRooms = /* @__PURE__ */ new Map();
var jobSeq = 400;
var DEMO_CODE = "BF-OUAGA-2041";
shops2.set(DEMO_CODE, {
  ownerId: "demo-owner",
  shopId: "demo-shop",
  shopCode: DEMO_CODE,
  name: "Secr\xE9tariat Wend-Panga",
  city: "Ouagadougou",
  district: "Zone du Bois",
  pin: "742304",
  bwA4Price: 50,
  colorA4Price: 200,
  bwA3Price: 100,
  colorA3Price: 500,
  idPhotoPrice: 1e3,
  laminationPrice: 300,
  bindingPrice: 750
});
function sanitizeShopCode(code) {
  return String(code || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
}
function calculateServerPrice(input, shop) {
  const safeFiles = Math.max(1, Math.min(50, Math.round(input.fileCount)));
  const safeCopies = Math.max(1, Math.min(500, Math.round(input.copies)));
  let unitPrice = shop.bwA4Price;
  if (input.paperFormat === "ID") {
    unitPrice = shop.idPhotoPrice;
  } else if (input.paperFormat === "A3") {
    unitPrice = input.colorMode === "color" ? shop.colorA3Price : shop.bwA3Price;
  } else {
    unitPrice = input.colorMode === "color" ? shop.colorA4Price : shop.bwA4Price;
  }
  const sidesFactor = input.sides === "duplex" && input.paperFormat !== "ID" ? 0.9 : 1;
  const printTotal = safeFiles * safeCopies * unitPrice * sidesFactor;
  const finishingTotal = input.finishing === "binding" ? safeCopies * shop.bindingPrice : input.finishing === "lamination" ? safeFiles * safeCopies * shop.laminationPrice : 0;
  return Math.max(0, Math.round((printTotal + finishingTotal) / 25) * 25);
}
function publicJob(job) {
  return {
    ...job,
    files: job.files.map(({ diskPath: _ignored, ...rest }) => rest)
  };
}
function broadcastToRoom(shopCode, payload) {
  const room = wsRooms.get(shopCode);
  if (!room) return;
  const data = JSON.stringify(payload);
  for (const client of room) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}
function shredJobFiles(job) {
  for (const f of job.files) {
    if (f.diskPath && fs.existsSync(f.diskPath)) {
      try {
        fs.unlinkSync(f.diskPath);
      } catch {
      }
    }
    f.deleted = true;
    fileIndex.delete(f.id);
  }
  job.filesDeleted = true;
  job.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
}
setInterval(() => {
  const now = Date.now();
  for (const job of jobs.values()) {
    if (!job.filesDeleted && new Date(job.expiresAt).getTime() <= now) {
      shredJobFiles(job);
      broadcastToRoom(job.shopCode, {
        type: "job:updated",
        job: publicJob(job)
      });
    }
  }
}, 5 * 60 * 1e3).unref();
var ALLOWED_EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"];
var GENERIC_BINARY_MIMES = /* @__PURE__ */ new Set([
  "",
  "application/octet-stream",
  "binary/octet-stream",
  "application/binary",
  "application/x-download",
  "application/download"
]);
var MIME_TO_EXT = {
  "application/pdf": ".pdf",
  "application/x-pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/pjpeg": ".jpg",
  "image/png": ".png",
  "image/x-png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "image/heif": ".heif"
};
var EXT_TO_MIME = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".heif": "image/heif"
};
function normalizeMime(mimetype) {
  return String(mimetype || "").toLowerCase().split(";")[0].trim();
}
function resolveSafeExt(originalname, mimetype) {
  const rawExt = path.extname(originalname || "").toLowerCase().slice(0, 8);
  if (ALLOWED_EXTENSIONS.includes(rawExt)) return rawExt;
  const normalizedMime = normalizeMime(mimetype);
  if (MIME_TO_EXT[normalizedMime]) return MIME_TO_EXT[normalizedMime];
  return null;
}
var storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    try {
      if (!fs.existsSync(UPLOAD_DIR)) {
        fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      }
      cb(null, UPLOAD_DIR);
    } catch (err) {
      cb(err, UPLOAD_DIR);
    }
  },
  filename: (_req, file, cb) => {
    const safeExt = resolveSafeExt(file.originalname, file.mimetype) || ".bin";
    cb(null, `${crypto3.randomUUID()}${safeExt}`);
  }
});
var upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: 10
  },
  fileFilter: (_req, file, cb) => {
    const normalizedMime = normalizeMime(file.mimetype);
    const rawExt = path.extname(file.originalname || "").toLowerCase().slice(0, 8);
    const mimeAllowed = normalizedMime in MIME_TO_EXT;
    const extFallbackAllowed = GENERIC_BINARY_MIMES.has(normalizedMime) && ALLOWED_EXTENSIONS.includes(rawExt);
    if (mimeAllowed || extFallbackAllowed) {
      cb(null, true);
    } else {
      cb(
        new Error(
          "Format non support\xE9. Envoyez uniquement des PDF ou des photos (JPG, PNG, WebP, HEIC)."
        )
      );
    }
  }
});
async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  const adminPinValue = String(process.env.ADMIN_PIN || "704783").trim();
  const pinAttempts = /* @__PURE__ */ new Map();
  app.post("/api/admin/verify-pin", (req, res) => {
    const clientKey = String(req.ip || req.socket.remoteAddress || "global");
    const now = Date.now();
    const record = pinAttempts.get(clientKey) || { count: 0, lockedUntil: 0 };
    if (record.lockedUntil > now) {
      const waitSec = Math.ceil((record.lockedUntil - now) / 1e3);
      res.status(429).json({
        ok: false,
        error: `Trop de tentatives. R\xE9essayez dans ${waitSec} s.`
      });
      return;
    }
    const submitted = String(req.body?.pin || "").trim();
    if (!/^[0-9]{6}$/.test(submitted)) {
      res.status(400).json({ ok: false, error: "Saisissez un code PIN \xE0 6 chiffres." });
      return;
    }
    const expectedBuf = Buffer.from(adminPinValue.padEnd(6, "0").slice(0, 6), "utf8");
    const submittedBuf = Buffer.from(submitted, "utf8");
    const matches = expectedBuf.length === submittedBuf.length && crypto3.timingSafeEqual(expectedBuf, submittedBuf);
    if (matches) {
      pinAttempts.delete(clientKey);
      res.json({ ok: true });
      return;
    }
    const nextCount = record.count + 1;
    if (nextCount >= 5) {
      pinAttempts.set(clientKey, { count: 0, lockedUntil: now + 30 * 1e3 });
      res.status(429).json({
        ok: false,
        error: "Code PIN incorrect. Acc\xE8s bloqu\xE9 pendant 30 s."
      });
      return;
    }
    pinAttempts.set(clientKey, { count: nextCount, lockedUntil: 0 });
    res.status(401).json({
      ok: false,
      error: `Code PIN incorrect (${5 - nextCount} essai${5 - nextCount > 1 ? "s" : ""} restant${5 - nextCount > 1 ? "s" : ""}).`
    });
  });
  app.post("/api/shops/sync", (req, res) => {
    const body = req.body;
    const shopCode = sanitizeShopCode(body.shopCode || "");
    if (shopCode.length < 4 || !body.name || !body.city || !body.district || !body.pin) {
      res.status(400).json({ error: "Donn\xE9es du secr\xE9tariat incompl\xE8tes." });
      return;
    }
    if (!/^[0-9]{6}$/.test(String(body.pin))) {
      res.status(400).json({ error: "Code PIN invalide (6 chiffres requis)." });
      return;
    }
    const stored = {
      ownerId: String(body.ownerId || "owner").slice(0, 128),
      shopId: String(body.shopId || shopCode).slice(0, 128),
      shopCode,
      name: String(body.name).trim().slice(0, 80),
      city: String(body.city).trim().slice(0, 60),
      district: String(body.district).trim().slice(0, 80),
      pin: String(body.pin),
      bwA4Price: Math.max(0, Math.min(1e6, Number(body.bwA4Price ?? 50))),
      colorA4Price: Math.max(0, Math.min(1e6, Number(body.colorA4Price ?? 200))),
      bwA3Price: Math.max(0, Math.min(1e6, Number(body.bwA3Price ?? 100))),
      colorA3Price: Math.max(0, Math.min(1e6, Number(body.colorA3Price ?? 500))),
      idPhotoPrice: Math.max(0, Math.min(1e6, Number(body.idPhotoPrice ?? 1e3))),
      laminationPrice: Math.max(0, Math.min(1e6, Number(body.laminationPrice ?? 300))),
      bindingPrice: Math.max(0, Math.min(1e6, Number(body.bindingPrice ?? 750)))
    };
    shops2.set(shopCode, stored);
    res.json({ ok: true, shop: stored });
  });
  app.get("/api/shops/:shopCode", async (req, res) => {
    const shopCode = sanitizeShopCode(req.params.shopCode);
    const cached = shops2.get(shopCode);
    if (cached) {
      res.json(cached);
      return;
    }
    const fromSql = await getPublicShopByCodeFromSql(shopCode);
    if (fromSql) {
      shops2.set(shopCode, fromSql);
      res.json(fromSql);
      return;
    }
    res.status(404).json({ error: "Secr\xE9tariat introuvable." });
  });
  app.get("/api/print-jobs", (req, res) => {
    const shopCode = sanitizeShopCode(String(req.query.shopCode || DEMO_CODE));
    const list = Array.from(jobs.values()).filter((j) => j.shopCode === shopCode).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map(publicJob);
    res.json({ jobs: list });
  });
  app.post("/api/print-jobs", upload.array("files", 10), async (req, res) => {
    const uploadedFiles = req.files || [];
    const cleanupUploadedFiles = () => {
      for (const f of uploadedFiles) {
        try {
          if (f.path && fs.existsSync(f.path)) fs.unlinkSync(f.path);
        } catch {
        }
      }
    };
    try {
      if (uploadedFiles.length === 0) {
        res.status(400).json({ error: "Ajoutez au moins une photo ou un document PDF." });
        return;
      }
      const shopCode = sanitizeShopCode(req.body.shopCode || DEMO_CODE);
      let shop = shops2.get(shopCode);
      if (!shop) {
        const fromSql = await getPublicShopByCodeFromSql(shopCode);
        if (fromSql) {
          shops2.set(shopCode, fromSql);
          shop = fromSql;
        }
      }
      if (!shop) {
        cleanupUploadedFiles();
        res.status(404).json({
          error: "Secr\xE9tariat introuvable. Rechargez la page ou rescannez le QR code."
        });
        return;
      }
      const copies = Math.max(1, Math.min(500, Number(req.body.copies || 1)));
      const colorMode = req.body.colorMode === "color" ? "color" : "bw";
      const paperFormat = req.body.paperFormat === "A3" ? "A3" : req.body.paperFormat === "ID" ? "ID" : "A4";
      const sides = req.body.sides === "duplex" ? "duplex" : "single";
      const finishing = req.body.finishing === "lamination" ? "lamination" : req.body.finishing === "binding" ? "binding" : "none";
      const customerName = String(req.body.customerName || "").trim().slice(0, 60) || "Client au comptoir";
      const source = req.body.source === "counter" ? "counter" : "qr";
      const storedFiles = uploadedFiles.map((f) => {
        const id = crypto3.randomUUID();
        const safeExt = resolveSafeExt(f.originalname, f.mimetype) || "";
        const cleanMime = normalizeMime(f.mimetype);
        const normalizedMime = EXT_TO_MIME[safeExt] || (cleanMime && !GENERIC_BINARY_MIMES.has(cleanMime) ? cleanMime : "application/octet-stream");
        const stored = {
          id,
          originalName: path.basename(f.originalname || `document${safeExt}`).slice(0, 120),
          mimeType: normalizedMime,
          sizeBytes: f.size,
          diskPath: f.path,
          url: `/api/files/${id}`,
          deleted: false
        };
        fileIndex.set(id, stored);
        return stored;
      });
      jobSeq += 1;
      const now = /* @__PURE__ */ new Date();
      const job = {
        id: `job_${crypto3.randomUUID()}`,
        jobCode: `#${jobSeq}`,
        shopCode,
        pin: shop.pin,
        customerName,
        copies,
        colorMode,
        paperFormat,
        sides,
        finishing,
        estimatedPages: storedFiles.length * copies,
        amountFcfa: calculateServerPrice(
          {
            fileCount: storedFiles.length,
            copies,
            colorMode,
            paperFormat,
            sides,
            finishing
          },
          shop
        ),
        status: "queued",
        paymentMethod: "unpaid",
        source,
        files: storedFiles,
        filesDeleted: false,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + JOB_TTL_MS).toISOString()
      };
      jobs.set(job.id, job);
      broadcastToRoom(shopCode, { type: "job:created", job: publicJob(job) });
      res.status(201).json({ job: publicJob(job) });
    } catch (error) {
      cleanupUploadedFiles();
      console.error("POST /api/print-jobs failed:", error);
      res.status(500).json({
        error: "Erreur serveur pendant l\u2019enregistrement du fichier. R\xE9essayez."
      });
    }
  });
  app.get("/api/files/:fileId", (req, res) => {
    const file = fileIndex.get(req.params.fileId);
    if (!file || file.deleted || !fs.existsSync(file.diskPath)) {
      res.status(404).json({ error: "Ce fichier a \xE9t\xE9 supprim\xE9 pour confidentialit\xE9." });
      return;
    }
    const asciiName = file.originalName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\;]/g, "_").trim().slice(0, 100) || "document";
    const encodedName = encodeURIComponent(file.originalName);
    const disposition = req.query.download === "1" ? "attachment" : "inline";
    res.setHeader("Content-Type", file.mimeType || "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`
    );
    fs.createReadStream(file.diskPath).pipe(res);
  });
  app.patch("/api/print-jobs/:jobId", (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: "T\xE2che introuvable." });
      return;
    }
    const { status, paymentMethod, autoDelete } = req.body;
    if (status && ["queued", "printing", "printed", "cancelled"].includes(status)) {
      job.status = status;
    }
    if (paymentMethod && ["cash", "orange_money", "moov_money", "wave", "unpaid"].includes(paymentMethod)) {
      job.paymentMethod = paymentMethod;
    }
    if (autoDelete && (job.status === "printed" || job.status === "cancelled")) {
      shredJobFiles(job);
    }
    job.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    broadcastToRoom(job.shopCode, { type: "job:updated", job: publicJob(job) });
    res.json({ job: publicJob(job) });
  });
  app.delete("/api/print-jobs/:jobId/files", (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: "T\xE2che introuvable." });
      return;
    }
    shredJobFiles(job);
    broadcastToRoom(job.shopCode, { type: "job:updated", job: publicJob(job) });
    res.json({ job: publicJob(job) });
  });
  app.delete("/api/print-jobs/:jobId", (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: "T\xE2che introuvable." });
      return;
    }
    shredJobFiles(job);
    jobs.delete(job.id);
    broadcastToRoom(job.shopCode, { type: "job:deleted", jobId: job.id });
    res.json({ ok: true });
  });
  const daysFromNow = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1e3).toISOString();
  const demoSubs = /* @__PURE__ */ new Map([
    [
      "sub_demo_wend",
      {
        id: "sub_demo_wend",
        ownerId: "demo-owner",
        shopId: "demo-shop",
        shopCode: "BF-OUAGA-2041",
        shopName: "Secr\xE9tariat Wend-Panga",
        city: "Ouagadougou",
        district: "Zone du Bois",
        plan: "pro",
        status: "active",
        monthlyPriceFcfa: 5e3,
        paymentMethod: "orange_money",
        lastCodeUsed: "FP-PRO-8K4M-2P9R",
        expiresAtIso: daysFromNow(22),
        createdAtIso: daysFromNow(-68)
      }
    ],
    [
      "sub_demo_sya",
      {
        id: "sub_demo_sya",
        ownerId: "demo-owner-2",
        shopId: "shop-bobo-1182",
        shopCode: "BF-BOBO-1182",
        shopName: "Bureautique Sya Express",
        city: "Bobo-Dioulasso",
        district: "Koko",
        plan: "network",
        status: "active",
        monthlyPriceFcfa: 15e3,
        paymentMethod: "wave",
        lastCodeUsed: "FP-NET-7H3Q-5W2D",
        expiresAtIso: daysFromNow(5),
        createdAtIso: daysFromNow(-120)
      }
    ],
    [
      "sub_demo_boulkiemde",
      {
        id: "sub_demo_boulkiemde",
        ownerId: "demo-owner-3",
        shopId: "shop-koudou-3044",
        shopCode: "BF-KOUDO-3044",
        shopName: "Cyber Imprimerie du Boulkiemd\xE9",
        city: "Koudougou",
        district: "Secteur 4",
        plan: "pro",
        status: "active",
        monthlyPriceFcfa: 5e3,
        paymentMethod: "moov_money",
        lastCodeUsed: "FP-PRO-4D9V-6T1X",
        expiresAtIso: daysFromNow(3),
        createdAtIso: daysFromNow(-45)
      }
    ],
    [
      "sub_demo_cascades",
      {
        id: "sub_demo_cascades",
        ownerId: "demo-owner-4",
        shopId: "shop-banfo-7721",
        shopCode: "BF-BANFO-7721",
        shopName: "Secr\xE9tariat Les Cascades",
        city: "Banfora",
        district: "Tionouna",
        plan: "essential",
        status: "trial",
        monthlyPriceFcfa: 0,
        paymentMethod: "free",
        lastCodeUsed: "",
        expiresAtIso: daysFromNow(9),
        createdAtIso: daysFromNow(-5)
      }
    ],
    [
      "sub_demo_yatenga",
      {
        id: "sub_demo_yatenga",
        ownerId: "demo-owner-5",
        shopId: "shop-ouahi-5519",
        shopCode: "BF-OUAHI-5519",
        shopName: "Centre Bureautique Yatenga",
        city: "Ouahigouya",
        district: "Secteur 1",
        plan: "pro",
        status: "expired",
        monthlyPriceFcfa: 5e3,
        paymentMethod: "cash",
        lastCodeUsed: "FP-PRO-2N6C-9B4K",
        expiresAtIso: daysFromNow(-4),
        createdAtIso: daysFromNow(-94)
      }
    ]
  ]);
  const demoCodes = /* @__PURE__ */ new Map([
    [
      "FP-PRO-5M9Q-8R3K",
      {
        id: "FP-PRO-5M9Q-8R3K",
        code: "FP-PRO-5M9Q-8R3K",
        plan: "pro",
        durationDays: 30,
        priceFcfa: 5e3,
        status: "available",
        paymentMethod: "orange_money",
        note: "Lot revendeur Gounghin",
        createdBy: "demo-admin",
        redeemedByShopId: "",
        redeemedByShopName: "",
        createdAtIso: daysFromNow(-2)
      }
    ],
    [
      "FP-PRO-7T2W-4H6N",
      {
        id: "FP-PRO-7T2W-4H6N",
        code: "FP-PRO-7T2W-4H6N",
        plan: "pro",
        durationDays: 90,
        priceFcfa: 15e3,
        status: "available",
        paymentMethod: "moov_money",
        note: "Client Ouahigouya renouvellement",
        createdBy: "demo-admin",
        redeemedByShopId: "",
        redeemedByShopName: "",
        createdAtIso: daysFromNow(-1)
      }
    ],
    [
      "FP-NET-3V8J-6L2P",
      {
        id: "FP-NET-3V8J-6L2P",
        code: "FP-NET-3V8J-6L2P",
        plan: "network",
        durationDays: 30,
        priceFcfa: 15e3,
        status: "available",
        paymentMethod: "wave",
        note: "Multi-agences Bobo-Dioulasso",
        createdBy: "demo-admin",
        redeemedByShopId: "",
        redeemedByShopName: "",
        createdAtIso: daysFromNow(-3)
      }
    ],
    [
      "FP-PRO-8K4M-2P9R",
      {
        id: "FP-PRO-8K4M-2P9R",
        code: "FP-PRO-8K4M-2P9R",
        plan: "pro",
        durationDays: 30,
        priceFcfa: 5e3,
        status: "used",
        paymentMethod: "orange_money",
        note: "Activation initiale",
        createdBy: "demo-admin",
        redeemedByShopId: "demo-shop",
        redeemedByShopName: "Secr\xE9tariat Wend-Panga",
        createdAtIso: daysFromNow(-10)
      }
    ],
    [
      "FP-PRO-9Z4B-3C7F",
      {
        id: "FP-PRO-9Z4B-3C7F",
        code: "FP-PRO-9Z4B-3C7F",
        plan: "pro",
        durationDays: 30,
        priceFcfa: 5e3,
        status: "revoked",
        paymentMethod: "cash",
        note: "Annul\xE9 \u2014 erreur de saisie",
        createdBy: "demo-admin",
        redeemedByShopId: "",
        redeemedByShopName: "",
        createdAtIso: daysFromNow(-14)
      }
    ]
  ]);
  app.get("/api/admin/subscriptions", (_req, res) => {
    const list = Array.from(demoSubs.values()).sort(
      (a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
    );
    res.json({ subscriptions: list });
  });
  app.post("/api/admin/subscriptions", (req, res) => {
    const body = req.body;
    const shopName = String(body.shopName || "").trim().slice(0, 80);
    const city = String(body.city || "Ouagadougou").trim().slice(0, 60);
    const district = String(body.district || "Centre-ville").trim().slice(0, 80);
    const plan = body.plan === "network" ? "network" : body.plan === "pro" ? "pro" : "essential";
    const paymentMethod = ["cash", "orange_money", "moov_money", "wave", "free"].includes(
      String(body.paymentMethod)
    ) ? body.paymentMethod : "orange_money";
    const durationDays = Math.max(1, Math.min(730, Number(body.durationDays || 30)));
    if (shopName.length < 2) {
      res.status(400).json({ error: "Le nom du secr\xE9tariat est requis." });
      return;
    }
    const monthlyPriceFcfa = plan === "network" ? 15e3 : plan === "pro" ? 5e3 : 0;
    const prefix = city.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z]/g, "").slice(0, 5).toUpperCase() || "OUAGA";
    const shopCode = `BF-${prefix}-${Math.floor(1e3 + Math.random() * 9e3)}`;
    const id = `sub_${crypto3.randomUUID().slice(0, 12)}`;
    const sub = {
      id,
      ownerId: "demo-owner",
      shopId: `shop_${id}`,
      shopCode,
      shopName,
      city,
      district,
      plan,
      status: paymentMethod === "free" && plan === "essential" ? "trial" : "active",
      monthlyPriceFcfa,
      paymentMethod,
      lastCodeUsed: String(body.lastCodeUsed || "").slice(0, 32),
      expiresAtIso: daysFromNow(durationDays),
      createdAtIso: (/* @__PURE__ */ new Date()).toISOString()
    };
    demoSubs.set(id, sub);
    res.status(201).json({ subscription: sub });
  });
  app.patch("/api/admin/subscriptions/:subId", (req, res) => {
    const sub = demoSubs.get(req.params.subId);
    if (!sub) {
      res.status(404).json({ error: "Abonnement introuvable." });
      return;
    }
    const body = req.body;
    if (body.plan && ["essential", "pro", "network"].includes(body.plan)) {
      sub.plan = body.plan;
      sub.monthlyPriceFcfa = body.plan === "network" ? 15e3 : body.plan === "pro" ? 5e3 : 0;
    }
    if (body.status && ["active", "trial", "expired", "suspended"].includes(body.status)) {
      sub.status = body.status;
    }
    if (body.paymentMethod && ["cash", "orange_money", "moov_money", "wave", "free"].includes(body.paymentMethod)) {
      sub.paymentMethod = body.paymentMethod;
    }
    if (body.expiresAtIso) {
      sub.expiresAtIso = body.expiresAtIso;
    }
    res.json({ subscription: sub });
  });
  app.get("/api/admin/access-codes", (_req, res) => {
    const list = Array.from(demoCodes.values()).sort(
      (a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
    );
    res.json({ codes: list });
  });
  app.post("/api/admin/access-codes", (req, res) => {
    const body = req.body;
    const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
    if (items.length === 0) {
      res.status(400).json({ error: "Aucun code \xE0 enregistrer." });
      return;
    }
    const created = [];
    for (const item of items) {
      const code = String(item.code || "").trim().toUpperCase();
      if (!/^FP-[A-Z]{3}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) continue;
      const plan = item.plan === "network" ? "network" : item.plan === "pro" ? "pro" : "essential";
      const entry = {
        id: code,
        code,
        plan,
        durationDays: Math.max(1, Math.min(730, Number(item.durationDays || 30))),
        priceFcfa: Math.max(0, Math.min(1e6, Number(item.priceFcfa || 0))),
        status: "available",
        paymentMethod: ["cash", "orange_money", "moov_money", "wave", "free"].includes(
          String(item.paymentMethod)
        ) ? item.paymentMethod : "orange_money",
        note: String(item.note || "").trim().slice(0, 120),
        createdBy: "demo-admin",
        redeemedByShopId: "",
        redeemedByShopName: "",
        createdAtIso: (/* @__PURE__ */ new Date()).toISOString()
      };
      demoCodes.set(code, entry);
      created.push(entry);
    }
    res.status(201).json({ codes: created });
  });
  app.patch("/api/admin/access-codes/:codeId", (req, res) => {
    const entry = demoCodes.get(req.params.codeId.toUpperCase());
    if (!entry) {
      res.status(404).json({ error: "Code introuvable." });
      return;
    }
    const { status } = req.body;
    if (status && ["available", "revoked"].includes(status)) {
      entry.status = status;
    }
    res.json({ code: entry });
  });
  app.post("/api/access-codes/redeem", (req, res) => {
    const { code: rawCode, shopId, shopName } = req.body;
    const code = String(rawCode || "").trim().toUpperCase();
    const entry = demoCodes.get(code);
    if (!entry) {
      res.status(404).json({ error: "Code d\u2019acc\xE8s introuvable. V\xE9rifiez la saisie." });
      return;
    }
    if (entry.status === "used") {
      res.status(409).json({ error: "Ce code a d\xE9j\xE0 \xE9t\xE9 utilis\xE9." });
      return;
    }
    if (entry.status === "revoked") {
      res.status(403).json({ error: "Ce code a \xE9t\xE9 r\xE9voqu\xE9." });
      return;
    }
    entry.status = "used";
    entry.redeemedByShopId = String(shopId || "demo-shop").slice(0, 128);
    entry.redeemedByShopName = String(shopName || "Secr\xE9tariat Wend-Panga").slice(0, 80);
    const existingSub = Array.from(demoSubs.values()).find((s) => s.shopId === entry.redeemedByShopId);
    if (existingSub) {
      const base = Math.max(Date.now(), new Date(existingSub.expiresAtIso).getTime());
      existingSub.plan = entry.plan;
      existingSub.status = "active";
      existingSub.monthlyPriceFcfa = entry.plan === "network" ? 15e3 : entry.plan === "pro" ? 5e3 : 0;
      existingSub.paymentMethod = entry.paymentMethod;
      existingSub.lastCodeUsed = entry.code;
      existingSub.expiresAtIso = new Date(base + entry.durationDays * 24 * 60 * 60 * 1e3).toISOString();
    }
    res.json({
      code: entry,
      subscription: existingSub || null
    });
  });
  const codeAuthAttempts = /* @__PURE__ */ new Map();
  const CODE_AUTH_WINDOW_MS = 10 * 60 * 1e3;
  const CODE_AUTH_MAX_ATTEMPTS = 12;
  app.post("/api/auth/access-code", async (req, res) => {
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
    const now = Date.now();
    const bucket = codeAuthAttempts.get(ip);
    if (bucket && bucket.resetAt > now && bucket.count >= CODE_AUTH_MAX_ATTEMPTS) {
      res.status(429).json({
        error: "Trop de tentatives. Patientez quelques minutes avant de r\xE9essayer."
      });
      return;
    }
    if (!bucket || bucket.resetAt <= now) {
      codeAuthAttempts.set(ip, { count: 1, resetAt: now + CODE_AUTH_WINDOW_MS });
    } else {
      bucket.count += 1;
    }
    try {
      const body = req.body;
      const result = await signInWithAccessCodeInSql(String(body?.code || ""), {
        shopName: typeof body?.shopName === "string" ? body.shopName : void 0,
        city: typeof body?.city === "string" ? body.city : void 0,
        district: typeof body?.district === "string" ? body.district : void 0
      });
      const token = createCodeSessionToken({
        uid: result.uid,
        shopId: result.shop.id,
        subId: result.subscription.id,
        code: result.code,
        name: result.shop.name
      });
      shops2.set(result.shop.shopCode, {
        ownerId: result.shop.ownerId,
        shopId: result.shop.id,
        shopCode: result.shop.shopCode,
        name: result.shop.name,
        city: result.shop.city,
        district: result.shop.district,
        pin: result.shop.pin,
        bwA4Price: result.shop.bwA4Price,
        colorA4Price: result.shop.colorA4Price,
        bwA3Price: result.shop.bwA3Price,
        colorA3Price: result.shop.colorA3Price,
        idPhotoPrice: result.shop.idPhotoPrice,
        laminationPrice: result.shop.laminationPrice,
        bindingPrice: result.shop.bindingPrice
      });
      codeAuthAttempts.delete(ip);
      res.json({
        token,
        code: result.code,
        isNew: result.isNew,
        shop: result.shop,
        subscription: result.subscription
      });
    } catch (error) {
      if (error instanceof AccessCodeAuthError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("POST /api/auth/access-code failed:", error);
      res.status(500).json({
        error: "Connexion par code impossible pour le moment. R\xE9essayez."
      });
    }
  });
  app.post("/api/sql/shops/me", requireAuth, async (req, res) => {
    try {
      const uid = req.user.uid;
      const email = req.user.email ?? "";
      const displayName = String(req.user.name || req.body?.displayName || "").trim();
      const seed = req.body?.initialShop;
      const shop = await syncOrLoadOwnerShop(
        uid,
        email,
        displayName,
        seed ? {
          shopId: typeof seed.id === "string" ? seed.id : void 0,
          shopCode: typeof seed.shopCode === "string" ? seed.shopCode : void 0,
          name: typeof seed.name === "string" ? seed.name : void 0,
          city: typeof seed.city === "string" ? seed.city : void 0,
          district: typeof seed.district === "string" ? seed.district : void 0,
          pin: typeof seed.pin === "string" ? seed.pin : void 0,
          phoneDisplay: typeof seed.phoneDisplay === "string" ? seed.phoneDisplay : void 0,
          autoDeleteAfterPrint: typeof seed.autoDeleteAfterPrint === "boolean" ? seed.autoDeleteAfterPrint : void 0,
          bwA4Price: Number(seed.bwA4Price),
          colorA4Price: Number(seed.colorA4Price),
          bwA3Price: Number(seed.bwA3Price),
          colorA3Price: Number(seed.colorA3Price),
          idPhotoPrice: Number(seed.idPhotoPrice),
          laminationPrice: Number(seed.laminationPrice),
          bindingPrice: Number(seed.bindingPrice)
        } : void 0
      );
      shops2.set(shop.shopCode, {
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
        bindingPrice: shop.bindingPrice
      });
      res.json({ shop });
    } catch (error) {
      console.error("SQL /shops/me failed:", error);
      res.status(500).json({
        error: error instanceof Error ? error.message : "Erreur serveur."
      });
    }
  });
  app.patch("/api/sql/shops/me", requireAuth, async (req, res) => {
    try {
      const updated = await updateOwnerShopInSql(req.user.uid, req.body || {});
      if (!updated) {
        res.status(404).json({ error: "Secr\xE9tariat introuvable." });
        return;
      }
      shops2.set(updated.shopCode, {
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
        bindingPrice: updated.bindingPrice
      });
      res.json({ shop: updated });
    } catch (error) {
      console.error("SQL PATCH /shops/me failed:", error);
      res.status(500).json({
        error: error instanceof Error ? error.message : "Erreur serveur."
      });
    }
  });
  app.get("/api/sql/records", requireAuth, async (req, res) => {
    try {
      const limit = Number(req.query.limit || 100);
      const offset = Number(req.query.offset || 0);
      const data = await listOwnerPrintRecords(req.user.uid, limit, offset);
      res.json(data);
    } catch (error) {
      console.error("SQL GET /records failed:", error);
      res.status(500).json({
        error: error instanceof Error ? error.message : "Erreur serveur."
      });
    }
  });
  app.post("/api/sql/records", requireAuth, async (req, res) => {
    try {
      const record = await createPrintRecordInSql(req.user.uid, req.body || {});
      if (!record) {
        res.status(404).json({ error: "Secr\xE9tariat introuvable." });
        return;
      }
      res.status(201).json({ record });
    } catch (error) {
      console.error("SQL POST /records failed:", error);
      res.status(500).json({
        error: error instanceof Error ? error.message : "Erreur serveur."
      });
    }
  });
  app.patch(
    "/api/sql/records/:recordId/payment",
    requireAuth,
    async (req, res) => {
      try {
        const paymentMethod = String(req.body?.paymentMethod || "");
        const ok = await updatePrintRecordPaymentInSql(
          req.user.uid,
          req.params.recordId,
          paymentMethod
        );
        if (!ok) {
          res.status(404).json({ error: "Enregistrement introuvable." });
          return;
        }
        res.json({ ok: true });
      } catch (error) {
        console.error("SQL PATCH /records/:id/payment failed:", error);
        res.status(500).json({
          error: error instanceof Error ? error.message : "Erreur serveur."
        });
      }
    }
  );
  app.get("/api/sql/subscriptions/me", requireAuth, async (req, res) => {
    try {
      const subscription = await getOrCreateOwnerSubscriptionInSql(
        req.user.uid,
        req.user.email ?? "",
        String(req.user.name || "")
      );
      res.json({ subscription });
    } catch (error) {
      console.error("SQL GET /subscriptions/me failed:", error);
      res.status(500).json({
        error: error instanceof Error ? error.message : "Erreur serveur."
      });
    }
  });
  app.post("/api/sql/access-codes/redeem", requireAuth, async (req, res) => {
    try {
      const subscription = await redeemAccessCodeInSql(
        req.user.uid,
        req.user.email ?? "",
        String(req.user.name || ""),
        String(req.body?.code || "")
      );
      res.json({ subscription });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Activation impossible.";
      const status = /introuvable/i.test(message) ? 404 : /déjà utilisé|vient d’être/i.test(message) ? 409 : /Format|révoqué/i.test(message) ? 400 : 500;
      res.status(status).json({ error: message });
    }
  });
  app.get(
    "/api/sql/admin/stats",
    requireAuth,
    requireAdmin,
    async (_req, res) => {
      try {
        const stats = await getAdminStatsSql();
        res.json(stats);
      } catch (error) {
        console.error("SQL GET /admin/stats failed:", error);
        res.status(500).json({
          error: error instanceof Error ? error.message : "Erreur serveur."
        });
      }
    }
  );
  app.get(
    "/api/sql/admin/subscriptions",
    requireAuth,
    requireAdmin,
    async (req, res) => {
      try {
        const data = await listSubscriptionsAdminSql({
          limit: Number(req.query.limit || 50),
          offset: Number(req.query.offset || 0),
          search: String(req.query.search || "")
        });
        res.json(data);
      } catch (error) {
        console.error("SQL GET /admin/subscriptions failed:", error);
        res.status(500).json({
          error: error instanceof Error ? error.message : "Erreur serveur."
        });
      }
    }
  );
  app.post(
    "/api/sql/admin/subscriptions",
    requireAuth,
    requireAdmin,
    async (req, res) => {
      try {
        const body = req.body;
        const subscription = await createSubscriptionAdminSql(req.user.uid, {
          shopName: String(body.shopName || ""),
          city: String(body.city || ""),
          district: String(body.district || ""),
          plan: body.plan || "pro",
          durationDays: Number(body.durationDays || 30),
          paymentMethod: body.paymentMethod || "orange_money",
          lastCodeUsed: body.lastCodeUsed
        });
        res.status(201).json({ subscription });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Cr\xE9ation impossible.";
        res.status(/Renseignez/i.test(message) ? 400 : 500).json({ error: message });
      }
    }
  );
  app.patch(
    "/api/sql/admin/subscriptions/:subId",
    requireAuth,
    requireAdmin,
    async (req, res) => {
      try {
        const body = req.body;
        const subscription = await updateSubscriptionAdminSql(req.params.subId, body);
        if (!subscription) {
          res.status(404).json({ error: "Abonnement introuvable." });
          return;
        }
        res.json({ subscription });
      } catch (error) {
        console.error("SQL PATCH /admin/subscriptions failed:", error);
        res.status(500).json({
          error: error instanceof Error ? error.message : "Erreur serveur."
        });
      }
    }
  );
  app.get(
    "/api/sql/admin/access-codes",
    requireAuth,
    requireAdmin,
    async (req, res) => {
      try {
        const data = await listAccessCodesAdminSql({
          limit: Number(req.query.limit || 100),
          offset: Number(req.query.offset || 0),
          status: String(req.query.status || "")
        });
        res.json(data);
      } catch (error) {
        console.error("SQL GET /admin/access-codes failed:", error);
        res.status(500).json({
          error: error instanceof Error ? error.message : "Erreur serveur."
        });
      }
    }
  );
  app.post(
    "/api/sql/admin/access-codes",
    requireAuth,
    requireAdmin,
    async (req, res) => {
      try {
        const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
        if (items.length === 0) {
          res.status(400).json({ error: "Aucun code \xE0 enregistrer." });
          return;
        }
        const codes = await createAccessCodesBatchAdminSql(req.user.uid, items);
        res.status(201).json({ codes });
      } catch (error) {
        console.error("SQL POST /admin/access-codes failed:", error);
        res.status(500).json({
          error: error instanceof Error ? error.message : "Erreur serveur."
        });
      }
    }
  );
  app.patch(
    "/api/sql/admin/access-codes/:code",
    requireAuth,
    requireAdmin,
    async (req, res) => {
      try {
        const nextStatus = req.body?.status === "available" ? "available" : "revoked";
        const code = await setAccessCodeStatusAdminSql(req.params.code, nextStatus);
        if (!code) {
          res.status(404).json({ error: "Code modifiable introuvable." });
          return;
        }
        res.json({ code });
      } catch (error) {
        console.error("SQL PATCH /admin/access-codes/:code failed:", error);
        res.status(500).json({
          error: error instanceof Error ? error.message : "Erreur serveur."
        });
      }
    }
  );
  app.patch(
    "/api/sql/admin/access-codes/:code/revoke",
    requireAuth,
    requireAdmin,
    async (req, res) => {
      try {
        const ok = await revokeAccessCodeAdminSql(req.params.code);
        if (!ok) {
          res.status(404).json({ error: "Code disponible introuvable." });
          return;
        }
        res.json({ ok: true });
      } catch (error) {
        console.error("SQL PATCH /admin/access-codes/revoke failed:", error);
        res.status(500).json({
          error: error instanceof Error ? error.message : "Erreur serveur."
        });
      }
    }
  );
  app.get("/api/sql/pos-sales", requireAuth, async (req, res) => {
    try {
      const limit = Number(req.query.limit || 200);
      const offset = Number(req.query.offset || 0);
      const data = await listOwnerPosSales(req.user.uid, limit, offset);
      res.json(data);
    } catch (error) {
      console.error("SQL GET /pos-sales failed:", error);
      res.status(500).json({
        error: error instanceof Error ? error.message : "Erreur serveur."
      });
    }
  });
  app.post("/api/sql/pos-sales", requireAuth, async (req, res) => {
    try {
      const body = req.body;
      const items = Array.isArray(body.items) ? body.items : [];
      const sales = await createPosSalesBatchInSql(
        req.user.uid,
        body.paymentMethod || "cash",
        items
      );
      if (!sales) {
        res.status(404).json({ error: "Secr\xE9tariat introuvable." });
        return;
      }
      res.status(201).json({ sales });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Vente impossible.";
      res.status(/Ajoutez au moins/i.test(message) ? 400 : 500).json({ error: message });
    }
  });
  app.delete(
    "/api/sql/pos-sales/:saleId",
    requireAuth,
    async (req, res) => {
      try {
        const ok = await deletePosSaleInSql(req.user.uid, req.params.saleId);
        if (!ok) {
          res.status(404).json({ error: "Vente introuvable." });
          return;
        }
        res.json({ ok: true });
      } catch (error) {
        console.error("SQL DELETE /pos-sales failed:", error);
        res.status(500).json({
          error: error instanceof Error ? error.message : "Erreur serveur."
        });
      }
    }
  );
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "Service API introuvable." });
  });
  app.use(
    (err, _req, res, _next) => {
      if (res.headersSent) return;
      if (err) {
        console.error("Upload/API error:", err.code || "", err.message);
        if (err.code === "LIMIT_FILE_SIZE") {
          res.status(413).json({
            error: "Un fichier d\xE9passe la taille maximale autoris\xE9e (20 Mo)."
          });
          return;
        }
        if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
          res.status(400).json({
            error: "Vous pouvez envoyer jusqu\u2019\xE0 10 fichiers maximum par demande."
          });
          return;
        }
        res.status(400).json({ error: err.message || "Erreur lors du transfert." });
      }
    }
  );
  if (process.env.NODE_ENV !== "production") {
    process.env.DISABLE_HMR = "true";
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa"
    });
    app.get("/@vite/client", async (_req, res, next) => {
      try {
        const result = await vite.transformRequest("/@vite/client");
        if (!result) {
          next();
          return;
        }
        const patched = result.code.replace(
          "transport.connect(createHMRHandler(handleMessage));",
          "/* HMR disabled in AI Studio preview */"
        ).replace(
          'else throw new SendBeforeConnectError("send was called before connect");',
          "else return;"
        );
        res.setHeader("Cache-Control", "no-store");
        res.type("application/javascript").send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (socket, req) => {
    const url = new URL(req.url || "/ws", `http://localhost:${PORT}`);
    const shopCode = sanitizeShopCode(url.searchParams.get("shopCode") || DEMO_CODE);
    let room = wsRooms.get(shopCode);
    if (!room) {
      room = /* @__PURE__ */ new Set();
      wsRooms.set(shopCode, room);
    }
    room.add(socket);
    const existingJobs = Array.from(jobs.values()).filter((j) => j.shopCode === shopCode).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map(publicJob);
    socket.send(JSON.stringify({ type: "jobs:init", jobs: existingJobs }));
    socket.on("close", () => {
      room?.delete(socket);
      if (room && room.size === 0) {
        wsRooms.delete(shopCode);
      }
    });
  });
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`FasoPrint server listening on http://localhost:${PORT}`);
  });
}
void startServer();
