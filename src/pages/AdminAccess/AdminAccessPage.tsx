import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Calendar,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Monitor,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

interface AdminAccessPageProps {
  onBackToHub: () => void;
}

type IdentitySource = 'sso' | 'self_declared' | 'anonymous';

interface AccessPageCount {
  pageId: string;
  pageLabel: string;
  count: number;
  lastAccessAt: string;
}

interface AccessUserSummary {
  userKey: string;
  userLabel: string;
  identitySource: IdentitySource;
  totalAccesses: number;
  uniquePagesCount: number;
  pagesBreakdown: AccessPageCount[];
  firstAccessAt: string;
  lastAccessAt: string;
  lastBrowser: string;
  lastIp: string;
}

interface AccessPageSummary {
  pageId: string;
  pageLabel: string;
  totalAccesses: number;
  uniqueUsersCount: number;
  sharePercent: number;
  lastAccessAt: string;
}

interface AccessDailyPoint {
  date: string;
  label: string;
  accesses: number;
  uniqueUsers: number;
}

interface AccessEventRecord {
  id: string;
  timestamp: string;
  userKey: string;
  userLabel: string;
  identitySource: IdentitySource;
  visitorId: string;
  pageId: string;
  pageLabel: string;
  companyId?: string;
  ip: string;
  userAgentSummary: string;
}

interface AccessAnalyticsSummary {
  totals: {
    totalAccesses: number;
    uniqueUsers: number;
    identifiedUsers: number;
    anonymousVisitors: number;
    uniquePages: number;
    accessesToday: number;
    accessesLast7Days: number;
    mostVisitedPage: { pageId: string; pageLabel: string; count: number } | null;
  };
  users: AccessUserSummary[];
  pages: AccessPageSummary[];
  dailyTrend: AccessDailyPoint[];
  recentEvents: AccessEventRecord[];
  storageInfo: {
    persistentGcs: boolean;
    totalStoredEvents: number;
    envManagedAuth: boolean;
  };
}

interface AdminAuthStatus {
  configured: boolean;
  envManaged: boolean;
  needsInitialSetup: boolean;
}

const IDENTITY_BADGE: Record<IdentitySource, { label: string; className: string }> = {
  sso: {
    label: 'SSO / Corporativo',
    className: 'bg-[#EAF3EE] text-[#1E5C46] border-[#C5DDD0]',
  },
  self_declared: {
    label: 'Identificado',
    className: 'bg-[#EEF4FA] text-[#1E4B7A] border-[#C9DCF0]',
  },
  anonymous: {
    label: 'Visitante',
    className: 'bg-[#F2F4F3] text-[#52605A] border-[#D5DCD2]',
  },
};

function formatDateTimePt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export const AdminAccessPage: React.FC<AdminAccessPageProps> = ({ onBackToHub }) => {
  // Token mantido exclusivamente em memória de estado React (nunca em localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(true);

  const [passwordInput, setPasswordInput] = useState<string>('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [authSubmitting, setAuthSubmitting] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [summary, setSummary] = useState<AccessAnalyticsSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState<boolean>(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [daysFilter, setDaysFilter] = useState<number>(30);
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [selectedUserKey, setSelectedUserKey] = useState<string | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);

  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState<boolean>(false);
  const [currentPwd, setCurrentPwd] = useState<string>('');
  const [newPwd, setNewPwd] = useState<string>('');
  const [confirmNewPwd, setConfirmNewPwd] = useState<string>('');
  const [changePwdMessage, setChangePwdMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isExportingCsv, setIsExportingCsv] = useState<boolean>(false);

  const loadAuthStatus = useCallback(async () => {
    setIsCheckingAuth(true);
    try {
      const resp = await fetch('/api/admin/auth/status');
      const data = (await resp.json()) as { success?: boolean } & AdminAuthStatus;
      if (resp.ok && data) {
        setAuthStatus({
          configured: Boolean(data.configured),
          envManaged: Boolean(data.envManaged),
          needsInitialSetup: Boolean(data.needsInitialSetup),
        });
      }
    } catch {
      setAuthStatus({ configured: false, envManaged: false, needsInitialSetup: false });
    } finally {
      setIsCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    void loadAuthStatus();
  }, [loadAuthStatus]);

  const fetchSummary = useCallback(
    async (token: string, days: number, search: string) => {
      setIsLoadingSummary(true);
      setSummaryError(null);
      try {
        const params = new URLSearchParams();
        if (days > 0) params.set('days', String(days));
        if (search.trim()) params.set('search', search.trim());

        const resp = await fetch(`/api/admin/access-summary?${params.toString()}`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (resp.status === 401) {
          setAdminToken(null);
          setSummary(null);
          setAuthError('Sessão expirada. Informe a senha de Administrador novamente.');
          return;
        }

        const data = await resp.json();
        if (!resp.ok || !data?.success) {
          throw new Error(data?.message || 'Não foi possível carregar os dados de acesso.');
        }

        setSummary(data.summary as AccessAnalyticsSummary);
      } catch (err) {
        setSummaryError(err instanceof Error ? err.message : 'Falha ao buscar acessos.');
      } finally {
        setIsLoadingSummary(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!adminToken) return;
    void fetchSummary(adminToken, daysFilter, searchFilter);
  }, [adminToken, daysFilter, fetchSummary]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!passwordInput.trim()) {
      setAuthError('Digite a senha de Administrador.');
      return;
    }

    if (authStatus?.needsInitialSetup) {
      if (passwordInput.trim().length < 6) {
        setAuthError('A senha deve ter pelo menos 6 caracteres.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setAuthError('As senhas digitadas não conferem.');
        return;
      }
    }

    setAuthSubmitting(true);
    try {
      const endpoint = authStatus?.needsInitialSetup ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success || !data?.token) {
        throw new Error(data?.message || 'Senha inválida.');
      }

      setAdminToken(data.token as string);
      setPasswordInput('');
      setConfirmPasswordInput('');
      setAuthStatus((prev) =>
        prev ? { ...prev, configured: true, needsInitialSetup: false } : prev
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Falha na autenticação.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLockPanel = () => {
    setAdminToken(null);
    setSummary(null);
    setSelectedUserKey(null);
    setSelectedPageId(null);
    setPasswordInput('');
    setAuthError(null);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (adminToken) {
      void fetchSummary(adminToken, daysFilter, searchFilter);
    }
  };

  const handleExportCsv = async () => {
    if (!adminToken) return;
    setIsExportingCsv(true);
    try {
      const params = new URLSearchParams();
      if (daysFilter > 0) params.set('days', String(daysFilter));
      if (searchFilter.trim()) params.set('search', searchFilter.trim());

      const resp = await fetch(`/api/admin/access-export-csv?${params.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!resp.ok) throw new Error('Falha ao exportar CSV.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Acessos_Plataforma_Financeira_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Erro ao exportar CSV.');
    } finally {
      setIsExportingCsv(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setChangePwdMessage(null);

    if (newPwd.trim().length < 6) {
      setChangePwdMessage({ type: 'error', text: 'A nova senha deve ter pelo menos 6 caracteres.' });
      return;
    }
    if (newPwd !== confirmNewPwd) {
      setChangePwdMessage({ type: 'error', text: 'A confirmação da nova senha não confere.' });
      return;
    }

    try {
      const resp = await fetch('/api/admin/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ currentPassword: currentPwd, newPassword: newPwd }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        throw new Error(data?.message || 'Não foi possível alterar a senha.');
      }
      setCurrentPwd('');
      setNewPwd('');
      setConfirmNewPwd('');
      setChangePwdMessage({ type: 'success', text: 'Senha de Administrador atualizada com sucesso.' });
    } catch (err) {
      setChangePwdMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao alterar senha.',
      });
    }
  };

  const filteredRecentEvents = useMemo(() => {
    const events = summary?.recentEvents || [];
    return events.filter((evt) => {
      if (selectedUserKey && evt.userKey !== selectedUserKey) return false;
      if (selectedPageId && evt.pageId !== selectedPageId) return false;
      return true;
    });
  }, [summary, selectedUserKey, selectedPageId]);

  const maxDailyCount = useMemo(() => {
    const pts = summary?.dailyTrend || [];
    return pts.reduce((max, p) => Math.max(max, p.accesses), 1);
  }, [summary]);

  // ---------------------------------------------------------------------------
  // TELA DE BLOQUEIO / AUTENTICAÇÃO DO ADMINISTRADOR
  // ---------------------------------------------------------------------------
  if (!adminToken) {
    const isInitialSetup = Boolean(authStatus?.needsInitialSetup);

    return (
      <div className="flex-1 flex flex-col max-w-4xl mx-auto w-full py-6">
        <div className="mb-4">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#52605A] hover:text-[#1E3A32] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar à Plataforma Financeira</span>
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center py-6">
          <div className="w-full max-w-md bg-white rounded-2xl border border-[#D5DCD2] shadow-sm p-6 sm:p-8">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-11 h-11 rounded-xl bg-[#1E5C46] text-white flex items-center justify-center shrink-0">
                {isInitialSetup ? <KeyRound className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-[#1E3A32] tracking-tight">
                  {isInitialSetup ? 'Configurar Senha Admin' : 'Acessos Admin'}
                </h1>
                <p className="text-xs text-[#52605A] font-medium">
                  {isInitialSetup
                    ? 'Defina a senha de Administrador para proteger o painel de acessos.'
                    : 'Área restrita · Informe a senha de Administrador para continuar.'}
                </p>
              </div>
            </div>

            {isCheckingAuth ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs font-semibold text-[#52605A]">
                <Loader2 className="w-4 h-4 animate-spin text-[#1E5C46]" />
                <span>Verificando segurança...</span>
              </div>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-access-password"
                    className="block text-xs font-bold text-[#1E3A32] mb-1.5"
                  >
                    {isInitialSetup ? 'Nova senha de Administrador' : 'Senha de Administrador'}
                  </label>
                  <div className="relative">
                    <input
                      id="admin-access-password"
                      type={showPassword ? 'text' : 'password'}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      autoComplete={isInitialSetup ? 'new-password' : 'current-password'}
                      placeholder={isInitialSetup ? 'Mínimo 6 caracteres' : 'Digite a senha de Administrador'}
                      autoFocus
                      className="w-full h-10 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] focus:bg-white pl-3.5 pr-10 text-sm text-[#1E3A32] outline-none focus:border-[#1E5C46]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#68756E] hover:text-[#1E3A32] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isInitialSetup && (
                  <div>
                    <label
                      htmlFor="admin-access-password-confirm"
                      className="block text-xs font-bold text-[#1E3A32] mb-1.5"
                    >
                      Confirmar senha de Administrador
                    </label>
                    <input
                      id="admin-access-password-confirm"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Repita a senha definida acima"
                      className="w-full h-10 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] focus:bg-white px-3.5 text-sm text-[#1E3A32] outline-none focus:border-[#1E5C46]"
                    />
                  </div>
                )}

                {authError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full h-10 rounded-xl bg-[#1E5C46] hover:bg-[#174837] text-white text-xs font-bold tracking-wide transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {authSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  <span>
                    {authSubmitting
                      ? 'Validando...'
                      : isInitialSetup
                      ? 'Salvar Senha e Entrar'
                      : 'Desbloquear Painel'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // PAINEL EXECUTIVO DE ACESSOS (AUTENTICADO)
  // ---------------------------------------------------------------------------
  const totals = summary?.totals;

  return (
    <div className="flex-1 flex flex-col gap-5 pb-8">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#52605A] hover:text-[#1E3A32] mb-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar à Plataforma Financeira</span>
          </button>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1E5C46] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#1E3A32] tracking-tight">
                Monitoramento de Acessos
              </h1>
              <p className="text-xs text-[#52605A] font-medium">
                Mapeamento de usuários, frequência de visitas e páginas acessadas ·{' '}
                <span className={summary?.storageInfo.persistentGcs ? 'text-[#1E5C46] font-bold' : 'text-[#52605A]'}>
                  {summary?.storageInfo.persistentGcs
                    ? 'Salvo no Bucket GCP (persiste entre deploys)'
                    : 'Armazenamento ativo no servidor'}
                </span>
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fetchSummary(adminToken, daysFilter, searchFilter)}
            disabled={isLoadingSummary}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#CCD8C7] bg-white hover:bg-[#FAFBF9] text-xs font-bold text-[#1E3A32] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSummary ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={isExportingCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1E5C46] hover:bg-[#174837] text-xs font-bold text-white cursor-pointer disabled:opacity-50"
          >
            {isExportingCsv ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>Exportar CSV</span>
          </button>

          {!summary?.storageInfo.envManagedAuth && (
            <button
              type="button"
              onClick={() => {
                setChangePwdMessage(null);
                setIsChangePasswordOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#CCD8C7] bg-white hover:bg-[#FAFBF9] text-xs font-bold text-[#1E3A32] cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Alterar Senha</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleLockPanel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5C7C7] bg-[#FDF5F5] hover:bg-[#FAEAEA] text-xs font-bold text-[#9B1C1C] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Bloquear</span>
          </button>
        </div>
      </div>

      {/* Filtros de período e busca */}
      <section className="bg-white rounded-2xl border border-[#D5DCD2] shadow-xs p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: 'Hoje (24h)', value: 1 },
            { label: 'Últimos 7 dias', value: 7 },
            { label: 'Últimos 30 dias', value: 30 },
            { label: 'Todo período', value: 0 },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setDaysFilter(opt.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                daysFilter === opt.value
                  ? 'bg-[#1E5C46] text-white'
                  : 'bg-[#F4F6F4] text-[#52605A] hover:bg-[#E7ECE8] hover:text-[#1E3A32]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-3.5 h-3.5 text-[#68756E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filtrar por usuário, página ou IP..."
              className="w-full h-9 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] focus:bg-white pl-8 pr-8 text-xs text-[#1E3A32] outline-none focus:border-[#1E5C46]"
            />
            {searchFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearchFilter('');
                  void fetchSummary(adminToken, daysFilter, '');
                }}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#68756E] hover:text-[#1E3A32] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="h-9 px-3.5 rounded-xl bg-[#315F52] hover:bg-[#264B41] text-white text-xs font-bold cursor-pointer"
          >
            Filtrar
          </button>
        </form>
      </section>

      {summaryError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {summaryError}
        </div>
      )}

      {/* KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#52605A]">
              Total de Acessos
            </span>
            <Activity className="w-4 h-4 text-[#1E5C46]" />
          </div>
          <p className="text-2xl font-extrabold text-[#1E3A32] tabular-nums">
            {(totals?.totalAccesses ?? 0).toLocaleString('pt-BR')}
          </p>
          <p className="text-[11px] text-[#68756E] mt-1 tabular-nums">
            {totals?.accessesLast7Days ?? 0} nos últimos 7 dias
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#52605A]">
              Usuários / Visitantes
            </span>
            <Users className="w-4 h-4 text-[#1E5C46]" />
          </div>
          <p className="text-2xl font-extrabold text-[#1E3A32] tabular-nums">
            {(totals?.uniqueUsers ?? 0).toLocaleString('pt-BR')}
          </p>
          <p className="text-[11px] text-[#68756E] mt-1 tabular-nums">
            {totals?.identifiedUsers ?? 0} identificados · {totals?.anonymousVisitors ?? 0} visitantes
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#52605A]">
              Acessos Hoje
            </span>
            <Calendar className="w-4 h-4 text-[#1E5C46]" />
          </div>
          <p className="text-2xl font-extrabold text-[#1E3A32] tabular-nums">
            {(totals?.accessesToday ?? 0).toLocaleString('pt-BR')}
          </p>
          <p className="text-[11px] text-[#68756E] mt-1">
            Horário de Brasília (BRT)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#52605A]">
              Página Mais Acessada
            </span>
            <FileText className="w-4 h-4 text-[#1E5C46]" />
          </div>
          <p className="text-base font-extrabold text-[#1E3A32] truncate" title={totals?.mostVisitedPage?.pageLabel || '—'}>
            {totals?.mostVisitedPage?.pageLabel || '—'}
          </p>
          <p className="text-[11px] text-[#68756E] mt-1 tabular-nums">
            {totals?.mostVisitedPage ? `${totals.mostVisitedPage.count} acessos · ${totals.uniquePages} páginas` : 'Sem registros no período'}
          </p>
        </div>
      </section>

      {/* Grid: Usuários + Ranking por Página */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Tabela Quem Acessou */}
        <section className="xl:col-span-7 bg-white rounded-2xl border border-[#D5DCD2] shadow-xs overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#E6EBE4] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#1E5C46]" />
              <h2 className="text-sm font-extrabold text-[#1E3A32]">
                Quem Acessou e Páginas Visitadas
              </h2>
            </div>
            {selectedUserKey && (
              <button
                type="button"
                onClick={() => setSelectedUserKey(null)}
                className="text-[11px] font-bold text-[#1E5C46] hover:underline cursor-pointer"
              >
                Limpar seleção
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F8F6] border-b border-[#E6EBE4] text-[11px] font-bold uppercase tracking-wider text-[#52605A]">
                  <th className="py-2.5 px-4">Usuário / Visitante</th>
                  <th className="py-2.5 px-3 text-right">Acessos</th>
                  <th className="py-2.5 px-4">Páginas Acessadas (Qtd.)</th>
                  <th className="py-2.5 px-4 text-right">Último Acesso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2ED] text-xs">
                {(summary?.users || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-[#68756E] font-medium">
                      {isLoadingSummary ? 'Carregando registros...' : 'Nenhum acesso registrado para este filtro.'}
                    </td>
                  </tr>
                ) : (
                  (summary?.users || []).map((user) => {
                    const badge = IDENTITY_BADGE[user.identitySource];
                    const isSelected = selectedUserKey === user.userKey;
                    return (
                      <tr
                        key={user.userKey}
                        onClick={() => setSelectedUserKey(isSelected ? null : user.userKey)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#EAF3EE]/70' : 'hover:bg-[#FAFBF9]'
                        }`}
                      >
                        <td className="py-3 px-4 align-top">
                          <div className="font-bold text-[#1E3A32] break-all">{user.userLabel}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className={`inline-flex px-1.5 py-0.5 rounded border text-[10px] font-bold ${badge.className}`}>
                              {badge.label}
                            </span>
                            <span className="text-[10px] text-[#68756E] inline-flex items-center gap-1">
                              <Monitor className="w-3 h-3" />
                              {user.lastBrowser}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right align-top font-extrabold text-[#1E3A32] tabular-nums">
                          {user.totalAccesses}
                          <div className="text-[10px] font-medium text-[#68756E]">
                            {user.uniquePagesCount} {user.uniquePagesCount === 1 ? 'página' : 'páginas'}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="flex flex-wrap gap-1.5">
                            {user.pagesBreakdown.map((pg) => (
                              <span
                                key={pg.pageId}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F3F6F3] border border-[#DCE3DA] text-[11px] font-semibold text-[#1E3A32]"
                              >
                                <span>{pg.pageLabel}</span>
                                <span className="text-[#1E5C46] font-extrabold tabular-nums">
                                  ({pg.count})
                                </span>
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right align-top text-[11px] text-[#52605A] tabular-nums whitespace-nowrap">
                          {formatDateTimePt(user.lastAccessAt)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Acessos por Página + Evolução Diária */}
        <section className="xl:col-span-5 flex flex-col gap-5">
          <div className="bg-white rounded-2xl border border-[#D5DCD2] shadow-xs p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#1E5C46]" />
                <h2 className="text-sm font-extrabold text-[#1E3A32]">Acessos por Página</h2>
              </div>
              {selectedPageId && (
                <button
                  type="button"
                  onClick={() => setSelectedPageId(null)}
                  className="text-[11px] font-bold text-[#1E5C46] hover:underline cursor-pointer"
                >
                  Limpar página
                </button>
              )}
            </div>

            <div className="space-y-3">
              {(summary?.pages || []).length === 0 ? (
                <p className="text-xs text-[#68756E] py-4 text-center">Sem acessos registrados.</p>
              ) : (
                (summary?.pages || []).map((page) => {
                  const isPageSelected = selectedPageId === page.pageId;
                  return (
                    <button
                      key={page.pageId}
                      type="button"
                      onClick={() => setSelectedPageId(isPageSelected ? null : page.pageId)}
                      className={`w-full text-left rounded-xl p-2.5 border transition-colors cursor-pointer ${
                        isPageSelected
                          ? 'bg-[#EAF3EE]/70 border-[#1E5C46]'
                          : 'bg-[#FAFBF9] border-[#E6EBE4] hover:border-[#CCD8C7]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                        <span className="font-bold text-[#1E3A32] truncate">{page.pageLabel}</span>
                        <span className="font-extrabold text-[#1E3A32] tabular-nums shrink-0">
                          {page.totalAccesses} ({page.sharePercent.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded bg-[#E6EBE4] overflow-hidden">
                        <div
                          className="h-full bg-[#1E5C46] rounded transition-all duration-300"
                          style={{ width: `${Math.max(page.sharePercent, 3)}%` }}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-[#68756E] tabular-nums">
                        <span>
                          {page.uniqueUsersCount}{' '}
                          {page.uniqueUsersCount === 1 ? 'usuário único' : 'usuários únicos'}
                        </span>
                        <span>Último: {formatDateTimePt(page.lastAccessAt)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Evolução Diária */}
          {(summary?.dailyTrend || []).length > 0 && (
            <div className="bg-white rounded-2xl border border-[#D5DCD2] shadow-xs p-5">
              <div className="flex items-center gap-2 mb-4">
                <Activity className="w-4 h-4 text-[#1E5C46]" />
                <h2 className="text-sm font-extrabold text-[#1E3A32]">Evolução Diária de Acessos</h2>
              </div>
              <div className="flex items-end gap-1.5 h-28 pt-2">
                {(summary?.dailyTrend || []).map((pt) => {
                  const heightPct = Math.max(8, Math.round((pt.accesses / maxDailyCount) * 100));
                  return (
                    <div
                      key={pt.date}
                      title={`${pt.label}: ${pt.accesses} acessos · ${pt.uniqueUsers} usuários`}
                      className="flex-1 min-w-0 flex flex-col items-center justify-end gap-1 h-full"
                    >
                      <span className="text-[10px] font-bold text-[#1E3A32] tabular-nums">
                        {pt.accesses}
                      </span>
                      <div className="w-full flex-1 flex items-end">
                        <div
                          className="w-full rounded-t bg-[#315F52] hover:bg-[#1E5C46] transition-colors"
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span className="text-[9px] font-semibold text-[#68756E] tabular-nums truncate w-full text-center">
                        {pt.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Histórico Recente de Acessos */}
      <section className="bg-white rounded-2xl border border-[#D5DCD2] shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6EBE4] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-[#1E3A32]">
              Histórico Detalhado de Acessos ({filteredRecentEvents.length})
            </h2>
            {(selectedUserKey || selectedPageId) && (
              <p className="text-[11px] text-[#52605A]">
                Filtrado por seleção ativa na tabela acima
              </p>
            )}
          </div>
          {(selectedUserKey || selectedPageId) && (
            <button
              type="button"
              onClick={() => {
                setSelectedUserKey(null);
                setSelectedPageId(null);
              }}
              className="text-xs font-bold text-[#1E5C46] hover:underline cursor-pointer"
            >
              Mostrar todos
            </button>
          )}
        </div>

        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#F6F8F6] border-b border-[#E6EBE4] z-10">
              <tr className="text-[11px] font-bold uppercase tracking-wider text-[#52605A]">
                <th className="py-2.5 px-4">Data / Hora</th>
                <th className="py-2.5 px-4">Usuário / Visitante</th>
                <th className="py-2.5 px-4">Página Acessada</th>
                <th className="py-2.5 px-4">Dispositivo</th>
                <th className="py-2.5 px-4">Origem IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2ED] text-xs">
              {filteredRecentEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#68756E]">
                    Nenhum evento encontrado.
                  </td>
                </tr>
              ) : (
                filteredRecentEvents.map((evt) => (
                  <tr key={evt.id} className="hover:bg-[#FAFBF9]">
                    <td className="py-2.5 px-4 text-[#52605A] tabular-nums whitespace-nowrap">
                      {formatDateTimePt(evt.timestamp)}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-[#1E3A32]">{evt.userLabel}</td>
                    <td className="py-2.5 px-4 font-bold text-[#1E5C46]">{evt.pageLabel}</td>
                    <td className="py-2.5 px-4 text-[#52605A]">{evt.userAgentSummary}</td>
                    <td className="py-2.5 px-4 text-[#68756E] tabular-nums">{evt.ip}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal para Alterar Senha de Administrador (quando não gerenciada por env var) */}
      {isChangePasswordOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-[#D5DCD2] shadow-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-extrabold text-[#1E3A32]">Alterar Senha de Administrador</h3>
              <button
                type="button"
                onClick={() => setIsChangePasswordOpen(false)}
                className="p-1.5 rounded-lg text-[#52605A] hover:bg-[#F3F6F3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#1E3A32] mb-1">Senha atual</label>
                <input
                  type="password"
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  className="w-full h-9 rounded-xl border border-[#CCD8C7] px-3 text-sm outline-none focus:border-[#1E5C46]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1E3A32] mb-1">Nova senha (mín. 6 caracteres)</label>
                <input
                  type="password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className="w-full h-9 rounded-xl border border-[#CCD8C7] px-3 text-sm outline-none focus:border-[#1E5C46]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1E3A32] mb-1">Confirmar nova senha</label>
                <input
                  type="password"
                  value={confirmNewPwd}
                  onChange={(e) => setConfirmNewPwd(e.target.value)}
                  className="w-full h-9 rounded-xl border border-[#CCD8C7] px-3 text-sm outline-none focus:border-[#1E5C46]"
                  required
                />
              </div>

              {changePwdMessage && (
                <div
                  className={`rounded-xl px-3 py-2 text-xs font-semibold border ${
                    changePwdMessage.type === 'success'
                      ? 'bg-[#EAF3EE] text-[#1E5C46] border-[#C5DDD0]'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {changePwdMessage.text}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsChangePasswordOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#CCD8C7] text-xs font-bold text-[#52605A] hover:bg-[#FAFBF9] cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#1E5C46] hover:bg-[#174837] text-xs font-bold text-white cursor-pointer"
                >
                  Atualizar Senha
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
