import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { SkeletonList } from '../../ui';
import {
  AlertCircle,
  Bell,
  CalendarDays,
  CheckCircle2,
  Globe2,
  KeyRound,
  Laptop,
  Loader2,
  LockKeyhole,
  LogOut,
  MonitorSmartphone,
  Palette,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import { toDataURL } from 'qrcode';
import type { Language, NotificationPreferences, UserProfile } from '../../types';
import { getTranslation } from '../../utils/i18n';
import { NotificationPreferencesPanel } from '../NotificationPreferencesPanel';
import { ChangePasswordCard } from '../security/ChangePasswordCard';
import { useToast } from '../../ui/ToastContext';

type ThemeMode = 'light' | 'dark' | 'auto';

type AdminProfileSection = 'profile' | 'session' | 'notifications' | 'password';

const ADMIN_PROFILE_TABS: Array<{ id: AdminProfileSection; label: string; icon: typeof UserRound }> = [
  { id: 'profile', label: 'Perfil', icon: UserRound },
  { id: 'session', label: 'Sessão', icon: MonitorSmartphone },
  { id: 'notifications', label: 'Preferências de notificações', icon: Bell },
  { id: 'password', label: 'Alterar a minha palavra-passe', icon: KeyRound },
];

interface AdminProfilePanelProps {
  currentLang: Language;
  currentThemeMode?: ThemeMode;
  onLanguageChange?: (lang: Language) => void;
  onThemeModeChange?: (mode: ThemeMode) => void;
  currentUser?: UserProfile | null;
  notificationPreferences?: NotificationPreferences;
  onNotificationPreferencesChange?: (next: NotificationPreferences) => void;
  /** Grava o perfil através de PATCH /api/account/profile. */
  onProfileChange?: (profile: Partial<UserProfile>) => void | Promise<void>;
}

interface StaffSession {
  id: string;
  current: boolean;
  createdAt: string;
  lastSeenAt: string | null;
  expiresAt: string;
  ipAddress: string | null;
  userAgent: string | null;
}

interface SecurityEvent {
  id: string;
  action: string;
  resource: string | null;
  result: string;
  createdAt: string;
}

interface AccountTimestamps {
  createdAt: string;
  updatedAt: string;
  accountStatus: string;
}

interface ProfileDraft {
  name: string;
  phone: string;
  neighborhood: string;
  avatarUrl: string;
}

const inputClass =
  'w-full rounded-xl border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs font-bold text-[var(--color-text-strong)] outline-none focus:ring-2 focus:ring-[var(--color-focus-ring)] disabled:cursor-not-allowed disabled:opacity-70';
const labelClass = 'mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--color-text-muted)]';

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' });
}

function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return 'Dispositivo desconhecido';
  const agent = userAgent.toLowerCase();
  if (agent.includes('android')) return 'Android';
  if (agent.includes('iphone') || agent.includes('ipad')) return 'iOS';
  if (agent.includes('windows')) return 'Windows';
  if (agent.includes('mac os')) return 'macOS';
  if (agent.includes('linux')) return 'Linux';
  return 'Navegador';
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'AD';
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('');
}

const SectionCard: React.FC<{ title: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode; className?: string }> = ({
  title,
  icon: Icon,
  children,
  className = '',
}) => (
  <section className={`rounded-[var(--radius-xl)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 shadow-[var(--shadow-xs)] dark:bg-slate-800 sm:p-5 ${className}`}>
    <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-[var(--color-text-strong)]">
      <Icon className="h-4 w-4 text-[var(--color-green-600)] dark:text-[var(--color-green-300)]" aria-hidden="true" />
      {title}
    </h3>
    {children}
  </section>
);

const InfoRow: React.FC<{ label: string; value: string; icon?: React.ComponentType<{ className?: string }> }> = ({ label, value, icon: Icon }) => (
  <div className="flex items-center justify-between gap-4 border-b border-[var(--color-border-subtle)] py-3 last:border-0">
    <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-[var(--color-text-muted)]">
      {Icon && <Icon className="h-4 w-4 shrink-0 text-[var(--color-green-600)] dark:text-[var(--color-green-300)]" />}
      <span className="truncate">{label}</span>
    </span>
    <span className="shrink-0 text-right text-xs font-bold text-[var(--color-text-strong)]">{value}</span>
  </div>
);

const StatusChip: React.FC<{ children: React.ReactNode; tone?: 'green' | 'amber' }> = ({ children, tone = 'green' }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.1em] ${
      tone === 'green'
        ? 'border-[var(--color-green-200)] bg-[var(--color-green-50)] text-[var(--color-green-800)] dark:border-[var(--color-green-900)] dark:bg-[var(--color-green-950)]/40 dark:text-[var(--color-green-200)]'
        : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
    }`}
  >
    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
    {children}
  </span>
);

/** Estado real do 2FA do administrador, com activação por TOTP. */
const MfaCard: React.FC<{ email: string }> = ({ email }) => {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const toast = useToast();

  const loadStatus = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/mfa/status', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
      const payload = await response.json().catch(() => null) as { enabled?: boolean } | null;
      setEnabled(Boolean(payload?.enabled));
    } catch {
      setEnabled(null);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const startSetup = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch('/api/auth/mfa/setup', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const payload = await response.json().catch(() => null) as { secret?: string; otpauthUrl?: string; error?: string } | null;
      if (!response.ok || !payload?.secret || !payload.otpauthUrl) {
        throw new Error(payload?.error || 'Não foi possível iniciar a configuração do 2FA.');
      }
      const qr = await toDataURL(payload.otpauthUrl, { margin: 1, width: 180 });
      setSetup({ secret: payload.secret, qr });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Falha ao configurar o 2FA.' });
    } finally {
      setBusy(false);
    }
  };

  const confirmSetup = async () => {
    if (!/^\d{6}$/.test(code.trim())) {
      setNotice({ tone: 'error', text: 'Introduza o código de 6 dígitos da aplicação autenticadora.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch('/api/auth/mfa/enable', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim() }),
      });
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || 'Código inválido.');
      setEnabled(true);
      setSetup(null);
      setCode('');
      setNotice({ tone: 'success', text: '2FA activada. No próximo início de sessão será pedido o código.' });
      toast.success('2FA activada', 'No próximo início de sessão será pedido o código.');
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Não foi possível activar o 2FA.' });
      toast.error('Falha no 2FA', error instanceof Error ? error.message : 'Não foi possível activar o 2FA.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard title="Autenticação de dois fatores (2FA)" icon={LockKeyhole}>
      <p className="mb-3 text-xs font-semibold text-[var(--color-text-muted)]">
        Estado actual:{' '}
        <span className={`font-black ${enabled ? 'text-[var(--color-green-700)] dark:text-[var(--color-green-200)]' : 'text-amber-700 dark:text-amber-200'}`}>
          {enabled === null ? 'A verificar…' : enabled ? 'Ativada' : 'Desativada'}
        </span>
      </p>

      {notice && (
        <p
          role="status"
          className={`mb-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] font-bold ${
            notice.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {notice.tone === 'success' ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span>{notice.text}</span>
        </p>
      )}

      {enabled ? (
        <p className="text-[11px] font-semibold text-[var(--color-text-muted)]">
          A conta exige um código TOTP sempre que inicia sessão. Guarde o acesso à aplicação autenticadora.
        </p>
      ) : setup ? (
        <div className="space-y-3">
          <p className="text-[11px] font-semibold text-[var(--color-text-muted)]">
            Leia o código QR com Google Authenticator, Authy ou outra aplicação TOTP e confirme o código gerado.
          </p>
          <div className="flex flex-wrap items-start gap-3">
            <img src={setup.qr} alt="Código QR para configurar o 2FA" className="h-36 w-36 rounded-xl border border-[var(--color-border-subtle)] bg-white p-1" />
            <div className="min-w-0 flex-1">
              <p className={labelClass}>Chave manual</p>
              <code className="block break-all rounded-lg bg-[var(--color-bg-subtle)] px-2 py-1.5 font-mono text-[11px] font-bold text-[var(--color-text-strong)]">{setup.secret}</code>
              <label className={`${labelClass} mt-3`} htmlFor="admin-mfa-code">Código de 6 dígitos</label>
              <input
                id="admin-mfa-code"
                className={inputClass}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void confirmSetup()}
              disabled={busy}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--color-green-700)] px-4 py-2 text-xs font-black text-white transition hover:bg-[var(--color-green-800)] disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              Ativar 2FA
            </button>
            <button
              type="button"
              onClick={() => { setSetup(null); setCode(''); }}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--color-border-default)] px-4 py-2 text-xs font-bold text-[var(--color-text-muted)] transition hover:bg-[var(--color-bg-subtle)]"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void startSetup()}
          disabled={busy}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--color-border-default)] px-4 py-2 text-xs font-bold text-[var(--color-text-strong)] transition hover:bg-[var(--color-bg-subtle)] disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
          Configurar 2FA
        </button>
      )}
    </SectionCard>
  );
};

export const AdminProfilePanel: React.FC<AdminProfilePanelProps> = ({
  currentLang,
  currentThemeMode = 'auto',
  onLanguageChange,
  onThemeModeChange,
  currentUser,
  notificationPreferences,
  onNotificationPreferencesChange,
  onProfileChange,
}) => {
  const t = (key: string) => getTranslation(currentLang, key);

  const accountEmail = currentUser?.email || '';
  const displayName = currentUser?.name?.trim() || 'Administração Guigui';
  const roleLabel = 'Administrador principal';

  const [draft, setDraft] = useState<ProfileDraft>(() => ({
    name: currentUser?.name ?? '',
    phone: currentUser?.phone ?? '',
    neighborhood: currentUser?.neighborhood ?? '',
    avatarUrl: currentUser?.avatarUrl ?? '',
  }));
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const toast = useToast();

  const [sessions, setSessions] = useState<StaffSession[] | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionBusy, setSessionBusy] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [events, setEvents] = useState<SecurityEvent[] | null>(null);
  const [account, setAccount] = useState<AccountTimestamps | null>(null);
  const [activeTab, setActiveTab] = useState<AdminProfileSection>('profile');

  useEffect(() => {
    setDraft({
      name: currentUser?.name ?? '',
      phone: currentUser?.phone ?? '',
      neighborhood: currentUser?.neighborhood ?? '',
      avatarUrl: currentUser?.avatarUrl ?? '',
    });
  }, [currentUser?.id]);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const response = await fetch('/api/auth/sessions', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
      const payload = await response.json().catch(() => null) as { sessions?: StaffSession[] } | null;
      setSessions(response.ok ? payload?.sessions ?? [] : []);
    } catch {
      setSessions([]);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [eventsResponse, accountResponse] = await Promise.all([
          fetch('/api/security/events?page=1&pageSize=5', { headers: { Accept: 'application/json' }, credentials: 'same-origin' }),
          fetch('/api/account/profile', { headers: { Accept: 'application/json' }, credentials: 'same-origin' }),
        ]);
        const eventsPayload = await eventsResponse.json().catch(() => null) as { events?: SecurityEvent[] } | null;
        const accountPayload = await accountResponse.json().catch(() => null) as { account?: AccountTimestamps | null } | null;
        if (cancelled) return;
        setEvents(eventsResponse.ok ? eventsPayload?.events ?? [] : []);
        setAccount(accountPayload?.account ?? null);
      } catch {
        if (cancelled) return;
        setEvents([]);
        setAccount(null);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const currentSession = useMemo(() => (sessions ?? []).find((session) => session.current) ?? null, [sessions]);
  const otherSessions = useMemo(() => (sessions ?? []).filter((session) => !session.current), [sessions]);

  const updateDraft = (field: keyof ProfileDraft, value: string) => {
    setDraft((previous) => ({ ...previous, [field]: value }));
  };

  const handleAvatarUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setProfileNotice({ tone: 'error', text: 'Selecione uma imagem PNG, JPG ou WebP.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProfileNotice({ tone: 'error', text: 'A fotografia deve ter no máximo 5 MB.' });
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const maxSide = 512;
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      URL.revokeObjectURL(objectUrl);
      if (!context) {
        setProfileNotice({ tone: 'error', text: 'Não foi possível preparar a fotografia.' });
        return;
      }
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      setProfileNotice(null);
      updateDraft('avatarUrl', canvas.toDataURL('image/jpeg', 0.86));
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setProfileNotice({ tone: 'error', text: 'Não foi possível carregar a fotografia.' });
    };
    image.src = objectUrl;
  };

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!onProfileChange) {
      setProfileNotice({ tone: 'error', text: 'A gravação do perfil não está disponível nesta sessão.' });
      return;
    }
    if (draft.name.trim().length < 2) {
      setProfileNotice({ tone: 'error', text: 'O nome deve ter pelo menos 2 caracteres.' });
      return;
    }
    if (!draft.neighborhood.trim()) {
      setProfileNotice({ tone: 'error', text: 'A localização é obrigatória.' });
      return;
    }
    setSavingProfile(true);
    setProfileNotice(null);
    try {
      await onProfileChange({
        name: draft.name.trim(),
        phone: draft.phone.trim(),
        neighborhood: draft.neighborhood.trim(),
        avatarUrl: draft.avatarUrl.trim(),
      });
      setProfileNotice({ tone: 'success', text: 'Perfil atualizado.' });
      toast.success('Perfil atualizado', 'As alterações foram guardadas.');
    } catch (error) {
      setProfileNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Não foi possível guardar o perfil.' });
      toast.error('Falha ao guardar', error instanceof Error ? error.message : 'Não foi possível guardar o perfil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const revokeSession = async (sessionId: string) => {
    setSessionBusy(sessionId);
    setSessionNotice(null);
    try {
      const response = await fetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE', credentials: 'same-origin' });
      if (!response.ok) throw new Error('Não foi possível terminar esta sessão.');
      setSessions((previous) => (previous ?? []).filter((session) => session.id !== sessionId));
      setSessionNotice({ tone: 'success', text: 'Sessão terminada.' });
      toast.success('Sessão terminada', 'A sessão foi encerrada.');
    } catch (error) {
      setSessionNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Falha ao terminar a sessão.' });
      toast.error('Falha na sessão', error instanceof Error ? error.message : 'Falha ao terminar a sessão.');
    } finally {
      setSessionBusy(null);
    }
  };

  const revokeOtherSessions = async () => {
    if (!otherSessions.length) return;
    setSessionBusy('others');
    setSessionNotice(null);
    try {
      const results = await Promise.all(otherSessions.map((session) => fetch(`/api/auth/sessions/${encodeURIComponent(session.id)}`, { method: 'DELETE', credentials: 'same-origin' })));
      if (results.some((response) => !response.ok)) throw new Error('Algumas sessões não puderam ser terminadas.');
      await loadSessions();
      setSessionNotice({ tone: 'success', text: 'Todas as outras sessões foram terminadas.' });
    } catch (error) {
      setSessionNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Falha ao terminar as sessões.' });
    } finally {
      setSessionBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[var(--color-green-700)] dark:text-[var(--color-green-300)]">
          {t('admin.myAccount')}
        </p>
        <h2 className="mt-1 text-2xl font-black tabular-nums text-[var(--color-text-strong)]">{t('admin.profile')}</h2>
        <p className="mt-1 text-sm font-semibold text-[var(--color-text-muted)]">
          Gira os dados, preferências e segurança da sua conta de administrador.
        </p>
      </div>

      <section className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] shadow-[var(--shadow-xs)] dark:bg-slate-800">
        <div className="relative bg-[var(--color-bg-surface-dark)] p-3.5 sm:p-4">
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              {draft.avatarUrl ? (
                <img src={draft.avatarUrl} alt={`Fotografia de ${displayName}`} className="h-14 w-14 shrink-0 rounded-2xl border border-white/20 object-cover" />
              ) : (
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-[var(--color-green-800)] text-lg font-black text-[var(--color-gold-200)]">
                  {initialsOf(displayName)}
                </span>
              )}
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--color-gold-300)]">Administração</p>
                <p className="truncate text-lg font-black text-white">{displayName}</p>
                <p className="truncate text-xs font-semibold text-[var(--color-green-100)]">
                  {accountEmail || 'E-mail não disponível'} · {roleLabel}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <StatusChip>Sessão ativa</StatusChip>
              {account && <StatusChip>{account.accountStatus === 'active' ? 'Conta ativa' : 'Conta desativada'}</StatusChip>}
            </div>
          </div>
        </div>
      </section>

      <nav
        role="tablist"
        aria-label="Secções do perfil"
        className="flex flex-wrap gap-2 rounded-[var(--radius-xl)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-2 shadow-[var(--shadow-xs)]"
      >
        {ADMIN_PROFILE_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-black transition ' + (activeTab === id ? 'bg-[var(--color-green-700)] text-white' : 'border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-subtle)]')}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
          </button>
        ))}
      </nav>

      <div className="grid gap-4 xl:grid-cols-2">
        {activeTab === 'profile' && (
        <SectionCard title={t('admin.profile')} icon={UserRound}>
          <form className="space-y-3" onSubmit={handleSaveProfile}>
            <div className="flex flex-wrap items-center gap-3">
              {draft.avatarUrl ? (
                <img src={draft.avatarUrl} alt="Pré-visualização do avatar" className="h-14 w-14 rounded-2xl border border-[var(--color-border-subtle)] object-cover" />
              ) : (
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] text-sm font-black text-[var(--color-text-muted)]">
                  {initialsOf(draft.name || displayName)}
                </span>
              )}
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--color-border-default)] px-3 py-1.5 text-[11px] font-bold text-[var(--color-text-strong)] transition hover:bg-[var(--color-bg-subtle)]">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Carregar foto
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={handleAvatarUpload} />
                </label>
                {draft.avatarUrl && (
                  <button
                    type="button"
                    onClick={() => updateDraft('avatarUrl', '')}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--color-border-default)] px-3 py-1.5 text-[11px] font-bold text-[var(--color-text-muted)] transition hover:bg-[var(--color-bg-subtle)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Remover
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className={labelClass} htmlFor="admin-profile-name">Nome</label>
              <input id="admin-profile-name" className={inputClass} value={draft.name} onChange={(event) => updateDraft('name', event.target.value)} required minLength={2} maxLength={120} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="admin-profile-email">E-mail da conta</label>
                <input id="admin-profile-email" className={inputClass} value={accountEmail} disabled readOnly />
              </div>
              <div>
                <label className={labelClass} htmlFor="admin-profile-role">Função/cargo</label>
                <input id="admin-profile-role" className={inputClass} value={roleLabel} disabled readOnly />
              </div>
              <div>
                <label className={labelClass} htmlFor="admin-profile-phone">Telefone</label>
                <input id="admin-profile-phone" type="tel" className={inputClass} value={draft.phone} onChange={(event) => updateDraft('phone', event.target.value)} placeholder="+245 955 000 000" />
              </div>
              <div>
                <label className={labelClass} htmlFor="admin-profile-neighborhood">Localização</label>
                <input id="admin-profile-neighborhood" className={inputClass} value={draft.neighborhood} onChange={(event) => updateDraft('neighborhood', event.target.value)} required placeholder="Bissau" />
              </div>
            </div>

            {profileNotice && (
              <p
                role="status"
                className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] font-bold ${
                  profileNotice.tone === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                }`}
              >
                {profileNotice.tone === 'success' ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                <span>{profileNotice.text}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={savingProfile || !onProfileChange}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--color-green-700)] px-4 py-2 text-xs font-black text-white transition hover:bg-[var(--color-green-800)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingProfile ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
              Guardar perfil
            </button>
          </form>
        </SectionCard>

        )}

        {activeTab === 'session' && (
        <SectionCard title={t('admin.session')} icon={MonitorSmartphone}>
          <InfoRow label="Estado da sessão atual" value={currentSession ? 'Ativa' : sessionsLoading ? 'A verificar…' : 'Não registada'} icon={CheckCircle2} />
          <InfoRow
            label="Último acesso"
            value={currentSession ? formatDateTime(currentSession.lastSeenAt || currentSession.createdAt) : '—'}
            icon={CalendarDays}
          />
          <InfoRow
            label="Dispositivos/sessões ativas"
            value={sessionsLoading ? 'A carregar…' : `${sessions?.length ?? 0} ${(sessions?.length ?? 0) === 1 ? 'dispositivo' : 'dispositivos'}`}
            icon={Laptop}
          />

          {sessionNotice && (
            <p
              role="status"
              className={`mt-3 rounded-xl border px-3 py-2 text-[11px] font-bold ${
                sessionNotice.tone === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
              }`}
            >
              {sessionNotice.text}
            </p>
          )}

          <div className="mt-3 space-y-2">
            {sessionsLoading ? (
              <SkeletonList items={3} withAvatar={false} lines={1} />
            ) : (sessions ?? []).length === 0 ? (
              <p className="text-[11px] font-semibold text-[var(--color-text-muted)]">Não há sessões ativas registadas.</p>
            ) : (
              (sessions ?? []).map((session) => (
                <div key={session.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-border-subtle)] px-3 py-2">
                  <span className="min-w-0">
                    <span className="block text-[11px] font-black text-[var(--color-text-strong)]">
                      {deviceLabel(session.userAgent)}
                      {session.current ? ' · esta sessão' : ''}
                    </span>
                    <span className="block text-[10px] font-semibold text-[var(--color-text-muted)]">
                      Último acesso {formatDateTime(session.lastSeenAt || session.createdAt)}
                      {session.ipAddress ? ` · ${session.ipAddress}` : ''}
                    </span>
                  </span>
                  {!session.current && (
                    <button
                      type="button"
                      onClick={() => void revokeSession(session.id)}
                      disabled={sessionBusy !== null}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border-subtle)] px-2 py-1 text-[10px] font-bold text-[var(--color-text-muted)] transition hover:bg-[var(--color-bg-subtle)] disabled:opacity-60"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" /> Terminar
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={() => void revokeOtherSessions()}
            disabled={sessionBusy !== null || otherSessions.length === 0}
            className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-xl border border-rose-200 px-3 py-1.5 text-[11px] font-bold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Terminar outras sessões
          </button>
        </SectionCard>

        )}

        {activeTab === 'profile' && (
        <SectionCard title={t('admin.preferences')} icon={Palette}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--color-text-muted)]">
              Tema
              <select
                value={currentThemeMode}
                onChange={(event) => onThemeModeChange?.(event.target.value as ThemeMode)}
                disabled={!onThemeModeChange}
                className={`${inputClass} mt-1`}
              >
                <option value="light">Claro</option>
                <option value="dark">Escuro</option>
                <option value="auto">Sistema</option>
              </select>
            </label>
            <label className="block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--color-text-muted)]">
              Idioma
              <select
                value={currentLang}
                onChange={(event) => onLanguageChange?.(event.target.value as Language)}
                disabled={!onLanguageChange}
                className={`${inputClass} mt-1`}
              >
                <option value="pt">{t('language.portuguese')}</option>
                <option value="en">{t('language.english')}</option>
                <option value="fr">{t('language.french')}</option>
                <option value="es">{t('language.spanish')}</option>
              </select>
            </label>
          </div>
          <div className="mt-3 space-y-2 text-[11px] font-semibold text-[var(--color-text-muted)]">
            <p className="flex items-center gap-2"><Globe2 className="h-3.5 w-3.5" aria-hidden="true" /> O tema e o idioma aplicam-se a toda a plataforma nesta conta.</p>
            <p className="flex items-center gap-2"><Bell className="h-3.5 w-3.5" aria-hidden="true" /> Os avisos que recebe configuram-se abaixo.</p>
          </div>
        </SectionCard>

        )}

        {activeTab === 'session' && (
        <SectionCard title={t('admin.accountSecurity')} icon={ShieldCheck}>
          <div className="space-y-2">
            <p className={labelClass}>Atividade de acesso</p>
            {events === null ? (
              <SkeletonList items={3} withAvatar={false} lines={1} />
            ) : events.length === 0 ? (
              <p className="text-[11px] font-semibold text-[var(--color-text-muted)]">Sem eventos de segurança registados.</p>
            ) : (
              <ul className="space-y-1.5">
                {events.map((event) => (
                  <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-[10px]">
                    <span className="font-bold text-[var(--color-text-strong)]">{event.action.replace(/_/g, ' ')}</span>
                    <span className={`font-black uppercase tracking-wide ${event.result === 'success' ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                      {event.result}
                    </span>
                    <span className="font-semibold text-[var(--color-text-muted)]">{formatDateTime(event.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={() => {
                void loadSessions();
                setEvents(null);
                void fetch('/api/security/events?page=1&pageSize=5', { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
                  .then((response) => response.json())
                  .then((payload: { events?: SecurityEvent[] }) => setEvents(payload.events ?? []))
                  .catch(() => setEvents([]));
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border-subtle)] px-2.5 py-1 text-[10px] font-bold text-[var(--color-text-muted)] transition hover:bg-[var(--color-bg-subtle)]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" /> Atualizar
            </button>
          </div>
        </SectionCard>
        )}
      </div>

      {activeTab === 'notifications' && (notificationPreferences && onNotificationPreferencesChange ? (
        <NotificationPreferencesPanel
          role="admin"
          value={notificationPreferences}
          onChange={onNotificationPreferencesChange}
        />
      ) : (
        <p className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--color-text-muted)]">
          As preferências de notificação não estão disponíveis nesta sessão.
        </p>
      ))}

      {activeTab === 'password' && (
      <div className="grid gap-4 xl:grid-cols-2">
        <ChangePasswordCard accountEmail={accountEmail} accountName={displayName} />
        <MfaCard email={accountEmail} />
      </div>
      )}

      {activeTab === 'profile' && (
      <SectionCard title="Informações da conta" icon={CalendarDays}>
        <div className="grid gap-x-8 md:grid-cols-3">
          <InfoRow label="Data de criação" value={account ? formatDateTime(account.createdAt) : '—'} />
          <InfoRow label="Estado da conta" value={account ? (account.accountStatus === 'active' ? 'Ativa' : 'Desativada') : '—'} />
          <InfoRow label="Última atualização do perfil" value={account ? formatDateTime(account.updatedAt) : '—'} />
        </div>
      </SectionCard>
      )}
    </div>
  );
};
