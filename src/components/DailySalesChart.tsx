import React, { useState, useMemo, Suspense, lazy } from 'react';
import { useApp } from '../context/AppContext';
import { formatCurrency, getLocalDateInputValue } from '../utils/formatters';
import { getResolvedDocumentTaxBreakdown } from '../utils/packaging';
import {
  TrendingUp,
  ChevronDown,
  ChevronUp,
  BarChart3,
  LineChart as LineChartIcon,
  Receipt,
  Calendar,
} from 'lucide-react';

const DailySalesChartPlot = lazy(() => import('./DailySalesChartPlot'));

interface DailySalesChartProps {
  onNavigateToInvoices?: () => void;
  defaultExpanded?: boolean;
}

export const DailySalesChart: React.FC<DailySalesChartProps> = React.memo(({
  onNavigateToInvoices,
  defaultExpanded = true,
}) => {
  const { invoices, payments, products, config, setActiveTab, isSuperAdmin, lockedDepotId, activeDepot, hasFormAccess } = useApp();

  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [chartType, setChartType] = useState<'BAR' | 'AREA'>('BAR');
  const [selectedMetric, setSelectedMetric] = useState<'SALES' | 'SALES_HT' | 'COUNT' | 'PAYMENTS'>('SALES');

  const cancelledInvoiceIds = useMemo(
    () => new Set((invoices || []).filter((inv) => inv.status === 'CANCELLED').map((inv) => inv.id)),
    [invoices]
  );

  // Uniquement les factures validées (non annulées)
  const scopedInvoices = useMemo(
    () =>
      (invoices || []).filter(
        (inv) =>
          inv.status !== 'CANCELLED' &&
          (isSuperAdmin || (inv.depotId || 'depot-1') === (lockedDepotId || activeDepot.id))
      ),
    [invoices, isSuperAdmin, lockedDepotId, activeDepot.id]
  );

  const scopedPayments = useMemo(
    () =>
      (payments || []).filter(
        (p) =>
          (!p.invoiceId || !cancelledInvoiceIds.has(p.invoiceId)) &&
          (isSuperAdmin || !p.depotId || p.depotId === (lockedDepotId || activeDepot.id))
      ),
    [payments, cancelledInvoiceIds, isSuperAdmin, lockedDepotId, activeDepot.id]
  );

  // Compute 7 days data (Day -6 to Today) in single O(N) pass
  const chartData = useMemo(() => {
    const now = new Date();
    const todayKey = getLocalDateInputValue(now);
    const windowBuckets = new Map<
      string,
      { salesTTC: number; salesHT: number; invoiceCount: number; paymentsTotal: number }
    >();
    const days: Array<{ date: Date; key: string; isCurrentDay: boolean }> = [];

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      d.setHours(0, 0, 0, 0);
      const key = getLocalDateInputValue(d);
      windowBuckets.set(key, { salesTTC: 0, salesHT: 0, invoiceCount: 0, paymentsTotal: 0 });
      days.push({ date: d, key, isCurrentDay: key === todayKey });
    }

    const minDateMs = days[0].date.getTime();
    const defaultTax = config.taxRateDefault || 19;

    for (let i = 0; i < scopedInvoices.length; i++) {
      const inv = scopedInvoices[i];
      const invMs = new Date(inv.date).getTime();
      if (isNaN(invMs) || invMs < minDateMs) continue;
      const key = getLocalDateInputValue(inv.date);
      const bucket = windowBuckets.get(key);
      if (!bucket) continue;
      bucket.salesTTC += inv.totalTTC || 0;
      bucket.salesHT += getResolvedDocumentTaxBreakdown(inv, defaultTax, products).totalHT;
      bucket.invoiceCount += 1;
    }

    for (let i = 0; i < scopedPayments.length; i++) {
      const p = scopedPayments[i];
      const payMs = new Date(p.date).getTime();
      if (isNaN(payMs) || payMs < minDateMs) continue;
      const key = getLocalDateInputValue(p.date);
      const bucket = windowBuckets.get(key);
      if (!bucket) continue;
      bucket.paymentsTotal += p.amount || 0;
    }

    return days.map(({ date: d, key, isCurrentDay }) => {
      const bucket = windowBuckets.get(key)!;
      const weekdayShort = d.toLocaleDateString('fr-FR', { weekday: 'short' });
      const capitalizedWeekday = weekdayShort.charAt(0).toUpperCase() + weekdayShort.slice(1);
      const dayNum = d.getDate();

      const shortLabel = isCurrentDay ? "Aujourd'hui" : `${capitalizedWeekday} ${dayNum}`;
      const axisLabel = isCurrentDay ? 'Auj.' : `${capitalizedWeekday.slice(0, 3)} ${dayNum}`;
      const fullLabel = d.toLocaleDateString('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

      return {
        dateKey: key,
        shortLabel,
        axisLabel,
        fullLabel,
        isToday: isCurrentDay,
        salesTTC: Number(bucket.salesTTC.toFixed(3)),
        salesHT: Number(bucket.salesHT.toFixed(3)),
        invoiceCount: bucket.invoiceCount,
        paymentsTotal: Number(bucket.paymentsTotal.toFixed(3)),
      };
    });
  }, [scopedInvoices, scopedPayments, products, config.taxRateDefault]);

  // Global KPIs for the 7 days period
  const total7DaysSales = useMemo(
    () => Number(chartData.reduce((sum, d) => sum + d.salesTTC, 0).toFixed(3)),
    [chartData]
  );
  const total7DaysSalesHT = useMemo(
    () => Number(chartData.reduce((sum, d) => sum + d.salesHT, 0).toFixed(3)),
    [chartData]
  );
  const total7DaysInvoices = useMemo(
    () => chartData.reduce((sum, d) => sum + d.invoiceCount, 0),
    [chartData]
  );
  const total7DaysPayments = useMemo(
    () => Number(chartData.reduce((sum, d) => sum + d.paymentsTotal, 0).toFixed(3)),
    [chartData]
  );
  const avgDailySales = Number((total7DaysSales / 7).toFixed(3));

  // Find best sales day in period
  const bestDay = useMemo(() => {
    let max = chartData[0];
    for (const d of chartData) {
      if (d.salesTTC > (max?.salesTTC || 0)) {
        max = d;
      }
    }
    return max && max.salesTTC > 0 ? max : null;
  }, [chartData]);

  // Today's specific performance
  const todayStat = chartData.find((d) => d.isToday);

  return (
    <div className="bg-slate-900/90 border-b border-slate-800 transition-all">
      {/* Interactive Header & Accordion Toggle */}
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="px-3 py-2 flex items-center justify-between cursor-pointer hover:bg-slate-850 transition-colors select-none"
      >
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
            <TrendingUp size={15} className="stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-black text-white uppercase tracking-wider">
                Ventes 7 Derniers Jours
              </span>
              {!isSuperAdmin && (
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40 font-mono font-bold">
                  {activeDepot.name}
                </span>
              )}
              <span className="text-[10px] text-amber-400 font-mono font-extrabold">
                {formatCurrency(total7DaysSales, config.currency)}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
              <span>{total7DaysInvoices} facture{total7DaysInvoices > 1 ? 's' : ''} validée{total7DaysInvoices > 1 ? 's' : ''}</span>
              <span aria-hidden="true">·</span>
              <span>Moyenne : <strong className="text-slate-300 font-mono">{formatCurrency(avgDailySales, config.currency)}/j</strong></span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {todayStat && (
            <div className="hidden sm:flex flex-col items-end text-right mr-1">
              <span className="text-[9px] text-slate-400 font-medium">Aujourd'hui</span>
              <span className="text-xs font-mono font-bold text-emerald-400">
                {formatCurrency(todayStat.salesTTC, config.currency)}
              </span>
            </div>
          )}
          <button
            type="button"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            title={isExpanded ? 'Réduire le graphique' : 'Agrandir le graphique'}
          >
            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </div>

      {/* Expanded Chart Body */}
      {isExpanded && (
        <div className="px-3 pb-3 pt-1 space-y-2.5 animate-in fade-in duration-200">
          {/* Quick Metrics Cards */}
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="p-2 bg-slate-950/70 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-400 font-medium truncate">Total Ventes (7j)</div>
              <div className="text-xs sm:text-sm font-black text-amber-400 font-mono tabular-nums">
                {formatCurrency(total7DaysSales, config.currency)}
              </div>
              <div className="text-[9px] text-sky-300 font-mono truncate">
                CA HT: {formatCurrency(total7DaysSalesHT, config.currency)}
              </div>
            </div>

            <div className="p-2 bg-slate-950/70 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-400 font-medium truncate">Total Encaissé (7j)</div>
              <div className="text-xs sm:text-sm font-black text-emerald-400 font-mono tabular-nums">
                {formatCurrency(total7DaysPayments, config.currency)}
              </div>
            </div>

            <div className="p-2 bg-slate-950/70 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-400 font-medium truncate">
                {bestDay ? `Pic : ${bestDay.shortLabel}` : 'Moyenne / Jour'}
              </div>
              <div className="text-xs sm:text-sm font-black text-blue-300 font-mono tabular-nums">
                {bestDay
                  ? formatCurrency(bestDay.salesTTC, config.currency)
                  : formatCurrency(avgDailySales, config.currency)}
              </div>
            </div>
          </div>

          {/* Metric Selector & Chart Type Segmented Controls */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
            {/* Metric switcher */}
            <div className="flex items-center gap-1 p-0.5 bg-slate-950 rounded-lg border border-slate-800 flex-wrap">
              <button
                type="button"
                onClick={() => setSelectedMetric('SALES')}
                className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                  selectedMetric === 'SALES'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Ventes TTC
              </button>
              <button
                type="button"
                onClick={() => setSelectedMetric('SALES_HT')}
                className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                  selectedMetric === 'SALES_HT'
                    ? 'bg-sky-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                CA Net HT
              </button>
              <button
                type="button"
                onClick={() => setSelectedMetric('COUNT')}
                className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                  selectedMetric === 'COUNT'
                    ? 'bg-blue-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Nb Factures
              </button>
              <button
                type="button"
                onClick={() => setSelectedMetric('PAYMENTS')}
                className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                  selectedMetric === 'PAYMENTS'
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Encaissé
              </button>
            </div>

            {/* Chart type toggle */}
            <div className="flex items-center gap-1 p-0.5 bg-slate-950 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => setChartType('BAR')}
                className={`p-1 rounded-md transition-colors ${
                  chartType === 'BAR'
                    ? 'bg-slate-800 text-amber-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Affichage en Histogramme (Barres)"
              >
                <BarChart3 size={13} />
              </button>
              <button
                type="button"
                onClick={() => setChartType('AREA')}
                className={`p-1 rounded-md transition-colors ${
                  chartType === 'AREA'
                    ? 'bg-slate-800 text-amber-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Affichage en Courbe continue"
              >
                <LineChartIcon size={13} />
              </button>
            </div>
          </div>

          {/* Recharts Canvas Container */}
          <div className="h-44 w-full bg-slate-950/90 rounded-xl p-2 border border-slate-800/90 relative">
            {((selectedMetric === 'SALES' && total7DaysSales === 0) ||
              (selectedMetric === 'SALES_HT' && total7DaysSalesHT === 0) ||
              (selectedMetric === 'COUNT' && total7DaysInvoices === 0) ||
              (selectedMetric === 'PAYMENTS' && total7DaysPayments === 0)) && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-3 bg-slate-950/60 rounded-xl pointer-events-none text-center">
                <span className="text-xs text-slate-400 font-medium">
                  {selectedMetric === 'PAYMENTS'
                    ? 'Aucun règlement encaissé sur les 7 derniers jours.'
                    : 'Aucune facture validée sur les 7 derniers jours.'}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5">
                  Les factures validées (non annulées) apparaîtront immédiatement sur le graphique.
                </span>
              </div>
            )}

            <Suspense
              fallback={
                <div className="h-full w-full flex items-center justify-center text-[11px] text-slate-500 font-mono">
                  Chargement du graphique…
                </div>
              }
            >
              <DailySalesChartPlot
                chartData={chartData}
                chartType={chartType}
                selectedMetric={selectedMetric}
                currency={config.currency}
              />
            </Suspense>
          </div>

          {/* Quick Footer Action link */}
          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
            <span className="flex items-center gap-1">
              <Calendar size={12} className="text-slate-500" />
              <span>Période glissante de 7 jours</span>
            </span>
            {hasFormAccess('invoices') && (
              <button
                type="button"
                onClick={() => {
                  if (onNavigateToInvoices) {
                    onNavigateToInvoices();
                  } else {
                    setActiveTab('invoices');
                  }
                }}
                className="text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1 cursor-pointer"
              >
                <Receipt size={12} />
                <span>Accéder aux Factures</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
