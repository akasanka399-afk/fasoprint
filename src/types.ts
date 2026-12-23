export type ColorMode = 'bw' | 'color';
export type PaperFormat = 'A4' | 'A3' | 'ID';
export type PrintSides = 'single' | 'duplex';
export type FinishingOption = 'none' | 'lamination' | 'binding';
export type PaymentMethod = 'cash' | 'orange_money' | 'moov_money' | 'wave' | 'unpaid';
export type JobStatus = 'queued' | 'printing' | 'printed' | 'cancelled';
export type RecordStatus = 'printed' | 'cancelled';
export type JobSource = 'qr' | 'counter';

export interface Tariffs {
  bwA4Price: number;
  colorA4Price: number;
  bwA3Price: number;
  colorA3Price: number;
  idPhotoPrice: number;
  laminationPrice: number;
  bindingPrice: number;
}

export interface Shop extends Tariffs {
  id: string;
  ownerId: string;
  shopCode: string;
  name: string;
  city: string;
  district: string;
  pin: string;
  phoneDisplay: string;
  autoDeleteAfterPrint: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicShop extends Tariffs {
  ownerId: string;
  shopId: string;
  shopCode: string;
  name: string;
  city: string;
  district: string;
  pin: string;
  updatedAt?: unknown;
}

export interface PrintRecord {
  id: string;
  ownerId: string;
  shopId: string;
  jobCode: string;
  customerName: string;
  fileCount: number;
  fileNamesSummary: string;
  copies: number;
  colorMode: ColorMode;
  paperFormat: PaperFormat;
  sides: PrintSides;
  finishing: FinishingOption;
  amountFcfa: number;
  status: RecordStatus;
  paymentMethod: PaymentMethod;
  source: JobSource;
  createdAtIso?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LivePrintFile {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  deleted?: boolean;
}

export interface LivePrintJob {
  id: string;
  jobCode: string;
  shopCode: string;
  pin: string;
  customerName: string;
  copies: number;
  colorMode: ColorMode;
  paperFormat: PaperFormat;
  sides: PrintSides;
  finishing: FinishingOption;
  estimatedPages: number;
  amountFcfa: number;
  status: JobStatus;
  paymentMethod: PaymentMethod;
  source: JobSource;
  files: LivePrintFile[];
  filesDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export const BURKINA_CITIES = [
  'Ouagadougou',
  'Bobo-Dioulasso',
  'Koudougou',
  'Ouahigouya',
  'Banfora',
  'Kaya',
  'Tenkodogo',
  'Fada N’Gourma',
  'Dédougou',
  'Ziniaré',
  'Manga',
  'Gaoua',
  'Koupéla',
  'Dori',
] as const;

export const DEFAULT_TARIFFS: Tariffs = {
  bwA4Price: 50,
  colorA4Price: 200,
  bwA3Price: 100,
  colorA3Price: 500,
  idPhotoPrice: 1000,
  laminationPrice: 300,
  bindingPrice: 750,
};

export const DEMO_SHOP: PublicShop = {
  ownerId: 'demo-owner',
  shopId: 'demo-shop',
  shopCode: 'BF-OUAGA-2041',
  name: 'Secrétariat Wend-Panga',
  city: 'Ouagadougou',
  district: 'Zone du Bois',
  pin: '742304',
  ...DEFAULT_TARIFFS,
};

export const FIELD_LIMITS = {
  shopCodeRegex: /^[A-Z0-9-]+$/,
  pinRegex: /^[0-9]{6}$/,
  idRegex: /^[a-zA-Z0-9_-]+$/,
  nameMin: 2,
  nameMax: 80,
  cityMax: 60,
  districtMax: 80,
  phoneMax: 24,
  customerNameMax: 60,
  maxPrice: 1000000,
  maxCopies: 500,
  maxFiles: 10,
} as const;

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Espèces',
  orange_money: 'Orange Money',
  moov_money: 'Moov Money',
  wave: 'Wave',
  unpaid: 'Non payé',
};

export const STATUS_LABELS: Record<JobStatus, string> = {
  queued: 'En attente',
  printing: 'En impression',
  printed: 'Imprimé',
  cancelled: 'Annulé',
};

export type PosCategory =
  | 'photocopie'
  | 'article'
  | 'plastification'
  | 'reliure'
  | 'saisie'
  | 'autre';

export interface PosSale {
  id: string;
  ownerId: string;
  shopId: string;
  ticketCode: string;
  category: PosCategory;
  label: string;
  quantity: number;
  unitPriceFcfa: number;
  totalFcfa: number;
  paymentMethod: PaymentMethod;
  createdAtIso: string;
}

export const POS_CATEGORY_LABELS: Record<PosCategory, string> = {
  photocopie: 'Photocopie',
  article: 'Vente d’article',
  plastification: 'Plastification',
  reliure: 'Reliure',
  saisie: 'Saisie / Scan',
  autre: 'Autre service',
};
