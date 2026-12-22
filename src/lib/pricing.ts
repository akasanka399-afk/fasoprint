import type { ColorMode, FinishingOption, PaperFormat, PrintSides, Tariffs } from '../types';

export interface PriceInput {
  fileCount: number;
  copies: number;
  colorMode: ColorMode;
  paperFormat: PaperFormat;
  sides: PrintSides;
  finishing: FinishingOption;
}

export function calculateJobPriceFcfa(input: PriceInput, tariffs: Tariffs): number {
  const safeFiles = Math.max(1, Math.min(50, Math.round(input.fileCount || 1)));
  const safeCopies = Math.max(1, Math.min(500, Math.round(input.copies || 1)));

  let unitPrice = tariffs.bwA4Price;
  if (input.paperFormat === 'ID') {
    unitPrice = tariffs.idPhotoPrice;
  } else if (input.paperFormat === 'A3') {
    unitPrice = input.colorMode === 'color' ? tariffs.colorA3Price : tariffs.bwA3Price;
  } else {
    unitPrice = input.colorMode === 'color' ? tariffs.colorA4Price : tariffs.bwA4Price;
  }

  // Recto-verso: légère remise sur le papier tout en couvrant l'encre (1,8x le tarif recto pour 2 faces ou 1x par page)
  const sidesFactor = input.sides === 'duplex' && input.paperFormat !== 'ID' ? 0.9 : 1;
  const printTotal = safeFiles * safeCopies * unitPrice * sidesFactor;

  let finishingUnit = 0;
  if (input.finishing === 'lamination') {
    finishingUnit = tariffs.laminationPrice;
  } else if (input.finishing === 'binding') {
    finishingUnit = tariffs.bindingPrice;
  }

  const finishingTotal =
    input.finishing === 'binding'
      ? safeCopies * finishingUnit
      : input.finishing === 'lamination'
        ? safeFiles * safeCopies * finishingUnit
        : 0;

  // Arrondi propre au multiple de 25 FCFA (pièce courante au Burkina Faso)
  const raw = Math.round(printTotal + finishingTotal);
  return Math.max(0, Math.round(raw / 25) * 25);
}

export function formatFcfa(amount: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(amount))} FCFA`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function formatTimeShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '--:--';
  }
}

export function formatDateShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function generatePin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function generateShopCode(city: string): string {
  const prefix = city
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 5)
    .toUpperCase() || 'OUAGA';
  const digits = String(Math.floor(1000 + Math.random() * 9000));
  return `BF-${prefix}-${digits}`;
}
