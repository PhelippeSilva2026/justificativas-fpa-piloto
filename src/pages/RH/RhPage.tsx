import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
  Users,
} from 'lucide-react';
import {
  RhDashboardResponse,
  RhFilterState,
  RhUnitMode,
} from '../../types/rh';
import { RhFilterBar } from '../../components/rh/RhFilterBar';
import { RhBudgetBoard } from '../../components/rh/RhBudgetBoard';

interface RhPageProps {
  onBackToHub: () => void;
}

const INITIAL_FILTERS: RhFilterState = {
  natureza: 'ALL',
  empresa: 'ALL',
  centroCusto: 'ALL',
  mes: 'ALL',
};

function buildRhQueryParams(filters: RhFilterState): string {
  const params = new URLSearchParams();
  if (filters.natureza !== 'ALL') params.set('natureza', filters.natureza);
  if (filters.empresa !== 'ALL') params.set('empresa', filters.empresa);
  if (filters.centroCusto !== 'ALL') params.set('centroCusto', filters.centroCusto);
  if (filters.mes !== 'ALL') params.set('mes', filters.mes);
  return params.toString();
}

export const RhPage: React.FC<RhPageProps> = ({ onBackToHub }) => {
  const [filters, setFilters] = useState<RhFilterState>(INITIAL_FILTERS);
  const [unit, setUnit] = useState<RhUnitMode>('mm');
  const [dashboard, setDashboard] = useState<RhDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const queryString = useMemo(() => buildRhQueryParams(filters), [filters]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setErrorMsg(null);

    fetch(`/api/rh/dashboard?${queryString}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.message || 'Erro ao carregar dados do módulo RH.');
        }
        return json.data as RhDashboardResponse;
      })
      .then((data) => {
        setDashboard(data);
        setIsLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setErrorMsg(err?.message || 'Falha ao consultar dados de RH 2027.');
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [queryString, reloadNonce]);

  const handlePatchFilters = useCallback((patch: Partial<RhFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
  }, []);

  const handleUploadFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      const base64 = btoa(binary);

      const res = await fetch('/api/rh/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, base64 }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || 'Erro ao processar planilha Excel do RH.');
      }
      setFilters(INITIAL_FILTERS);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Falha ao importar planilha.');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, []);

  const handleExportExcel = useCallback(async () => {
    setIsExporting(true);
    try {
      const res = await fetch('/api/rh/export-excel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          natureza: filters.natureza !== 'ALL' ? filters.natureza : undefined,
          empresa: filters.empresa !== 'ALL' ? filters.empresa : undefined,
          centroCusto: filters.centroCusto !== 'ALL' ? filters.centroCusto : undefined,
          mes: filters.mes !== 'ALL' ? filters.mes : undefined,
        }),
      });
      if (!res.ok) throw new Error('Falha ao exportar Excel RH.');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Quadro_HR_Budget_2027.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Erro ao exportar Excel.');
    } finally {
      setIsExporting(false);
    }
  }, [filters]);

  const scopeLabel =
    filters.natureza === 'OPEX'
      ? 'OPEX'
      : filters.natureza === 'CAPEX'
        ? 'CAPEX'
        : 'OPEX + CAPEX';

  return (
    <div className="min-h-full bg-[#F4F6F4] text-[#1E3A32]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.xlsm"
        className="hidden"
        onChange={(e) => handleUploadFile(e.target.files?.[0])}
      />

      <div className="w-full px-5 sm:px-7 lg:px-8 py-6 flex flex-col space-y-6 pb-12">
        {/* Cabeçalho executivo padrão da plataforma */}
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
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#1E3A32] tracking-tight truncate">
                  RH — Budget 2027
                </h1>
                <p className="text-xs text-[#52605A] truncate">
                  {dashboard?.meta
                    ? `Base: ${dashboard.meta.fileName} · ${dashboard.meta.razaoRowsCount.toLocaleString('pt-BR')} lançamentos Razão · ${dashboard.meta.costSharingRowsCount.toLocaleString('pt-BR')} rateios Cost Sharing`
                    : 'Visão consolidada de Pessoal · Abas Razão & Cost Sharing'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="inline-flex items-center p-1 bg-white border border-[#D5DCD2] rounded-xl shadow-2xs">
              <button
                type="button"
                onClick={() => setUnit('mm')}
                className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  unit === 'mm' ? 'bg-[#315F52] text-white' : 'text-[#52605A] hover:text-[#1E3A32]'
                }`}
              >
                R$ milhões
              </button>
              <button
                type="button"
                onClick={() => setUnit('brl')}
                className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  unit === 'brl' ? 'bg-[#315F52] text-white' : 'text-[#52605A] hover:text-[#1E3A32]'
                }`}
              >
                R$ exato
              </button>
            </div>

            {dashboard?.hasDataset && (
              <>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  disabled={isLoading}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-bold text-[#1E3A32] bg-white hover:bg-[#FAFBF9] border border-[#D5DCD2] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#315F52] ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Atualizar</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={isExporting}
                  className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-bold text-white bg-[#315F52] hover:bg-[#274D42] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isExporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{isExporting ? 'Gerando .xlsx...' : 'Exportar Excel (.xlsx)'}</span>
                </button>
              </>
            )}
          </div>
        </header>

        {importError && (
          <div className="bg-red-50 border border-red-200 rounded-2xl px-4 py-3 text-xs font-semibold text-red-800">
            {importError}
          </div>
        )}

        {/* Filtros superiores: OPEX/CAPEX, Empresa, Centro de Custo e Mês */}
        <RhFilterBar
          filters={filters}
          options={dashboard?.options || { empresas: [], costCenters: [], months: [] }}
          onChange={handlePatchFilters}
          onReset={handleResetFilters}
        />

        {errorMsg ? (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-sm font-semibold text-red-800">
            {errorMsg}
          </div>
        ) : isLoading && !dashboard ? (
          <div className="bg-white border border-[#D5DCD2] rounded-2xl p-12 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#315F52]" />
            <p className="text-xs font-semibold text-[#52605A]">
              Carregando Quadro HR – Budget 2027...
            </p>
          </div>
        ) : !dashboard?.hasDataset || !dashboard.quadro ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleUploadFile(e.dataTransfer.files?.[0]);
            }}
            className="bg-white border border-dashed border-[#CCD8C7] rounded-2xl p-8 sm:p-10 flex flex-col items-center text-center gap-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#EBF0EC] text-[#315F52] flex items-center justify-center">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div className="max-w-xl space-y-1.5">
              <h2 className="text-base font-extrabold text-[#1E3A32]">
                Importe a planilha do RH (Budget 2027)
              </h2>
              <p className="text-xs text-[#52605A] leading-relaxed">
                Selecione ou arraste aqui o arquivo <strong>.xlsx</strong> contendo as abas <strong>Razão</strong> e <strong>Cost Sharing</strong>. Os dados ficam salvos no servidor para consulta imediata e filtros por OPEX/CAPEX, Empresa, Centro de Custo e Mês.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isImporting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#315F52] hover:bg-[#274D42] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              {isImporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>{isImporting ? 'Processando planilha...' : 'Selecionar Planilha RH (.xlsx)'}</span>
            </button>
          </div>
        ) : (
          <RhBudgetBoard
            quadro={dashboard.quadro}
            sourceScaleIsReais={dashboard.meta?.sourceScaleIsReais ?? true}
            unit={unit}
            scopeLabel={scopeLabel}
            breakdown={dashboard.breakdown}
            unmappedLines={dashboard.unmappedLines}
          />
        )}
      </div>
    </div>
  );
};

export default RhPage;
