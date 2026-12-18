import React from 'react';
import { formatCurrency } from '../utils/formatters';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export interface DailySalesDatum {
  dateKey: string;
  shortLabel: string;
  axisLabel: string;
  fullLabel: string;
  isToday: boolean;
  salesTTC: number;
  salesHT: number;
  invoiceCount: number;
  paymentsTotal: number;
}

interface DailySalesChartPlotProps {
  chartData: DailySalesDatum[];
  chartType: 'BAR' | 'AREA';
  selectedMetric: 'SALES' | 'SALES_HT' | 'COUNT' | 'PAYMENTS';
  currency?: string;
}

const DailySalesChartPlot: React.FC<DailySalesChartPlotProps> = React.memo(
  ({ chartData, chartType, selectedMetric, currency }) => {
    const CustomTooltip = ({ active, payload }: any) => {
      if (active && payload && payload.length) {
        const data = payload[0].payload;
        return (
          <div className="bg-slate-900 border border-slate-700 p-2.5 rounded-xl shadow-2xl text-xs space-y-1.5 min-w-[180px]">
            <div className="flex items-center justify-between border-b border-slate-800 pb-1">
              <span className="font-bold text-white capitalize">{data.fullLabel}</span>
              {data.isToday && (
                <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-mono font-bold">
                  AUJOURD'HUI
                </span>
              )}
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span className="flex items-center gap-1 text-[11px]">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                Ventes TTC :
              </span>
              <span className="font-mono font-extrabold text-amber-400 text-xs">
                {formatCurrency(data.salesTTC, currency)}
              </span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span className="flex items-center gap-1 text-[11px]">
                <span className="w-2 h-2 rounded-full bg-sky-400" />
                CA Net HT :
              </span>
              <span className="font-mono font-bold text-sky-300 text-xs">
                {formatCurrency(data.salesHT, currency)}
              </span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span className="flex items-center gap-1 text-[11px]">
                <span className="w-2 h-2 rounded-full bg-blue-400" />
                Factures :
              </span>
              <span className="font-mono font-bold text-blue-300">
                {data.invoiceCount} {data.invoiceCount > 1 ? 'ventes' : 'vente'}
              </span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span className="flex items-center gap-1 text-[11px]">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Encaissé :
              </span>
              <span className="font-mono font-bold text-emerald-400">
                {formatCurrency(data.paymentsTotal, currency)}
              </span>
            </div>
          </div>
        );
      }
      return null;
    };

    return (
      <ResponsiveContainer width="100%" height="100%">
        {chartType === 'BAR' ? (
          <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="salesBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.95} />
                <stop offset="100%" stopColor="#b45309" stopOpacity={0.7} />
              </linearGradient>
              <linearGradient id="salesHtBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.95} />
                <stop offset="100%" stopColor="#0369a1" stopOpacity={0.7} />
              </linearGradient>
              <linearGradient id="countBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.95} />
                <stop offset="100%" stopColor="#0284c7" stopOpacity={0.7} />
              </linearGradient>
              <linearGradient id="paymentsBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity={0.95} />
                <stop offset="100%" stopColor="#047857" stopOpacity={0.7} />
              </linearGradient>
            </defs>

            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
            <XAxis
              dataKey="axisLabel"
              tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 600 }}
              axisLine={{ stroke: '#334155' }}
              tickLine={false}
            />
            <YAxis
              width={48}
              allowDecimals={selectedMetric !== 'COUNT'}
              tick={{ fill: '#64748b', fontSize: 9, fontFamily: 'monospace' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(val) =>
                selectedMetric === 'COUNT' ? String(val) : `${val}`
              }
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255, 255, 255, 0.05)' }} />

            {selectedMetric === 'SALES' && (
              <Bar
                dataKey="salesTTC"
                name="Ventes TTC"
                fill="url(#salesBarGrad)"
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
                isAnimationActive={false}
              />
            )}
            {selectedMetric === 'SALES_HT' && (
              <Bar
                dataKey="salesHT"
                name="CA Net HT"
                fill="url(#salesHtBarGrad)"
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
                isAnimationActive={false}
              />
            )}
            {selectedMetric === 'COUNT' && (
              <Bar
                dataKey="invoiceCount"
                name="Nombre factures"
                fill="url(#countBarGrad)"
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
                isAnimationActive={false}
              />
            )}
            {selectedMetric === 'PAYMENTS' && (
              <Bar
                dataKey="paymentsTotal"
                name="Encaissé"
                fill="url(#paymentsBarGrad)"
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
                isAnimationActive={false}
              />
            )}
          </BarChart>
        ) : (
          <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="salesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="countAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="paymentsAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
              </linearGradient>
            </defs>

            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
            <XAxis
              dataKey="axisLabel"
              tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 600 }}
              axisLine={{ stroke: '#334155' }}
              tickLine={false}
            />
            <YAxis
              width={48}
              allowDecimals={selectedMetric !== 'COUNT'}
              tick={{ fill: '#64748b', fontSize: 9, fontFamily: 'monospace' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(val) =>
                selectedMetric === 'COUNT' ? String(val) : `${val}`
              }
            />
            <Tooltip content={<CustomTooltip />} />

            {selectedMetric === 'SALES' && (
              <Area
                type="monotone"
                dataKey="salesTTC"
                name="Ventes TTC"
                stroke="#f59e0b"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#salesAreaGrad)"
                dot={{ fill: '#f59e0b', r: 3.5, strokeWidth: 1, stroke: '#020617' }}
                activeDot={{ r: 5, fill: '#fbbf24' }}
                isAnimationActive={false}
              />
            )}
            {selectedMetric === 'SALES_HT' && (
              <Area
                type="monotone"
                dataKey="salesHT"
                name="CA Net HT"
                stroke="#0ea5e9"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#countAreaGrad)"
                dot={{ fill: '#0ea5e9', r: 3.5, strokeWidth: 1, stroke: '#020617' }}
                activeDot={{ r: 5, fill: '#38bdf8' }}
                isAnimationActive={false}
              />
            )}
            {selectedMetric === 'COUNT' && (
              <Area
                type="monotone"
                dataKey="invoiceCount"
                name="Nombre factures"
                stroke="#38bdf8"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#countAreaGrad)"
                dot={{ fill: '#38bdf8', r: 3.5, strokeWidth: 1, stroke: '#020617' }}
                activeDot={{ r: 5, fill: '#7dd3fc' }}
                isAnimationActive={false}
              />
            )}
            {selectedMetric === 'PAYMENTS' && (
              <Area
                type="monotone"
                dataKey="paymentsTotal"
                name="Encaissé"
                stroke="#10b981"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#paymentsAreaGrad)"
                dot={{ fill: '#10b981', r: 3.5, strokeWidth: 1, stroke: '#020617' }}
                activeDot={{ r: 5, fill: '#34d399' }}
                isAnimationActive={false}
              />
            )}
          </AreaChart>
        )}
      </ResponsiveContainer>
    );
  }
);

export default DailySalesChartPlot;
