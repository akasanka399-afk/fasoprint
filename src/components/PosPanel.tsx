import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import {
  PAYMENT_LABELS,
  POS_CATEGORY_LABELS,
  type PaymentMethod,
  type PosCategory,
  type PosSale,
  type Shop,
} from '../types';
import { formatFcfa } from '../lib/pricing';

interface CartItem {
  tempId: string;
  category: PosCategory;
  label: string;
  quantity: number;
  unitPriceFcfa: number;
}

interface PosPanelProps {
  shop: Shop;
  onSubmitSale: (
    paymentMethod: PaymentMethod,
    items: {
      category: PosCategory;
      label: string;
      quantity: number;
      unitPriceFcfa: number;
    }[]
  ) => Promise<PosSale[]>;
}

const PAYMENT_OPTIONS: PaymentMethod[] = [
  'cash',
  'orange_money',
  'moov_money',
  'wave',
];

export function PosPanel({ shop, onSubmitSale }: PosPanelProps) {
  const [category, setCategory] = useState<PosCategory>('photocopie');
  const [label, setLabel] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState(String(shop.bwA4Price || 50));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  const qtyInputRef = useRef<HTMLInputElement | null>(null);
  const labelInputRef = useRef<HTMLInputElement | null>(null);

  const presets = useMemo(
    () => [
      {
        label: 'Photocopie A4 N&B',
        category: 'photocopie' as PosCategory,
        price: shop.bwA4Price,
      },
      {
        label: 'Photocopie couleur',
        category: 'photocopie' as PosCategory,
        price: shop.colorA4Price,
      },
      {
        label: 'Plastification A4',
        category: 'plastification' as PosCategory,
        price: shop.laminationPrice,
      },
      {
        label: 'Reliure spirale',
        category: 'reliure' as PosCategory,
        price: shop.bindingPrice,
      },
      {
        label: 'Photo d’identité',
        category: 'autre' as PosCategory,
        price: shop.idPhotoPrice,
      },
      {
        label: 'Chemise cartonnée',
        category: 'article' as PosCategory,
        price: 100,
      },
      {
        label: 'Stylo bille',
        category: 'article' as PosCategory,
        price: 150,
      },
      {
        label: 'Saisie / Scan',
        category: 'saisie' as PosCategory,
        price: 500,
      },
    ],
    [shop.bwA4Price, shop.colorA4Price, shop.idPhotoPrice, shop.laminationPrice, shop.bindingPrice]
  );

  const parsedQty = Math.max(1, Math.min(10000, Math.round(Number(quantity) || 1)));
  const parsedPrice = Math.max(0, Math.min(10000000, Math.round(Number(unitPrice) || 0)));
  const draftTotal = parsedQty * parsedPrice;

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity * item.unitPriceFcfa, 0),
    [cart]
  );

  const effectiveTotal = cart.length > 0 ? cartTotal : draftTotal;

  const applyPreset = (preset: (typeof presets)[number]) => {
    setLabel(preset.label);
    setCategory(preset.category);
    setUnitPrice(String(preset.price));
    setQuantity('1');
    setFeedback(null);
    qtyInputRef.current?.focus();
    qtyInputRef.current?.select();
  };

  const handleAddToCart = () => {
    const cleanLabel = label.trim();
    if (!cleanLabel) {
      setFeedback({
        type: 'error',
        text: 'Saisissez un libellé avant d’ajouter la ligne.',
      });
      labelInputRef.current?.focus();
      return;
    }
    setCart((prev) => [
      ...prev,
      {
        tempId: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        category,
        label: cleanLabel,
        quantity: parsedQty,
        unitPriceFcfa: parsedPrice,
      },
    ]);
    setLabel('');
    setQuantity('1');
    setFeedback(null);
    labelInputRef.current?.focus();
  };

  const handleValidateSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    let itemsToSave: {
      category: PosCategory;
      label: string;
      quantity: number;
      unitPriceFcfa: number;
    }[] = [];

    if (cart.length > 0) {
      itemsToSave = cart.map(({ category: c, label: l, quantity: q, unitPriceFcfa: p }) => ({
        category: c,
        label: l,
        quantity: q,
        unitPriceFcfa: p,
      }));
      // Inclure aussi la ligne en cours si le gérant a saisi un libellé sans cliquer Ajouter
      if (label.trim()) {
        itemsToSave.push({
          category,
          label: label.trim(),
          quantity: parsedQty,
          unitPriceFcfa: parsedPrice,
        });
      }
    } else {
      const cleanLabel = label.trim();
      if (!cleanLabel) {
        setFeedback({
          type: 'error',
          text: 'Saisissez un libellé (ex. Photocopie A4, Stylo, Reliure) pour valider la vente.',
        });
        labelInputRef.current?.focus();
        return;
      }
      itemsToSave = [
        {
          category,
          label: cleanLabel,
          quantity: parsedQty,
          unitPriceFcfa: parsedPrice,
        },
      ];
    }

    setSubmitting(true);
    try {
      const created = await onSubmitSale(paymentMethod, itemsToSave);
      const totalSaved = created.reduce((sum, s) => sum + s.totalFcfa, 0);
      const ticket = created[0]?.ticketCode || '';
      setCart([]);
      setLabel('');
      setQuantity('1');
      setFeedback({
        type: 'ok',
        text: `Vente ${ticket} validée · ${formatFcfa(totalSaved)} (${PAYMENT_LABELS[paymentMethod]}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Impossible d’enregistrer la vente.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Caisse rapide (POS) — Photocopies, articles & autres services
            </h2>
            <p className="text-xs text-slate-500">
              Encaissez instantanément vos ventes comptoir en complément des impressions QR.
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[11px] text-slate-500">Total à encaisser</p>
          <p className="font-mono text-xl font-bold text-[#1D4ED8] tabular-nums">
            {formatFcfa(effectiveTotal + (cart.length > 0 && label.trim() ? draftTotal : 0))}
          </p>
        </div>
      </div>

      <form onSubmit={handleValidateSale} className="p-6 space-y-5">
        {/* Raccourcis rapides */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-500">Raccourcis comptoir</p>
          <div className="flex flex-wrap gap-2">
            {presets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-[#EFF6FF] hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors cursor-pointer tabular-nums"
              >
                {preset.label} · {formatFcfa(preset.price)}
              </button>
            ))}
          </div>
        </div>

        {/* Saisie libellé, catégorie, quantité, prix */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4 space-y-1">
            <label htmlFor="pos-label" className="text-xs font-medium text-slate-700 block">
              Libellé
            </label>
            <input
              ref={labelInputRef}
              id="pos-label"
              type="text"
              maxLength={120}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ex. Photocopie CNIB, Stylo, Rame..."
              className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2 space-y-1">
            <label htmlFor="pos-category" className="text-xs font-medium text-slate-700 block">
              Catégorie
            </label>
            <select
              id="pos-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as PosCategory)}
              className="w-full h-10 px-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none"
            >
              {(Object.entries(POS_CATEGORY_LABELS) as [PosCategory, string][]).map(
                ([key, text]) => (
                  <option key={key} value={key}>
                    {text}
                  </option>
                )
              )}
            </select>
          </div>

          <div className="md:col-span-2 space-y-1">
            <label htmlFor="pos-qty" className="text-xs font-medium text-slate-700 block">
              Quantité
            </label>
            <div className="flex items-center h-10 border border-slate-200 rounded-lg overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setQuantity(String(Math.max(1, parsedQty - 1)))}
                aria-label="Diminuer la quantité"
                className="w-9 h-full flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                ref={qtyInputRef}
                id="pos-qty"
                type="number"
                min={1}
                max={10000}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full h-full text-center font-mono text-sm font-semibold text-slate-900 focus:outline-none tabular-nums"
              />
              <button
                type="button"
                onClick={() => setQuantity(String(Math.min(10000, parsedQty + 1)))}
                aria-label="Augmenter la quantité"
                className="w-9 h-full flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="md:col-span-2 space-y-1">
            <label htmlFor="pos-price" className="text-xs font-medium text-slate-700 block">
              Prix unitaire (FCFA)
            </label>
            <input
              id="pos-price"
              type="number"
              min={0}
              max={10000000}
              step={25}
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              className="w-full h-10 px-3 font-mono text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-[#1D4ED8] focus:outline-none tabular-nums"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={handleAddToCart}
              className="w-full h-10 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Ajouter ({formatFcfa(draftTotal)})
            </button>
          </div>
        </div>

        {/* Panier multi-lignes */}
        {cart.length > 0 && (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="divide-y divide-slate-100">
              {cart.map((item) => (
                <div
                  key={item.tempId}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm bg-slate-50/60"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">{item.label}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {POS_CATEGORY_LABELS[item.category]} · {item.quantity} × {formatFcfa(item.unitPriceFcfa)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatFcfa(item.quantity * item.unitPriceFcfa)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) => prev.filter((c) => c.tempId !== item.tempId))
                      }
                      aria-label={`Retirer ${item.label}`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Paiement & Validation */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 mr-1">Paiement :</span>
            {PAYMENT_OPTIONS.map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setPaymentMethod(method)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  paymentMethod === method
                    ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {PAYMENT_LABELS[method]}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="h-11 px-6 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            {submitting
              ? 'Validation…'
              : `Valider la vente · ${formatFcfa(
                  effectiveTotal + (cart.length > 0 && label.trim() ? draftTotal : 0)
                )}`}
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </form>
    </div>
  );
}
