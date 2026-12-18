import React, { useState, useMemo } from 'react';
import { Client } from '../types';
import { Search, X, Building2, User, CheckCircle2, Phone } from 'lucide-react';

export interface ClientExtraInfo {
  badge?: string;
  badgeTone?: 'amber' | 'rose' | 'emerald' | 'slate';
}

interface ClientIconSelectorProps {
  clients: Client[];
  selectedClientId: string;
  onSelectClient: (clientId: string) => void;
  getClientExtraInfo?: (client: Client) => ClientExtraInfo | undefined;
  placeholder?: string;
  maxHeightClass?: string;
}

const AVATAR_TONES = [
  'bg-sky-500/20 text-sky-300 border-sky-500/40',
  'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  'bg-violet-500/20 text-violet-300 border-violet-500/40',
  'bg-rose-500/20 text-rose-300 border-rose-500/40',
  'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
];

function getInitials(client: Client): string {
  const source = (client.company || client.name || 'CL').trim();
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function getToneIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash % AVATAR_TONES.length;
}

export const ClientIconSelector: React.FC<ClientIconSelectorProps> = ({
  clients,
  selectedClientId,
  onSelectClient,
  getClientExtraInfo,
  placeholder = 'Recherche rapide client (nom, société, tél, code)...',
  maxHeightClass = 'max-h-52',
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.company && c.company.toLowerCase().includes(q)) ||
        (c.matriculeFiscal && c.matriculeFiscal.toLowerCase().includes(q)) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (c.code && c.code.toLowerCase().includes(q)) ||
        (c.city && c.city.toLowerCase().includes(q)) ||
        (c.address && c.address.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.priceCategory && c.priceCategory.toLowerCase().includes(q))
    );
  }, [clients, searchQuery]);

  const activeClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) || clients[0],
    [clients, selectedClientId]
  );

  return (
    <div className="space-y-2">
      {/* Recherche rapide */}
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1">
          <Search
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={placeholder}
            className="w-full bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-xl pl-8 pr-8 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800"
              title="Effacer la recherche"
            >
              <X size={13} />
            </button>
          )}
        </div>
        <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums px-1">
          {filteredClients.length}/{clients.length}
        </span>
      </div>

      {/* Rappel client actif */}
      {activeClient && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-5 h-5 rounded-md bg-amber-500 text-slate-950 font-black text-[9px] flex items-center justify-center shrink-0">
              {getInitials(activeClient)}
            </span>
            <span className="font-bold text-amber-200 truncate">
              {activeClient.company || activeClient.name}
            </span>
            {activeClient.priceCategory && (
              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-black text-sky-300 shrink-0">
                Tarif: {activeClient.priceCategory}
              </span>
            )}
            {activeClient.matriculeFiscal && (
              <span className="text-[10px] text-amber-300/90 font-mono truncate">
                · MF: {activeClient.matriculeFiscal}
              </span>
            )}
            {activeClient.phone && (
              <span className="text-[10px] text-slate-400 font-mono hidden sm:inline truncate">
                · {activeClient.phone}
              </span>
            )}
          </div>
          <span className="text-[10px] text-amber-300 font-semibold flex items-center gap-1 shrink-0">
            <CheckCircle2 size={11} />
            <span>Sélectionné</span>
          </span>
        </div>
      )}

      {/* Grille des clients sous forme d'icônes */}
      {filteredClients.length === 0 ? (
        <div className="p-3 bg-slate-900/70 border border-slate-800 rounded-xl text-center space-y-1.5">
          <p className="text-xs text-slate-400">
            Aucun client trouvé pour « <strong className="text-slate-200">{searchQuery}</strong> »
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-400 text-[11px] font-semibold rounded-lg"
          >
            Afficher tous les clients ({clients.length})
          </button>
        </div>
      ) : (
        <div
          className={`grid grid-cols-2 sm:grid-cols-3 gap-1.5 ${maxHeightClass} overflow-y-auto pr-0.5`}
        >
          {filteredClients.map((c) => {
            const isSelected = c.id === (activeClient?.id || selectedClientId);
            const initials = getInitials(c);
            const toneClass = AVATAR_TONES[getToneIndex(c.id)];
            const extra = getClientExtraInfo ? getClientExtraInfo(c) : undefined;
            const isCompany = Boolean(c.company && c.company.trim() !== '' && c.company !== c.name);

            const extraTextTone =
              extra?.badgeTone === 'rose'
                ? 'text-rose-400'
                : extra?.badgeTone === 'emerald'
                ? 'text-emerald-400'
                : extra?.badgeTone === 'amber'
                ? 'text-amber-300'
                : 'text-slate-400';

            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectClient(c.id)}
                className={`relative min-h-[54px] p-2 rounded-xl border text-left transition-all flex items-center gap-2 cursor-pointer ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-400 ring-1 ring-amber-400/50 shadow-sm'
                    : 'bg-slate-900/90 border-slate-800 hover:border-slate-600 hover:bg-slate-800/80'
                }`}
              >
                {/* Icône / Avatar Client */}
                <div
                  className={`relative w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 font-black text-xs tracking-tight ${
                    isSelected
                      ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-sm'
                      : toneClass
                  }`}
                >
                  <span>{initials}</span>
                  <span
                    className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center border ${
                      isSelected
                        ? 'bg-slate-950 text-amber-400 border-amber-400'
                        : 'bg-slate-950 text-slate-400 border-slate-700'
                    }`}
                  >
                    {isCompany ? <Building2 size={9} /> : <User size={9} />}
                  </span>
                </div>

                {/* Infos Client */}
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-[11px] font-bold truncate leading-tight ${
                      isSelected ? 'text-amber-200' : 'text-white'
                    }`}
                  >
                    {c.company || c.name}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate mt-0.5 flex items-center gap-1">
                    {isCompany ? (
                      <span className="truncate">{c.name}</span>
                    ) : (
                      <span className="font-mono flex items-center gap-0.5 truncate">
                        <Phone size={9} className="shrink-0 opacity-70" />
                        {c.phone || c.code}
                      </span>
                    )}
                  </div>
                  {extra?.badge ? (
                    <div className={`text-[9px] font-mono font-bold truncate mt-0.5 ${extraTextTone}`}>
                      {extra.badge}
                      {c.priceCategory ? ` · ${c.priceCategory}` : ''}
                    </div>
                  ) : c.priceCategory ? (
                    <div className="text-[9px] font-bold text-sky-300 truncate mt-0.5">
                      Tarif : {c.priceCategory}
                    </div>
                  ) : isCompany && c.phone ? (
                    <div className="text-[9px] text-slate-500 font-mono truncate">
                      {c.phone}
                    </div>
                  ) : null}
                </div>

                {isSelected && (
                  <CheckCircle2
                    size={13}
                    className="text-amber-400 shrink-0 self-start"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
