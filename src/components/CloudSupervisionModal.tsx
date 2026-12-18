import React, { useMemo, useState } from 'react';
import { useApp, getProductStockInDepot } from '../context/AppContext';
import { formatCurrency, formatDate, isToday } from '../utils/formatters';
import { isProductActive } from '../utils/packaging';
import { ADMIN_OWNER_EMAIL, WORKSPACE_ID } from '../services/firestoreSync';
import {
  FIREBASE_PROJECT_ID,
  FIREBASE_AUTH_DOMAINS_CONSOLE_URL,
  FIREBASE_AUTH_PROVIDERS_CONSOLE_URL,
  FIREBASE_ANDROID_SETTINGS_CONSOLE_URL,
  getCurrentAuthHost,
  getNativeAppSha1,
  isAndroidSha1ErrorMessage,
  isEmailAuthNotEnabledMessage,
  isUnauthorizedDomainMessage,
} from '../firebase';
import {
  Cloud,
  CloudOff,
  RefreshCw,
  Smartphone,
  Activity,
  Mail,
  Plus,
  Trash2,
  X,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Warehouse,
  TrendingUp,
  Banknote,
  Receipt,
  ShoppingCart,
  PackageCheck,
  UploadCloud,
  LogOut,
  LogIn,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
} from 'lucide-react';

interface CloudSupervisionModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ModalTab = 'live' | 'devices' | 'team' | 'sync';

export const CloudSupervisionModal: React.FC<CloudSupervisionModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    isSuperAdmin,
    firebaseUser,
    cloudStatus,
    cloudError,
    lastCloudSyncAt,
    allowedEmails,
    deviceSessions,
    localDeviceId,
    signInWithGoogleCloud,
    signInWithEmailCloud,
    resendCloudVerificationEmail,
    verifyCloudEmailNow,
    sendCloudPasswordReset,
    signOutGoogleCloud,
    pushLocalDatabaseToCloud,
    addAllowedCloudEmail,
    removeAllowedCloudEmail,
    depots,
    products,
    clients,
    orders,
    invoices,
    payments,
    stockEntries,
    stockMovements,
  } = useApp();

  const [tab, setTab] = useState<ModalTab>('live');
  const [selectedDepotFilter, setSelectedDepotFilter] = useState<string>('ALL');
  const [newEmail, setNewEmail] = useState('');
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showEmailCloudForm, setShowEmailCloudForm] = useState(false);
  const [emailCloudMode, setEmailCloudMode] = useState<'signin' | 'signup'>('signin');
  const [cloudEmail, setCloudEmail] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [showCloudPassword, setShowCloudPassword] = useState(false);
  const [canRedirectFallback, setCanRedirectFallback] = useState(false);
  const [nativeSha1, setNativeSha1] = useState('');
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [copiedSha1, setCopiedSha1] = useState(false);
  const [busy, setBusy] = useState(false);

  const currentAuthHost = getCurrentAuthHost();
  const inIframe = typeof window !== 'undefined' && window.self !== window.top;
  const showUnauthorizedDomainHelp =
    !firebaseUser &&
    (isUnauthorizedDomainMessage(cloudError) || isUnauthorizedDomainMessage(actionMsg?.text));
  const detectedSha1 = nativeSha1 || getNativeAppSha1();
  const showAndroidSha1Help =
    !firebaseUser &&
    Boolean(detectedSha1) &&
    (isAndroidSha1ErrorMessage(cloudError) || isAndroidSha1ErrorMessage(actionMsg?.text));
  const showEmailProviderHelp =
    !firebaseUser &&
    (isEmailAuthNotEnabledMessage(cloudError) || isEmailAuthNotEnabledMessage(actionMsg?.text));

  const handleCopyAuthHost = async () => {
    try {
      await navigator.clipboard.writeText(currentAuthHost);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const handleCopySha1 = async () => {
    if (!detectedSha1) return;
    try {
      await navigator.clipboard.writeText(detectedSha1);
      setCopiedSha1(true);
      setTimeout(() => setCopiedSha1(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const liveMetrics = useMemo(() => {
    const filterDepot = (depId?: string) =>
      selectedDepotFilter === 'ALL' || !depId || depId === selectedDepotFilter;

    const todayInvoices = invoices.filter(
      (i) => i.status !== 'CANCELLED' && isToday(i.date) && filterDepot(i.depotId)
    );
    const todayCA = todayInvoices.reduce((s, i) => s + i.totalTTC, 0);

    const todayPayments = payments.filter(
      (p) => isToday(p.date) && filterDepot(p.depotId)
    );
    const todayEncaisse = todayPayments.reduce((s, p) => s + p.amount, 0);
    const todayCash = todayPayments
      .filter((p) => p.method === 'CASH')
      .reduce((s, p) => s + p.amount, 0);

    const todayOrders = orders.filter(
      (o) => o.status !== 'CANCELLED' && isToday(o.date) && filterDepot(o.depotId)
    );
    const activeOrdersCount = orders.filter(
      (o) =>
        o.status !== 'CANCELLED' &&
        o.status !== 'INVOICED' &&
        filterDepot(o.depotId)
    ).length;

    const totalCredits = clients.reduce((s, c) => s + Math.max(0, c.balance || 0), 0);

    const lowStockProducts = products.filter((p) => {
      if (!isProductActive(p)) return false;
      const qty = getProductStockInDepot(p, selectedDepotFilter as string);
      return qty <= (p.minStockAlert || 0);
    });

    return {
      todayInvoicesCount: todayInvoices.length,
      todayCA,
      todayPaymentsCount: todayPayments.length,
      todayEncaisse,
      todayCash,
      todayOrdersCount: todayOrders.length,
      activeOrdersCount,
      totalCredits,
      lowStockCount: lowStockProducts.length,
    };
  }, [invoices, payments, orders, clients, products, selectedDepotFilter]);

  const liveFeed = useMemo(() => {
    type FeedItem = {
      id: string;
      kind: 'INVOICE' | 'PAYMENT' | 'ORDER' | 'ENTRY';
      date: string;
      title: string;
      subtitle: string;
      amountLabel: string;
      depotName: string;
      operator: string;
    };

    const items: FeedItem[] = [];
    const matchDepot = (depId?: string) =>
      selectedDepotFilter === 'ALL' || !depId || depId === selectedDepotFilter;

    invoices.slice(0, 40).forEach((inv) => {
      if (!matchDepot(inv.depotId)) return;
      items.push({
        id: `f-inv-${inv.id}`,
        kind: 'INVOICE',
        date: inv.date,
        title: `Facture ${inv.invoiceNumber}${inv.status === 'CANCELLED' ? ' (ANNULÉE)' : ''}`,
        subtitle: inv.clientName,
        amountLabel: formatCurrency(inv.totalTTC),
        depotName: inv.depotName || 'Dépôt',
        operator: inv.operator || 'Opérateur',
      });
    });

    payments.slice(0, 40).forEach((pay) => {
      if (!matchDepot(pay.depotId)) return;
      const dep = depots.find((d) => d.id === pay.depotId);
      items.push({
        id: `f-pay-${pay.id}`,
        kind: 'PAYMENT',
        date: pay.date,
        title: `Règlement ${pay.paymentNumber} (${pay.method})`,
        subtitle: `${pay.clientName} · ${pay.invoiceNumber}`,
        amountLabel: `+${formatCurrency(pay.amount)}`,
        depotName: dep?.name || 'Dépôt',
        operator: pay.operator || 'Opérateur',
      });
    });

    orders.slice(0, 40).forEach((ord) => {
      if (!matchDepot(ord.depotId)) return;
      items.push({
        id: `f-ord-${ord.id}`,
        kind: 'ORDER',
        date: ord.date,
        title: `Commande ${ord.orderNumber}`,
        subtitle: `${ord.clientName} (${ord.status})`,
        amountLabel: formatCurrency(ord.totalTTC),
        depotName: ord.depotName || 'Dépôt',
        operator: ord.operator || 'Opérateur',
      });
    });

    stockEntries.slice(0, 20).forEach((be) => {
      if (!matchDepot(be.depotId)) return;
      items.push({
        id: `f-be-${be.id}`,
        kind: 'ENTRY',
        date: be.date,
        title: `Bon d'Entrée ${be.entryNumber}`,
        subtitle: be.supplierName || 'Réception Stock',
        amountLabel: `+${be.totalQty} u.`,
        depotName: be.depotName || 'Dépôt',
        operator: be.operator || 'Opérateur',
      });
    });

    return items
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 35);
  }, [invoices, payments, orders, stockEntries, depots, selectedDepotFilter]);

  if (!isOpen) return null;

  const handleGoogleSignIn = async (preferRedirect = false) => {
    setBusy(true);
    setActionMsg(null);
    setCanRedirectFallback(false);
    const res = await signInWithGoogleCloud({ preferRedirect });
    setBusy(false);
    if (res.sha1) {
      setNativeSha1(res.sha1);
    }
    if (!res.ok && res.error) {
      setActionMsg({ type: 'err', text: res.error });
      setCanRedirectFallback(Boolean(res.canFallbackRedirect));
    }
  };

  const handleEmailCloudAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setActionMsg(null);
    const res = await signInWithEmailCloud(cloudEmail, cloudPassword, emailCloudMode);
    setBusy(false);
    if (!res.ok && res.error) {
      setActionMsg({ type: 'err', text: res.error });
    } else if (res.verificationSent) {
      setActionMsg({
        type: 'ok',
        text: `Lien de vérification envoyé à ${cloudEmail.trim().toLowerCase()}. Ouvrez le lien dans votre boîte mail puis cliquez sur « J'ai vérifié ».`,
      });
    }
  };

  const handleForgotCloudPassword = async () => {
    setBusy(true);
    setActionMsg(null);
    const res = await sendCloudPasswordReset(cloudEmail);
    setBusy(false);
    if (res.ok) {
      setActionMsg({
        type: 'ok',
        text: `E-mail de réinitialisation envoyé à ${cloudEmail.trim().toLowerCase()}.`,
      });
    } else if (res.error) {
      setActionMsg({ type: 'err', text: res.error });
    }
  };

  const handleVerifyEmailNow = async () => {
    setBusy(true);
    setActionMsg(null);
    const res = await verifyCloudEmailNow();
    setBusy(false);
    if (res.ok) {
      setActionMsg({ type: 'ok', text: 'Adresse e-mail vérifiée ! Synchronisation Cloud active.' });
    } else if (res.error) {
      setActionMsg({ type: 'err', text: res.error });
    }
  };

  const handleResendVerification = async () => {
    setBusy(true);
    setActionMsg(null);
    const res = await resendCloudVerificationEmail();
    setBusy(false);
    if (res.ok) {
      setActionMsg({ type: 'ok', text: 'Nouvel e-mail de vérification envoyé.' });
    } else if (res.error) {
      setActionMsg({ type: 'err', text: res.error });
    }
  };

  const handlePushLocal = async () => {
    setBusy(true);
    setActionMsg(null);
    const ok = await pushLocalDatabaseToCloud();
    setBusy(false);
    if (ok) {
      setActionMsg({
        type: 'ok',
        text: 'Base locale synchronisée vers le Cloud avec succès. Tous les téléphones connectés reçoivent les mises à jour.',
      });
    } else {
      setActionMsg({
        type: 'err',
        text: 'Impossible d’envoyer les données vers le Cloud. Vérifiez votre connexion Google.',
      });
    }
  };

  const handleAddEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setBusy(true);
    setActionMsg(null);
    const res = await addAllowedCloudEmail(newEmail);
    setBusy(false);
    if (res.ok) {
      setNewEmail('');
      setActionMsg({ type: 'ok', text: 'Email Google autorisé ajouté à la société.' });
    } else {
      setActionMsg({ type: 'err', text: res.error || 'Erreur lors de l’ajout.' });
    }
  };

  const handleRemoveEmail = async (email: string) => {
    setBusy(true);
    setActionMsg(null);
    const res = await removeAllowedCloudEmail(email);
    setBusy(false);
    if (res.ok) {
      setActionMsg({ type: 'ok', text: `Accès retiré pour ${email}.` });
    } else {
      setActionMsg({ type: 'err', text: res.error || 'Erreur lors de la suppression.' });
    }
  };

  const formatRelativeTime = (iso: string) => {
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return `À l'instant (${diffSec}s)`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Il y a ${diffMin} min`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `Il y a ${diffH}h`;
    return formatDate(iso);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950/60 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                cloudStatus === 'synced'
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                  : cloudStatus === 'offline'
                  ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {cloudStatus === 'disconnected' ? <CloudOff size={18} /> : <Cloud size={18} />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-white uppercase tracking-wider truncate flex items-center gap-2">
                <span>Cloud Multi-Téléphones &amp; Supervision</span>
                {cloudStatus === 'synced' && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-bold">
                    TEMPS RÉEL
                  </span>
                )}
              </h3>
              <p className="text-[10px] text-slate-400 truncate">
                Base partagée : <span className="font-mono text-amber-300">{WORKSPACE_ID}</span>
                {lastCloudSyncAt ? ` · Dernière synchro : ${formatDate(lastCloudSyncAt)}` : ''}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Cloud Auth Status Strip */}
        <div className="px-4 py-3 bg-slate-950/80 border-b border-slate-800 space-y-2.5 shrink-0">
          {firebaseUser ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_8px_#34d399]" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                    <span>{firebaseUser.email}</span>
                    {firebaseUser.email?.toLowerCase() === ADMIN_OWNER_EMAIL && (
                      <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[9px] font-black">
                        PROPRIÉTAIRE
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {!firebaseUser.emailVerified
                      ? 'Adresse e-mail non encore vérifiée'
                      : cloudStatus === 'synced'
                      ? 'Synchronisation automatique active sur tous vos appareils'
                      : cloudStatus === 'offline'
                      ? 'Mode hors-ligne : vos saisies seront synchronisées automatiquement au retour du réseau'
                      : cloudStatus === 'connecting'
                      ? 'Connexion à la base Cloud en cours...'
                      : 'Erreur de synchronisation'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto shrink-0">
                {!firebaseUser.emailVerified && (
                  <>
                    <button
                      type="button"
                      onClick={handleVerifyEmailNow}
                      disabled={busy}
                      className="px-2.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw size={12} />
                      <span>J'ai vérifié</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={busy}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold rounded-lg border border-slate-700 cursor-pointer"
                    >
                      Renvoyer
                    </button>
                  </>
                )}
                <button
                  onClick={signOutGoogleCloud}
                  disabled={busy}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-rose-300 text-xs font-bold rounded-lg border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut size={13} />
                  <span>Déconnecter</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="text-xs text-slate-300">
                  <strong className="text-white block">Activer la synchronisation multi-téléphones</strong>
                  <span className="text-[11px] text-slate-400">
                    Connectez votre adresse e-mail directement dans l&apos;app (sans Gmail) ou votre compte Google.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowEmailCloudForm((v) => !v)}
                    disabled={busy}
                    className="px-3.5 py-2 bg-gradient-to-r from-emerald-500 to-emerald-400 hover:from-emerald-400 hover:to-emerald-300 text-slate-950 font-black text-xs rounded-xl flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-60"
                  >
                    <Mail size={14} />
                    <span>Connexion E-mail</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGoogleSignIn(false)}
                    disabled={busy}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <LogIn size={14} />
                    <span>{busy ? 'Connexion...' : 'Google'}</span>
                  </button>
                </div>
              </div>

              {showEmailCloudForm && (
                <form
                  onSubmit={handleEmailCloudAuth}
                  className="p-3 bg-slate-900/90 border border-slate-800 rounded-xl space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => setEmailCloudMode('signin')}
                        className={`px-3 py-1 rounded cursor-pointer ${
                          emailCloudMode === 'signin'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Se connecter
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmailCloudMode('signup')}
                        className={`px-3 py-1 rounded cursor-pointer ${
                          emailCloudMode === 'signup'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Créer un compte
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleForgotCloudPassword}
                      disabled={busy}
                      className="text-[11px] text-slate-400 hover:text-amber-300 underline cursor-pointer"
                    >
                      Mot de passe oublié ?
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="email"
                      required
                      value={cloudEmail}
                      onChange={(e) => setCloudEmail(e.target.value)}
                      placeholder="adresse@societe.tn"
                      className="bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                    />
                    <div className="relative">
                      <input
                        type={showCloudPassword ? 'text' : 'password'}
                        required
                        value={cloudPassword}
                        onChange={(e) => setCloudPassword(e.target.value)}
                        placeholder="Mot de passe (6+ car.)"
                        className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-lg px-3 py-2 pr-8 text-xs text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCloudPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      >
                        {showCloudPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-black text-xs rounded-lg cursor-pointer"
                    >
                      {busy
                        ? 'Connexion...'
                        : emailCloudMode === 'signup'
                        ? 'Créer & Vérifier'
                        : 'Valider la connexion'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Alerts */}
        {((cloudError && cloudError !== actionMsg?.text) ||
          actionMsg ||
          showUnauthorizedDomainHelp ||
          showAndroidSha1Help ||
          showEmailProviderHelp) && (
          <div className="px-4 pt-3 shrink-0 space-y-2">
            {cloudError && cloudError !== actionMsg?.text && (
              <div className="p-2.5 bg-rose-950/90 border border-rose-700 rounded-xl text-rose-200 text-xs flex items-start gap-2">
                <AlertTriangle size={15} className="text-rose-400 shrink-0 mt-0.5" />
                <span className="break-words">{cloudError}</span>
              </div>
            )}
            {actionMsg && (
              <div
                className={`p-2.5 rounded-xl text-xs font-semibold flex flex-col gap-2 border ${
                  actionMsg.type === 'ok'
                    ? 'bg-emerald-950/90 border-emerald-700 text-emerald-200'
                    : 'bg-rose-950/90 border-rose-700 text-rose-200'
                }`}
              >
                <div className="flex items-start gap-2">
                  {actionMsg.type === 'ok' ? (
                    <CheckCircle2 size={15} className="text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle size={15} className="text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <span className="break-words">{actionMsg.text}</span>
                </div>
                {actionMsg.type === 'err' && !firebaseUser && (canRedirectFallback || inIframe) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {canRedirectFallback && (
                      <button
                        type="button"
                        onClick={() => handleGoogleSignIn(true)}
                        disabled={busy}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-black text-[11px] rounded-lg flex items-center gap-1.5 cursor-pointer"
                      >
                        <LogIn size={13} />
                        <span>Connexion directe sans pop-up (Redirection)</span>
                      </button>
                    )}
                    {inIframe && typeof window !== 'undefined' && (
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] rounded-lg flex items-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink size={13} />
                        <span>Ouvrir dans un nouvel onglet pour connecter Google</span>
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
            {showUnauthorizedDomainHelp && (
              <div className="p-3 bg-amber-950/60 border border-amber-500/40 rounded-xl text-[11px] text-amber-100 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-black text-amber-300 uppercase tracking-wide">
                    Autoriser « {currentAuthHost} » dans Firebase (1 seule fois)
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10px] text-amber-300">
                    {FIREBASE_PROJECT_ID}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed">
                  L’APK Android et les versions compilées s’exécutent sur <code className="px-1 py-0.5 bg-slate-950 rounded font-mono text-amber-300">{currentAuthHost}</code>. Ajoutez ce domaine dans :{' '}
                  <strong>Authentication → Paramètres (Settings) → Domaines autorisés</strong>, puis réessayez.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyAuthHost}
                    className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy size={12} />
                    <span>{copiedDomain ? `Copié (${currentAuthHost}) !` : `Copier « ${currentAuthHost} »`}</span>
                  </button>
                  <a
                    href={FIREBASE_AUTH_DOMAINS_CONSOLE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink size={12} />
                    <span>Ouvrir Firebase Console</span>
                  </a>
                </div>
                <p className="text-[10px] text-slate-400">
                  Astuce : l’application continue de fonctionner 100% hors-ligne localement même sans connexion Google Cloud.
                </p>
              </div>
            )}
            {showAndroidSha1Help && (
              <div className="p-3 bg-amber-950/60 border border-amber-500/40 rounded-xl text-[11px] text-amber-100 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-black text-amber-300 uppercase tracking-wide">
                    Ajouter l’empreinte SHA-1 de cet APK (1 seule fois)
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10px] text-amber-300">
                    {FIREBASE_PROJECT_ID}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed">
                  Dans Firebase Console : <strong>Paramètres du projet → Vos applications → Application Android tn.zitouni.stockpda → Ajouter une empreinte</strong>, collez ce SHA-1 :
                </p>
                <code className="block px-2.5 py-1.5 bg-slate-950 rounded-lg font-mono text-[11px] text-amber-300 break-all select-all border border-slate-800">
                  {detectedSha1}
                </code>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopySha1}
                    className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy size={12} />
                    <span>{copiedSha1 ? 'SHA-1 Copié !' : 'Copier SHA-1'}</span>
                  </button>
                  <a
                    href={FIREBASE_ANDROID_SETTINGS_CONSOLE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink size={12} />
                    <span>Ouvrir Firebase Console</span>
                  </a>
                </div>
              </div>
            )}
            {showEmailProviderHelp && (
              <div className="p-3 bg-amber-950/60 border border-amber-500/40 rounded-xl text-[11px] text-amber-100 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-black text-amber-300 uppercase tracking-wide">
                    Activer « E-mail / Mot de passe » dans Firebase (1 seule fois)
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10px] text-amber-300">
                    {FIREBASE_PROJECT_ID}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed">
                  Pour utiliser une adresse e-mail sans Gmail, activez <strong>E-mail/Mot de passe</strong> dans{' '}
                  <strong>Authentication → Sign-in method</strong> sur Firebase Console :
                </p>
                <a
                  href={FIREBASE_AUTH_PROVIDERS_CONSOLE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink size={12} />
                  <span>Activer dans Firebase Console</span>
                </a>
              </div>
            )}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex bg-slate-950 px-3 pt-2 border-b border-slate-800 gap-1.5 overflow-x-auto scrollbar-none shrink-0">
          {isSuperAdmin && (
            <button
              onClick={() => setTab('live')}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-t-lg border-t border-x whitespace-nowrap cursor-pointer ${
                tab === 'live'
                  ? 'bg-slate-900 text-emerald-400 border-slate-700 border-b-transparent'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              <Activity size={14} />
              <span>Supervision Temps Réel</span>
            </button>
          )}
          <button
            onClick={() => setTab('devices')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-t-lg border-t border-x whitespace-nowrap cursor-pointer ${
              tab === 'devices'
                ? 'bg-slate-900 text-amber-400 border-slate-700 border-b-transparent'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <Smartphone size={14} />
            <span>Téléphones ({deviceSessions.length})</span>
          </button>
          {isSuperAdmin && (
            <button
              onClick={() => setTab('team')}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-t-lg border-t border-x whitespace-nowrap cursor-pointer ${
                tab === 'team'
                  ? 'bg-slate-900 text-amber-400 border-slate-700 border-b-transparent'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              <Mail size={14} />
              <span>Comptes Google ({allowedEmails.length})</span>
            </button>
          )}
          {isSuperAdmin && (
            <button
              onClick={() => setTab('sync')}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-t-lg border-t border-x whitespace-nowrap cursor-pointer ${
                tab === 'sync'
                  ? 'bg-slate-900 text-blue-400 border-slate-700 border-b-transparent'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              <UploadCloud size={14} />
              <span>Synchronisation</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* TAB LIVE SUPERVISION (SUPER ADMIN) */}
          {tab === 'live' && isSuperAdmin && (
            <div className="space-y-4">
              {/* Depot filter */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                  <ShieldCheck size={15} className="text-amber-400" />
                  <span>Vue Globale à Distance (Super Admin)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Warehouse size={13} className="text-amber-400" />
                  <select
                    value={selectedDepotFilter}
                    onChange={(e) => setSelectedDepotFilter(e.target.value)}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-amber-300 focus:outline-none cursor-pointer"
                  >
                    <option value="ALL">Tous les dépôts ({depots.length})</option>
                    {depots.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} [{d.orderPrefix}]
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Live KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                  <div className="text-[10px] text-slate-400 flex items-center gap-1 font-semibold">
                    <Receipt size={12} className="text-emerald-400" />
                    <span>CA Aujourd'hui</span>
                  </div>
                  <div className="text-sm font-black text-emerald-300 mt-1 font-mono">
                    {formatCurrency(liveMetrics.todayCA)}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {liveMetrics.todayInvoicesCount} facture(s)
                  </div>
                </div>

                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                  <div className="text-[10px] text-slate-400 flex items-center gap-1 font-semibold">
                    <Banknote size={12} className="text-amber-400" />
                    <span>Encaissé Jour</span>
                  </div>
                  <div className="text-sm font-black text-amber-300 mt-1 font-mono">
                    {formatCurrency(liveMetrics.todayEncaisse)}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Espèces : {formatCurrency(liveMetrics.todayCash)}
                  </div>
                </div>

                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                  <div className="text-[10px] text-slate-400 flex items-center gap-1 font-semibold">
                    <ShoppingCart size={12} className="text-blue-400" />
                    <span>Commandes Jour</span>
                  </div>
                  <div className="text-sm font-black text-blue-300 mt-1 font-mono">
                    {liveMetrics.todayOrdersCount}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    En cours : {liveMetrics.activeOrdersCount}
                  </div>
                </div>

                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                  <div className="text-[10px] text-slate-400 flex items-center gap-1 font-semibold">
                    <TrendingUp size={12} className="text-rose-400" />
                    <span>Crédits &amp; Stock</span>
                  </div>
                  <div className="text-sm font-black text-rose-300 mt-1 font-mono">
                    {formatCurrency(liveMetrics.totalCredits)}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {liveMetrics.lowStockCount} alerte(s) stock
                  </div>
                </div>
              </div>

              {/* Live Activity Feed */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                    Activité Récente en Temps Réel ({liveFeed.length})
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Stock Mov. : {stockMovements.length}
                  </span>
                </div>

                {liveFeed.length === 0 ? (
                  <div className="p-6 text-center bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-400">
                    Aucune opération enregistrée pour ce filtre.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                    {liveFeed.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 bg-slate-950/90 border border-slate-800 rounded-xl flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-1.5 py-0.2 rounded text-[9px] font-black ${
                                item.kind === 'INVOICE'
                                  ? 'bg-blue-500/20 text-blue-300'
                                  : item.kind === 'PAYMENT'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : item.kind === 'ORDER'
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-purple-500/20 text-purple-300'
                              }`}
                            >
                              {item.kind === 'INVOICE'
                                ? 'FACTURE'
                                : item.kind === 'PAYMENT'
                                ? 'ENCAISS.'
                                : item.kind === 'ORDER'
                                ? 'COMMANDE'
                                : 'ENTRÉE'}
                            </span>
                            <span className="text-xs font-bold text-white truncate">
                              {item.title}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate mt-0.5">
                            {item.subtitle} · <span className="text-amber-300">{item.depotName}</span> ({item.operator})
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-black text-white">
                            {item.amountLabel}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {formatRelativeTime(item.date)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB DEVICES */}
          {(tab === 'devices' || (!isSuperAdmin && tab === 'live')) && (
            <div className="space-y-3">
              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl text-xs text-slate-300">
                <strong className="text-white">Téléphones &amp; Terminaux Synchronisés</strong>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Chaque appareil connecté avec Google Cloud apparaît ici avec son dépôt actif, son opérateur et son état en direct.
                </p>
              </div>

              {deviceSessions.length === 0 ? (
                <div className="p-6 text-center bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-400">
                  {firebaseUser
                    ? 'Enregistrement de cet appareil en cours...'
                    : 'Connectez Google Cloud ci-dessus pour détecter les téléphones en temps réel.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {deviceSessions.map((dev) => {
                    const isSelf = dev.id === localDeviceId;
                    const ageSec = Math.floor((Date.now() - new Date(dev.lastSeenAt).getTime()) / 1000);
                    const isLiveNow = dev.isOnline && ageSec < 120;
                    return (
                      <div
                        key={dev.id}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                          isSelf
                            ? 'bg-emerald-950/20 border-emerald-700/60'
                            : 'bg-slate-950 border-slate-800'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              isLiveNow
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            <Smartphone size={16} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-black text-white">
                                {dev.deviceLabel || 'Terminal'} ({dev.deviceSerial})
                              </span>
                              {isSelf && (
                                <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold">
                                  CET APPAREIL
                                </span>
                              )}
                              <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 text-[9px] font-bold">
                                {dev.accessRole}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-300 mt-0.5 truncate">
                              Dépôt : <strong className="text-amber-300">{dev.depotName}</strong> · Opérateur : {dev.operatorName}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {dev.userEmail} · {dev.platform}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`text-[10px] font-bold flex items-center justify-end gap-1 ${
                              isLiveNow ? 'text-emerald-400' : 'text-slate-400'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${
                                isLiveNow ? 'bg-emerald-400' : 'bg-slate-500'
                              }`}
                            />
                            <span>{isLiveNow ? 'En ligne' : 'Hors ligne'}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5 justify-end">
                            <Clock size={10} />
                            <span>{formatRelativeTime(dev.lastSeenAt)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB TEAM EMAILS */}
          {tab === 'team' && isSuperAdmin && (
            <div className="space-y-4">
              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl text-xs text-slate-300">
                <strong className="text-white">Comptes E-mail autorisés sur plusieurs téléphones</strong>
                <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                  Option 1 (le plus simple) : connectez <strong>{ADMIN_OWNER_EMAIL}</strong> sur chaque téléphone, puis verrouillez chaque téléphone avec son mot de passe Dépôt ou Utilisateur.
                  <br />
                  Option 2 : si un chauffeur/vendeur utilise sa propre adresse e-mail sur son téléphone, ajoutez son adresse ci-dessous.
                </p>
              </div>

              <form onSubmit={handleAddEmail} className="flex gap-2">
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="vendeur.depot@gmail.com"
                  className="flex-1 bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !firebaseUser}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Plus size={14} />
                  <span>Autoriser</span>
                </button>
              </form>

              <div className="space-y-2">
                {allowedEmails.map((email) => {
                  const isOwner = email.toLowerCase() === ADMIN_OWNER_EMAIL;
                  return (
                    <div
                      key={email}
                      className="p-2.5 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Mail size={14} className={isOwner ? 'text-amber-400' : 'text-emerald-400'} />
                        <span className="text-xs font-mono text-white truncate">{email}</span>
                        {isOwner && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">
                            SUPER ADMIN
                          </span>
                        )}
                      </div>
                      {!isOwner && (
                        <button
                          onClick={() => handleRemoveEmail(email)}
                          disabled={busy}
                          className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg cursor-pointer"
                          title="Retirer l'accès Cloud"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB SYNC */}
          {tab === 'sync' && isSuperAdmin && (
            <div className="space-y-4">
              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl text-xs text-slate-300 space-y-2">
                <div className="flex items-center gap-2 text-white font-bold">
                  <PackageCheck size={16} className="text-blue-400" />
                  <span>État de la base locale prête à synchroniser</span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800">
                    Articles: <strong className="text-amber-300">{products.length}</strong>
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800">
                    Clients: <strong className="text-amber-300">{clients.length}</strong>
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800">
                    Factures: <strong className="text-emerald-300">{invoices.length}</strong>
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800">
                    Règlements: <strong className="text-emerald-300">{payments.length}</strong>
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800">
                    Commandes: <strong className="text-blue-300">{orders.length}</strong>
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800">
                    Bons Entrée: <strong className="text-purple-300">{stockEntries.length}</strong>
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800">
                    Dépôts: <strong className="text-white">{depots.length}</strong>
                  </div>
                </div>
              </div>

              <button
                onClick={handlePushLocal}
                disabled={busy || !firebaseUser}
                className="w-full py-3 bg-gradient-to-r from-blue-600 to-emerald-600 hover:from-blue-500 hover:to-emerald-500 disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <RefreshCw size={15} className={busy ? 'animate-spin' : ''} />
                <span>
                  {busy ? 'Synchronisation en cours...' : 'Envoyer Base Locale → Cloud (Tous Téléphones)'}
                </span>
              </button>
              <p className="text-[11px] text-slate-400 text-center">
                Utilisez ce bouton si vous venez d'importer une sauvegarde JSON ou si ce téléphone contenait des données locales avant la connexion Cloud.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
