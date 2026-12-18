import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Depot, AppUser, FormPermissionKey, ActionPermissionKey } from '../types';
import { formatCurrency } from '../utils/formatters';
import {
  ALL_FORM_PERMISSIONS,
  ALL_FORM_KEYS,
  ALL_ACTION_KEYS,
  FORM_PERMISSION_PRESETS,
  getActionsForForm,
  getActionKeysForForms,
} from '../utils/permissions';
import {
  Building2,
  Warehouse,
  FileSpreadsheet,
  Settings,
  X,
  Check,
  Plus,
  Trash2,
  Edit2,
  MapPin,
  Tag,
  Phone,
  Mail,
  Receipt,
  CheckCircle2,
  ShieldCheck,
  AlertCircle,
  HelpCircle,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  Users,
  UserPlus,
  UserCheck,
  UserX,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  DollarSign,
  Search,
  Save,
  Truck,
  User,
} from 'lucide-react';

interface CompanySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CompanySettingsModal: React.FC<CompanySettingsModalProps> = ({ isOpen, onClose }) => {
  const {
    config,
    updateConfig,
    depots,
    activeDepot,
    setActiveDepotId,
    saveDepot,
    deleteDepot,
    users,
    saveUser,
    deleteUser,
    clients,
    updateClientInitialBalance,
    getClientFinancialSummary,
    stockEntries,
    invoices,
    orders,
    isSuperAdmin,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'company' | 'depots' | 'sequences' | 'security' | 'client_balances'>('company');
  const [clientBalanceSearch, setClientBalanceSearch] = useState('');
  const [clientBalanceFilter, setClientBalanceFilter] = useState<'ALL' | 'WITH_BALANCE' | 'ZERO'>('ALL');
  const [clientBalanceDrafts, setClientBalanceDrafts] = useState<Record<string, string>>({});

  // Company Form state
  const [companyName, setCompanyName] = useState(config.companyName || 'Ste Zitouni Frères de commerce');
  const [companyMF, setCompanyMF] = useState(config.companyMF || '1854487SPM000');
  const [companyPhone, setCompanyPhone] = useState(config.companyPhone || '98405183 / 98231795');
  const [companyAddress, setCompanyAddress] = useState(config.companyAddress || 'Route de Gabès Km 3, Sfax');
  const [companyEmail, setCompanyEmail] = useState(config.companyEmail || 'contact@zitounicommerce.tn');
  const [operatorName, setOperatorName] = useState(config.operatorName || 'Opérateur');
  const [taxRateDefault, setTaxRateDefault] = useState<number>(config.taxRateDefault || 19);
  const [currency, setCurrency] = useState(config.currency || 'TND');
  const [defaultTimbreFiscal, setDefaultTimbreFiscal] = useState<number>(
    config.defaultTimbreFiscal !== undefined ? Number(config.defaultTimbreFiscal) : 1
  );

  // Sequence state
  const [bePrefix, setBePrefix] = useState(config.bePrefix || 'BE-2026');
  const [invoicePrefix, setInvoicePrefix] = useState(config.invoicePrefix || 'FACT-2026');
  const [orderDeductStock, setOrderDeductStock] = useState<boolean>(config.orderDeductStock ?? true);
  const [invoiceDeductStock, setInvoiceDeductStock] = useState<boolean>(config.invoiceDeductStock ?? false);

  // Security / Super Admin password & Users state
  const [superAdminPwd, setSuperAdminPwd] = useState<string>(config.superAdminPassword || 'admin');
  const [showAdminPwd, setShowAdminPwd] = useState<boolean>(false);
  const [revealedDepotIds, setRevealedDepotIds] = useState<Record<string, boolean>>({});
  const [revealedUserIds, setRevealedUserIds] = useState<Record<string, boolean>>({});
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [depotFormError, setDepotFormError] = useState<string | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  // User Form modal state
  const [isEditingUser, setIsEditingUser] = useState(false);
  const [userFormError, setUserFormError] = useState<string | null>(null);
  const [showUserFormPwd, setShowUserFormPwd] = useState(false);
  const [userForm, setUserForm] = useState<Partial<AppUser>>({
    name: '',
    password: '',
    depotId: depots[0]?.id || 'depot-1',
    allowedForms: ['orders', 'invoices', 'payments'],
    allowedActions: getActionKeysForForms(['orders', 'invoices', 'payments']),
    active: true,
    notes: '',
  });
  const [expandedUserForms, setExpandedUserForms] = useState<Record<string, boolean>>({});
  const [expandedDepotForms, setExpandedDepotForms] = useState<Record<string, boolean>>({});

  // Depot Form modal / editing state
  const [isEditingDepot, setIsEditingDepot] = useState(false);
  const [depotForm, setDepotForm] = useState<Partial<Depot>>({
    name: '',
    code: '',
    orderPrefix: '',
    address: '',
    driverName: '',
    vehiclePlate: '',
    password: '',
    allowedForms: [...ALL_FORM_KEYS],
    allowedActions: [...ALL_ACTION_KEYS],
    isDefault: false,
  });
  const [showDepotFormPwd, setShowDepotFormPwd] = useState<boolean>(false);

  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  if (!isSuperAdmin) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
        <div className="w-full max-w-sm bg-slate-900 border border-rose-700/60 rounded-2xl p-5 space-y-3 text-center">
          <Lock size={28} className="mx-auto text-rose-400" />
          <h4 className="text-sm font-black text-white uppercase">Accès Réservé au Super Admin</h4>
          <p className="text-xs text-slate-400">
            Seul le Super Admin peut consulter les autres dépôts et configurer les paramètres de la société.
          </p>
          <button
            onClick={onClose}
            className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-xl cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    );
  }

  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();
    updateConfig({
      companyName: companyName.trim(),
      companyMF: companyMF.trim(),
      companyPhone: companyPhone.trim(),
      companyAddress: companyAddress.trim(),
      companyEmail: companyEmail.trim(),
      operatorName: operatorName.trim(),
      taxRateDefault: Number(taxRateDefault) || 19,
      currency: currency.trim() || 'TND',
      defaultTimbreFiscal: Math.max(0, Number(defaultTimbreFiscal) || 0),
      warehouseName: companyName.trim(),
    });
    setSaveSuccessMsg('Paramètres société enregistrés avec succès');
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  const handleSaveSequences = (e: React.FormEvent) => {
    e.preventDefault();
    updateConfig({
      bePrefix: bePrefix.trim().toUpperCase() || 'BE-2026',
      invoicePrefix: invoicePrefix.trim().toUpperCase() || 'FACT-2026',
      orderDeductStock,
      invoiceDeductStock,
    });
    setSaveSuccessMsg('Numérotations et règles de déstockage enregistrées');
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  const handleSaveSecurity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPwd = superAdminPwd.trim();
    if (!cleanPwd) {
      setSecurityError('Le mot de passe Super Admin ne peut pas être vide.');
      return;
    }
    const conflictDepot = depots.find((d) => d.password && d.password.trim() === cleanPwd);
    if (conflictDepot) {
      setSecurityError(`Ce mot de passe est déjà utilisé par le dépôt "${conflictDepot.name}". Choisissez un mot de passe différent.`);
      return;
    }
    const conflictUser = users.find((u) => u.password && u.password.trim() === cleanPwd);
    if (conflictUser) {
      setSecurityError(`Ce mot de passe est déjà utilisé par l'utilisateur "${conflictUser.name}". Choisissez un mot de passe différent.`);
      return;
    }
    setSecurityError(null);
    updateConfig({ superAdminPassword: cleanPwd });
    setSaveSuccessMsg('Mot de passe Super Admin mis à jour avec succès');
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  const handleOpenAddUser = () => {
    setUserFormError(null);
    setShowUserFormPwd(false);
    const defaultForms: FormPermissionKey[] = ['orders', 'invoices', 'payments'];
    setUserForm({
      name: '',
      password: '',
      depotId: activeDepot?.id || depots[0]?.id || 'depot-1',
      allowedForms: defaultForms,
      allowedActions: getActionKeysForForms(defaultForms),
      active: true,
      notes: '',
    });
    setExpandedUserForms({ orders: true, invoices: true, payments: true });
    setIsEditingUser(true);
  };

  const handleOpenEditUser = (user: AppUser) => {
    setUserFormError(null);
    setShowUserFormPwd(false);
    const forms = [...(user.allowedForms || [])];
    const actions =
      user.allowedActions !== undefined
        ? [...user.allowedActions]
        : getActionKeysForForms(forms);
    const expanded: Record<string, boolean> = {};
    forms.forEach((f) => {
      expanded[f] = true;
    });
    setExpandedUserForms(expanded);
    setUserForm({ ...user, allowedForms: forms, allowedActions: actions });
    setIsEditingUser(true);
  };

  const toggleUserFormPermission = (key: FormPermissionKey) => {
    const currentForms = userForm.allowedForms || [];
    const currentActions = userForm.allowedActions ?? getActionKeysForForms(currentForms);
    const formActionKeys = getActionsForForm(key).map((a) => a.key);
    const exists = currentForms.includes(key);

    if (exists) {
      setUserForm({
        ...userForm,
        allowedForms: currentForms.filter((k) => k !== key),
        allowedActions: currentActions.filter((a) => !formActionKeys.includes(a)),
      });
    } else {
      const mergedActions = Array.from(new Set([...currentActions, ...formActionKeys]));
      setUserForm({
        ...userForm,
        allowedForms: [...currentForms, key],
        allowedActions: mergedActions,
      });
      setExpandedUserForms((prev) => ({ ...prev, [key]: true }));
    }
  };

  const toggleUserActionPermission = (formKey: FormPermissionKey, actionKey: ActionPermissionKey) => {
    const currentForms = userForm.allowedForms || [];
    const currentActions = userForm.allowedActions ?? getActionKeysForForms(currentForms);
    const exists = currentActions.includes(actionKey);

    if (exists) {
      setUserForm({
        ...userForm,
        allowedActions: currentActions.filter((a) => a !== actionKey),
      });
    } else {
      setUserForm({
        ...userForm,
        allowedForms: currentForms.includes(formKey) ? currentForms : [...currentForms, formKey],
        allowedActions: [...currentActions, actionKey],
      });
    }
  };

  const setUserFormAllActions = (formKey: FormPermissionKey, enableAll: boolean) => {
    const currentForms = userForm.allowedForms || [];
    const currentActions = userForm.allowedActions ?? getActionKeysForForms(currentForms);
    const formActionKeys = getActionsForForm(formKey).map((a) => a.key);
    if (enableAll) {
      setUserForm({
        ...userForm,
        allowedForms: currentForms.includes(formKey) ? currentForms : [...currentForms, formKey],
        allowedActions: Array.from(new Set([...currentActions, ...formActionKeys])),
      });
    } else {
      setUserForm({
        ...userForm,
        allowedActions: currentActions.filter((a) => !formActionKeys.includes(a)),
      });
    }
  };

  const handleSubmitUser = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (userForm.name || '').trim();
    const cleanPwd = (userForm.password || '').trim();
    const selectedForms = userForm.allowedForms || [];
    const selectedActions =
      userForm.allowedActions !== undefined
        ? userForm.allowedActions.filter((a) =>
            selectedForms.includes(a.split('.')[0] as FormPermissionKey)
          )
        : getActionKeysForForms(selectedForms);

    if (!cleanName) {
      setUserFormError('Veuillez saisir un nom pour cet utilisateur.');
      return;
    }
    if (!cleanPwd) {
      setUserFormError('Veuillez définir un mot de passe personnel.');
      return;
    }
    if (cleanPwd === (config.superAdminPassword || 'admin').trim()) {
      setUserFormError('Ce mot de passe est réservé au Super Admin.');
      return;
    }
    const depotConflict = depots.find((d) => d.password && d.password.trim() === cleanPwd);
    if (depotConflict) {
      setUserFormError(`Ce mot de passe est déjà utilisé par le dépôt "${depotConflict.name}".`);
      return;
    }
    const userConflict = users.find((u) => u.id !== userForm.id && u.password.trim() === cleanPwd);
    if (userConflict) {
      setUserFormError(`Ce mot de passe est déjà attribué à l'utilisateur "${userConflict.name}".`);
      return;
    }
    if (selectedForms.length === 0) {
      setUserFormError('Sélectionnez au moins un formulaire autorisé pour cet utilisateur.');
      return;
    }

    setUserFormError(null);
    const saved = saveUser({
      id: userForm.id,
      createdAt: userForm.createdAt,
      name: cleanName,
      password: cleanPwd,
      depotId: userForm.depotId || depots[0]?.id || 'depot-1',
      allowedForms: selectedForms,
      allowedActions: selectedActions,
      active: userForm.active !== false,
      notes: userForm.notes?.trim() || '',
    });

    setIsEditingUser(false);
    setSaveSuccessMsg(
      `Accès utilisateur "${saved.name}" enregistré (${saved.allowedForms.length} formulaire(s), ${selectedActions.length} détail(s))`
    );
    setTimeout(() => setSaveSuccessMsg(null), 3500);
  };

  const handleOpenAddDepot = () => {
    const nextIdx = depots.length + 1;
    setDepotFormError(null);
    setShowDepotFormPwd(false);
    setExpandedDepotForms({});
    setDepotForm({
      code: `DEP-${nextIdx}`,
      name: `Dépôt ${nextIdx}`,
      orderPrefix: `CMD-D${nextIdx}`,
      address: '',
      driverName: '',
      vehiclePlate: '',
      password: String(1000 + nextIdx),
      allowedForms: [...ALL_FORM_KEYS],
      allowedActions: [...ALL_ACTION_KEYS],
      isDefault: false,
    });
    setIsEditingDepot(true);
  };

  const handleOpenEditDepot = (depot: Depot) => {
    setDepotFormError(null);
    setShowDepotFormPwd(false);
    setExpandedDepotForms({});
    const forms = depot.allowedForms ? [...depot.allowedForms] : [...ALL_FORM_KEYS];
    const actions =
      depot.allowedActions !== undefined
        ? [...depot.allowedActions]
        : getActionKeysForForms(forms);
    setDepotForm({
      ...depot,
      driverName: depot.driverName || '',
      vehiclePlate: depot.vehiclePlate || '',
      allowedForms: forms,
      allowedActions: actions,
    });
    setIsEditingDepot(true);
  };

  const toggleDepotFormPermission = (key: FormPermissionKey) => {
    const current = depotForm.allowedForms || [...ALL_FORM_KEYS];
    const currentActions = depotForm.allowedActions ?? getActionKeysForForms(current);
    const formActionKeys = getActionsForForm(key).map((a) => a.key);
    const exists = current.includes(key);
    if (exists) {
      setDepotForm({
        ...depotForm,
        allowedForms: current.filter((k) => k !== key),
        allowedActions: currentActions.filter((a) => !formActionKeys.includes(a)),
      });
    } else {
      setDepotForm({
        ...depotForm,
        allowedForms: [...current, key],
        allowedActions: Array.from(new Set([...currentActions, ...formActionKeys])),
      });
      setExpandedDepotForms((prev) => ({ ...prev, [key]: true }));
    }
  };

  const toggleDepotActionPermission = (formKey: FormPermissionKey, actionKey: ActionPermissionKey) => {
    const currentForms = depotForm.allowedForms || [...ALL_FORM_KEYS];
    const currentActions = depotForm.allowedActions ?? getActionKeysForForms(currentForms);
    const exists = currentActions.includes(actionKey);
    if (exists) {
      setDepotForm({
        ...depotForm,
        allowedActions: currentActions.filter((a) => a !== actionKey),
      });
    } else {
      setDepotForm({
        ...depotForm,
        allowedForms: currentForms.includes(formKey) ? currentForms : [...currentForms, formKey],
        allowedActions: [...currentActions, actionKey],
      });
    }
  };

  const handleSubmitDepot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!depotForm.name || !depotForm.orderPrefix) return;

    const cleanPwd = (depotForm.password || '').trim();
    if (!cleanPwd) {
      setDepotFormError('Veuillez définir un mot de passe unique pour ce dépôt.');
      return;
    }
    if (cleanPwd === (config.superAdminPassword || 'admin').trim()) {
      setDepotFormError('Le mot de passe du dépôt doit être différent du mot de passe Super Admin.');
      return;
    }
    const duplicate = depots.find(
      (d) => d.id !== depotForm.id && d.password && d.password.trim() === cleanPwd
    );
    if (duplicate) {
      setDepotFormError(`Ce mot de passe est déjà attribué au dépôt "${duplicate.name}".`);
      return;
    }
    const userConflict = users.find((u) => u.password && u.password.trim() === cleanPwd);
    if (userConflict) {
      setDepotFormError(`Ce mot de passe est déjà utilisé par l'utilisateur "${userConflict.name}".`);
      return;
    }
    const depotAllowedForms = depotForm.allowedForms || [...ALL_FORM_KEYS];
    if (depotAllowedForms.length === 0) {
      setDepotFormError('Sélectionnez au moins un formulaire autorisé pour ce dépôt.');
      return;
    }
    const depotAllowedActions = (
      depotForm.allowedActions ?? getActionKeysForForms(depotAllowedForms)
    ).filter((a) => depotAllowedForms.includes(a.split('.')[0] as FormPermissionKey));

    setDepotFormError(null);
    const saved = saveDepot({
      id: depotForm.id,
      code: (depotForm.code || `DEP-${Date.now().toString().slice(-4)}`).trim().toUpperCase(),
      name: depotForm.name.trim(),
      orderPrefix: depotForm.orderPrefix.trim().toUpperCase(),
      address: depotForm.address?.trim() || '',
      driverName: depotForm.driverName?.trim() || '',
      vehiclePlate: depotForm.vehiclePlate?.trim().toUpperCase() || '',
      password: cleanPwd,
      allowedForms: depotAllowedForms,
      allowedActions: depotAllowedActions,
      isDefault: Boolean(depotForm.isDefault),
    });

    if (depotForm.isDefault || depots.length === 0) {
      setActiveDepotId(saved.id);
    }

    setIsEditingDepot(false);
    setSaveSuccessMsg(`Dépôt "${saved.name}" (${saved.orderPrefix}) sauvegardé avec ses autorisations`);
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 via-slate-850 to-slate-800 border-b border-slate-700 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
              <Settings size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-white uppercase tracking-wider truncate">
                Paramétrage de la Société & Multi-Dépôts
              </h3>
              <p className="text-[10px] text-amber-400 font-semibold truncate">
                Ste Zitouni Frères de commerce · Matricule Fiscal 1854487SPM000
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Success toast notification */}
        {saveSuccessMsg && (
          <div className="px-4 py-2 bg-emerald-950/90 border-b border-emerald-800 text-emerald-200 text-xs font-bold flex items-center gap-2 animate-in slide-in-from-top-1">
            <CheckCircle2 size={14} className="text-emerald-400" />
            <span>{saveSuccessMsg}</span>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex bg-slate-950 px-3 pt-2 border-b border-slate-800 gap-2 shrink-0 overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab('company')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-t-lg transition-all border-t border-x cursor-pointer ${
              activeTab === 'company'
                ? 'bg-slate-900 text-amber-400 border-slate-700 border-b-transparent shadow-sm'
                : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-900/40'
            }`}
          >
            <Building2 size={14} />
            <span>Identité Société</span>
          </button>
          <button
            onClick={() => setActiveTab('depots')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-t-lg transition-all border-t border-x cursor-pointer ${
              activeTab === 'depots'
                ? 'bg-slate-900 text-amber-400 border-slate-700 border-b-transparent shadow-sm'
                : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-900/40'
            }`}
          >
            <Warehouse size={14} />
            <span>Multi-Dépôts ({depots.length})</span>
            <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-amber-500/20 text-amber-300 font-mono">
              Préfixes Commandes
            </span>
          </button>
          <button
            onClick={() => setActiveTab('sequences')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-t-lg transition-all border-t border-x cursor-pointer whitespace-nowrap ${
              activeTab === 'sequences'
                ? 'bg-slate-900 text-amber-400 border-slate-700 border-b-transparent shadow-sm'
                : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-900/40'
            }`}
          >
            <FileSpreadsheet size={14} />
            <span>Séquences</span>
          </button>
          <button
            onClick={() => setActiveTab('security')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-t-lg transition-all border-t border-x cursor-pointer whitespace-nowrap ${
              activeTab === 'security'
                ? 'bg-slate-900 text-emerald-400 border-slate-700 border-b-transparent shadow-sm'
                : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-900/40'
            }`}
          >
            <Users size={14} />
            <span>Utilisateurs &amp; Accès ({users.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('client_balances')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-t-lg transition-all border-t border-x cursor-pointer whitespace-nowrap ${
              activeTab === 'client_balances'
                ? 'bg-slate-900 text-amber-400 border-slate-700 border-b-transparent shadow-sm'
                : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-900/40'
            }`}
          >
            <DollarSign size={14} />
            <span>Anciens Soldes Clients ({clients.length})</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* TAB 1: IDENTITÉ SOCIÉTÉ */}
          {activeTab === 'company' && (
            <form onSubmit={handleSaveCompany} className="space-y-4">
              <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 text-xs text-slate-300 flex items-start gap-2.5">
                <ShieldCheck size={18} className="text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white">Coordonnées Officielles de l'Entreprise</strong>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Ces mentions figurent sur les tickets thermiques 80mm, factures, bons de commande, réceptions et relevés clients.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Raison Sociale / Nom de la Société *
                  </label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400 font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Matricule Fiscal (MF) *
                  </label>
                  <input
                    type="text"
                    required
                    value={companyMF}
                    onChange={(e) => setCompanyMF(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-amber-300 font-mono font-bold focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Téléphones Professionnels *
                  </label>
                  <input
                    type="text"
                    required
                    value={companyPhone}
                    onChange={(e) => setCompanyPhone(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Adresse Complète du Siège
                  </label>
                  <input
                    type="text"
                    value={companyAddress}
                    onChange={(e) => setCompanyAddress(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Email de contact
                  </label>
                  <input
                    type="email"
                    value={companyEmail}
                    onChange={(e) => setCompanyEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Opérateur / Vendeur en service
                  </label>
                  <input
                    type="text"
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Taux de TVA par défaut (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={taxRateDefault}
                    onChange={(e) => setTaxRateDefault(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Devise Monétaire
                  </label>
                  <input
                    type="text"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono font-bold focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Timbre Fiscal Facture par défaut (DT)
                  </label>
                  <input
                    type="number"
                    step="0.100"
                    min={0}
                    value={defaultTimbreFiscal}
                    onChange={(e) => setDefaultTimbreFiscal(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-amber-300 font-mono font-bold focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl flex items-center gap-2 shadow-md shadow-amber-500/20 active:scale-95 transition-all cursor-pointer"
                >
                  <Check size={16} />
                  <span>Enregistrer les coordonnées de la Société</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: MULTI-DÉPÔTS & PRÉFIXES COMMANDES */}
          {activeTab === 'depots' && (
            <div className="space-y-4">
              <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 text-xs text-slate-300 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Warehouse size={18} className="text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-white">Multi-Dépôts sous la Société Zitouni</strong>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Chaque dépôt possède son propre <strong className="text-amber-400">Préfixe Commande</strong> (ex: <code className="text-amber-300 font-mono">CMD-SFAX</code>, <code className="text-amber-300 font-mono">CMD-CAM1</code>).
                      Ce préfixe est injecté dans le numéro de commande et apparaît visiblement sur la facture correspondante et sur le ticket d'impression 80mm.
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleOpenAddDepot}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold rounded-lg flex items-center gap-1.5 shrink-0 shadow-sm cursor-pointer transition-colors"
                >
                  <Plus size={14} />
                  <span>+ Dépôt</span>
                </button>
              </div>

              {/* Active Depot Badge & Fast Selector */}
              <div className="p-3 bg-gradient-to-r from-amber-500/10 to-transparent border border-amber-500/30 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] text-amber-400 uppercase font-black tracking-wider flex items-center gap-1">
                    <CheckCircle2 size={12} />
                    <span>Dépôt Actif Actuellement Sélectionné</span>
                  </div>
                  <div className="text-sm font-black text-white mt-0.5">
                    {activeDepot.name}{' '}
                    <span className="font-mono text-amber-400">[{activeDepot.orderPrefix}]</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Les nouvelles commandes et entrées de stock seront affectées à ce dépôt par défaut.
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[11px] text-slate-400 mr-1">Basculer :</span>
                  <select
                    value={activeDepot.id}
                    onChange={(e) => setActiveDepotId(e.target.value)}
                    className="bg-slate-950 border border-amber-500/50 rounded-lg px-2.5 py-1.5 text-xs font-bold text-amber-300 focus:outline-none cursor-pointer"
                  >
                    {depots.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.orderPrefix})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Depots List */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Liste des Dépôts Enregistrés ({depots.length})
                </div>

                {depots.map((depot) => {
                  const isActive = depot.id === activeDepot.id;
                  const depotOrdersCount = orders.filter((o) => o.depotId === depot.id).length;
                  const depotEntriesCount = stockEntries.filter((e) => e.depotId === depot.id).length;

                  return (
                    <div
                      key={depot.id}
                      className={`p-3 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isActive
                          ? 'bg-slate-900 border-amber-500/50 ring-1 ring-amber-500/20'
                          : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-black text-white">{depot.name}</span>
                          <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded text-[10px] font-mono font-bold">
                            Préfixe : {depot.orderPrefix}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800">
                            {depot.code}
                          </span>
                          {isActive && (
                            <span className="px-2 py-0.5 bg-emerald-950 text-emerald-300 border border-emerald-800 rounded text-[10px] font-extrabold flex items-center gap-1">
                              <CheckCircle2 size={10} /> ACTIF
                            </span>
                          )}
                        </div>

                        {depot.address && (
                          <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-1">
                            <MapPin size={11} className="text-slate-500 shrink-0" />
                            <span className="truncate">{depot.address}</span>
                          </div>
                        )}

                        {(depot.driverName || depot.vehiclePlate) && (
                          <div className="text-[11px] text-sky-300 flex flex-wrap items-center gap-2 mt-1">
                            {depot.driverName && (
                              <span className="flex items-center gap-1 bg-sky-950/60 border border-sky-700/50 px-1.5 py-0.5 rounded text-[10px] font-bold">
                                <User size={10} className="text-sky-400" />
                                <span>Chauffeur : {depot.driverName}</span>
                              </span>
                            )}
                            {depot.vehiclePlate && (
                              <span className="flex items-center gap-1 bg-amber-950/60 border border-amber-700/50 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-amber-300">
                                <Truck size={10} className="text-amber-400" />
                                <span>{depot.vehiclePlate}</span>
                              </span>
                            )}
                          </div>
                        )}

                        <div className="text-[10px] text-slate-400 mt-1 flex flex-wrap items-center gap-2.5">
                          <span>{depotOrdersCount} commande{depotOrdersCount > 1 ? 's' : ''}</span>
                          <span>·</span>
                          <span>{depotEntriesCount} bon{depotEntriesCount > 1 ? 's' : ''} d'entrée</span>
                          <span>·</span>
                          <span className="flex items-center gap-1 text-emerald-300 font-semibold">
                            <KeyRound size={11} />
                            <span>
                              Mot de passe :{' '}
                              <code className="bg-slate-950 px-1.5 py-0.2 rounded border border-slate-800 font-mono">
                                {revealedDepotIds[depot.id] ? (depot.password || 'Non défini') : '••••••'}
                              </code>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedDepotIds((prev) => ({
                                  ...prev,
                                  [depot.id]: !prev[depot.id],
                                }))
                              }
                              className="text-slate-400 hover:text-white ml-0.5 cursor-pointer"
                              title={revealedDepotIds[depot.id] ? 'Masquer' : 'Afficher'}
                            >
                              {revealedDepotIds[depot.id] ? <EyeOff size={11} /> : <Eye size={11} />}
                            </button>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isActive && (
                          <button
                            onClick={() => setActiveDepotId(depot.id)}
                            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg border border-slate-700 cursor-pointer transition-colors"
                            title="Définir ce dépôt comme dépôt actif"
                          >
                            Activer
                          </button>
                        )}
                        <button
                          onClick={() => handleOpenEditDepot(depot)}
                          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
                          title="Modifier les informations et le préfixe commande du dépôt"
                        >
                          <Edit2 size={14} />
                        </button>
                        {depots.length > 1 && (
                          <button
                            onClick={() => {
                              if (window.confirm(`Supprimer le dépôt "${depot.name}" ?`)) {
                                deleteDepot(depot.id);
                              }
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg cursor-pointer"
                            title="Supprimer ce dépôt"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: SÉQUENCES & NUMÉROTATION */}
          {activeTab === 'sequences' && (
            <form onSubmit={handleSaveSequences} className="space-y-4">
              <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 text-xs text-slate-300 flex items-start gap-2.5">
                <FileSpreadsheet size={18} className="text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white">Numérotations Chronologiques & Gestion des Flux</strong>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Chaque Bon d'Entrée en stock s'incrémente chronologiquement (ex: <code className="text-amber-300 font-mono">BE-2026-0001</code>, <code className="text-amber-300 font-mono">BE-2026-0002</code>...).
                    Les factures reçoivent leur numéro séquentiel et intègrent le numéro de commande du dépôt.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Receipt size={14} className="text-amber-400" />
                    <span>Bons d'Entrée (BE) en Stock</span>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Préfixe chronologique des Bons d'Entrée
                    </label>
                    <input
                      type="text"
                      value={bePrefix}
                      onChange={(e) => setBePrefix(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono font-bold focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Prochain numéro généré :{' '}
                    <span className="font-mono text-amber-300 font-bold">
                      {bePrefix}-{String(stockEntries.length + 1).padStart(4, '0')}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Receipt size={14} className="text-blue-400" />
                    <span>Factures Clients</span>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Préfixe chronologique des Factures
                    </label>
                    <input
                      type="text"
                      value={invoicePrefix}
                      onChange={(e) => setInvoicePrefix(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono font-bold focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Prochain numéro généré :{' '}
                    <span className="font-mono text-blue-300 font-bold">
                      {invoicePrefix}-{String(invoices.length + 1).padStart(4, '0')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Policy Toggles */}
              <div className="space-y-2 pt-2">
                <div className="text-xs font-bold text-white">Politique de Déstockage</div>

                <label className="flex items-start gap-2.5 p-3 bg-slate-950/70 border border-slate-800 rounded-xl cursor-pointer hover:border-slate-700 transition-colors">
                  <input
                    type="checkbox"
                    checked={orderDeductStock}
                    onChange={(e) => setOrderDeductStock(e.target.checked)}
                    className="mt-0.5 rounded text-amber-500 focus:ring-amber-500"
                  />
                  <div>
                    <span className="text-xs font-bold text-white block">
                      Déstockage à la prise de Commande (Recommandé)
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Les articles commandés sont réservés et déduits immédiatement du stock physique lors de la validation du bon de commande.
                    </span>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-3 bg-slate-950/70 border border-slate-800 rounded-xl cursor-pointer hover:border-slate-700 transition-colors">
                  <input
                    type="checkbox"
                    checked={invoiceDeductStock}
                    onChange={(e) => setInvoiceDeductStock(e.target.checked)}
                    className="mt-0.5 rounded text-amber-500 focus:ring-amber-500"
                  />
                  <div>
                    <span className="text-xs font-bold text-white block">
                      Déstockage sur Facturation directe comptoir
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Par défaut inactif pour éviter les doubles déstockages lorsque la facture provient d'une commande.
                    </span>
                  </div>
                </label>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl flex items-center gap-2 shadow-md shadow-amber-500/20 active:scale-95 transition-all cursor-pointer"
                >
                  <Check size={16} />
                  <span>Enregistrer les séquences</span>
                </button>
              </div>
            </form>
          )}
          {/* TAB 4: SÉCURITÉ SUPER ADMIN, UTILISATEURS & ACCÈS FORMULAIRES */}
          {activeTab === 'security' && (
            <div className="space-y-4">
              <div className="p-3 bg-emerald-500/10 rounded-xl border border-emerald-500/30 text-xs text-slate-200 flex items-start gap-2.5">
                <ShieldCheck size={18} className="text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white">Super Admin (Base Complète) vs Accès Utilisateurs par Formulaires</strong>
                  <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                    Seul le <strong className="text-amber-300">Super Admin</strong> accède à{' '}
                    <strong className="text-white">toute la base</strong> (tous les dépôts, paramètres, sauvegarde/import JSON et remise à zéro).
                    Pour chaque utilisateur, sélectionnez exactement les <strong className="text-emerald-300">formulaires autorisés</strong> (ex : Commandes, Factures, Règlements).
                  </p>
                </div>
              </div>

              {/* Super Admin Password Form */}
              <form onSubmit={handleSaveSecurity} className="p-3.5 bg-slate-950 rounded-xl border border-amber-500/30 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-amber-400 uppercase tracking-wider">
                    <ShieldCheck size={15} />
                    <span>Mot de Passe Super Admin (Accès Total)</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                    Toute la base
                  </span>
                </div>

                {securityError && (
                  <div className="p-2 bg-rose-950 border border-rose-700 rounded-lg text-rose-200 text-[11px] flex items-center gap-1.5">
                    <AlertCircle size={14} className="text-rose-400 shrink-0" />
                    <span>{securityError}</span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showAdminPwd ? 'text' : 'password'}
                      required
                      value={superAdminPwd}
                      onChange={(e) => {
                        setSuperAdminPwd(e.target.value);
                        if (securityError) setSecurityError(null);
                      }}
                      placeholder="Mot de passe Super Admin..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 pr-10 text-xs font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPwd(!showAdminPwd)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showAdminPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Check size={15} />
                    <span>Mettre à jour</span>
                  </button>
                </div>
              </form>

              {/* Users & Form Permissions Section */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-black text-emerald-400 uppercase tracking-wider">
                      <Users size={15} />
                      <span>Utilisateurs &amp; Accès aux Formulaires ({users.length})</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Créez des comptes utilisateurs et cochez uniquement les formulaires qu'ils peuvent ouvrir.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenAddUser}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-lg cursor-pointer flex items-center gap-1.5 shadow-sm"
                  >
                    <UserPlus size={14} />
                    <span>+ Nouvel Utilisateur</span>
                  </button>
                </div>

                {users.length === 0 ? (
                  <div className="p-4 bg-slate-900/60 border border-dashed border-slate-700 rounded-xl text-center space-y-2">
                    <Users size={24} className="mx-auto text-slate-500" />
                    <div className="text-xs font-bold text-slate-300">
                      Aucun utilisateur personnalisé créé pour l'instant
                    </div>
                    <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                      Cliquez sur <strong className="text-emerald-300">+ Nouvel Utilisateur</strong> pour créer un accès limité (ex : uniquement{' '}
                      <strong className="text-white">Commandes, Factures et Règlements</strong>).
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {users.map((u) => {
                      const uDepot = depots.find((d) => d.id === u.depotId) || depots[0];
                      const isConfirmingDel = confirmDeleteUserId === u.id;

                      return (
                        <div
                          key={u.id}
                          className={`p-3 rounded-xl border transition-all space-y-2 ${
                            u.active
                              ? 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                              : 'bg-slate-900/40 border-rose-900/40 opacity-75'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 flex-wrap">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-black text-white">{u.name}</span>
                                {u.active ? (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700/60 text-[9px] font-bold flex items-center gap-1">
                                    <UserCheck size={10} /> ACTIF
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-700/60 text-[9px] font-bold flex items-center gap-1">
                                    <UserX size={10} /> DÉSACTIVÉ
                                  </span>
                                )}
                                {uDepot && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-950 text-amber-300 border border-slate-700 text-[10px] font-mono font-bold">
                                    {uDepot.name}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2 mt-1.5 text-[11px] text-slate-400">
                                <span className="flex items-center gap-1 text-emerald-300 font-mono">
                                  <KeyRound size={11} />
                                  <span>{revealedUserIds[u.id] ? u.password : '••••••'}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedUserIds((prev) => ({ ...prev, [u.id]: !prev[u.id] }))
                                    }
                                    className="text-slate-400 hover:text-white ml-0.5 cursor-pointer"
                                  >
                                    {revealedUserIds[u.id] ? <EyeOff size={11} /> : <Eye size={11} />}
                                  </button>
                                </span>
                                {u.notes && (
                                  <>
                                    <span>·</span>
                                    <span className="truncate text-slate-400">{u.notes}</span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  saveUser({
                                    ...u,
                                    active: !u.active,
                                  })
                                }
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                  u.active
                                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                                    : 'bg-emerald-900/60 hover:bg-emerald-800 text-emerald-200 border-emerald-700'
                                }`}
                              >
                                {u.active ? 'Désactiver' : 'Activer'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditUser(u)}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold rounded-lg border border-slate-700 cursor-pointer flex items-center gap-1"
                              >
                                <Edit2 size={11} />
                                <span>Droits</span>
                              </button>
                              {isConfirmingDel ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    deleteUser(u.id);
                                    setConfirmDeleteUserId(null);
                                  }}
                                  className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-black rounded-lg cursor-pointer"
                                >
                                  Confirmer
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteUserId(u.id);
                                    setTimeout(() => setConfirmDeleteUserId(null), 3500);
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg cursor-pointer"
                                  title="Supprimer cet utilisateur"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Allowed forms & detail counts chips */}
                          <div className="flex flex-wrap gap-1 pt-1 border-t border-slate-800/80">
                            {ALL_FORM_PERMISSIONS.filter((f) => u.allowedForms.includes(f.key)).map((perm) => {
                              const formActions = getActionsForForm(perm.key);
                              const activeCount =
                                u.allowedActions !== undefined
                                  ? formActions.filter((a) => u.allowedActions!.includes(a.key)).length
                                  : formActions.length;
                              const isPartial = activeCount < formActions.length;
                              return (
                                <span
                                  key={perm.key}
                                  className={`px-2 py-0.5 rounded border text-[10px] font-bold flex items-center gap-1 ${perm.badgeColor}`}
                                >
                                  <span>✓ {perm.shortLabel}</span>
                                  <span
                                    className={`font-mono text-[9px] px-1 rounded ${
                                      isPartial ? 'bg-amber-950/80 text-amber-300' : 'opacity-75'
                                    }`}
                                  >
                                    {activeCount}/{formActions.length}
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Depot passwords quick summary */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    Accès Directs par Mot de Passe Dépôt ({depots.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleOpenAddDepot}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-bold rounded-lg border border-slate-700 cursor-pointer flex items-center gap-1"
                  >
                    <Plus size={12} />
                    <span>Nouveau Dépôt</span>
                  </button>
                </div>

                {depots.map((depot) => {
                  const allowedCount = depot.allowedForms ? depot.allowedForms.length : ALL_FORM_KEYS.length;
                  return (
                    <div
                      key={depot.id}
                      className="p-2.5 bg-slate-950/80 border border-slate-800 rounded-xl flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{depot.name}</div>
                        <div className="text-[10px] font-mono text-amber-400">
                          {depot.code} · {depot.orderPrefix} ·{' '}
                          <span className="text-slate-400">
                            {allowedCount}/{ALL_FORM_KEYS.length} formulaires
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1.5 bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-800 font-mono text-xs text-emerald-300">
                          <KeyRound size={12} className="text-emerald-400" />
                          <span>{revealedDepotIds[depot.id] ? (depot.password || 'Non défini') : '••••••'}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedDepotIds((prev) => ({
                                ...prev,
                                [depot.id]: !prev[depot.id],
                              }))
                            }
                            className="text-slate-400 hover:text-white ml-1 cursor-pointer"
                          >
                            {revealedDepotIds[depot.id] ? <EyeOff size={12} /> : <Eye size={12} />}
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenEditDepot(depot)}
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold rounded-lg border border-slate-700 cursor-pointer"
                        >
                          Modifier
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: SAISIE DES ANCIENS SOLDES CLIENTS (SUPER ADMIN UNIQUEMENT) */}
          {activeTab === 'client_balances' && (
            <div className="space-y-4">
              <div className="p-3 bg-amber-500/10 rounded-xl border border-amber-500/30 text-xs text-amber-100 flex items-start gap-2.5">
                <ShieldCheck size={18} className="text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-amber-300 uppercase tracking-wider">
                    Saisie des Anciens Soldes Clients — Réservé au Super Admin
                  </strong>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Saisissez ou ajustez directement l'ancien solde (solde de départ / créance antérieure) pour tous les clients déjà enregistrés. Chaque modification recalcule instantanément le solde global dû par le client.
                  </p>
                </div>
              </div>

              {/* KPI Summary */}
              {(() => {
                const totalInitBalances = clients.reduce((sum, c) => sum + Number(c.initialBalance || 0), 0);
                const countWithInit = clients.filter((c) => Number(c.initialBalance || 0) > 0).length;
                const totalGlobalDue = clients.reduce((sum, c) => sum + getClientFinancialSummary(c.id).totalDue, 0);
                const modifiedEntries = Object.entries(clientBalanceDrafts).filter(([cid, val]) => {
                  const client = clients.find((c) => c.id === cid);
                  if (!client) return false;
                  const parsed = Math.max(0, Number((parseFloat(val) || 0).toFixed(3)));
                  return Math.abs(parsed - Number((client.initialBalance || 0).toFixed(3))) > 0.0001;
                });

                const filteredClients = clients.filter((c) => {
                  const q = clientBalanceSearch.trim().toLowerCase();
                  const matchesSearch =
                    !q ||
                    c.name.toLowerCase().includes(q) ||
                    (c.company && c.company.toLowerCase().includes(q)) ||
                    c.code.toLowerCase().includes(q) ||
                    (c.phone && c.phone.includes(q)) ||
                    (c.city && c.city.toLowerCase().includes(q));
                  const initBal = Number(c.initialBalance || 0);
                  const matchesFilter =
                    clientBalanceFilter === 'ALL'
                      ? true
                      : clientBalanceFilter === 'WITH_BALANCE'
                      ? initBal > 0
                      : initBal === 0;
                  return matchesSearch && matchesFilter;
                });

                const handleSaveAllModifiedBalances = () => {
                  if (modifiedEntries.length === 0) return;
                  modifiedEntries.forEach(([cid, val]) => {
                    const safeVal = Math.max(0, Number((parseFloat(val) || 0).toFixed(3)));
                    updateClientInitialBalance(cid, safeVal);
                  });
                  setClientBalanceDrafts({});
                  setSaveSuccessMsg(`${modifiedEntries.length} ancien(s) solde(s) client(s) mis à jour avec succès`);
                  setTimeout(() => setSaveSuccessMsg(null), 3500);
                };

                return (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 bg-slate-950 rounded-xl border border-slate-800">
                        <div className="text-[10px] text-slate-400 uppercase font-bold">Clients Saisis</div>
                        <div className="text-sm font-black text-white font-mono mt-0.5">{clients.length}</div>
                        <div className="text-[10px] text-amber-300 font-mono">{countWithInit} avec ancien solde</div>
                      </div>
                      <div className="p-2 bg-slate-950 rounded-xl border border-amber-500/30">
                        <div className="text-[10px] text-slate-400 uppercase font-bold">Total Anciens Soldes</div>
                        <div className="text-sm font-black text-amber-400 font-mono mt-0.5">
                          {formatCurrency(totalInitBalances)}
                        </div>
                        <div className="text-[10px] text-slate-400">Report initial</div>
                      </div>
                      <div className="p-2 bg-slate-950 rounded-xl border border-rose-500/30">
                        <div className="text-[10px] text-slate-400 uppercase font-bold">Créance Globale Dûe</div>
                        <div className="text-sm font-black text-rose-400 font-mono mt-0.5">
                          {formatCurrency(totalGlobalDue)}
                        </div>
                        <div className="text-[10px] text-slate-400">Ancien + Factures - Payé</div>
                      </div>
                    </div>

                    {/* Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="relative flex-1 min-w-[200px]">
                        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={clientBalanceSearch}
                          onChange={(e) => setClientBalanceSearch(e.target.value)}
                          placeholder="Rechercher un client déjà saisi (nom, société, code, tél)..."
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-7 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                        />
                        {clientBalanceSearch && (
                          <button
                            type="button"
                            onClick={() => setClientBalanceSearch('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px]">
                          {[
                            { id: 'ALL', label: `Tous (${clients.length})` },
                            { id: 'WITH_BALANCE', label: `Avec ancien solde (${countWithInit})` },
                            { id: 'ZERO', label: `Sans (${clients.length - countWithInit})` },
                          ].map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setClientBalanceFilter(f.id as 'ALL' | 'WITH_BALANCE' | 'ZERO')}
                              className={`px-2 py-1 rounded font-bold cursor-pointer transition-colors ${
                                clientBalanceFilter === f.id
                                  ? 'bg-amber-500 text-slate-950'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>

                        {modifiedEntries.length > 0 && (
                          <button
                            type="button"
                            onClick={handleSaveAllModifiedBalances}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer"
                          >
                            <Save size={13} />
                            <span>Tout Enregistrer ({modifiedEntries.length})</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Clients List */}
                    {filteredClients.length === 0 ? (
                      <div className="p-8 text-center bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-400">
                        Aucun client déjà saisi ne correspond à votre recherche.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredClients.map((client) => {
                          const summary = getClientFinancialSummary(client.id);
                          const currentInit = Number((client.initialBalance || 0).toFixed(3));
                          const draftVal =
                            clientBalanceDrafts[client.id] !== undefined
                              ? clientBalanceDrafts[client.id]
                              : currentInit.toString();
                          const parsedDraft = Math.max(0, Number((parseFloat(draftVal) || 0).toFixed(3)));
                          const isDirty = Math.abs(parsedDraft - currentInit) > 0.0001;

                          return (
                            <div
                              key={client.id}
                              className={`p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                isDirty
                                  ? 'bg-amber-950/20 border-amber-500/60'
                                  : 'bg-slate-950/90 border-slate-800'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-black text-white">{client.name}</span>
                                  {client.company && (
                                    <span className="text-[11px] text-slate-400">({client.company})</span>
                                  )}
                                  <span className="px-1.5 py-0.2 rounded bg-slate-900 border border-slate-700 text-amber-400 font-mono text-[10px]">
                                    {client.code}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                                  <span>Facturé: <strong className="text-slate-200">{formatCurrency(summary.totalInvoiced)}</strong></span>
                                  <span>Encaissé: <strong className="text-emerald-400">{formatCurrency(summary.totalPaid)}</strong></span>
                                  <span>
                                    Solde global dû:{' '}
                                    <strong className={summary.totalDue > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                                      {formatCurrency(summary.totalDue)}
                                    </strong>
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <div className="relative w-36">
                                  <label className="block text-[9px] font-bold text-amber-300 uppercase mb-0.5">
                                    Ancien Solde ({config.currency})
                                  </label>
                                  <input
                                    type="number"
                                    step="0.001"
                                    min="0"
                                    value={draftVal}
                                    onChange={(e) =>
                                      setClientBalanceDrafts((prev) => ({
                                        ...prev,
                                        [client.id]: e.target.value,
                                      }))
                                    }
                                    className="w-full bg-slate-900 border border-amber-500/50 rounded-lg px-2.5 py-1.5 text-xs font-black text-white font-mono text-right focus:outline-none focus:border-amber-400"
                                  />
                                </div>
                                <button
                                  type="button"
                                  disabled={!isDirty}
                                  onClick={() => {
                                    updateClientInitialBalance(client.id, parsedDraft);
                                    setClientBalanceDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[client.id];
                                      return next;
                                    });
                                    setSaveSuccessMsg(
                                      `Ancien solde de "${client.name}" mis à jour : ${formatCurrency(parsedDraft)}`
                                    );
                                    setTimeout(() => setSaveSuccessMsg(null), 3000);
                                  }}
                                  className="mt-4 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                                >
                                  <Check size={13} />
                                  <span>Enregistrer</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* Modal Depot Form (Création / Modification d'un Dépôt) */}
        {isEditingDepot && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-in fade-in">
              <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700 shrink-0">
                  <div className="flex items-center gap-2">
                    <Warehouse size={16} className="text-amber-400" />
                    <span className="text-xs font-bold text-white uppercase tracking-wider">
                      {depotForm.id ? 'Modifier le Dépôt & Accès' : 'Ajouter un Nouveau Dépôt'}
                    </span>
                  </div>
                  <button
                    onClick={() => setIsEditingDepot(false)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                <form onSubmit={handleSubmitDepot} className="p-4 space-y-3 overflow-y-auto">
                  {depotFormError && (
                    <div className="p-2.5 bg-rose-950 border border-rose-700 rounded-lg text-rose-200 text-[11px] flex items-center gap-1.5">
                      <AlertCircle size={14} className="text-rose-400 shrink-0" />
                      <span>{depotFormError}</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Nom du Dépôt * (ex: Dépôt Central Sfax, Camion 1...)
                    </label>
                    <input
                      type="text"
                      required
                      value={depotForm.name || ''}
                      onChange={(e) => setDepotForm({ ...depotForm, name: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400 font-bold"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Code Dépôt *
                      </label>
                      <input
                        type="text"
                        required
                        value={depotForm.code || ''}
                        onChange={(e) => setDepotForm({ ...depotForm, code: e.target.value.toUpperCase() })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-amber-300 mb-1">
                        Préfixe Commande *
                      </label>
                      <input
                        type="text"
                        required
                        value={depotForm.orderPrefix || ''}
                        onChange={(e) => setDepotForm({ ...depotForm, orderPrefix: e.target.value.toUpperCase() })}
                        className="w-full bg-slate-950 border border-amber-500/50 rounded-lg px-3 py-2 text-xs text-amber-300 font-mono font-black focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-emerald-300 mb-1 flex items-center gap-1">
                      <KeyRound size={12} />
                      <span>Mot de passe d'accès lié à ce dépôt *</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showDepotFormPwd ? 'text' : 'password'}
                        required
                        value={depotForm.password || ''}
                        onChange={(e) => {
                          setDepotForm({ ...depotForm, password: e.target.value });
                          if (depotFormError) setDepotFormError(null);
                        }}
                        placeholder="Ex: 1001, SFAX2026..."
                        className="w-full bg-slate-950 border border-emerald-500/50 rounded-lg px-3 py-2 pr-9 text-xs text-emerald-300 font-mono font-black focus:outline-none focus:border-emerald-400"
                      />
                      <button
                        type="button"
                        onClick={() => setShowDepotFormPwd(!showDepotFormPwd)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      >
                        {showDepotFormPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">
                      La saisie de ce mot de passe ouvrira uniquement ce dépôt et son stock.
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Adresse / Emplacement géographique
                    </label>
                    <input
                      type="text"
                      value={depotForm.address || ''}
                      onChange={(e) => setDepotForm({ ...depotForm, address: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-sky-300 mb-1 flex items-center gap-1">
                        <User size={11} />
                        <span>Nom du Chauffeur</span>
                      </label>
                      <input
                        type="text"
                        value={depotForm.driverName || ''}
                        onChange={(e) => setDepotForm({ ...depotForm, driverName: e.target.value })}
                        placeholder="Ex: Mohamed Ben Ali..."
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-400"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-amber-300 mb-1 flex items-center gap-1">
                        <Truck size={11} />
                        <span>Matricule Véhicule</span>
                      </label>
                      <input
                        type="text"
                        value={depotForm.vehiclePlate || ''}
                        onChange={(e) =>
                          setDepotForm({ ...depotForm, vehiclePlate: e.target.value.toUpperCase() })
                        }
                        placeholder="Ex: 198 TUN 4521"
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-amber-300 font-mono uppercase focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  {/* Formulaires & Détails autorisés pour ce dépôt */}
                  <div className="space-y-1.5 pt-1 border-t border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                        <CheckSquare size={12} className="text-amber-400" />
                        <span>Formulaires &amp; Détails autorisés (mot de passe dépôt)</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDepotForm({
                            ...depotForm,
                            allowedForms: [...ALL_FORM_KEYS],
                            allowedActions: [...ALL_ACTION_KEYS],
                          })
                        }
                        className="text-[10px] text-amber-300 hover:underline font-bold cursor-pointer"
                      >
                        Tout cocher
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {ALL_FORM_PERMISSIONS.map((perm) => {
                        const checked = (depotForm.allowedForms || ALL_FORM_KEYS).includes(perm.key);
                        const formActions = getActionsForForm(perm.key);
                        const currentActions =
                          depotForm.allowedActions ?? getActionKeysForForms(depotForm.allowedForms || ALL_FORM_KEYS);
                        const checkedActionsCount = formActions.filter((a) =>
                          currentActions.includes(a.key)
                        ).length;
                        const isExpanded = Boolean(expandedDepotForms[perm.key]);

                        return (
                          <div
                            key={perm.key}
                            className={`rounded-xl border transition-colors ${
                              checked
                                ? 'bg-emerald-950/30 border-emerald-500/40'
                                : 'bg-slate-950 border-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 p-2">
                              <label className="flex items-center gap-2 text-[11px] cursor-pointer flex-1 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleDepotFormPermission(perm.key)}
                                  className="rounded text-emerald-500 focus:ring-emerald-500"
                                />
                                <span className={`truncate font-bold ${checked ? 'text-white' : 'text-slate-400'}`}>
                                  {perm.shortLabel}
                                </span>
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedDepotForms((prev) => ({
                                    ...prev,
                                    [perm.key]: !prev[perm.key],
                                  }))
                                }
                                className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-amber-300 flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                <span>{checkedActionsCount}/{formActions.length} détails</span>
                                {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                              </button>
                            </div>

                            {isExpanded && (
                              <div className="px-2.5 pb-2 pt-1 border-t border-slate-800/80 grid grid-cols-1 gap-1">
                                {formActions.map((act) => {
                                  const actChecked = currentActions.includes(act.key);
                                  return (
                                    <label
                                      key={act.key}
                                      className="flex items-start gap-2 text-[10px] py-0.5 cursor-pointer text-slate-300 hover:text-white"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={actChecked}
                                        onChange={() => toggleDepotActionPermission(perm.key, act.key)}
                                        className="mt-0.5 rounded text-emerald-500 focus:ring-emerald-500"
                                      />
                                      <span className="leading-snug">
                                        <span className="font-semibold">{act.label}</span>
                                        {act.cancelAction && (
                                          <span className="ml-1 px-1 py-0.2 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[9px] font-bold uppercase">
                                            Annulation
                                          </span>
                                        )}
                                        {act.sensitive && (
                                          <span className="ml-1 text-[9px] text-amber-400 font-bold">[Sensible]</span>
                                        )}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingDepot(false)}
                      className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      className="flex-1 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg transition-colors cursor-pointer"
                    >
                      {depotForm.id ? 'Mettre à jour' : 'Créer le Dépôt'}
                    </button>
                  </div>
                </form>
              </div>
          </div>
        )}

        {/* Modal User Form (Création / Modification d'un Utilisateur & Formulaires) */}
        {isEditingUser && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-in fade-in">
            <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
              <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700 shrink-0">
                <div className="flex items-center gap-2">
                  <UserPlus size={16} className="text-emerald-400" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    {userForm.id ? "Modifier l'Utilisateur & Droits d'Accès" : 'Créer un Utilisateur'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditingUser(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSubmitUser} className="p-4 space-y-3 overflow-y-auto">
                {userFormError && (
                  <div className="p-2.5 bg-rose-950 border border-rose-700 rounded-lg text-rose-200 text-[11px] flex items-center gap-1.5">
                    <AlertCircle size={14} className="text-rose-400 shrink-0" />
                    <span>{userFormError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Nom de l'utilisateur *
                    </label>
                    <input
                      type="text"
                      required
                      value={userForm.name || ''}
                      onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                      placeholder="Ex: Ahmed Vendeur"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-emerald-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-300 mb-1">
                      Mot de passe personnel *
                    </label>
                    <div className="relative">
                      <input
                        type={showUserFormPwd ? 'text' : 'password'}
                        required
                        value={userForm.password || ''}
                        onChange={(e) => {
                          setUserForm({ ...userForm, password: e.target.value });
                          if (userFormError) setUserFormError(null);
                        }}
                        placeholder="Ex: 2026, vendeur1..."
                        className="w-full bg-slate-950 border border-emerald-500/50 rounded-lg px-3 py-2 pr-9 text-xs text-emerald-300 font-mono font-black focus:outline-none focus:border-emerald-400"
                      />
                      <button
                        type="button"
                        onClick={() => setShowUserFormPwd(!showUserFormPwd)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      >
                        {showUserFormPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Dépôt rattaché *
                    </label>
                    <select
                      value={userForm.depotId || depots[0]?.id || 'depot-1'}
                      onChange={(e) => setUserForm({ ...userForm, depotId: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-amber-300 font-bold focus:outline-none focus:border-amber-400"
                    >
                      {depots.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.orderPrefix})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Remarque / Fonction
                    </label>
                    <input
                      type="text"
                      value={userForm.notes || ''}
                      onChange={(e) => setUserForm({ ...userForm, notes: e.target.value })}
                      placeholder="Ex: Camion tournée sud..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-slate-500"
                    />
                  </div>
                </div>

                {/* Quick Presets */}
                <div className="space-y-1.5 pt-1 border-t border-slate-800">
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <span className="text-[11px] font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                      <CheckSquare size={13} className="text-emerald-400" />
                      <span>
                        Formulaires &amp; Détails Autorisés ({(userForm.allowedForms || []).length}/{ALL_FORM_KEYS.length} ·{' '}
                        {(userForm.allowedActions ?? getActionKeysForForms(userForm.allowedForms || [])).length}/
                        {ALL_ACTION_KEYS.length} détails)
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setUserForm({ ...userForm, allowedForms: [], allowedActions: [] })}
                      className="text-[10px] text-slate-400 hover:text-rose-300 font-semibold cursor-pointer"
                    >
                      Tout décocher
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {FORM_PERMISSION_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          const nextActions = preset.actions
                            ? [...preset.actions]
                            : getActionKeysForForms(preset.forms);
                          const exp: Record<string, boolean> = {};
                          preset.forms.forEach((f) => {
                            exp[f] = true;
                          });
                          setExpandedUserForms(exp);
                          setUserForm({
                            ...userForm,
                            allowedForms: [...preset.forms],
                            allowedActions: nextActions,
                          });
                        }}
                        className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[10px] font-bold cursor-pointer transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Forms + Granular Detail Checkboxes List */}
                <div className="space-y-2">
                  {ALL_FORM_PERMISSIONS.map((perm) => {
                    const checked = (userForm.allowedForms || []).includes(perm.key);
                    const formActions = getActionsForForm(perm.key);
                    const currentActions =
                      userForm.allowedActions ?? getActionKeysForForms(userForm.allowedForms || []);
                    const checkedActionsCount = formActions.filter((a) =>
                      currentActions.includes(a.key)
                    ).length;
                    const isExpanded = Boolean(expandedUserForms[perm.key]);

                    return (
                      <div
                        key={perm.key}
                        className={`rounded-xl border transition-all ${
                          checked
                            ? 'bg-emerald-950/30 border-emerald-500/50'
                            : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 p-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleUserFormPermission(perm.key)}
                            className="mt-0.5 rounded text-emerald-500 focus:ring-emerald-500 cursor-pointer"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <label
                                onClick={() => toggleUserFormPermission(perm.key)}
                                className="flex items-center gap-2 cursor-pointer"
                              >
                                <span className={`text-xs font-bold ${checked ? 'text-white' : 'text-slate-300'}`}>
                                  {perm.label}
                                </span>
                                {checked && (
                                  <span className={`px-1.5 py-0.2 rounded border text-[9px] font-bold ${perm.badgeColor}`}>
                                    {checkedActionsCount}/{formActions.length} détails
                                  </span>
                                )}
                              </label>

                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedUserForms((prev) => ({
                                    ...prev,
                                    [perm.key]: !prev[perm.key],
                                  }))
                                }
                                className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-amber-300 flex items-center gap-1 cursor-pointer"
                              >
                                <span>Détails ({checkedActionsCount}/{formActions.length})</span>
                                {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                              </button>
                            </div>
                            <p className="text-[10px] text-slate-400 mt-0.5">{perm.description}</p>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="px-3 pb-2.5 pt-2 border-t border-slate-800/80 bg-slate-950/60 space-y-1.5 rounded-b-xl">
                            <div className="flex items-center justify-between text-[10px] pb-1">
                              <span className="font-bold text-slate-400 uppercase tracking-wider">
                                Autorisations détaillées — {perm.shortLabel}
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setUserFormAllActions(perm.key, true)}
                                  className="text-emerald-400 hover:underline font-bold cursor-pointer"
                                >
                                  Tout autoriser
                                </button>
                                <span className="text-slate-700">|</span>
                                <button
                                  type="button"
                                  onClick={() => setUserFormAllActions(perm.key, false)}
                                  className="text-rose-300 hover:underline font-semibold cursor-pointer"
                                >
                                  Aucun détail (lecture seule)
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {formActions.map((act) => {
                                const actChecked = currentActions.includes(act.key);
                                return (
                                  <label
                                    key={act.key}
                                    className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition-colors ${
                                      actChecked
                                        ? 'bg-slate-900 border-emerald-500/40 text-white'
                                        : 'bg-slate-950 border-slate-800/90 text-slate-400'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={actChecked}
                                      onChange={() => toggleUserActionPermission(perm.key, act.key)}
                                      className="mt-0.5 rounded text-emerald-500 focus:ring-emerald-500 cursor-pointer"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[11px] font-bold flex items-center gap-1 flex-wrap leading-tight">
                                        <span>{act.label}</span>
                                        {act.cancelAction && (
                                          <span className="px-1 py-0.2 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[8px] font-black uppercase">
                                            Annulation
                                          </span>
                                        )}
                                        {act.sensitive && (
                                          <span className="px-1 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[8px] font-black uppercase">
                                            Sensible
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[9px] text-slate-400 mt-0.5 leading-snug">
                                        {act.description}
                                      </div>
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <label className="flex items-center gap-2 p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userForm.active !== false}
                    onChange={(e) => setUserForm({ ...userForm, active: e.target.checked })}
                    className="rounded text-emerald-500 focus:ring-emerald-500"
                  />
                  <span className="font-bold">Compte utilisateur actif</span>
                </label>

                <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[10px] text-amber-200">
                  <strong>Rappel sécurité :</strong> Cet utilisateur n'aura jamais accès aux paramètres société, aux autres dépôts, ni à l'export/import/réinitialisation de la base complète.
                </div>

                <div className="pt-1 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingUser(false)}
                    className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl transition-colors cursor-pointer"
                  >
                    {userForm.id ? 'Enregistrer les Droits' : "Créer l'Utilisateur"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
