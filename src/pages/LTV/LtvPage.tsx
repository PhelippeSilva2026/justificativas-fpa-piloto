import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Download, Loader2, RefreshCw } from 'lucide-react';
import { LtvExecutiveDashboardData } from '../../types/ltv';
import { LtvCostToServeTable } from '../../components/ltv/LtvCostToServeTable';
import { LtvCacTable } from '../../components/ltv/LtvCacTable';

interface LtvPageProps {
  onBackToHub: () => void;
}

type LtvGroupFilter = 'todos' | 'custo_servir' | 'cac';

async function parseJsonSafe<T>(res: Response, fallbackMsg: string): Promise<T> {
  const text = await res.text();
  try {
    return (text ? JSON.parse(text) : {}) as T;
  } catch {
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        `Servidor ocupado ou tempo limite excedido ao consultar o BigQuery (HTTP ${res.status}). Tente novamente.`
      );
    }
    throw new Error(`${fallbackMsg} (HTTP ${res.status}).`);
  }
}

export const LtvPage: React.FC<LtvPageProps> = ({ onBackToHub }) => {
  const [groupFilter, setGroupFilter] = useState<LtvGroupFilter>('todos');
  const [dashboard, setDashboard] = useState<LtvExecutiveDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const loadDashboard = useCallback(async (forceRefresh = false) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const url = forceRefresh ? '/api/ltv/dashboard?refresh=1' : '/api/ltv/dashboard';
      const res = await fetch(url);
      const json = await parseJsonSafe<{
        success?: boolean;
        message?: string;
        data?: LtvExecutiveDashboardData;
      }>(res, 'Erro ao consultar dados LTV no BigQuery');
      if (!res.ok || !json?.success || !json.data) {
        throw new Error(json?.message || 'Erro ao carregar dados LTV.');
      }
      setDashboard(json.data);
      if (forceRefresh) {
        setRefreshTick((t) => t + 1);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao consultar dados LTV.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  const handleExportExcel = useCallback(async () => {
    setIsExporting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ltv/export-executive-excel', { method: 'POST' });
      if (!res.ok) throw new Error('Falha ao exportar Excel LTV.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Life_Time_Value_2026.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao exportar Excel.');
    } finally {
      setIsExporting(false);
    }
  }, []);

  return (
    <div className="w-full min-h-full bg-[#F4F6F4] px-4 sm:px-6 lg:px-8 py-5 flex flex-col space-y-5 pb-12">
      {/* Cabeçalho simples */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#52605A] hover:text-[#1E3A32] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar</span>
          </button>
          <h1 className="text-2xl sm:text-[28px] font-extrabold text-[#1E3A32] tracking-tight">
            Life Time Value
          </h1>
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1">
            <span>Dezembro em fechamento</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg bg-white p-1 border border-[#D5DCD2] gap-0.5">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'custo_servir', label: 'Custo de Servir' },
                { id: 'cac', label: 'CAC' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setGroupFilter(opt.id)}
                className={`px-3.5 py-1.5 rounded-md text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  groupFilter === opt.id
                    ? 'bg-[#315F52] text-white'
                    : 'text-[#52605A] hover:text-[#1E3A32]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg border border-[#D5DCD2] bg-white hover:bg-[#FAFBF9] text-sm font-bold text-[#1E3A32] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 text-[#315F52] ${isLoading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>

          {dashboard && (
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-[#315F52] hover:bg-[#274D42] text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {isExporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Excel (.xlsx)</span>
            </button>
          )}
        </div>
      </header>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-[15px] font-semibold text-red-800">
          {errorMsg}
        </div>
      )}

      {isLoading && !dashboard ? (
        <div className="bg-white rounded-xl border border-[#D5DCD2] py-14 flex items-center justify-center gap-2.5 text-[15px] font-semibold text-[#52605A]">
          <Loader2 className="w-5 h-5 animate-spin text-[#315F52]" />
          <span>Carregando tabelas LTV do BigQuery...</span>
        </div>
      ) : dashboard ? (
        <div className="space-y-6">
          {(groupFilter === 'todos' || groupFilter === 'custo_servir') && (
            <LtvCostToServeTable key={`cs-${refreshTick}`} dashboard={dashboard} />
          )}

          {(groupFilter === 'todos' || groupFilter === 'cac') && (
            <LtvCacTable key={`cac-${refreshTick}`} dashboard={dashboard} />
          )}
        </div>
      ) : null}
    </div>
  );
};

export default LtvPage;
