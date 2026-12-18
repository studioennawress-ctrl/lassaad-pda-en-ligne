import React, { useMemo } from 'react';
import { useApp, getProductStockInDepot } from '../context/AppContext';
import { isProductActive } from '../utils/packaging';
import {
  Package,
  ShoppingCart,
  Receipt,
  CreditCard,
  ScanBarcode,
} from 'lucide-react';

interface BottomNavPDAProps {
  onOpenScanner: () => void;
}

export const BottomNavPDA: React.FC<BottomNavPDAProps> = React.memo(({ onOpenScanner }) => {
  const {
    activeTab,
    setActiveTab,
    products,
    orders,
    invoices,
    isSuperAdmin,
    lockedDepotId,
    activeDepot,
    hasFormAccess,
    hasActionAccess,
  } = useApp();

  const targetDepotId = !isSuperAdmin ? (lockedDepotId || activeDepot.id) : activeDepot.id;

  const lowStockCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      if (isProductActive(p) && getProductStockInDepot(p, targetDepotId) <= p.minStockAlert) {
        count += 1;
      }
    }
    return count;
  }, [products, targetDepotId]);

  const activeOrdersCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      if (!isSuperAdmin && (o.depotId || 'depot-1') !== targetDepotId) continue;
      if (o.status !== 'INVOICED' && o.status !== 'CANCELLED') count += 1;
    }
    return count;
  }, [orders, isSuperAdmin, targetDepotId]);

  const unpaidInvoicesCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < invoices.length; i++) {
      const inv = invoices[i];
      if (!isSuperAdmin && (inv.depotId || 'depot-1') !== targetDepotId) continue;
      if (inv.status === 'UNPAID' || inv.status === 'PARTIAL') count += 1;
    }
    return count;
  }, [invoices, isSuperAdmin, targetDepotId]);

  const canStock = hasFormAccess('stock');
  const canOrders = hasFormAccess('orders');
  const canScanner = hasFormAccess('scanner') && hasActionAccess('scanner.camera');
  const canInvoices = hasFormAccess('invoices');
  const canPayments = hasFormAccess('payments');

  return (
    <nav className="shrink-0 bg-slate-900 border-t border-slate-800 text-slate-400 select-none pb-safe z-30">
      <div className="flex items-stretch h-16">
        {/* Tab 1: Stock */}
        {canStock && (
          <button
            onClick={() => setActiveTab('stock')}
            className={`flex-1 flex flex-col items-center justify-center relative min-h-[44px] transition-colors cursor-pointer ${
              activeTab === 'stock' ? 'text-amber-400 font-semibold' : 'hover:text-slate-200'
            }`}
          >
            <div className="relative">
              <Package size={20} className={activeTab === 'stock' ? 'text-amber-400' : 'text-slate-400'} />
              {lowStockCount > 0 && (
                <span className="absolute -top-1 -right-2 px-1 min-w-[15px] h-[15px] text-[9px] font-bold rounded-full bg-rose-500 text-white flex items-center justify-center">
                  {lowStockCount}
                </span>
              )}
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Stock</span>
            {activeTab === 'stock' && (
              <span className="absolute bottom-0 w-8 h-0.5 bg-amber-400 rounded-full" />
            )}
          </button>
        )}

        {/* Tab 2: Commandes */}
        {canOrders && (
          <button
            onClick={() => setActiveTab('orders')}
            className={`flex-1 flex flex-col items-center justify-center relative min-h-[44px] transition-colors cursor-pointer ${
              activeTab === 'orders' ? 'text-amber-400 font-semibold' : 'hover:text-slate-200'
            }`}
          >
            <div className="relative">
              <ShoppingCart size={20} className={activeTab === 'orders' ? 'text-amber-400' : 'text-slate-400'} />
              {activeOrdersCount > 0 && (
                <span className="absolute -top-1 -right-2 px-1 min-w-[15px] h-[15px] text-[9px] font-bold rounded-full bg-blue-500 text-white flex items-center justify-center">
                  {activeOrdersCount}
                </span>
              )}
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Commandes</span>
            {activeTab === 'orders' && (
              <span className="absolute bottom-0 w-8 h-0.5 bg-amber-400 rounded-full" />
            )}
          </button>
        )}

        {/* Central Scan Button */}
        {canScanner && (
          <div className="flex-1 flex items-center justify-center relative">
            <button
              onClick={onOpenScanner}
              className="w-12 h-12 -mt-4 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-90 text-slate-950 font-bold flex flex-col items-center justify-center shadow-lg shadow-amber-500/30 border-2 border-slate-900 transition-all cursor-pointer"
              title="Déclencher Scanner"
            >
              <ScanBarcode size={22} className="stroke-[2.5]" />
              <span className="text-[8px] font-extrabold uppercase tracking-tighter -mt-0.5">SCAN</span>
            </button>
          </div>
        )}

        {/* Tab 4: Facturation */}
        {canInvoices && (
          <button
            onClick={() => setActiveTab('invoices')}
            className={`flex-1 flex flex-col items-center justify-center relative min-h-[44px] transition-colors cursor-pointer ${
              activeTab === 'invoices' ? 'text-amber-400 font-semibold' : 'hover:text-slate-200'
            }`}
          >
            <div className="relative">
              <Receipt size={20} className={activeTab === 'invoices' ? 'text-amber-400' : 'text-slate-400'} />
              {unpaidInvoicesCount > 0 && (
                <span className="absolute -top-1 -right-2 px-1 min-w-[15px] h-[15px] text-[9px] font-bold rounded-full bg-amber-500 text-slate-950 flex items-center justify-center">
                  {unpaidInvoicesCount}
                </span>
              )}
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Factures</span>
            {activeTab === 'invoices' && (
              <span className="absolute bottom-0 w-8 h-0.5 bg-amber-400 rounded-full" />
            )}
          </button>
        )}

        {/* Tab 5: Règlements */}
        {canPayments && (
          <button
            onClick={() => setActiveTab('payments')}
            className={`flex-1 flex flex-col items-center justify-center relative min-h-[44px] transition-colors cursor-pointer ${
              activeTab === 'payments' ? 'text-amber-400 font-semibold' : 'hover:text-slate-200'
            }`}
          >
            <CreditCard size={20} className={activeTab === 'payments' ? 'text-amber-400' : 'text-slate-400'} />
            <span className="text-[10px] mt-1 tracking-tight">Règlements</span>
            {activeTab === 'payments' && (
              <span className="absolute bottom-0 w-8 h-0.5 bg-amber-400 rounded-full" />
            )}
          </button>
        )}
      </div>
    </nav>
  );
});
