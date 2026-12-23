import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const shops = pgTable(
  'shops',
  {
    id: serial('id').primaryKey(),
    shopId: text('shop_id').notNull().unique(),
    ownerUserId: integer('owner_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    ownerUid: text('owner_uid').notNull(),
    shopCode: text('shop_code').notNull().unique(),
    name: text('name').notNull(),
    city: text('city').notNull(),
    district: text('district').notNull(),
    pin: text('pin').notNull(),
    phoneDisplay: text('phone_display').notNull().default(''),
    autoDeleteAfterPrint: boolean('auto_delete_after_print').notNull().default(true),
    bwA4Price: integer('bw_a4_price').notNull().default(50),
    colorA4Price: integer('color_a4_price').notNull().default(200),
    bwA3Price: integer('bw_a3_price').notNull().default(100),
    colorA3Price: integer('color_a3_price').notNull().default(500),
    idPhotoPrice: integer('id_photo_price').notNull().default(1000),
    laminationPrice: integer('lamination_price').notNull().default(300),
    bindingPrice: integer('binding_price').notNull().default(750),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('shops_owner_uid_idx').on(table.ownerUid)]
);

export const printRecords = pgTable(
  'print_records',
  {
    id: serial('id').primaryKey(),
    recordId: text('record_id').notNull().unique(),
    shopRefId: integer('shop_ref_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    shopId: text('shop_id').notNull(),
    ownerUid: text('owner_uid').notNull(),
    jobCode: text('job_code').notNull(),
    customerName: text('customer_name').notNull(),
    fileCount: integer('file_count').notNull().default(1),
    fileNamesSummary: text('file_names_summary').notNull(),
    copies: integer('copies').notNull().default(1),
    colorMode: text('color_mode').notNull().default('bw'),
    paperFormat: text('paper_format').notNull().default('A4'),
    sides: text('sides').notNull().default('single'),
    finishing: text('finishing').notNull().default('none'),
    amountFcfa: integer('amount_fcfa').notNull().default(0),
    status: text('status').notNull().default('printed'),
    paymentMethod: text('payment_method').notNull().default('cash'),
    source: text('source').notNull().default('qr'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('print_records_shop_id_idx').on(table.shopId),
    index('print_records_owner_uid_idx').on(table.ownerUid),
    index('print_records_created_at_idx').on(table.createdAt),
  ]
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    subId: text('sub_id').notNull().unique(),
    shopRefId: integer('shop_ref_id').references(() => shops.id, {
      onDelete: 'set null',
    }),
    shopId: text('shop_id').notNull(),
    ownerUid: text('owner_uid').notNull(),
    shopCode: text('shop_code').notNull(),
    shopName: text('shop_name').notNull(),
    city: text('city').notNull(),
    district: text('district').notNull(),
    plan: text('plan').notNull().default('essential'),
    status: text('status').notNull().default('trial'),
    monthlyPriceFcfa: integer('monthly_price_fcfa').notNull().default(0),
    paymentMethod: text('payment_method').notNull().default('free'),
    lastCodeUsed: text('last_code_used').notNull().default(''),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('subscriptions_owner_uid_idx').on(table.ownerUid),
    index('subscriptions_shop_id_idx').on(table.shopId),
    index('subscriptions_created_at_idx').on(table.createdAt),
  ]
);

export const accessCodes = pgTable(
  'access_codes',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    plan: text('plan').notNull().default('essential'),
    durationDays: integer('duration_days').notNull().default(30),
    priceFcfa: integer('price_fcfa').notNull().default(5000),
    paymentMethod: text('payment_method').notNull().default('orange_money'),
    status: text('status').notNull().default('available'),
    note: text('note').notNull().default(''),
    usedByShopId: text('used_by_shop_id').notNull().default(''),
    usedByShopName: text('used_by_shop_name').notNull().default(''),
    usedByUid: text('used_by_uid').notNull().default(''),
    usedAt: timestamp('used_at'),
    createdByUid: text('created_by_uid').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('access_codes_status_idx').on(table.status),
    index('access_codes_created_at_idx').on(table.createdAt),
  ]
);

export const posSales = pgTable(
  'pos_sales',
  {
    id: serial('id').primaryKey(),
    saleId: text('sale_id').notNull().unique(),
    shopRefId: integer('shop_ref_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    shopId: text('shop_id').notNull(),
    ownerUid: text('owner_uid').notNull(),
    ticketCode: text('ticket_code').notNull(),
    category: text('category').notNull().default('autre'),
    label: text('label').notNull(),
    quantity: integer('quantity').notNull().default(1),
    unitPriceFcfa: integer('unit_price_fcfa').notNull().default(0),
    totalFcfa: integer('total_fcfa').notNull().default(0),
    paymentMethod: text('payment_method').notNull().default('cash'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('pos_sales_shop_id_idx').on(table.shopId),
    index('pos_sales_owner_uid_idx').on(table.ownerUid),
    index('pos_sales_created_at_idx').on(table.createdAt),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  shops: many(shops),
}));

export const shopsRelations = relations(shops, ({ one, many }) => ({
  owner: one(users, {
    fields: [shops.ownerUserId],
    references: [users.id],
  }),
  printRecords: many(printRecords),
  subscriptions: many(subscriptions),
  posSales: many(posSales),
}));

export const posSalesRelations = relations(posSales, ({ one }) => ({
  shop: one(shops, {
    fields: [posSales.shopRefId],
    references: [shops.id],
  }),
}));

export const printRecordsRelations = relations(printRecords, ({ one }) => ({
  shop: one(shops, {
    fields: [printRecords.shopRefId],
    references: [shops.id],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  shop: one(shops, {
    fields: [subscriptions.shopRefId],
    references: [shops.id],
  }),
}));
