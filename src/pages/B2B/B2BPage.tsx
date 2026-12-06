import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Briefcase, Download, Loader2, RefreshCw } from 'lucide-react';
import {
  B2bDashboardData,
  B2bFilterOptions,
  B2bFilterState,
} from '../../types/b2b';
import { B2bFilterBar } from '../../components/b2b/B2bFilterBar';
import { B2bKpiStrip } from '../../components/b2b/B2bKpiStrip';
import { B2bGovernanceMatrix } from '../../components/b2b/B2bGovernanceMatrix';
import { B2bMonthlyChart } from '../../components/b2b/B2bMonthlyChart';
import { B2bBreakdownSection } from '../../components/b2b/B2bBreakdownSection';
import { DatabaseUpdatingNotice } from '../../components/DatabaseUpdatingNotice';
import { GCP_CREDENTIALS_UPDATED_EVENT, fetchWithAutoCredSync, syncStoredCredentialsIfNeeded } from '../../utils/gcpCredentialsSync';

interface B2BPageProps {
  onBackToHub: () => void;
}

const INITIAL_FILTERS: B2bFilterState = {
  team: 'ALL',
  manager: 'ALL',
  centroCusto: 'ALL',
  hrMode: 'all',
  includeInactiveCc: true,
  classificacao: 'ALL',
  areaDre: 'ALL',
  fornecedor: 'ALL',
  contaRazao: 'ALL',
  pedidoCompra: 'ALL',
  anomes: 'ALL',
  search: '',
  ledgerTipo: 'ACTUAL 2026',
};

function buildB2bQueryParams(
  filters: B2bFilterState,
  debouncedSearch: string,
  includeLedgerTipo = false
): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.team !== 'ALL') params.set('team', filters.team);
  if (filters.manager !== 'ALL') params.set('manager', filters.manager);
  if (filters.centroCusto !== 'ALL') params.set('centroCusto', filters.centroCusto);
  if (filters.hrMode !== 'all') params.set('hrMode', filters.hrMode);
  if (!filters.includeInactiveCc) params.set('includeInactiveCc', 'false');
  if (filters.classificacao !== 'ALL') params.set('classificacao', filters.classificacao);
  if (filters.areaDre !== 'ALL') params.set('areaDre', filters.areaDre);
  if (filters.fornecedor !== 'ALL') params.set('fornecedor', filters.fornecedor);
  if (filters.contaRazao !== 'ALL') params.set('contaRazao', filters.contaRazao);
  if (filters.pedidoCompra !== 'ALL') params.set('pedidoCompra', filters.pedidoCompra);
  if (filters.anomes !== 'ALL') params.set('anomes', filters.anomes);
  if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
  if (includeLedgerTipo && filters.ledgerTipo) params.set('ledgerTipo', filters.ledgerTipo);
  return params;
}

export const B2BPage: React.FC<B2BPageProps> = ({ onBackToHub }) => {
  const [filters, setFilters] = useState<B2bFilterState>(INITIAL_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [compareScope, setCompareScope] = useState<'ytd' | 'fy'>('ytd');
  const [filterOptions, setFilterOptions] = useState<B2bFilterOptions | null>(null);

  const [dashboard, setDashboard] = useState<B2bDashboardData | null>(null);
  const [isDashboardLoading, setIsDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    void syncStoredCredentialsIfNeeded().then((synced) => {
      if (synced) setReloadNonce((n) => n + 1);
    });
    const onCredsUpdated = () => setReloadNonce((n) => n + 1);
    window.addEventListener(GCP_CREDENTIALS_UPDATED_EVENT, onCredsUpdated);
    return () => window.removeEventListener(GCP_CREDENTIALS_UPDATED_EVENT, onCredsUpdated);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(filters.search);
    }, 300);
    return () => clearTimeout(timer);
  }, [filters.search]);

  useEffect(() => {
    const controller = new AbortController();
    fetchWithAutoCredSync('/api/b2b/filters', { signal: controller.signal })
      .then((res) => res.json())
      .then((json) => {
        if (json?.success && json.data) {
          setFilterOptions(json.data);
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.warn('[B2B] Falha ao carregar opções de filtro:', err);
        }
      });
    return () => controller.abort();
  }, [reloadNonce]);

  const dashboardQueryString = useMemo(
    () => buildB2bQueryParams(filters, debouncedSearch, false).toString(),
    [filters, debouncedSearch]
  );

  useEffect(() => {
    const controller = new AbortController();
    setIsDashboardLoading(true);
    setDashboardError(null);

    fetchWithAutoCredSync(`/api/b2b/dashboard?${dashboardQueryString}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.message || 'Erro ao carregar painel B2B no BigQuery.');
        }
        return json.data as B2bDashboardData;
      })
      .then((data) => {
        setDashboard(data);
        setIsDashboardLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setDashboardError(err?.message || 'Falha ao consultar BigQuery.');
        setIsDashboardLoading(false);
      });

    return () => controller.abort();
  }, [dashboardQueryString, reloadNonce]);

  const handlePatchFilters = useCallback((patch: Partial<B2bFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
    setDebouncedSearch('');
  }, []);

  const handleExportExcel = useCallback(async () => {
    setIsExporting(true);
    setExportError(null);
    try {
      const payload = {
        team: filters.team !== 'ALL' ? filters.team : undefined,
        manager: filters.manager !== 'ALL' ? filters.manager : undefined,
        centroCusto: filters.centroCusto !== 'ALL' ? filters.centroCusto : undefined,
        hrMode: filters.hrMode,
        includeInactiveCc: filters.includeInactiveCc,
        classificacao: filters.classificacao !== 'ALL' ? filters.classificacao : undefined,
        areaDre: filters.areaDre !== 'ALL' ? filters.areaDre : undefined,
        fornecedor: filters.fornecedor !== 'ALL' ? filters.fornecedor : undefined,
        contaRazao: filters.contaRazao !== 'ALL' ? filters.contaRazao : undefined,
        pedidoCompra: filters.pedidoCompra !== 'ALL' ? filters.pedidoCompra : undefined,
        anomes: filters.anomes !== 'ALL' ? filters.anomes : undefined,
        search: debouncedSearch.trim() || undefined,
        ledgerTipo: filters.ledgerTipo,
      };
      const res = await fetch('/api/b2b/export-excel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.message || 'Erro ao gerar planilha Excel de B2B.');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'B2B_Governanca_Razao_2026.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'Erro ao exportar Excel.');
    } finally {
      setIsExporting(false);
    }
  }, [filters, debouncedSearch]);

  return (
    <div className="min-h-full bg-[#F4F6F4] text-[#1E3A32]">
      <div className="w-full px-5 sm:px-7 lg:px-8 py-6 flex flex-col space-y-6 pb-12">
        {/* Cabeçalho executivo da página */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <button
              type="button"
              onClick={onBackToHub}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#52605A] hover:text-[#1E3A32] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar à Plataforma Financeira</span>
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#315F52] text-white flex items-center justify-center shrink-0 shadow-2xs">
                <Briefcase className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#1E3A32] tracking-tight truncate">
                  B2B
                </h1>
                <span className="px-2.5 py-0.5 rounded-lg bg-amber-100 border border-amber-400 text-amber-900 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">
                  Draft · Em Validação
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="inline-flex items-center p-1 bg-white border border-[#D5DCD2] rounded-xl shadow-2xs">
              <button
                type="button"
                onClick={() => setCompareScope('ytd')}
                className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  compareScope === 'ytd'
                    ? 'bg-[#315F52] text-white'
                    : 'text-[#52605A] hover:text-[#1E3A32]'
                }`}
              >
                Base YTD
              </button>
              <button
                type="button"
                onClick={() => setCompareScope('fy')}
                className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  compareScope === 'fy'
                    ? 'bg-[#315F52] text-white'
                    : 'text-[#52605A] hover:text-[#1E3A32]'
                }`}
              >
                Base FY 2026
              </button>
            </div>

            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              disabled={isDashboardLoading}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-bold text-[#1E3A32] bg-white hover:bg-[#FAFBF9] border border-[#D5DCD2] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#315F52] ${isDashboardLoading ? 'animate-spin' : ''}`}
              />
              <span>Atualizar</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExporting || isDashboardLoading}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-bold text-white bg-[#315F52] hover:bg-[#274D42] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{isExporting ? 'Gerando .xlsx...' : 'Exportar Excel (.xlsx)'}</span>
            </button>
          </div>
        </header>

        {/* Aviso de página Draft em validação */}
        <div
          role="status"
          className="bg-amber-50 border-2 border-amber-400 rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs"
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-black uppercase tracking-wide text-amber-950">
                Versão Draft — Página em Validação
              </div>
              <p className="text-xs font-medium text-amber-900 mt-0.5">
                Este painel de B2B está em validação com a área responsável. Os critérios de agrupamento, centros de custo e valores podem sofrer ajustes antes da versão final.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-lg bg-amber-500 text-white text-[11px] font-black uppercase tracking-wider whitespace-nowrap shrink-0">
            Em Validação
          </span>
        </div>

        {exportError && (
          <DatabaseUpdatingNotice
            compact
            errorMessage={exportError}
            onRetry={() => {
              setExportError(null);
              setReloadNonce((n) => n + 1);
            }}
          />
        )}

        {/* Barra de Filtros */}
        <B2bFilterBar
          filters={filters}
          options={filterOptions}
          onChange={handlePatchFilters}
          onReset={handleResetFilters}
        />

        {dashboardError ? (
          <DatabaseUpdatingNotice
            errorMessage={dashboardError}
            onRetry={() => setReloadNonce((n) => n + 1)}
          />
        ) : (
          <>
            {/* KPIs principais (Budget / Realizado / Variação) + Forecasts (4+8, 8+4, 10+2) */}
            <B2bKpiStrip
              summary={dashboard?.summary || null}
              maxActMonth={dashboard?.maxActMonth || 11}
              compareScope={compareScope}
              hasFct102={dashboard?.hasFct102 ?? true}
              hrMode={filters.hrMode}
              onChangeHrMode={(mode) => handlePatchFilters({ hrMode: mode })}
              isLoading={isDashboardLoading}
            />

            {dashboard && (
              <>
                {/* Estrutura Organizacional & Centros de Custo sob Rui */}
                <B2bGovernanceMatrix
                  byTeam={dashboard.byTeam}
                  byCostCenter={dashboard.byCostCenter}
                  byClassification={dashboard.byClassification}
                  byAreaDre={dashboard.byAreaDre}
                  refMonth={dashboard.refMonth}
                  hasFct102={dashboard.hasFct102}
                  filters={filters}
                  onSelectFilter={handlePatchFilters}
                />

                {/* Evolução Mensal 2026 (Jan–Dez em linha única) */}
                <B2bMonthlyChart
                  monthly={dashboard.monthly}
                  selectedAnomes={filters.anomes}
                  hasFct102={dashboard.hasFct102}
                  onSelectMonth={(anomes) => handlePatchFilters({ anomes })}
                />

                {/* Fornecedores, Contas Contábeis & Pedidos/Contratos */}
                <B2bBreakdownSection
                  bySupplier={dashboard.bySupplier}
                  byAccount={dashboard.byAccount}
                  byPurchaseOrder={dashboard.byPurchaseOrder}
                  filters={filters}
                  onSelectFilter={handlePatchFilters}
                />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default B2BPage;
