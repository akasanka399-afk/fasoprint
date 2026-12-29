import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import {
  requireAdmin,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  AccessCodeAuthError,
  createAccessCodesBatchAdminSql,
  createPosSalesBatchInSql,
  createPrintRecordInSql,
  createSubscriptionAdminSql,
  deletePosSaleInSql,
  getAdminStatsSql,
  getOrCreateOwnerSubscriptionInSql,
  getPublicShopByCodeFromSql,
  listAccessCodesAdminSql,
  listOwnerPosSales,
  listOwnerPrintRecords,
  listSubscriptionsAdminSql,
  redeemAccessCodeInSql,
  revokeAccessCodeAdminSql,
  setAccessCodeStatusAdminSql,
  signInWithAccessCodeInSql,
  syncOrLoadOwnerShop,
  updateOwnerShopInSql,
  updatePrintRecordPaymentInSql,
  updateSubscriptionAdminSql,
  type PaymentKey,
  type PlanKey,
  type PosCategoryKey,
  type SubPayKey,
  type SubStatusKey,
} from './src/db/repository.ts';
import { createCodeSessionToken } from './src/lib/session-token.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const UPLOAD_DIR = path.resolve('/tmp/fasoprint-uploads');
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const JOB_TTL_MS = 2 * 60 * 60 * 1000;

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

interface StoredShop {
  ownerId: string;
  shopId: string;
  shopCode: string;
  name: string;
  city: string;
  district: string;
  pin: string;
  bwA4Price: number;
  colorA4Price: number;
  bwA3Price: number;
  colorA3Price: number;
  idPhotoPrice: number;
  laminationPrice: number;
  bindingPrice: number;
}

interface StoredFile {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  diskPath: string;
  url: string;
  deleted?: boolean;
}

interface StoredJob {
  id: string;
  jobCode: string;
  shopCode: string;
  pin: string;
  customerName: string;
  copies: number;
  colorMode: 'bw' | 'color';
  paperFormat: 'A4' | 'A3' | 'ID';
  sides: 'single' | 'duplex';
  finishing: 'none' | 'lamination' | 'binding';
  estimatedPages: number;
  amountFcfa: number;
  status: 'queued' | 'printing' | 'printed' | 'cancelled';
  paymentMethod: 'cash' | 'orange_money' | 'moov_money' | 'wave' | 'unpaid';
  source: 'qr' | 'counter';
  files: StoredFile[];
  filesDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

const shops = new Map<string, StoredShop>();
const jobs = new Map<string, StoredJob>();
const fileIndex = new Map<string, StoredFile>();
const wsRooms = new Map<string, Set<WebSocket>>();
let jobSeq = 400;

// Secrétariat de démonstration pré-chargé pour tester le flux QR immédiatement
const DEMO_CODE = 'BF-OUAGA-2041';
shops.set(DEMO_CODE, {
  ownerId: 'demo-owner',
  shopId: 'demo-shop',
  shopCode: DEMO_CODE,
  name: 'Secrétariat Wend-Panga',
  city: 'Ouagadougou',
  district: 'Zone du Bois',
  pin: '742304',
  bwA4Price: 50,
  colorA4Price: 200,
  bwA3Price: 100,
  colorA3Price: 500,
  idPhotoPrice: 1000,
  laminationPrice: 300,
  bindingPrice: 750,
});

function sanitizeShopCode(code: string): string {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
}

function calculateServerPrice(
  input: {
    fileCount: number;
    copies: number;
    colorMode: 'bw' | 'color';
    paperFormat: 'A4' | 'A3' | 'ID';
    sides: 'single' | 'duplex';
    finishing: 'none' | 'lamination' | 'binding';
  },
  shop: StoredShop
): number {
  const safeFiles = Math.max(1, Math.min(50, Math.round(input.fileCount)));
  const safeCopies = Math.max(1, Math.min(500, Math.round(input.copies)));

  let unitPrice = shop.bwA4Price;
  if (input.paperFormat === 'ID') {
    unitPrice = shop.idPhotoPrice;
  } else if (input.paperFormat === 'A3') {
    unitPrice = input.colorMode === 'color' ? shop.colorA3Price : shop.bwA3Price;
  } else {
    unitPrice = input.colorMode === 'color' ? shop.colorA4Price : shop.bwA4Price;
  }

  const sidesFactor = input.sides === 'duplex' && input.paperFormat !== 'ID' ? 0.9 : 1;
  const printTotal = safeFiles * safeCopies * unitPrice * sidesFactor;
  const finishingTotal =
    input.finishing === 'binding'
      ? safeCopies * shop.bindingPrice
      : input.finishing === 'lamination'
        ? safeFiles * safeCopies * shop.laminationPrice
        : 0;

  return Math.max(0, Math.round((printTotal + finishingTotal) / 25) * 25);
}

function publicJob(job: StoredJob) {
  return {
    ...job,
    files: job.files.map(({ diskPath: _ignored, ...rest }) => rest),
  };
}

function broadcastToRoom(shopCode: string, payload: unknown) {
  const room = wsRooms.get(shopCode);
  if (!room) return;
  const data = JSON.stringify(payload);
  for (const client of room) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

function shredJobFiles(job: StoredJob) {
  for (const f of job.files) {
    if (f.diskPath && fs.existsSync(f.diskPath)) {
      try {
        fs.unlinkSync(f.diskPath);
      } catch {
        // Ignorer si déjà supprimé
      }
    }
    f.deleted = true;
    fileIndex.delete(f.id);
  }
  job.filesDeleted = true;
  job.updatedAt = new Date().toISOString();
}

// Nettoyage automatique des fichiers expirés (confidentialité des CNIB / diplômes)
setInterval(() => {
  const now = Date.now();
  for (const job of jobs.values()) {
    if (!job.filesDeleted && new Date(job.expiresAt).getTime() <= now) {
      shredJobFiles(job);
      broadcastToRoom(job.shopCode, {
        type: 'job:updated',
        job: publicJob(job),
      });
    }
  }
}, 5 * 60 * 1000).unref();

const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'];
const GENERIC_BINARY_MIMES = new Set([
  '',
  'application/octet-stream',
  'binary/octet-stream',
  'application/binary',
  'application/x-download',
  'application/download',
]);
const MIME_TO_EXT: Record<string, string> = {
  'application/pdf': '.pdf',
  'application/x-pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/png': '.png',
  'image/x-png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};
const EXT_TO_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
};

function normalizeMime(mimetype: string | undefined): string {
  return String(mimetype || '')
    .toLowerCase()
    .split(';')[0]
    .trim();
}

function resolveSafeExt(originalname: string, mimetype: string): string | null {
  const rawExt = path.extname(originalname || '').toLowerCase().slice(0, 8);
  if (ALLOWED_EXTENSIONS.includes(rawExt)) return rawExt;
  const normalizedMime = normalizeMime(mimetype);
  if (MIME_TO_EXT[normalizedMime]) return MIME_TO_EXT[normalizedMime];
  return null;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    try {
      if (!fs.existsSync(UPLOAD_DIR)) {
        fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      }
      cb(null, UPLOAD_DIR);
    } catch (err) {
      cb(err as Error, UPLOAD_DIR);
    }
  },
  filename: (_req, file, cb) => {
    const safeExt = resolveSafeExt(file.originalname, file.mimetype) || '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    const normalizedMime = normalizeMime(file.mimetype);
    const rawExt = path.extname(file.originalname || '').toLowerCase().slice(0, 8);
    const mimeAllowed = normalizedMime in MIME_TO_EXT;
    const extFallbackAllowed =
      GENERIC_BINARY_MIMES.has(normalizedMime) && ALLOWED_EXTENSIONS.includes(rawExt);

    if (mimeAllowed || extFallbackAllowed) {
      cb(null, true);
    } else {
      cb(
        new Error(
          'Format non supporté. Envoyez uniquement des PDF ou des photos (JPG, PNG, WebP, HEIC).'
        )
      );
    }
  },
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Vérification serveur du code PIN administrateur (avec limitation anti-bruteforce)
  const adminPinValue = String(process.env.ADMIN_PIN || '704783').trim();
  const pinAttempts = new Map<string, { count: number; lockedUntil: number }>();

  app.post('/api/admin/verify-pin', (req, res) => {
    const clientKey = String(req.ip || req.socket.remoteAddress || 'global');
    const now = Date.now();
    const record = pinAttempts.get(clientKey) || { count: 0, lockedUntil: 0 };

    if (record.lockedUntil > now) {
      const waitSec = Math.ceil((record.lockedUntil - now) / 1000);
      res.status(429).json({
        ok: false,
        error: `Trop de tentatives. Réessayez dans ${waitSec} s.`,
      });
      return;
    }

    const submitted = String((req.body as { pin?: unknown })?.pin || '').trim();
    if (!/^[0-9]{6}$/.test(submitted)) {
      res.status(400).json({ ok: false, error: 'Saisissez un code PIN à 6 chiffres.' });
      return;
    }

    const expectedBuf = Buffer.from(adminPinValue.padEnd(6, '0').slice(0, 6), 'utf8');
    const submittedBuf = Buffer.from(submitted, 'utf8');
    const matches =
      expectedBuf.length === submittedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, submittedBuf);

    if (matches) {
      pinAttempts.delete(clientKey);
      res.json({ ok: true });
      return;
    }

    const nextCount = record.count + 1;
    if (nextCount >= 5) {
      pinAttempts.set(clientKey, { count: 0, lockedUntil: now + 30 * 1000 });
      res.status(429).json({
        ok: false,
        error: 'Code PIN incorrect. Accès bloqué pendant 30 s.',
      });
      return;
    }

    pinAttempts.set(clientKey, { count: nextCount, lockedUntil: 0 });
    res.status(401).json({
      ok: false,
      error: `Code PIN incorrect (${5 - nextCount} essai${5 - nextCount > 1 ? 's' : ''} restant${5 - nextCount > 1 ? 's' : ''}).`,
    });
  });

  app.post('/api/shops/sync', (req, res) => {
    const body = req.body as Partial<StoredShop>;
    const shopCode = sanitizeShopCode(body.shopCode || '');
    if (shopCode.length < 4 || !body.name || !body.city || !body.district || !body.pin) {
      res.status(400).json({ error: 'Données du secrétariat incomplètes.' });
      return;
    }
    if (!/^[0-9]{6}$/.test(String(body.pin))) {
      res.status(400).json({ error: 'Code PIN invalide (6 chiffres requis).' });
      return;
    }
    const stored: StoredShop = {
      ownerId: String(body.ownerId || 'owner').slice(0, 128),
      shopId: String(body.shopId || shopCode).slice(0, 128),
      shopCode,
      name: String(body.name).trim().slice(0, 80),
      city: String(body.city).trim().slice(0, 60),
      district: String(body.district).trim().slice(0, 80),
      pin: String(body.pin),
      bwA4Price: Math.max(0, Math.min(1000000, Number(body.bwA4Price ?? 50))),
      colorA4Price: Math.max(0, Math.min(1000000, Number(body.colorA4Price ?? 200))),
      bwA3Price: Math.max(0, Math.min(1000000, Number(body.bwA3Price ?? 100))),
      colorA3Price: Math.max(0, Math.min(1000000, Number(body.colorA3Price ?? 500))),
      idPhotoPrice: Math.max(0, Math.min(1000000, Number(body.idPhotoPrice ?? 1000))),
      laminationPrice: Math.max(0, Math.min(1000000, Number(body.laminationPrice ?? 300))),
      bindingPrice: Math.max(0, Math.min(1000000, Number(body.bindingPrice ?? 750))),
    };
    shops.set(shopCode, stored);
    res.json({ ok: true, shop: stored });
  });

  app.get('/api/shops/:shopCode', async (req, res) => {
    const shopCode = sanitizeShopCode(req.params.shopCode);
    const cached = shops.get(shopCode);
    if (cached) {
      res.json(cached);
      return;
    }
    const fromSql = await getPublicShopByCodeFromSql(shopCode);
    if (fromSql) {
      shops.set(shopCode, fromSql);
      res.json(fromSql);
      return;
    }
    res.status(404).json({ error: 'Secrétariat introuvable.' });
  });

  app.get('/api/print-jobs', (req, res) => {
    const shopCode = sanitizeShopCode(String(req.query.shopCode || DEMO_CODE));
    const list = Array.from(jobs.values())
      .filter((j) => j.shopCode === shopCode)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(publicJob);
    res.json({ jobs: list });
  });

  app.post('/api/print-jobs', upload.array('files', 10), async (req, res) => {
    const uploadedFiles = (req.files as Express.Multer.File[]) || [];
    const cleanupUploadedFiles = () => {
      for (const f of uploadedFiles) {
        try {
          if (f.path && fs.existsSync(f.path)) fs.unlinkSync(f.path);
        } catch {
          // Ignorer si déjà supprimé
        }
      }
    };

    try {
      if (uploadedFiles.length === 0) {
        res.status(400).json({ error: 'Ajoutez au moins une photo ou un document PDF.' });
        return;
      }

      const shopCode = sanitizeShopCode(req.body.shopCode || DEMO_CODE);
      let shop = shops.get(shopCode);
      if (!shop) {
        const fromSql = await getPublicShopByCodeFromSql(shopCode);
        if (fromSql) {
          shops.set(shopCode, fromSql);
          shop = fromSql;
        }
      }
      if (!shop) {
        cleanupUploadedFiles();
        res.status(404).json({
          error: 'Secrétariat introuvable. Rechargez la page ou rescannez le QR code.',
        });
        return;
      }

      const copies = Math.max(1, Math.min(500, Number(req.body.copies || 1)));
      const colorMode: 'bw' | 'color' = req.body.colorMode === 'color' ? 'color' : 'bw';
      const paperFormat: 'A4' | 'A3' | 'ID' =
        req.body.paperFormat === 'A3'
          ? 'A3'
          : req.body.paperFormat === 'ID'
            ? 'ID'
            : 'A4';
      const sides: 'single' | 'duplex' = req.body.sides === 'duplex' ? 'duplex' : 'single';
      const finishing: 'none' | 'lamination' | 'binding' =
        req.body.finishing === 'lamination'
          ? 'lamination'
          : req.body.finishing === 'binding'
            ? 'binding'
            : 'none';
      const customerName =
        String(req.body.customerName || '').trim().slice(0, 60) || 'Client au comptoir';
      const source: 'qr' | 'counter' = req.body.source === 'counter' ? 'counter' : 'qr';

      const storedFiles: StoredFile[] = uploadedFiles.map((f) => {
        const id = crypto.randomUUID();
        const safeExt = resolveSafeExt(f.originalname, f.mimetype) || '';
        const cleanMime = normalizeMime(f.mimetype);
        const normalizedMime =
          EXT_TO_MIME[safeExt] ||
          (cleanMime && !GENERIC_BINARY_MIMES.has(cleanMime)
            ? cleanMime
            : 'application/octet-stream');
        const stored: StoredFile = {
          id,
          originalName: path.basename(f.originalname || `document${safeExt}`).slice(0, 120),
          mimeType: normalizedMime,
          sizeBytes: f.size,
          diskPath: f.path,
          url: `/api/files/${id}`,
          deleted: false,
        };
        fileIndex.set(id, stored);
        return stored;
      });

      jobSeq += 1;
      const now = new Date();
      const job: StoredJob = {
        id: `job_${crypto.randomUUID()}`,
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
            finishing,
          },
          shop
        ),
        status: 'queued',
        paymentMethod: 'unpaid',
        source,
        files: storedFiles,
        filesDeleted: false,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + JOB_TTL_MS).toISOString(),
      };

      jobs.set(job.id, job);
      broadcastToRoom(shopCode, { type: 'job:created', job: publicJob(job) });
      res.status(201).json({ job: publicJob(job) });
    } catch (error) {
      cleanupUploadedFiles();
      console.error('POST /api/print-jobs failed:', error);
      res.status(500).json({
        error: 'Erreur serveur pendant l’enregistrement du fichier. Réessayez.',
      });
    }
  });

  app.get('/api/files/:fileId', (req, res) => {
    const file = fileIndex.get(req.params.fileId);
    if (!file || file.deleted || !fs.existsSync(file.diskPath)) {
      res.status(404).json({ error: 'Ce fichier a été supprimé pour confidentialité.' });
      return;
    }
    const asciiName =
      file.originalName
        .replace(/[^\x20-\x7E]/g, '_')
        .replace(/["\\;]/g, '_')
        .trim()
        .slice(0, 100) || 'document';
    const encodedName = encodeURIComponent(file.originalName);
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';

    res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`
    );
    fs.createReadStream(file.diskPath).pipe(res);
  });

  app.patch('/api/print-jobs/:jobId', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Tâche introuvable.' });
      return;
    }

    const { status, paymentMethod, autoDelete } = req.body as {
      status?: StoredJob['status'];
      paymentMethod?: StoredJob['paymentMethod'];
      autoDelete?: boolean;
    };

    if (status && ['queued', 'printing', 'printed', 'cancelled'].includes(status)) {
      job.status = status;
    }
    if (
      paymentMethod &&
      ['cash', 'orange_money', 'moov_money', 'wave', 'unpaid'].includes(paymentMethod)
    ) {
      job.paymentMethod = paymentMethod;
    }
    if (autoDelete && (job.status === 'printed' || job.status === 'cancelled')) {
      shredJobFiles(job);
    }

    job.updatedAt = new Date().toISOString();
    broadcastToRoom(job.shopCode, { type: 'job:updated', job: publicJob(job) });
    res.json({ job: publicJob(job) });
  });

  app.delete('/api/print-jobs/:jobId/files', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Tâche introuvable.' });
      return;
    }
    shredJobFiles(job);
    broadcastToRoom(job.shopCode, { type: 'job:updated', job: publicJob(job) });
    res.json({ job: publicJob(job) });
  });

  app.delete('/api/print-jobs/:jobId', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Tâche introuvable.' });
      return;
    }
    shredJobFiles(job);
    jobs.delete(job.id);
    broadcastToRoom(job.shopCode, { type: 'job:deleted', jobId: job.id });
    res.json({ ok: true });
  });

  // ---------- Gestion démo / aperçu : abonnements & codes d'accès ----------
  type SubPlan = 'essential' | 'pro' | 'network';
  type SubStatus = 'active' | 'trial' | 'expired' | 'suspended';
  type SubPay = 'cash' | 'orange_money' | 'moov_money' | 'wave' | 'free';
  type CodeStatus = 'available' | 'used' | 'revoked';

  interface DemoSub {
    id: string;
    ownerId: string;
    shopId: string;
    shopCode: string;
    shopName: string;
    city: string;
    district: string;
    plan: SubPlan;
    status: SubStatus;
    monthlyPriceFcfa: number;
    paymentMethod: SubPay;
    lastCodeUsed: string;
    expiresAtIso: string;
    createdAtIso: string;
  }

  interface DemoCode {
    id: string;
    code: string;
    plan: SubPlan;
    durationDays: number;
    priceFcfa: number;
    status: CodeStatus;
    paymentMethod: SubPay;
    note: string;
    createdBy: string;
    redeemedByShopId: string;
    redeemedByShopName: string;
    createdAtIso: string;
  }

  const daysFromNow = (days: number) =>
    new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

  const demoSubs = new Map<string, DemoSub>([
    [
      'sub_demo_wend',
      {
        id: 'sub_demo_wend',
        ownerId: 'demo-owner',
        shopId: 'demo-shop',
        shopCode: 'BF-OUAGA-2041',
        shopName: 'Secrétariat Wend-Panga',
        city: 'Ouagadougou',
        district: 'Zone du Bois',
        plan: 'pro',
        status: 'active',
        monthlyPriceFcfa: 5000,
        paymentMethod: 'orange_money',
        lastCodeUsed: 'FP-PRO-8K4M-2P9R',
        expiresAtIso: daysFromNow(22),
        createdAtIso: daysFromNow(-68),
      },
    ],
    [
      'sub_demo_sya',
      {
        id: 'sub_demo_sya',
        ownerId: 'demo-owner-2',
        shopId: 'shop-bobo-1182',
        shopCode: 'BF-BOBO-1182',
        shopName: 'Bureautique Sya Express',
        city: 'Bobo-Dioulasso',
        district: 'Koko',
        plan: 'network',
        status: 'active',
        monthlyPriceFcfa: 15000,
        paymentMethod: 'wave',
        lastCodeUsed: 'FP-NET-7H3Q-5W2D',
        expiresAtIso: daysFromNow(5),
        createdAtIso: daysFromNow(-120),
      },
    ],
    [
      'sub_demo_boulkiemde',
      {
        id: 'sub_demo_boulkiemde',
        ownerId: 'demo-owner-3',
        shopId: 'shop-koudou-3044',
        shopCode: 'BF-KOUDO-3044',
        shopName: 'Cyber Imprimerie du Boulkiemdé',
        city: 'Koudougou',
        district: 'Secteur 4',
        plan: 'pro',
        status: 'active',
        monthlyPriceFcfa: 5000,
        paymentMethod: 'moov_money',
        lastCodeUsed: 'FP-PRO-4D9V-6T1X',
        expiresAtIso: daysFromNow(3),
        createdAtIso: daysFromNow(-45),
      },
    ],
    [
      'sub_demo_cascades',
      {
        id: 'sub_demo_cascades',
        ownerId: 'demo-owner-4',
        shopId: 'shop-banfo-7721',
        shopCode: 'BF-BANFO-7721',
        shopName: 'Secrétariat Les Cascades',
        city: 'Banfora',
        district: 'Tionouna',
        plan: 'essential',
        status: 'trial',
        monthlyPriceFcfa: 0,
        paymentMethod: 'free',
        lastCodeUsed: '',
        expiresAtIso: daysFromNow(9),
        createdAtIso: daysFromNow(-5),
      },
    ],
    [
      'sub_demo_yatenga',
      {
        id: 'sub_demo_yatenga',
        ownerId: 'demo-owner-5',
        shopId: 'shop-ouahi-5519',
        shopCode: 'BF-OUAHI-5519',
        shopName: 'Centre Bureautique Yatenga',
        city: 'Ouahigouya',
        district: 'Secteur 1',
        plan: 'pro',
        status: 'expired',
        monthlyPriceFcfa: 5000,
        paymentMethod: 'cash',
        lastCodeUsed: 'FP-PRO-2N6C-9B4K',
        expiresAtIso: daysFromNow(-4),
        createdAtIso: daysFromNow(-94),
      },
    ],
  ]);

  const demoCodes = new Map<string, DemoCode>([
    [
      'FP-PRO-5M9Q-8R3K',
      {
        id: 'FP-PRO-5M9Q-8R3K',
        code: 'FP-PRO-5M9Q-8R3K',
        plan: 'pro',
        durationDays: 30,
        priceFcfa: 5000,
        status: 'available',
        paymentMethod: 'orange_money',
        note: 'Lot revendeur Gounghin',
        createdBy: 'demo-admin',
        redeemedByShopId: '',
        redeemedByShopName: '',
        createdAtIso: daysFromNow(-2),
      },
    ],
    [
      'FP-PRO-7T2W-4H6N',
      {
        id: 'FP-PRO-7T2W-4H6N',
        code: 'FP-PRO-7T2W-4H6N',
        plan: 'pro',
        durationDays: 90,
        priceFcfa: 15000,
        status: 'available',
        paymentMethod: 'moov_money',
        note: 'Client Ouahigouya renouvellement',
        createdBy: 'demo-admin',
        redeemedByShopId: '',
        redeemedByShopName: '',
        createdAtIso: daysFromNow(-1),
      },
    ],
    [
      'FP-NET-3V8J-6L2P',
      {
        id: 'FP-NET-3V8J-6L2P',
        code: 'FP-NET-3V8J-6L2P',
        plan: 'network',
        durationDays: 30,
        priceFcfa: 15000,
        status: 'available',
        paymentMethod: 'wave',
        note: 'Multi-agences Bobo-Dioulasso',
        createdBy: 'demo-admin',
        redeemedByShopId: '',
        redeemedByShopName: '',
        createdAtIso: daysFromNow(-3),
      },
    ],
    [
      'FP-PRO-8K4M-2P9R',
      {
        id: 'FP-PRO-8K4M-2P9R',
        code: 'FP-PRO-8K4M-2P9R',
        plan: 'pro',
        durationDays: 30,
        priceFcfa: 5000,
        status: 'used',
        paymentMethod: 'orange_money',
        note: 'Activation initiale',
        createdBy: 'demo-admin',
        redeemedByShopId: 'demo-shop',
        redeemedByShopName: 'Secrétariat Wend-Panga',
        createdAtIso: daysFromNow(-10),
      },
    ],
    [
      'FP-PRO-9Z4B-3C7F',
      {
        id: 'FP-PRO-9Z4B-3C7F',
        code: 'FP-PRO-9Z4B-3C7F',
        plan: 'pro',
        durationDays: 30,
        priceFcfa: 5000,
        status: 'revoked',
        paymentMethod: 'cash',
        note: 'Annulé — erreur de saisie',
        createdBy: 'demo-admin',
        redeemedByShopId: '',
        redeemedByShopName: '',
        createdAtIso: daysFromNow(-14),
      },
    ],
  ]);

  app.get('/api/admin/subscriptions', (_req, res) => {
    const list = Array.from(demoSubs.values()).sort(
      (a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
    );
    res.json({ subscriptions: list });
  });

  app.post('/api/admin/subscriptions', (req, res) => {
    const body = req.body as Partial<DemoSub> & { durationDays?: number };
    const shopName = String(body.shopName || '').trim().slice(0, 80);
    const city = String(body.city || 'Ouagadougou').trim().slice(0, 60);
    const district = String(body.district || 'Centre-ville').trim().slice(0, 80);
    const plan: SubPlan =
      body.plan === 'network' ? 'network' : body.plan === 'pro' ? 'pro' : 'essential';
    const paymentMethod: SubPay = ['cash', 'orange_money', 'moov_money', 'wave', 'free'].includes(
      String(body.paymentMethod)
    )
      ? (body.paymentMethod as SubPay)
      : 'orange_money';
    const durationDays = Math.max(1, Math.min(730, Number(body.durationDays || 30)));
    if (shopName.length < 2) {
      res.status(400).json({ error: 'Le nom du secrétariat est requis.' });
      return;
    }

    const monthlyPriceFcfa = plan === 'network' ? 15000 : plan === 'pro' ? 5000 : 0;
    const prefix = city
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z]/g, '')
      .slice(0, 5)
      .toUpperCase() || 'OUAGA';
    const shopCode = `BF-${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
    const id = `sub_${crypto.randomUUID().slice(0, 12)}`;
    const sub: DemoSub = {
      id,
      ownerId: 'demo-owner',
      shopId: `shop_${id}`,
      shopCode,
      shopName,
      city,
      district,
      plan,
      status: paymentMethod === 'free' && plan === 'essential' ? 'trial' : 'active',
      monthlyPriceFcfa,
      paymentMethod,
      lastCodeUsed: String(body.lastCodeUsed || '').slice(0, 32),
      expiresAtIso: daysFromNow(durationDays),
      createdAtIso: new Date().toISOString(),
    };
    demoSubs.set(id, sub);
    res.status(201).json({ subscription: sub });
  });

  app.patch('/api/admin/subscriptions/:subId', (req, res) => {
    const sub = demoSubs.get(req.params.subId);
    if (!sub) {
      res.status(404).json({ error: 'Abonnement introuvable.' });
      return;
    }
    const body = req.body as Partial<DemoSub>;
    if (body.plan && ['essential', 'pro', 'network'].includes(body.plan)) {
      sub.plan = body.plan;
      sub.monthlyPriceFcfa = body.plan === 'network' ? 15000 : body.plan === 'pro' ? 5000 : 0;
    }
    if (body.status && ['active', 'trial', 'expired', 'suspended'].includes(body.status)) {
      sub.status = body.status;
    }
    if (body.paymentMethod && ['cash', 'orange_money', 'moov_money', 'wave', 'free'].includes(body.paymentMethod)) {
      sub.paymentMethod = body.paymentMethod;
    }
    if (body.expiresAtIso) {
      sub.expiresAtIso = body.expiresAtIso;
    }
    res.json({ subscription: sub });
  });

  app.get('/api/admin/access-codes', (_req, res) => {
    const list = Array.from(demoCodes.values()).sort(
      (a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
    );
    res.json({ codes: list });
  });

  app.post('/api/admin/access-codes', (req, res) => {
    const body = req.body as { items?: Partial<DemoCode>[] };
    const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'Aucun code à enregistrer.' });
      return;
    }
    const created: DemoCode[] = [];
    for (const item of items) {
      const code = String(item.code || '').trim().toUpperCase();
      if (!/^FP-[A-Z]{3}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) continue;
      const plan: SubPlan =
        item.plan === 'network' ? 'network' : item.plan === 'pro' ? 'pro' : 'essential';
      const entry: DemoCode = {
        id: code,
        code,
        plan,
        durationDays: Math.max(1, Math.min(730, Number(item.durationDays || 30))),
        priceFcfa: Math.max(0, Math.min(1000000, Number(item.priceFcfa || 0))),
        status: 'available',
        paymentMethod: ['cash', 'orange_money', 'moov_money', 'wave', 'free'].includes(
          String(item.paymentMethod)
        )
          ? (item.paymentMethod as SubPay)
          : 'orange_money',
        note: String(item.note || '').trim().slice(0, 120),
        createdBy: 'demo-admin',
        redeemedByShopId: '',
        redeemedByShopName: '',
        createdAtIso: new Date().toISOString(),
      };
      demoCodes.set(code, entry);
      created.push(entry);
    }
    res.status(201).json({ codes: created });
  });

  app.patch('/api/admin/access-codes/:codeId', (req, res) => {
    const entry = demoCodes.get(req.params.codeId.toUpperCase());
    if (!entry) {
      res.status(404).json({ error: 'Code introuvable.' });
      return;
    }
    const { status } = req.body as { status?: CodeStatus };
    if (status && ['available', 'revoked'].includes(status)) {
      entry.status = status;
    }
    res.json({ code: entry });
  });

  app.post('/api/access-codes/redeem', (req, res) => {
    const { code: rawCode, shopId, shopName } = req.body as {
      code?: string;
      shopId?: string;
      shopName?: string;
    };
    const code = String(rawCode || '').trim().toUpperCase();
    const entry = demoCodes.get(code);
    if (!entry) {
      res.status(404).json({ error: 'Code d’accès introuvable. Vérifiez la saisie.' });
      return;
    }
    if (entry.status === 'used') {
      res.status(409).json({ error: 'Ce code a déjà été utilisé.' });
      return;
    }
    if (entry.status === 'revoked') {
      res.status(403).json({ error: 'Ce code a été révoqué.' });
      return;
    }
    entry.status = 'used';
    entry.redeemedByShopId = String(shopId || 'demo-shop').slice(0, 128);
    entry.redeemedByShopName = String(shopName || 'Secrétariat Wend-Panga').slice(0, 80);

    const existingSub = Array.from(demoSubs.values()).find((s) => s.shopId === entry.redeemedByShopId);
    if (existingSub) {
      const base = Math.max(Date.now(), new Date(existingSub.expiresAtIso).getTime());
      existingSub.plan = entry.plan;
      existingSub.status = 'active';
      existingSub.monthlyPriceFcfa = entry.plan === 'network' ? 15000 : entry.plan === 'pro' ? 5000 : 0;
      existingSub.paymentMethod = entry.paymentMethod;
      existingSub.lastCodeUsed = entry.code;
      existingSub.expiresAtIso = new Date(base + entry.durationDays * 24 * 60 * 60 * 1000).toISOString();
    }

    res.json({
      code: entry,
      subscription: existingSub || null,
    });
  });

  // ---------- Connexion par code d'accès délivré par l'administration ----------
  const codeAuthAttempts = new Map<string, { count: number; resetAt: number }>();
  const CODE_AUTH_WINDOW_MS = 10 * 60 * 1000;
  const CODE_AUTH_MAX_ATTEMPTS = 12;

  app.post('/api/auth/access-code', async (req, res) => {
    const ip =
      String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
        .split(',')[0]
        .trim();
    const now = Date.now();
    const bucket = codeAuthAttempts.get(ip);
    if (bucket && bucket.resetAt > now && bucket.count >= CODE_AUTH_MAX_ATTEMPTS) {
      res.status(429).json({
        error: 'Trop de tentatives. Patientez quelques minutes avant de réessayer.',
      });
      return;
    }
    if (!bucket || bucket.resetAt <= now) {
      codeAuthAttempts.set(ip, { count: 1, resetAt: now + CODE_AUTH_WINDOW_MS });
    } else {
      bucket.count += 1;
    }

    try {
      const body = req.body as {
        code?: string;
        shopName?: string;
        city?: string;
        district?: string;
      };
      const result = await signInWithAccessCodeInSql(String(body?.code || ''), {
        shopName: typeof body?.shopName === 'string' ? body.shopName : undefined,
        city: typeof body?.city === 'string' ? body.city : undefined,
        district: typeof body?.district === 'string' ? body.district : undefined,
      });

      const token = createCodeSessionToken({
        uid: result.uid,
        shopId: result.shop.id,
        subId: result.subscription.id,
        code: result.code,
        name: result.shop.name,
      });

      shops.set(result.shop.shopCode, {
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
        bindingPrice: result.shop.bindingPrice,
      });

      codeAuthAttempts.delete(ip);
      res.json({
        token,
        code: result.code,
        isNew: result.isNew,
        shop: result.shop,
        subscription: result.subscription,
      });
    } catch (error) {
      if (error instanceof AccessCodeAuthError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error('POST /api/auth/access-code failed:', error);
      res.status(500).json({
        error: 'Connexion par code impossible pour le moment. Réessayez.',
      });
    }
  });

  // ---------- API sécurisée Cloud SQL (PostgreSQL + Drizzle ORM) ----------
  app.post('/api/sql/shops/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = String(req.user!.name || req.body?.displayName || '').trim();
      const seed = req.body?.initialShop as Record<string, unknown> | undefined;
      const shop = await syncOrLoadOwnerShop(
        uid,
        email,
        displayName,
        seed
          ? {
              shopId: typeof seed.id === 'string' ? seed.id : undefined,
              shopCode: typeof seed.shopCode === 'string' ? seed.shopCode : undefined,
              name: typeof seed.name === 'string' ? seed.name : undefined,
              city: typeof seed.city === 'string' ? seed.city : undefined,
              district: typeof seed.district === 'string' ? seed.district : undefined,
              pin: typeof seed.pin === 'string' ? seed.pin : undefined,
              phoneDisplay:
                typeof seed.phoneDisplay === 'string' ? seed.phoneDisplay : undefined,
              autoDeleteAfterPrint:
                typeof seed.autoDeleteAfterPrint === 'boolean'
                  ? seed.autoDeleteAfterPrint
                  : undefined,
              bwA4Price: Number(seed.bwA4Price),
              colorA4Price: Number(seed.colorA4Price),
              bwA3Price: Number(seed.bwA3Price),
              colorA3Price: Number(seed.colorA3Price),
              idPhotoPrice: Number(seed.idPhotoPrice),
              laminationPrice: Number(seed.laminationPrice),
              bindingPrice: Number(seed.bindingPrice),
            }
          : undefined
      );
      shops.set(shop.shopCode, {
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
      });
      res.json({ shop });
    } catch (error) {
      console.error('SQL /shops/me failed:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Erreur serveur.',
      });
    }
  });

  app.patch('/api/sql/shops/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const updated = await updateOwnerShopInSql(req.user!.uid, req.body || {});
      if (!updated) {
        res.status(404).json({ error: 'Secrétariat introuvable.' });
        return;
      }
      shops.set(updated.shopCode, {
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
      res.json({ shop: updated });
    } catch (error) {
      console.error('SQL PATCH /shops/me failed:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Erreur serveur.',
      });
    }
  });

  app.get('/api/sql/records', requireAuth, async (req: AuthRequest, res) => {
    try {
      const limit = Number(req.query.limit || 100);
      const offset = Number(req.query.offset || 0);
      const data = await listOwnerPrintRecords(req.user!.uid, limit, offset);
      res.json(data);
    } catch (error) {
      console.error('SQL GET /records failed:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Erreur serveur.',
      });
    }
  });

  app.post('/api/sql/records', requireAuth, async (req: AuthRequest, res) => {
    try {
      const record = await createPrintRecordInSql(req.user!.uid, req.body || {});
      if (!record) {
        res.status(404).json({ error: 'Secrétariat introuvable.' });
        return;
      }
      res.status(201).json({ record });
    } catch (error) {
      console.error('SQL POST /records failed:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Erreur serveur.',
      });
    }
  });

  app.patch(
    '/api/sql/records/:recordId/payment',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const paymentMethod = String(req.body?.paymentMethod || '') as PaymentKey;
        const ok = await updatePrintRecordPaymentInSql(
          req.user!.uid,
          req.params.recordId,
          paymentMethod
        );
        if (!ok) {
          res.status(404).json({ error: 'Enregistrement introuvable.' });
          return;
        }
        res.json({ ok: true });
      } catch (error) {
        console.error('SQL PATCH /records/:id/payment failed:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Erreur serveur.',
        });
      }
    }
  );

  app.get('/api/sql/subscriptions/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const subscription = await getOrCreateOwnerSubscriptionInSql(
        req.user!.uid,
        req.user!.email ?? '',
        String(req.user!.name || '')
      );
      res.json({ subscription });
    } catch (error) {
      console.error('SQL GET /subscriptions/me failed:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Erreur serveur.',
      });
    }
  });

  app.post('/api/sql/access-codes/redeem', requireAuth, async (req: AuthRequest, res) => {
    try {
      const subscription = await redeemAccessCodeInSql(
        req.user!.uid,
        req.user!.email ?? '',
        String(req.user!.name || ''),
        String(req.body?.code || '')
      );
      res.json({ subscription });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Activation impossible.';
      const status = /introuvable/i.test(message)
        ? 404
        : /déjà utilisé|vient d’être/i.test(message)
          ? 409
          : /Format|révoqué/i.test(message)
            ? 400
            : 500;
      res.status(status).json({ error: message });
    }
  });

  app.get(
    '/api/sql/admin/stats',
    requireAuth,
    requireAdmin,
    async (_req: AuthRequest, res) => {
      try {
        const stats = await getAdminStatsSql();
        res.json(stats);
      } catch (error) {
        console.error('SQL GET /admin/stats failed:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Erreur serveur.',
        });
      }
    }
  );

  app.get(
    '/api/sql/admin/subscriptions',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const data = await listSubscriptionsAdminSql({
          limit: Number(req.query.limit || 50),
          offset: Number(req.query.offset || 0),
          search: String(req.query.search || ''),
        });
        res.json(data);
      } catch (error) {
        console.error('SQL GET /admin/subscriptions failed:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Erreur serveur.',
        });
      }
    }
  );

  app.post(
    '/api/sql/admin/subscriptions',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const body = req.body as {
          shopName?: string;
          city?: string;
          district?: string;
          plan?: PlanKey;
          durationDays?: number;
          paymentMethod?: SubPayKey;
          lastCodeUsed?: string;
        };
        const subscription = await createSubscriptionAdminSql(req.user!.uid, {
          shopName: String(body.shopName || ''),
          city: String(body.city || ''),
          district: String(body.district || ''),
          plan: (body.plan || 'pro') as PlanKey,
          durationDays: Number(body.durationDays || 30),
          paymentMethod: (body.paymentMethod || 'orange_money') as SubPayKey,
          lastCodeUsed: body.lastCodeUsed,
        });
        res.status(201).json({ subscription });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Création impossible.';
        res.status(/Renseignez/i.test(message) ? 400 : 500).json({ error: message });
      }
    }
  );

  app.patch(
    '/api/sql/admin/subscriptions/:subId',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const body = req.body as {
          plan?: PlanKey;
          status?: SubStatusKey;
          monthlyPriceFcfa?: number;
          paymentMethod?: SubPayKey;
          expiresAtIso?: string;
        };
        const subscription = await updateSubscriptionAdminSql(req.params.subId, body);
        if (!subscription) {
          res.status(404).json({ error: 'Abonnement introuvable.' });
          return;
        }
        res.json({ subscription });
      } catch (error) {
        console.error('SQL PATCH /admin/subscriptions failed:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Erreur serveur.',
        });
      }
    }
  );

  app.get(
    '/api/sql/admin/access-codes',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const data = await listAccessCodesAdminSql({
          limit: Number(req.query.limit || 100),
          offset: Number(req.query.offset || 0),
          status: String(req.query.status || ''),
        });
        res.json(data);
      } catch (error) {
        console.error('SQL GET /admin/access-codes failed:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Erreur serveur.',
        });
      }
    }
  );

  app.post(
    '/api/sql/admin/access-codes',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
        if (items.length === 0) {
          res.status(400).json({ error: 'Aucun code à enregistrer.' });
          return;
        }
        const codes = await createAccessCodesBatchAdminSql(req.user!.uid, items);
        res.status(201).json({ codes });
      } catch (error) {
        console.error('SQL POST /admin/access-codes failed:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Erreur serveur.',
        });
      }
    }
  );

  app.patch(
    '/api/sql/admin/access-codes/:code',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const nextStatus = req.body?.status === 'available' ? 'available' : 'revoked';
        const code = await setAccessCodeStatusAdminSql(req.params.code, nextStatus);
        if (!code) {
          res.status(404).json({ error: 'Code modifiable introuvable.' });
          return;
        }
        res.json({ code });
      } catch (error) {
        console.error('SQL PATCH /admin/access-codes/:code failed:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Erreur serveur.',
        });
      }
    }
  );

  app.patch(
    '/api/sql/admin/access-codes/:code/revoke',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const ok = await revokeAccessCodeAdminSql(req.params.code);
        if (!ok) {
          res.status(404).json({ error: 'Code disponible introuvable.' });
          return;
        }
        res.json({ ok: true });
      } catch (error) {
        console.error('SQL PATCH /admin/access-codes/revoke failed:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Erreur serveur.',
        });
      }
    }
  );

  // ---------- API POS Caisse (photocopies, articles & autres services) ----------
  app.get('/api/sql/pos-sales', requireAuth, async (req: AuthRequest, res) => {
    try {
      const limit = Number(req.query.limit || 200);
      const offset = Number(req.query.offset || 0);
      const data = await listOwnerPosSales(req.user!.uid, limit, offset);
      res.json(data);
    } catch (error) {
      console.error('SQL GET /pos-sales failed:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Erreur serveur.',
      });
    }
  });

  app.post('/api/sql/pos-sales', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        paymentMethod?: PaymentKey;
        items?: {
          category?: PosCategoryKey;
          label: string;
          quantity: number;
          unitPriceFcfa: number;
        }[];
      };
      const items = Array.isArray(body.items) ? body.items : [];
      const sales = await createPosSalesBatchInSql(
        req.user!.uid,
        (body.paymentMethod || 'cash') as PaymentKey,
        items
      );
      if (!sales) {
        res.status(404).json({ error: 'Secrétariat introuvable.' });
        return;
      }
      res.status(201).json({ sales });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Vente impossible.';
      res.status(/Ajoutez au moins/i.test(message) ? 400 : 500).json({ error: message });
    }
  });

  app.delete(
    '/api/sql/pos-sales/:saleId',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const ok = await deletePosSaleInSql(req.user!.uid, req.params.saleId);
        if (!ok) {
          res.status(404).json({ error: 'Vente introuvable.' });
          return;
        }
        res.json({ ok: true });
      } catch (error) {
        console.error('SQL DELETE /pos-sales failed:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Erreur serveur.',
        });
      }
    }
  );

  // Fallback JSON pour toute route /api/* inconnue (évite les réponses HTML)
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Service API introuvable.' });
  });

  // Gestion propre des erreurs multer et JSON
  app.use(
    (
      err: Error & { code?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (res.headersSent) return;
      if (err) {
        console.error('Upload/API error:', err.code || '', err.message);
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            error: 'Un fichier dépasse la taille maximale autorisée (20 Mo).',
          });
          return;
        }
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          res.status(400).json({
            error: 'Vous pouvez envoyer jusqu’à 10 fichiers maximum par demande.',
          });
          return;
        }
        res.status(400).json({ error: err.message || 'Erreur lors du transfert.' });
      }
    }
  );

  // Vite middleware en dev, fichiers statiques en production
  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Empêche /@vite/client d'ouvrir une WebSocket HMR inexistante tout en conservant updateStyle/CSS
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR disabled in AI Studio preview */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          );
        res.setHeader('Cache-Control', 'no-store');
        res.type('application/javascript').send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const url = new URL(req.url || '/ws', `http://localhost:${PORT}`);
    const shopCode = sanitizeShopCode(url.searchParams.get('shopCode') || DEMO_CODE);

    let room = wsRooms.get(shopCode);
    if (!room) {
      room = new Set();
      wsRooms.set(shopCode, room);
    }
    room.add(socket);

    const existingJobs = Array.from(jobs.values())
      .filter((j) => j.shopCode === shopCode)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(publicJob);

    socket.send(JSON.stringify({ type: 'jobs:init', jobs: existingJobs }));

    socket.on('close', () => {
      room?.delete(socket);
      if (room && room.size === 0) {
        wsRooms.delete(shopCode);
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`FasoPrint server listening on http://localhost:${PORT}`);
  });
}

void startServer();
