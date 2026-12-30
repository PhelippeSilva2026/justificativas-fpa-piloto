import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Building2,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  RealEstateDashboardData,
  RealEstateExcelModelData,
  RealEstateFilterOptions,
  RealEstateFilterState,
  RealEstateUfDrilldownData,
} from '../../types/realEstate';
import { RealEstateFilterBar } from '../../components/realestate/RealEstateFilterBar';
import { RealEstateKpiStrip } from '../../components/realestate/RealEstateKpiStrip';
import { RealEstateBasePlSection } from '../../components/realestate/RealEstateBasePlSection';
import { RealEstateMonthlyChart } from '../../components/realestate/RealEstateMonthlyChart';
import { RealEstateUfDrilldown } from '../../components/realestate/RealEstateUfDrilldown';
import { RealEstateBreakdownGrid } from '../../components/realestate/RealEstateBreakdownGrid';
import { RealEstateContractsStationsSection } from '../../components/realestate/RealEstateContractsStationsSection';
import { RealEstateExcelView } from '../../components/realestate/RealEstateExcelView';
import { DatabaseUpdatingNotice } from '../../components/DatabaseUpdatingNotice';
import { GCP_CREDENTIALS_UPDATED_EVENT, fetchWithAutoCredSync, syncStoredCredentialsIfNeeded } from '../../utils/gcpCredentialsSync';
import { formatAnomesSelectionLabel } from '../../utils/anomesRange';

interface RealEstatePageProps {
  onBackToHub: () => void;
}

type ViewMode = 'executive' | 'excel';

const INITIAL_FILTERS: RealEstateFilterState = {
  tipo: 'ACTUAL 2026',
  anomes: 'ALL',
  contrato: 'ALL',
  uf: 'ALL',
  ufMode: 'consolidated',
  centroCusto: 'ALL',
  estacao: 'ALL',
  fornecedor: 'ALL',
  pais: 'ALL',
  tipoOperacao: 'ALL',
  tipoRe: 'ALL',
  classificacao: 'ALL',
  search: '',
};

function buildFilterSearchParams(
  filters: RealEstateFilterState,
  debouncedSearch: string
): URLSearchParams {
  const params = new URLSearchParams();
  params.set('tipo', filters.tipo || 'ACTUAL 2026');
  if (filters.anomes !== 'ALL') params.set('anomes', filters.anomes);
  if (filters.contrato !== 'ALL') params.set('contrato', filters.contrato);
  if (filters.uf !== 'ALL') params.set('uf', filters.uf);
  params.set('ufMode', filters.ufMode);
  if (filters.centroCusto !== 'ALL') params.set('centroCusto', filters.centroCusto);
  if (filters.estacao !== 'ALL') params.set('estacao', filters.estacao);
  if (filters.fornecedor !== 'ALL') params.set('fornecedor', filters.fornecedor);
  if (filters.pais !== 'ALL') params.set('pais', filters.pais);
  if (filters.tipoOperacao !== 'ALL') params.set('tipoOperacao', filters.tipoOperacao);
  if (filters.tipoRe !== 'ALL') params.set('tipoRe', filters.tipoRe);
  if (filters.classificacao !== 'ALL') params.set('classificacao', filters.classificacao);
  if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
  return params;
}

export const RealEstatePage: React.FC<RealEstatePageProps> = ({ onBackToHub }) => {
  const [viewMode, setViewMode] = useState<ViewMode>('executive');
  const [filters, setFilters] = useState<RealEstateFilterState>(INITIAL_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterOptions, setFilterOptions] = useState<RealEstateFilterOptions | null>(null);

  // Estado da Visão Executiva
  const [dashboard, setDashboard] = useState<RealEstateDashboardData | null>(null);
  const [isDashboardLoading, setIsDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const [selectedDrillUf, setSelectedDrillUf] = useState<string>('');
  const [ufDrill, setUfDrill] = useState<RealEstateUfDrilldownData | null>(null);
  const [isDrillLoading, setIsDrillLoading] = useState(false);

  // Estado da Visão Base P&L / Excel (Análise + Base P&L)
  const [actCutoffMonth, setActCutoffMonth] = useState<number>(11);
  const [includeOverheadCc, setIncludeOverheadCc] = useState<boolean>(true);
  const [unit, setUnit] = useState<'mi' | 'full'>('mi');
  const [excelSign, setExcelSign] = useState<boolean>(true);
  const [excelModel, setExcelModel] = useState<RealEstateExcelModelData | null>(null);
  const [isExcelModelLoading, setIsExcelModelLoading] = useState(false);
  const [excelModelError, setExcelModelError] = useState<string | null>(null);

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

  // Opções de filtros conforme cenário (TIPO) selecionado
  useEffect(() => {
    const controller = new AbortController();
    fetchWithAutoCredSync(`/api/real-estate/filters?tipo=${encodeURIComponent(filters.tipo)}`, {
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then((json) => {
        if (json?.success && json.data) {
          setFilterOptions(json.data);
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.warn('[Real Estate] Falha ao carregar opções de filtro:', err);
        }
      });
    return () => controller.abort();
  }, [filters.tipo, reloadNonce]);

  const filterQueryString = useMemo(
    () => buildFilterSearchParams(filters, debouncedSearch).toString(),
    [filters, debouncedSearch]
  );

  // Dashboard Visão Executiva
  useEffect(() => {
    if (viewMode !== 'executive') return;

    const controller = new AbortController();
    setIsDashboardLoading(true);
    setDashboardError(null);

    fetchWithAutoCredSync(`/api/real-estate/dashboard?${filterQueryString}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.message || 'Erro ao carregar painel de Real Estate no BigQuery.');
        }
        return json.data as RealEstateDashboardData;
      })
      .then((data) => {
        setDashboard(data);
        setIsDashboardLoading(false);

        setSelectedDrillUf((prev) => {
          if (filters.uf !== 'ALL') return filters.uf;
          if (prev && data.byUf.some((u) => u.uf === prev)) return prev;
          const firstValidUf =
            data.byUf.find((u) => u.uf !== 'Sem UF')?.uf || data.byUf[0]?.uf || '';
          return firstValidUf;
        });
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setDashboardError(err?.message || 'Falha ao consultar BigQuery.');
        setIsDashboardLoading(false);
      });

    return () => controller.abort();
  }, [viewMode, filterQueryString, filters.uf, reloadNonce]);

  // Drill-down por UF
  useEffect(() => {
    if (viewMode !== 'executive') return;
    if (!selectedDrillUf) {
      setUfDrill(null);
      return;
    }

    const controller = new AbortController();
    setIsDrillLoading(true);

    const params = buildFilterSearchParams(filters, debouncedSearch);
    params.set('uf', selectedDrillUf);

    fetchWithAutoCredSync(`/api/real-estate/uf-drill?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.message || 'Erro ao carregar detalhamento da UF.');
        }
        return json.data as RealEstateUfDrilldownData;
      })
      .then((data) => {
        setUfDrill(data);
        setIsDrillLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setIsDrillLoading(false);
      });

    return () => controller.abort();
  }, [viewMode, selectedDrillUf, filters, debouncedSearch, reloadNonce]);

  const basePlFilterParams = useMemo(() => {
    const params = new URLSearchParams({
      actCutoffMonth: String(actCutoffMonth),
      includeOverheadCc: String(includeOverheadCc),
    });
    if (filters.anomes !== 'ALL') params.set('anomes', filters.anomes);
    if (filters.contrato !== 'ALL') params.set('contrato', filters.contrato);
    if (filters.uf !== 'ALL') params.set('uf', filters.uf);
    params.set('ufMode', filters.ufMode);
    if (filters.centroCusto !== 'ALL') params.set('centroCusto', filters.centroCusto);
    if (filters.estacao !== 'ALL') params.set('estacao', filters.estacao);
    if (filters.fornecedor !== 'ALL') params.set('fornecedor', filters.fornecedor);
    if (filters.pais !== 'ALL') params.set('pais', filters.pais);
    if (filters.tipoOperacao !== 'ALL') params.set('tipoOperacao', filters.tipoOperacao);
    if (filters.tipoRe !== 'ALL') params.set('tipoRe', filters.tipoRe);
    if (filters.classificacao !== 'ALL') params.set('classificacao', filters.classificacao);
    if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
    return params.toString();
  }, [
    actCutoffMonth,
    includeOverheadCc,
    filters.anomes,
    filters.contrato,
    filters.uf,
    filters.ufMode,
    filters.centroCusto,
    filters.estacao,
    filters.fornecedor,
    filters.pais,
    filters.tipoOperacao,
    filters.tipoRe,
    filters.classificacao,
    debouncedSearch,
  ]);

  const hasActualOnlyFilter = useMemo(
    () =>
      filters.contrato !== 'ALL' ||
      filters.uf !== 'ALL' ||
      filters.estacao !== 'ALL' ||
      filters.fornecedor !== 'ALL' ||
      filters.tipoOperacao !== 'ALL',
    [
      filters.contrato,
      filters.uf,
      filters.estacao,
      filters.fornecedor,
      filters.tipoOperacao,
    ]
  );

  const activeFiltersSummary = useMemo(() => {
    const items: string[] = [];
    if (filters.anomes !== 'ALL') items.push(`Meses: ${formatAnomesSelectionLabel(filters.anomes)}`);
    if (filters.contrato !== 'ALL') {
      items.push(`Contrato: ${filters.contrato === '__EMPTY__' ? 'Sem Contrato' : filters.contrato}`);
    }
    if (filters.uf !== 'ALL') items.push(`UF: ${filters.uf}`);
    if (filters.pais !== 'ALL') items.push(`País: ${filters.pais}`);
    if (filters.centroCusto !== 'ALL') {
      items.push(`CC: ${filters.centroCusto === '__EMPTY__' ? 'Sem CC' : filters.centroCusto}`);
    }
    if (filters.estacao !== 'ALL') {
      items.push(`Estação: ${filters.estacao === '__EMPTY__' ? 'Sem Estação' : filters.estacao}`);
    }
    if (filters.fornecedor !== 'ALL') {
      items.push(`Fornecedor: ${filters.fornecedor === '__EMPTY__' ? 'Sem Fornecedor' : filters.fornecedor}`);
    }
    if (filters.classificacao !== 'ALL') items.push(`Classif.: ${filters.classificacao}`);
    if (filters.tipoRe !== 'ALL') {
      items.push(`TIPO_RE: ${filters.tipoRe === '__EMPTY__' ? 'Sem TIPO_RE' : filters.tipoRe}`);
    }
    if (filters.tipoOperacao !== 'ALL') {
      items.push(`Operação: ${filters.tipoOperacao === '__EMPTY__' ? 'Não Classificado' : filters.tipoOperacao}`);
    }
    if (debouncedSearch.trim()) items.push(`Busca: "${debouncedSearch.trim()}"`);
    return items;
  }, [filters, debouncedSearch]);

  // Dados da Visão Excel / Base P&L (Aba Análise + Aba Base P&L)
  useEffect(() => {
    const controller = new AbortController();
    setIsExcelModelLoading(true);
    setExcelModelError(null);

    fetchWithAutoCredSync(`/api/real-estate/excel-model?${basePlFilterParams}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.message || 'Erro ao carregar modelo P&L de Real Estate.');
        }
        return json.data as RealEstateExcelModelData;
      })
      .then((data) => {
        setExcelModel(data);
        setIsExcelModelLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setExcelModelError(err?.message || 'Falha ao carregar modelo Excel no BigQuery.');
        setIsExcelModelLoading(false);
      });

    return () => controller.abort();
  }, [basePlFilterParams, reloadNonce]);

  const handleChangeFilter = useCallback(
    <K extends keyof RealEstateFilterState>(key: K, value: RealEstateFilterState[K]) => {
      setFilters((prev) => {
        if (key === 'tipo') {
          return {
            ...INITIAL_FILTERS,
            tipo: String(value),
          };
        }
        return { ...prev, [key]: value };
      });
    },
    []
  );

  const handleResetFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
    setDebouncedSearch('');
  }, []);

  const handleToggleValue = useCallback(
    (
      key:
        | 'contrato'
        | 'estacao'
        | 'centroCusto'
        | 'fornecedor'
        | 'uf'
        | 'pais'
        | 'classificacao',
      value: string
    ) => {
      setFilters((prev) => ({
        ...prev,
        [key]: prev[key] === value ? 'ALL' : value,
      }));
    },
    []
  );

  const handleSelectPlLeafFilter = useCallback((leafKey: string) => {
    const classifMap: Record<string, string> = {
      rev_venda_predios: 'Real Estate - Venda de Prédios',
      rev_locacoes: 'Real Estate Revenue',
      rentals_ifrs16: 'RE Opex - IFRS16',
      rentals_iptu: 'Tax - Other Tax Real Estate',
      fac_manutencao: 'RE Opex - Maintenance',
      fac_limpeza: 'RE Opex - Cleaning',
      pdd_projetada: 'PDD V.TAL',
      ex_brasil: 'International Connectivity - Real Estate',
      ovh_consultoria: 'Finanças - Consultorias',
      ovh_bpo: 'BPO',
      ovh_viagens: 'Finanças - Viagens',
    };
    const targetClassif = classifMap[leafKey];
    if (targetClassif) {
      setFilters((prev) => ({
        ...prev,
        classificacao: prev.classificacao === targetClassif ? 'ALL' : targetClassif,
      }));
      return;
    }
    if (leafKey === 'rentals_adm') {
      setFilters((prev) => ({
        ...prev,
        tipoOperacao: prev.tipoOperacao === 'PREDIO ADM' ? 'ALL' : 'PREDIO ADM',
      }));
      return;
    }
    const tipoReMap: Record<string, string> = {
      rentals_comodato: 'Locação Imoveis - Comodato',
      util_agua: 'Água',
      util_comodato: 'Água - Comodato',
    };
    const targetTipoRe = tipoReMap[leafKey];
    if (targetTipoRe) {
      setFilters((prev) => ({
        ...prev,
        tipoRe: prev.tipoRe === targetTipoRe ? 'ALL' : targetTipoRe,
      }));
    }
  }, []);

  const handleExportExecutiveExcel = useCallback(async () => {
    setIsExporting(true);
    setExportError(null);
    try {
      const body = {
        tipo: filters.tipo,
        anomes: filters.anomes !== 'ALL' ? filters.anomes : undefined,
        contrato: filters.contrato !== 'ALL' ? filters.contrato : undefined,
        uf: filters.uf !== 'ALL' ? filters.uf : undefined,
        ufMode: filters.ufMode,
        centroCusto: filters.centroCusto !== 'ALL' ? filters.centroCusto : undefined,
        estacao: filters.estacao !== 'ALL' ? filters.estacao : undefined,
        fornecedor: filters.fornecedor !== 'ALL' ? filters.fornecedor : undefined,
        pais: filters.pais !== 'ALL' ? filters.pais : undefined,
        tipoOperacao: filters.tipoOperacao !== 'ALL' ? filters.tipoOperacao : undefined,
        tipoRe: filters.tipoRe !== 'ALL' ? filters.tipoRe : undefined,
        classificacao: filters.classificacao !== 'ALL' ? filters.classificacao : undefined,
        search: debouncedSearch.trim() || undefined,
      };

      const res = await fetch('/api/real-estate/export-excel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.message || 'Não foi possível gerar o Excel de Real Estate.');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Real_Estate_${filters.tipo.replace(/\s+/g, '_')}_Razao.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao exportar planilha.';
      setExportError(msg);
    } finally {
      setIsExporting(false);
    }
  }, [filters, debouncedSearch]);

  const handleExportModelExcel = useCallback(
    async (signFlag: boolean) => {
      setIsExporting(true);
      setExportError(null);
      try {
        const res = await fetch('/api/real-estate/export-model-excel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            actCutoffMonth,
            includeOverheadCc,
            excelSign: signFlag,
            anomes: filters.anomes !== 'ALL' ? filters.anomes : undefined,
            contrato: filters.contrato !== 'ALL' ? filters.contrato : undefined,
            uf: filters.uf !== 'ALL' ? filters.uf : undefined,
            ufMode: filters.ufMode,
            centroCusto: filters.centroCusto !== 'ALL' ? filters.centroCusto : undefined,
            estacao: filters.estacao !== 'ALL' ? filters.estacao : undefined,
            fornecedor: filters.fornecedor !== 'ALL' ? filters.fornecedor : undefined,
            pais: filters.pais !== 'ALL' ? filters.pais : undefined,
            tipoOperacao: filters.tipoOperacao !== 'ALL' ? filters.tipoOperacao : undefined,
            tipoRe: filters.tipoRe !== 'ALL' ? filters.tipoRe : undefined,
            classificacao: filters.classificacao !== 'ALL' ? filters.classificacao : undefined,
            search: debouncedSearch.trim() || undefined,
          }),
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson?.message || 'Erro ao exportar modelo P&L.');
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'Real_Estate_Modelo_Base_PL_2026.xlsx';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Erro ao exportar modelo.';
        setExportError(msg);
      } finally {
        setIsExporting(false);
      }
    },
    [actCutoffMonth, includeOverheadCc, filters, debouncedSearch]
  );

  const handleExportDeparaRules = useCallback(async () => {
    setIsExporting(true);
    setExportError(null);
    try {
      const res = await fetch('/api/real-estate/export-depara-rules');
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.message || 'Erro ao gerar planilha de regras De/Para.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Real_Estate_Regras_DePara.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao baixar regras De/Para.';
      setExportError(msg);
    } finally {
      setIsExporting(false);
    }
  }, []);

  return (
    <div className="w-full min-h-full bg-[#F4F6F4] px-5 sm:px-7 lg:px-8 py-6 flex flex-col space-y-6 pb-12">
      {/* Cabeçalho executivo + alternância Visão Executiva / Visão Excel (Tabela) */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#52605A] hover:text-[#1E3A32] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar à Plataforma Financeira</span>
          </button>

          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#315F52] text-white flex items-center justify-center shrink-0 shadow-2xs">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#1E3A32] tracking-tight">
                Real Estate
              </h1>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Seletor Visão Executiva vs Visão Excel */}
          <div className="inline-flex rounded-xl bg-white p-1 border border-[#D5DCD2] shadow-2xs">
            <button
              type="button"
              onClick={() => setViewMode('executive')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'executive'
                  ? 'bg-[#315F52] text-white'
                  : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Visão Executiva</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('excel')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'excel'
                  ? 'bg-[#315F52] text-white'
                  : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Visão Excel (Tabela)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            disabled={isDashboardLoading || isExcelModelLoading}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#D5DCD2] bg-white hover:bg-[#FAFBF9] text-xs font-bold text-[#1E3A32] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#315F52] ${
                isDashboardLoading || isExcelModelLoading ? 'animate-spin' : ''
              }`}
            />
            <span>Atualizar</span>
          </button>

          <button
            type="button"
            onClick={handleExportDeparaRules}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#D5DCD2] bg-white hover:bg-[#FAFBF9] text-xs font-bold text-[#1E3A32] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            title="Baixar planilha Excel com todas as regras De/Para e fontes do BigQuery"
          >
            <Download className="w-3.5 h-3.5 text-[#315F52]" />
            <span>Regras De/Para (.xlsx)</span>
          </button>

          {viewMode === 'executive' && (
            <button
              type="button"
              onClick={handleExportExecutiveExcel}
              disabled={isExporting || isDashboardLoading}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#315F52] hover:bg-[#274D42] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{isExporting ? 'Gerando Excel...' : 'Exportar Razão (.xlsx)'}</span>
            </button>
          )}
        </div>
      </header>

      {(dashboardError || exportError) && (
        <DatabaseUpdatingNotice
          errorMessage={dashboardError || exportError}
          onRetry={() => {
            setExportError(null);
            setReloadNonce((n) => n + 1);
          }}
        />
      )}

      <RealEstateFilterBar
        filters={filters}
        options={filterOptions}
        onChangeFilter={handleChangeFilter}
        onResetFilters={handleResetFilters}
        isLoading={isDashboardLoading || isExcelModelLoading}
        hideTipoSelector={viewMode === 'excel'}
      />

      {viewMode === 'excel' ? (
        <RealEstateExcelView
          data={excelModel}
          isLoading={isExcelModelLoading}
          error={excelModelError}
          actCutoffMonth={actCutoffMonth}
          includeOverheadCc={includeOverheadCc}
          unit={unit}
          excelSign={excelSign}
          onChangeCutoffMonth={setActCutoffMonth}
          onChangeIncludeOverheadCc={setIncludeOverheadCc}
          onChangeUnit={setUnit}
          onChangeExcelSign={setExcelSign}
          onRetry={() => setReloadNonce((n) => n + 1)}
          onExportModelExcel={handleExportModelExcel}
          isExporting={isExporting}
          selectedAnomes={filters.anomes}
          hasActualOnlyFilter={hasActualOnlyFilter}
          activeFiltersSummary={activeFiltersSummary}
        />
      ) : (
        <>
          <RealEstateKpiStrip
            summary={dashboard?.summary || null}
            scenarioSummary={dashboard?.scenarioSummary || null}
            isLoading={isDashboardLoading}
          />

          <RealEstateBasePlSection
            data={excelModel}
            isLoading={isExcelModelLoading}
            error={excelModelError}
            unit={unit}
            excelSign={excelSign}
            onRetry={() => setReloadNonce((n) => n + 1)}
            onExportModelExcel={handleExportModelExcel}
            isExporting={isExporting}
            onSelectPlLeafFilter={handleSelectPlLeafFilter}
            selectedAnomes={filters.anomes}
            selectedTipo={filters.tipo}
            hasActualOnlyFilter={hasActualOnlyFilter}
            activeFiltersSummary={activeFiltersSummary}
          />

          <RealEstateMonthlyChart
            monthly={dashboard?.monthly || []}
            selectedAnomes={filters.anomes}
            tipoLabel={filters.tipo}
            onSelectMonth={(anomes) => handleChangeFilter('anomes', anomes)}
          />

          <RealEstateUfDrilldown
            byUf={dashboard?.byUf || []}
            byCountry={dashboard?.byCountry || []}
            ufMode={filters.ufMode}
            activeUfFilter={filters.uf}
            activeCountryFilter={filters.pais}
            selectedDrillUf={selectedDrillUf}
            drillData={ufDrill}
            isDrillLoading={isDrillLoading}
            onChangeUfMode={(mode) => handleChangeFilter('ufMode', mode)}
            onSelectDrillUf={setSelectedDrillUf}
            onApplyUfFilter={(uf) => handleChangeFilter('uf', uf)}
            onToggleCountryFilter={(pais) => handleToggleValue('pais', pais)}
            onToggleStationFilter={(st) => handleToggleValue('estacao', st)}
            onToggleContractFilter={(ct) => handleToggleValue('contrato', ct)}
            onToggleCcFilter={(cc) => handleToggleValue('centroCusto', cc)}
            activeStation={filters.estacao}
            activeContract={filters.contrato}
            activeCc={filters.centroCusto}
          />

          <RealEstateBreakdownGrid
            byCostCenter={dashboard?.byCostCenter || []}
            byClassification={dashboard?.byClassification || []}
            bySupplier={dashboard?.bySupplier || []}
            byAccount={dashboard?.byAccount || []}
            activeCc={filters.centroCusto}
            activeClassification={filters.classificacao}
            activeSupplier={filters.fornecedor}
            onToggleCcFilter={(cc) => handleToggleValue('centroCusto', cc)}
            onToggleClassificationFilter={(cl) => handleToggleValue('classificacao', cl)}
            onToggleSupplierFilter={(sup) => handleToggleValue('fornecedor', sup)}
          />

          <RealEstateContractsStationsSection
            byContract={dashboard?.byContract || []}
            byStation={dashboard?.byStation || []}
            activeContract={filters.contrato}
            activeStation={filters.estacao}
            onToggleContractFilter={(ct) => handleToggleValue('contrato', ct)}
            onToggleStationFilter={(st) => handleToggleValue('estacao', st)}
          />
        </>
      )}
    </div>
  );
};

export default RealEstatePage;
