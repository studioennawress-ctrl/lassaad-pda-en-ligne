import React from 'react';
import {
  Package,
  Calendar,
  FileText,
  Power,
  CreditCard,
  TrendingUp,
  Landmark,
  ClipboardList,
  ArrowLeftRight,
} from 'lucide-react';

export type ReportModalId =
  | 'stock'
  | 'today_invoices'
  | 'etat_stock'
  | 'bon_sortie'
  | 'inactifs'
  | 'detailed_invoices'
  | 'credits'
  | 'credit_flow'
  | 'margin'
  | 'treasury';

interface ReportSwitcherBarProps {
  activeReport: ReportModalId;
  onSwitch: (id: ReportModalId) => void;
  allowedReports: {
    stock: boolean;
    today_invoices: boolean;
    etat_stock: boolean;
    bon_sortie?: boolean;
    inactifs: boolean;
    detailed_invoices: boolean;
    credits: boolean;
    credit_flow?: boolean;
    margin: boolean;
    treasury?: boolean;
  };
  inactiveCount?: number;
}

export const ReportSwitcherBar: React.FC<ReportSwitcherBarProps> = ({
  activeReport,
  onSwitch,
  allowedReports,
  inactiveCount = 0,
}) => {
  const items: Array<{
    id: ReportModalId;
    label: string;
    enabled: boolean;
    activeClass: string;
    idleClass: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'stock',
      label: 'Stock',
      enabled: allowedReports.stock,
      activeClass: 'bg-amber-500 text-slate-950 border-amber-400',
      idleClass: 'bg-slate-900 hover:bg-slate-800 text-amber-300 border-amber-500/30',
      icon: <Package size={12} />,
    },
    {
      id: 'today_invoices',
      label: 'Factures / Date',
      enabled: allowedReports.today_invoices,
      activeClass: 'bg-emerald-500 text-slate-950 border-emerald-400',
      idleClass: 'bg-slate-900 hover:bg-slate-800 text-emerald-300 border-emerald-500/30',
      icon: <Calendar size={12} />,
    },
    {
      id: 'etat_stock',
      label: 'État Stock',
      enabled: allowedReports.etat_stock,
      activeClass: 'bg-amber-400 text-slate-950 border-amber-300',
      idleClass: 'bg-slate-900 hover:bg-slate-800 text-amber-200 border-amber-500/40',
      icon: <FileText size={12} />,
    },
    {
      id: 'bon_sortie',
      label: 'Bon Sortie',
      enabled: Boolean(allowedReports.bon_sortie),
      activeClass: 'bg-teal-400 text-slate-950 border-teal-300',
      idleClass: 'bg-slate-900 hover:bg-slate-800 text-teal-300 border-teal-500/40',
      icon: <ClipboardList size={12} />,
    },
    {
      id: 'inactifs',
      label: 'Inactifs',
      enabled: allowedReports.inactifs,
      activeClass: 'bg-rose-500 text-white border-rose-400',
      idleClass: 'bg-slate-900 hover:bg-slate-800 text-rose-300 border-rose-500/40',
      icon: <Power size={12} />,
      badge: inactiveCount,
    },
    {
      id: 'detailed_invoices',
      label: 'Fact. Détaillé',
      enabled: allowedReports.detailed_invoices,
      activeClass: 'bg-blue-500 text-white border-blue-400',
      idleClass: 'bg-slate-900 hover:bg-slate-800 text-blue-300 border-blue-500/40',
      icon: <FileText size={12} />,
    },
    {
      id: 'credits',
      label: 'Crédits',
      enabled: allowedReports.credits,
      activeClass: 'bg-rose-500 text-white border-rose-400',
      idleClass: 'bg-slate-900 hover:bg-slate-800 text-rose-300 border-rose-500/40',
      icon: <CreditCard size={12} />,
    },
    {
      id: 'credit_flow',
      label: 'E/S Crédit',
      enabled: Boolean(allowedReports.credit_flow),
      activeClass: 'bg-amber-400 text-slate-950 border-amber-300',
      idleClass: 'bg-slate-900 hover:bg-slate-800 text-amber-300 border-amber-500/40',
      icon: <ArrowLeftRight size={12} />,
    },
    {
      id: 'margin',
      label: 'Marge',
      enabled: allowedReports.margin,
      activeClass: 'bg-emerald-500 text-slate-950 border-emerald-400',
      idleClass: 'bg-slate-900 hover:bg-slate-800 text-emerald-300 border-emerald-500/40',
      icon: <TrendingUp size={12} />,
    },
    {
      id: 'treasury',
      label: 'Trésorerie',
      enabled: Boolean(allowedReports.treasury),
      activeClass: 'bg-sky-400 text-slate-950 border-sky-300',
      idleClass: 'bg-slate-900 hover:bg-slate-800 text-sky-300 border-sky-500/40',
      icon: <Landmark size={12} />,
    },
  ];

  const visibleItems = items.filter((item) => item.enabled);
  if (visibleItems.length <= 1) return null;

  return (
    <div className="px-3 py-1.5 bg-slate-950 border-b border-slate-800 flex items-center gap-1.5 flex-wrap shrink-0 print:hidden">
      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mr-1">
        États :
      </span>
      {visibleItems.map((item) => {
        const isActive = item.id === activeReport;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSwitch(item.id)}
            className={`flex items-center gap-1 px-2 py-1 text-[11px] font-bold rounded-lg border transition-all cursor-pointer active:scale-95 ${
              isActive ? `${item.activeClass} shadow-sm` : item.idleClass
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
            {typeof item.badge === 'number' && item.badge > 0 && (
              <span
                className={`px-1 py-0.2 rounded-full text-[9px] font-mono ${
                  isActive
                    ? 'bg-black/25 text-white'
                    : 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
