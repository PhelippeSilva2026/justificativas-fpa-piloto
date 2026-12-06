import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, Landmark, Loader2, RefreshCw } from 'lucide-react';
import { Ifrs16DashboardData, Ifrs16FilterState } from '../../types/ifrs16';
import { Ifrs16FilterBar } from '../../components/ifrs16/Ifrs16FilterBar';
import { Ifrs16KpiStrip } from '../../components/ifrs16/Ifrs16KpiStrip';
import { Ifrs16MonthlyChart } from '../../components/ifrs16/Ifrs16MonthlyChart';
import { Ifrs16PivotTable } from '../../components/ifrs16/Ifrs16PivotTable';
import { DatabaseUpdatingNotice } from '../../components/DatabaseUpdatingNotice';
import { GCP_CREDENTIALS_UPDATED_EVENT, fetchWithAutoCredSync, syncStoredCredentialsIfNeeded } from '../../utils/gcpCredentialsSync';

interface IFRS16PageProps {
  onBackToHub: () => void;
}

const INITIAL_FILTERS: Ifrs16FilterState = {
  contaRazao: 'ALL',
  tipoLancamento: 'ALL',
  contaContrapartida: 'ALL',
  anomes: 'ALL',
  search: '',
};

function buildQueryParams(
  filters: Ifrs16FilterState,
  debouncedSearch: string,
  forceRefresh = false
): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.contaRazao !== 'ALL') params.set('contaRazao', filters.contaRazao);
  if (filters.tipoLancamento !== 'ALL') params.set('tipoLancamento', filters.tipoLancamento);
  if (filters.contaContrapartida !== 'ALL') {
    params.set('contaContrapartida', filters.contaContrapartida);
  }
  if (filters.anomes !== 'ALL') params.set('anomes', filters.anomes);
  if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
  if (forceRefresh) params.set('refresh', '1');
  return params;
}

export const IFRS16Page: React.FC<IFRS16PageProps> = ({ onBackToHub }) => {
  const [filters, setFilters] = useState<Ifrs16FilterState>(INITIAL_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [dashboard, setDashboard] = useState<Ifrs16DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    }, 250);
    return () => clearTimeout(timer);
  }, [filters.search]);

  const queryString = useMemo(
    () => buildQueryParams(filters, debouncedSearch, reloadNonce > 0).toString(),
    [filters, debouncedSearch, reloadNonce]
  );

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setErrorMsg(null);

    fetchWithAutoCredSync(`/api/ifrs16/dashboard?${queryString}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.message || 'Erro ao carregar dados IFRS 16 do BigQuery.');
        }
        return json.data as Ifrs16DashboardData;
      })
      .then((data) => {
        setDashboard(data);
        setIsLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setErrorMsg(err?.message || 'Falha ao consultar VW_IFRS16 no BigQuery.');
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [queryString]);

  const handlePatchFilters = useCallback((patch: Partial<Ifrs16FilterState>) => {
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
        contaRazao: filters.contaRazao !== 'ALL' ? filters.contaRazao : undefined,
        tipoLancamento: filters.tipoLancamento !== 'ALL' ? filters.tipoLancamento : undefined,
        contaContrapartida:
          filters.contaContrapartida !== 'ALL' ? filters.contaContrapartida : undefined,
        anomes: filters.anomes !== 'ALL' ? filters.anomes : undefined,
        search: debouncedSearch.trim() || undefined,
      };
      const res = await fetch('/api/ifrs16/export-excel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.message || 'Erro ao exportar base IFRS 16.');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'IFRS16_VW_IFRS16.xlsx';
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
      <div className="w-full px-5 sm:px-7 lg:px-8 py-6 flex flex-col space-y-5 pb-12">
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
                <Landmark className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#1E3A32] tracking-tight truncate">
                  IFRS 16
                </h1>
                <p className="text-xs text-[#52605A] truncate">
                  Arrendamentos · Conta do Razão, Tipo de Lançamento e Contrapartida por Competência
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-bold text-[#1E3A32] bg-white hover:bg-[#FAFBF9] border border-[#D5DCD2] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#315F52] ${isLoading ? 'animate-spin' : ''}`}
              />
              <span>Atualizar</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExporting || isLoading}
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

        <Ifrs16FilterBar
          filters={filters}
          options={dashboard?.filterOptions || null}
          onChange={handlePatchFilters}
          onReset={handleResetFilters}
        />

        {errorMsg ? (
          <DatabaseUpdatingNotice
            errorMessage={errorMsg}
            onRetry={() => setReloadNonce((n) => n + 1)}
          />
        ) : (
          <>
            <Ifrs16KpiStrip
              summary={dashboard?.summary || null}
              byTipoLancamento={dashboard?.byTipoLancamento || []}
              byContrapartida={dashboard?.byContrapartida || []}
              isLoading={isLoading}
            />

            {dashboard && (
              <>
                <Ifrs16MonthlyChart
                  monthly={dashboard.monthly}
                  selectedAnomes={filters.anomes}
                  onSelectMonth={(anomes) => handlePatchFilters({ anomes })}
                />

                <Ifrs16PivotTable
                  pivotAccounts={dashboard.pivotAccounts}
                  monthColumns={dashboard.monthColumns}
                  totalsByMonth={dashboard.totalsByMonth}
                  totalGeral={dashboard.summary.totalGeral}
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

export default IFRS16Page;
