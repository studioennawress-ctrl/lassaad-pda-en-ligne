import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { APP_VERSION, APP_CREATOR } from '../utils/appVersion';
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
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  Warehouse,
  KeyRound,
  AlertCircle,
  ArrowRight,
  X,
  Cloud,
  CheckCircle2,
  Copy,
  ExternalLink,
  LogOut,
  Mail,
  RefreshCw,
} from 'lucide-react';

interface DepotAuthModalProps {
  isOpen: boolean;
  canDismiss?: boolean;
  onClose?: () => void;
}

export const DepotAuthModal: React.FC<DepotAuthModalProps> = ({
  isOpen,
  canDismiss = false,
  onClose,
}) => {
  const {
    config,
    authenticateWithPassword,
    firebaseUser,
    cloudStatus,
    cloudError,
    signInWithGoogleCloud,
    signInWithEmailCloud,
    resendCloudVerificationEmail,
    verifyCloudEmailNow,
    sendCloudPasswordReset,
    signOutGoogleCloud,
  } = useApp();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cloudInfoMsg, setCloudInfoMsg] = useState<string | null>(null);
  const [showEmailCloudForm, setShowEmailCloudForm] = useState(false);
  const [emailCloudMode, setEmailCloudMode] = useState<'signin' | 'signup'>('signin');
  const [cloudEmail, setCloudEmail] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [showCloudPassword, setShowCloudPassword] = useState(false);
  const [canRedirectFallback, setCanRedirectFallback] = useState(false);
  const [nativeSha1, setNativeSha1] = useState('');
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [copiedSha1, setCopiedSha1] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);

  if (!isOpen) return null;

  const currentAuthHost = getCurrentAuthHost();
  const inIframe = typeof window !== 'undefined' && window.self !== window.top;
  const showUnauthorizedDomainHelp = !firebaseUser && isUnauthorizedDomainMessage(errorMsg);
  const detectedSha1 = nativeSha1 || getNativeAppSha1();
  const showAndroidSha1Help = !firebaseUser && Boolean(detectedSha1) && isAndroidSha1ErrorMessage(errorMsg);
  const showEmailProviderHelp =
    !firebaseUser && isEmailAuthNotEnabledMessage(errorMsg || cloudError);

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

  const isDefaultAdminPwd = !config.superAdminPassword || config.superAdminPassword === 'admin';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = authenticateWithPassword(password);
    if (res.ok) {
      setPassword('');
      setErrorMsg(null);
      if (onClose) onClose();
    } else {
      setErrorMsg(res.error || 'Mot de passe incorrect.');
    }
  };

  const handleConnectCloud = async (preferRedirect = false) => {
    setCloudBusy(true);
    setErrorMsg(null);
    setCloudInfoMsg(null);
    setCanRedirectFallback(false);
    const res = await signInWithGoogleCloud({ preferRedirect });
    setCloudBusy(false);
    if (res.sha1) {
      setNativeSha1(res.sha1);
    }
    if (!res.ok && res.error) {
      setErrorMsg(res.error);
      setCanRedirectFallback(Boolean(res.canFallbackRedirect));
    }
  };

  const handleEmailCloudAuth = async () => {
    setCloudBusy(true);
    setErrorMsg(null);
    setCloudInfoMsg(null);
    const res = await signInWithEmailCloud(cloudEmail, cloudPassword, emailCloudMode);
    setCloudBusy(false);
    if (!res.ok && res.error) {
      setErrorMsg(res.error);
    } else if (res.verificationSent) {
      setCloudInfoMsg(
        `Lien de confirmation envoyé à ${cloudEmail.trim().toLowerCase()}. Ouvrez le lien dans votre boîte mail puis cliquez sur « J'ai vérifié ».`
      );
    }
  };

  const handleForgotCloudPassword = async () => {
    setCloudBusy(true);
    setErrorMsg(null);
    setCloudInfoMsg(null);
    const res = await sendCloudPasswordReset(cloudEmail);
    setCloudBusy(false);
    if (res.ok) {
      setCloudInfoMsg(`E-mail de réinitialisation envoyé à ${cloudEmail.trim().toLowerCase()}.`);
    } else if (res.error) {
      setErrorMsg(res.error);
    }
  };

  const handleVerifyNow = async () => {
    setCloudBusy(true);
    setErrorMsg(null);
    setCloudInfoMsg(null);
    const res = await verifyCloudEmailNow();
    setCloudBusy(false);
    if (!res.ok && res.error) {
      setErrorMsg(res.error);
    } else if (res.ok) {
      setCloudInfoMsg('Adresse e-mail vérifiée ! Synchronisation Cloud activée.');
    }
  };

  const handleResendVerification = async () => {
    setCloudBusy(true);
    setErrorMsg(null);
    setCloudInfoMsg(null);
    const res = await resendCloudVerificationEmail();
    setCloudBusy(false);
    if (res.ok) {
      setCloudInfoMsg('Nouvel e-mail de vérification envoyé.');
    } else if (res.error) {
      setErrorMsg(res.error);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/95 backdrop-blur-md animate-in fade-in">
      <div className="relative w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh] overflow-y-auto">
        {/* Top Industrial Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-slate-850 to-slate-800 border-b border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 font-black flex items-center justify-center shadow-lg shadow-amber-500/20 text-sm font-mono shrink-0">
              SZ
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-white tracking-tight truncate flex items-center gap-1.5">
                <span className="truncate">{config.companyName || 'Ste Zitouni Frères de commerce'}</span>
                <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono text-[9px] font-bold shrink-0">
                  v{APP_VERSION}
                </span>
              </h2>
              <p className="text-[10px] text-amber-400 font-semibold">
                MF : {config.companyMF || '1854487SPM000'} · Accès Multi-Dépôts
              </p>
            </div>
          </div>
          {canDismiss && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 cursor-pointer"
              title="Annuler"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="text-center space-y-1.5">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
              <Lock size={24} />
            </div>
            <h3 className="text-base font-black text-white uppercase tracking-wide">
              Connexion Sécurisée
            </h3>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Saisissez votre mot de passe pour accéder à votre espace :
            </p>
          </div>

          {/* Access Modes Explanation */}
          <div className="grid grid-cols-2 gap-2 text-[10px]">
            <div className="p-2.5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-1">
              <div className="flex items-center gap-1 text-emerald-400 font-bold">
                <Warehouse size={12} />
                <span>Utilisateur / Dépôt</span>
              </div>
              <p className="text-slate-400 leading-snug">
                Accès limité au dépôt lié et aux formulaires autorisés.
              </p>
            </div>
            <div className="p-2.5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-1">
              <div className="flex items-center gap-1 text-amber-400 font-bold">
                <ShieldCheck size={12} />
                <span>Super Admin</span>
              </div>
              <p className="text-slate-400 leading-snug">
                Accès complet à toute la base, dépôts &amp; supervision Cloud.
              </p>
            </div>
          </div>

          {/* Password Field */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
              <KeyRound size={13} className="text-amber-400" />
              <span>Mot de passe Utilisateur, Dépôt ou Super Admin</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoFocus
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) {
                    setErrorMsg(null);
                    setCanRedirectFallback(false);
                  }
                }}
                placeholder="Saisissez votre mot de passe..."
                className="w-full bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-xl px-3.5 py-2.5 pr-10 text-sm font-mono font-bold text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 cursor-pointer"
                title={showPassword ? 'Masquer' : 'Afficher'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* Error Feedback */}
          {errorMsg && (
            <div className="p-2.5 bg-rose-950/90 border border-rose-700 rounded-xl text-rose-200 text-xs font-semibold flex flex-col gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle size={15} className="text-rose-400 shrink-0 mt-0.5" />
                <span className="break-words">{errorMsg}</span>
              </div>
              {!firebaseUser && (canRedirectFallback || inIframe) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {canRedirectFallback && (
                    <button
                      type="button"
                      onClick={() => handleConnectCloud(true)}
                      disabled={cloudBusy}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-black text-[11px] rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      <Cloud size={13} />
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
                      <ExternalLink size={12} />
                      <span>Ouvrir dans un nouvel onglet</span>
                    </a>
                  )}
                </div>
              )}
              {showUnauthorizedDomainHelp && (
                <div className="p-2.5 bg-amber-950/70 border border-amber-500/40 rounded-lg text-[10px] font-normal text-amber-100 space-y-1.5">
                  <div className="font-bold text-amber-300">
                    Autoriser « {currentAuthHost} » (projet {FIREBASE_PROJECT_ID})
                  </div>
                  <p className="text-slate-200 leading-relaxed">
                    Dans Firebase Console : <strong>Authentication → Paramètres → Domaines autorisés</strong>, ajoutez{' '}
                    <code className="px-1 bg-slate-950 rounded font-mono text-amber-300">{currentAuthHost}</code> (une seule fois).
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyAuthHost}
                      className="px-2 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 font-bold rounded flex items-center gap-1 cursor-pointer"
                    >
                      <Copy size={11} />
                      <span>{copiedDomain ? 'Copié !' : `Copier « ${currentAuthHost} »`}</span>
                    </button>
                    <a
                      href={FIREBASE_AUTH_DOMAINS_CONSOLE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink size={11} />
                      <span>Ouvrir Firebase Console</span>
                    </a>
                  </div>
                </div>
              )}
              {showAndroidSha1Help && (
                <div className="p-2.5 bg-amber-950/70 border border-amber-500/40 rounded-lg text-[10px] font-normal text-amber-100 space-y-1.5">
                  <div className="font-bold text-amber-300">
                    Ajouter cette empreinte SHA-1 dans Firebase ({FIREBASE_PROJECT_ID})
                  </div>
                  <p className="text-slate-200 leading-relaxed">
                    Dans Firebase Console : <strong>Paramètres du projet → Vos applications → tn.zitouni.stockpda → Ajouter une empreinte</strong> :
                  </p>
                  <code className="block px-2 py-1 bg-slate-950 rounded font-mono text-[10px] text-amber-300 break-all select-all">
                    {detectedSha1}
                  </code>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopySha1}
                      className="px-2 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 font-bold rounded flex items-center gap-1 cursor-pointer"
                    >
                      <Copy size={11} />
                      <span>{copiedSha1 ? 'SHA-1 Copié !' : 'Copier SHA-1'}</span>
                    </button>
                    <a
                      href={FIREBASE_ANDROID_SETTINGS_CONSOLE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink size={11} />
                      <span>Ouvrir Firebase Console</span>
                    </a>
                  </div>
                </div>
              )}
              {showEmailProviderHelp && (
                <div className="p-2.5 bg-amber-950/70 border border-amber-500/40 rounded-lg text-[10px] font-normal text-amber-100 space-y-1.5">
                  <div className="font-bold text-amber-300">
                    Activer « E-mail / Mot de passe » dans Firebase ({FIREBASE_PROJECT_ID})
                  </div>
                  <p className="text-slate-200 leading-relaxed">
                    Ouvrez Firebase Console → <strong>Authentication → Sign-in method → Ajouter un fournisseur → E-mail/Mot de passe</strong> et activez-le (1 seule fois).
                  </p>
                  <a
                    href={FIREBASE_AUTH_PROVIDERS_CONSOLE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex px-2 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded items-center gap-1 cursor-pointer"
                  >
                    <ExternalLink size={11} />
                    <span>Activer dans Firebase Console</span>
                  </a>
                </div>
              )}
            </div>
          )}

          {cloudInfoMsg && (
            <div className="p-2.5 bg-emerald-950/80 border border-emerald-700 rounded-xl text-emerald-200 text-xs flex items-start gap-2">
              <CheckCircle2 size={15} className="text-emerald-400 shrink-0 mt-0.5" />
              <span className="break-words">{cloudInfoMsg}</span>
            </div>
          )}

          {/* First-time Super Admin Default Hint */}
          {isDefaultAdminPwd && (
            <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-200 leading-relaxed">
              <strong>Premier démarrage :</strong> mot de passe Super Admin par défaut :{' '}
              <code className="px-1.5 py-0.5 bg-slate-950 text-amber-300 rounded font-mono font-bold">
                admin
              </code>
              . Modifiable à tout moment dans <strong>Paramètres</strong>.
            </div>
          )}

          <button
            type="submit"
            className="w-full py-3 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 active:scale-98 transition-all cursor-pointer"
          >
            <span>Déverrouiller l'Accès</span>
            <ArrowRight size={16} />
          </button>

          {/* Cloud Multi-Phone Sync Link */}
          <div className="pt-2 border-t border-slate-800 space-y-2">
            {firebaseUser ? (
              <div
                className={`p-2.5 rounded-xl border space-y-1.5 text-[11px] ${
                  cloudStatus === 'synced'
                    ? 'bg-emerald-950/40 border-emerald-700/50 text-emerald-200'
                    : cloudStatus === 'error'
                    ? 'bg-rose-950/60 border-rose-700/70 text-rose-200'
                    : 'bg-amber-950/40 border-amber-700/50 text-amber-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {cloudStatus === 'synced' ? (
                      <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                    ) : cloudStatus === 'error' ? (
                      <AlertCircle size={14} className="text-rose-400 shrink-0" />
                    ) : (
                      <Cloud size={14} className="text-amber-400 shrink-0 animate-pulse" />
                    )}
                    <div className="min-w-0">
                      <div className="font-bold truncate">
                        Cloud : {firebaseUser.email}
                      </div>
                      <div className="text-[10px] opacity-85">
                        {!firebaseUser.emailVerified
                          ? 'E-mail en attente de vérification'
                          : cloudStatus === 'synced'
                          ? 'Base synchronisée entre téléphones'
                          : cloudStatus === 'offline'
                          ? 'Mode hors-ligne : synchronisation en attente'
                          : cloudStatus === 'error'
                          ? 'Erreur de connexion Firestore'
                          : 'Connexion à la base Cloud en cours...'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => signOutGoogleCloud()}
                    className="px-2 py-1 rounded bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300 flex items-center gap-1 shrink-0 cursor-pointer"
                    title="Déconnecter ce compte Cloud"
                  >
                    <LogOut size={11} />
                    <span>Sortir</span>
                  </button>
                </div>
                {!firebaseUser.emailVerified && (
                  <div className="pt-1.5 border-t border-rose-800/50 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={handleVerifyNow}
                      disabled={cloudBusy}
                      className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[10px] rounded flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw size={11} />
                      <span>J'ai vérifié (Actualiser)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={cloudBusy}
                      className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-[10px] rounded cursor-pointer"
                    >
                      Renvoyer l'e-mail
                    </button>
                  </div>
                )}
                {cloudStatus === 'error' && cloudError && (
                  <p className="text-[10px] text-rose-200/95 leading-snug break-words pt-1 border-t border-rose-800/60">
                    {cloudError}
                  </p>
                )}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setShowEmailCloudForm((v) => !v)}
                  disabled={cloudBusy}
                  className="w-full py-2 bg-emerald-950/50 hover:bg-emerald-900/50 disabled:opacity-60 text-emerald-300 font-bold text-[11px] rounded-xl border border-emerald-500/40 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Mail size={14} className="text-emerald-400" />
                  <span>Connexion Cloud par E-mail (sans Gmail)</span>
                </button>

                {showEmailCloudForm && (
                  <div className="p-3 bg-slate-950/90 border border-slate-800 rounded-xl space-y-2.5">
                    <div className="grid grid-cols-2 gap-1 bg-slate-900 p-1 rounded-lg border border-slate-800 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setEmailCloudMode('signin')}
                        className={`py-1 rounded cursor-pointer ${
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
                        className={`py-1 rounded cursor-pointer ${
                          emailCloudMode === 'signup'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Créer un compte
                      </button>
                    </div>
                    <input
                      type="email"
                      value={cloudEmail}
                      onChange={(e) => setCloudEmail(e.target.value)}
                      placeholder="Adresse e-mail (ex. depot@societe.tn)"
                      className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-400 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none"
                    />
                    <div className="relative">
                      <input
                        type={showCloudPassword ? 'text' : 'password'}
                        value={cloudPassword}
                        onChange={(e) => setCloudPassword(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleEmailCloudAuth();
                          }
                        }}
                        placeholder="Mot de passe Cloud (6+ caractères)"
                        className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-400 rounded-lg px-2.5 py-2 pr-8 text-xs text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCloudPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      >
                        {showCloudPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleForgotCloudPassword}
                        disabled={cloudBusy}
                        className="text-[10px] text-slate-400 hover:text-amber-300 underline cursor-pointer"
                      >
                        Mot de passe oublié ?
                      </button>
                      <button
                        type="button"
                        onClick={handleEmailCloudAuth}
                        disabled={cloudBusy}
                        className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-black text-[11px] rounded-lg cursor-pointer"
                      >
                        {cloudBusy
                          ? 'Connexion...'
                          : emailCloudMode === 'signup'
                          ? 'Créer & Vérifier'
                          : 'Connecter au Cloud'}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleConnectCloud(false)}
                  disabled={cloudBusy}
                  className="w-full py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-300 font-bold text-[11px] rounded-xl border border-slate-700 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Cloud size={14} className="text-slate-400" />
                  <span>
                    {cloudBusy ? 'Connexion Google...' : 'Ou connecter avec un compte Google'}
                  </span>
                </button>
              </>
            )}
          </div>
        </form>

        {/* Version & Creator Footer */}
        <div className="px-5 py-2.5 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
          <span className="font-mono font-bold text-amber-400">Version {APP_VERSION}</span>
          <span>
            Créé par <strong className="text-slate-200">{APP_CREATOR}</strong>
          </span>
        </div>
      </div>
    </div>
  );
};
