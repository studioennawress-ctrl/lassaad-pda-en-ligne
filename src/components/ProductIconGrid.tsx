import React, { useState, useEffect, useMemo } from 'react';
import { Product, OrderItem, SaleUnitType } from '../types';
import { formatCurrency } from '../utils/formatters';
import {
  hasProductColisage,
  getPiecesPerCarton,
  getCategoryPieceSellPriceTTC,
  getCategoryCartonSellPriceTTC,
  hasProductCategoryPrice,
  getStockDisplayParts,
  getItemSaleUnit,
  getItemDisplayQty,
  formatOrderItemQtyLabel,
  getDefaultProductSaleUnit,
} from '../utils/packaging';
import { Package, Plus, Minus, AlertTriangle, CheckCircle2 } from 'lucide-react';

interface ProductIconGridProps {
  products: Product[];
  cartItems: OrderItem[];
  getAvailableStock: (product: Product) => number;
  getMaxAllowedQty?: (product: Product) => number;
  onAddProduct: (product: Product, qty: number, unit: SaleUnitType) => void;
  onUpdateQty: (productId: string, newDisplayQty: number) => void;
  emptyMessage?: string;
  maxHeightClass?: string;
  inCartSuffix?: string;
  priceCategory?: string;
}

const ICON_TONES = [
  'bg-sky-500/20 text-sky-300 border-sky-500/40',
  'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  'bg-violet-500/20 text-violet-300 border-violet-500/40',
  'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  'bg-teal-500/20 text-teal-300 border-teal-500/40',
];

function getToneIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash % ICON_TONES.length;
}

function getShortTag(product: Product): string {
  const words = product.name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return (product.name || product.code || 'AR').slice(0, 2).toUpperCase();
}

export const ProductIconGrid: React.FC<ProductIconGridProps> = React.memo(({
  products,
  cartItems,
  getAvailableStock,
  getMaxAllowedQty,
  onAddProduct,
  onUpdateQty,
  emptyMessage = 'Aucun article trouvé pour ce filtre.',
  maxHeightClass = 'max-h-72',
  inCartSuffix = 'ajouté',
  priceCategory,
}) => {
  const [displayLimit, setDisplayLimit] = useState(60);

  useEffect(() => {
    setDisplayLimit(60);
  }, [products.length]);

  const cartByProductId = useMemo(() => {
    const map = new Map<string, OrderItem>();
    for (let i = 0; i < cartItems.length; i++) {
      map.set(cartItems[i].productId, cartItems[i]);
    }
    return map;
  }, [cartItems]);

  const visibleProducts = useMemo(
    () => (products.length > displayLimit ? products.slice(0, displayLimit) : products),
    [products, displayLimit]
  );

  if (products.length === 0) {
    return (
      <div className="py-6 text-center text-xs text-slate-500 border-t border-slate-800/80 pt-4">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div
      className={`grid grid-cols-2 sm:grid-cols-3 gap-2 ${maxHeightClass} overflow-y-auto pr-0.5 border-t border-slate-800/80 pt-2`}
    >
      {visibleProducts.map((p) => {
        const qtyDepot = getAvailableStock(p);
        const maxAllowed = getMaxAllowedQty ? getMaxAllowedQty(p) : qtyDepot;
        const inCart = cartByProductId.get(p.id);
        const isOutOfStock = maxAllowed <= 0;
        const prodHasColisage = hasProductColisage(p);
        const ppc = prodHasColisage ? getPiecesPerCarton(p) : 1;
        const pieceTTC = getCategoryPieceSellPriceTTC(p, priceCategory);
        const cartonTTC = getCategoryCartonSellPriceTTC(p, priceCategory);
        const usesCategoryPrice = hasProductCategoryPrice(p, priceCategory);
        const stockParts = getStockDisplayParts(qtyDepot, p);
        const inCartUnit = inCart ? getItemSaleUnit(inCart, p) : getDefaultProductSaleUnit(p);
        const inCartDisplayQty = inCart ? getItemDisplayQty(inCart, p) : 0;
        const reachedMax = inCart
          ? inCartUnit === 'CARTON'
            ? inCart.quantity + ppc > maxAllowed
            : inCart.quantity >= maxAllowed
          : false;
        const toneClass = ICON_TONES[getToneIndex(p.id)];

        return (
          <div
            key={p.id}
            onClick={() => {
              if (!inCart && !prodHasColisage && !isOutOfStock) {
                onAddProduct(p, 1, getDefaultProductSaleUnit(p));
              }
            }}
            className={`relative rounded-xl border p-2 flex flex-col justify-between gap-2 transition-all ${
              inCart
                ? 'bg-amber-500/12 border-amber-400 ring-1 ring-amber-400/40 shadow-sm'
                : isOutOfStock
                ? 'bg-slate-900/40 border-rose-900/50 opacity-65'
                : !prodHasColisage
                ? 'bg-slate-900/90 border-slate-800 hover:border-amber-500/50 hover:bg-slate-800/80 cursor-pointer'
                : 'bg-slate-900/90 border-slate-800 hover:border-slate-600'
            }`}
          >
            {/* Top row: Icône article + badge stock / panier */}
            <div className="flex items-start justify-between gap-1.5">
              <div
                className={`relative w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 font-black text-[11px] ${
                  inCart
                    ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-sm'
                    : isOutOfStock
                    ? 'bg-rose-950/60 text-rose-300 border-rose-800/60'
                    : toneClass
                }`}
              >
                <Package size={15} className="opacity-85" />
                <span
                  className={`absolute -bottom-1 -right-1 px-1 rounded text-[8px] font-black border leading-tight ${
                    inCart
                      ? 'bg-slate-950 text-amber-300 border-amber-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700'
                  }`}
                >
                  {getShortTag(p)}
                </span>
              </div>

              <div className="text-right min-w-0">
                {inCart ? (
                  <span className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-black">
                    <CheckCircle2 size={9} />
                    <span>
                      {formatOrderItemQtyLabel(inCart, true, p)} {inCartSuffix}
                    </span>
                  </span>
                ) : isOutOfStock ? (
                  <span className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800 font-bold">
                    <AlertTriangle size={9} />
                    <span>Rupture</span>
                  </span>
                ) : (
                  <span className="inline-block text-[9px] px-1.5 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-800/70 font-mono font-bold">
                    {stockParts.primaryText}
                  </span>
                )}

                {stockParts.hasColisage && (
                  <div className="text-[9px] text-sky-300 font-mono font-semibold mt-0.5 truncate">
                    {stockParts.secondaryText}
                  </div>
                )}
              </div>
            </div>

            {/* Middle: Nom & Code */}
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white leading-tight line-clamp-2">
                {p.name}
              </div>
              <div className="text-[9px] text-slate-400 font-mono truncate mt-0.5">
                {p.code}
              </div>
            </div>

            {/* Bottom: Prix + Contrôles */}
            <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
              <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                {prodHasColisage ? (
                  <>
                    <span className="text-amber-300 font-bold truncate">
                      {formatCurrency(pieceTTC)}
                    </span>
                    <span className="text-sky-300 font-bold truncate">
                      Ctn {formatCurrency(cartonTTC)}
                    </span>
                  </>
                ) : (
                  <span className="text-amber-300 font-bold truncate">
                    {formatCurrency(pieceTTC)} TTC
                  </span>
                )}
                {usesCategoryPrice && priceCategory && (
                  <span
                    className="px-1 py-0.2 rounded bg-sky-500/20 border border-sky-400/40 text-[8px] font-sans font-black text-sky-300 shrink-0"
                    title={`Tarif catégorie client : ${priceCategory}`}
                  >
                    {priceCategory}
                  </span>
                )}
              </div>

              {inCart ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center justify-between border border-amber-500/60 rounded-lg overflow-hidden bg-slate-950"
                >
                  <button
                    type="button"
                    onClick={() => onUpdateQty(p.id, inCartDisplayQty - 1)}
                    className="w-7 h-6 flex items-center justify-center text-slate-200 hover:bg-slate-800 font-bold"
                    title="Diminuer la quantité"
                  >
                    <Minus size={11} />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={
                      inCartUnit === 'CARTON'
                        ? Math.max(1, Math.floor(maxAllowed / ppc))
                        : Math.max(1, maxAllowed)
                    }
                    value={inCartDisplayQty}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!Number.isNaN(val)) {
                        onUpdateQty(p.id, val);
                      }
                    }}
                    className="w-full bg-transparent text-center font-mono font-bold text-amber-300 text-[11px] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={reachedMax}
                    onClick={() => onAddProduct(p, 1, inCartUnit)}
                    className="w-7 h-6 flex items-center justify-center text-slate-200 hover:bg-slate-800 font-bold disabled:opacity-30 disabled:cursor-not-allowed"
                    title={reachedMax ? 'Stock maximum atteint' : 'Ajouter 1'}
                  >
                    <Plus size={11} />
                  </button>
                </div>
              ) : prodHasColisage ? (
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    disabled={isOutOfStock}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddProduct(p, 1, 'PIECE');
                    }}
                    className="py-1 px-1.5 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-rose-400 disabled:border disabled:border-rose-800/50 disabled:cursor-not-allowed text-slate-950 font-black rounded-lg flex items-center justify-center gap-0.5 text-[10px] transition-colors cursor-pointer"
                  >
                    <Plus size={10} />
                    <span>Pcs</span>
                  </button>
                  <button
                    type="button"
                    disabled={maxAllowed < ppc}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddProduct(p, 1, 'CARTON');
                    }}
                    className="py-1 px-1.5 bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 disabled:border disabled:border-slate-700 disabled:cursor-not-allowed text-slate-950 font-black rounded-lg flex items-center justify-center gap-0.5 text-[10px] transition-colors cursor-pointer"
                  >
                    <Plus size={10} />
                    <span>Ctn</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isOutOfStock}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddProduct(p, 1, getDefaultProductSaleUnit(p));
                  }}
                  className="w-full py-1 px-2 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-rose-400 disabled:border disabled:border-rose-800/50 disabled:cursor-not-allowed text-slate-950 font-black rounded-lg flex items-center justify-center gap-1 text-[10px] transition-colors cursor-pointer"
                >
                  <Plus size={11} />
                  <span>{isOutOfStock ? 'Rupture' : 'Ajouter'}</span>
                </button>
              )}
            </div>
          </div>
        );
      })}
      {products.length > visibleProducts.length && (
        <div className="col-span-2 sm:col-span-3 pt-1 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setDisplayLimit((prev) => prev + 60)}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-bold rounded-lg border border-slate-700 cursor-pointer"
          >
            Afficher plus ({visibleProducts.length} / {products.length})
          </button>
        </div>
      )}
    </div>
  );
});
