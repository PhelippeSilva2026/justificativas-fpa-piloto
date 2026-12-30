import React, { useState } from 'react';
import {
  BarChart3,
  Download,
  Loader2,
  SlidersHorizontal,
  Table2,
} from 'lucide-react';
import {
  RealEstateAnaliseChartSummary,
  RealEstateAnaliseRow,
  RealEstateExcelModelData,
} from '../../types/realEstate';
import { formatExcelNumber } from './realEstateFormatters';
import { DatabaseUpdatingNotice } from '../DatabaseUpdatingNotice';
import {
  REAL_ESTATE_CUTOFF_OPTIONS,
  RealEstateBasePlSection,
} from './RealEstateBasePlSection';

interface RealEstateExcelViewProps {
  data: RealEstateExcelModelData | null;
  isLoading: boolean;
  error: string | null;
  actCutoffMonth: number;
  includeOverheadCc: boolean;
  unit?: 'mi' | 'full';
  excelSign?: boolean;
  onChangeCutoffMonth: (m: number) => void;
  onChangeIncludeOverheadCc: (include: boolean) => void;
  onChangeUnit?: (u: 'mi' | 'full') => void;
  onChangeExcelSign?: (s: boolean) => void;
  onRetry: () => void;
  onExportModelExcel: (excelSign: boolean) => void;
  isExporting: boolean;
  selectedAnomes?: string;
  hasActualOnlyFilter?: boolean;
  activeFiltersSummary?: string[];
}

type ExcelSubTab = 'base_pl' | 'analise';

const StackedSummaryChart: React.FC<{
  title: string;
  summary: RealEstateAnaliseChartSummary;
  unit: 'mi' | 'full';
  excelSign: boolean;
  cutoffMonth: number;
}> = ({ title, summary, unit, excelSign, cutoffMonth }) => {
  const fmt = (v: number, dec: 1 | 2 = 2) =>
    formatExcelNumber(v, { unit, decimals: dec, excelSign });

  const bgtActAbs = Math.abs(summary.bgtActPeriod);
  const bgtFctAbs = Math.abs(summary.bgtFctPeriod);
  const bgtTotAbs = Math.max(0.01, bgtActAbs + bgtFctAbs);

  const realActAbs = Math.abs(summary.realActPeriod);
  const realFctAbs = Math.abs(summary.realFctPeriod);
  const realTotAbs = Math.max(0.01, realActAbs + realFctAbs);

  const maxStack = Math.max(1, bgtTotAbs, realTotAbs);
  const svgH = 148;
  const maxBarH = 116;

  const bgtActH = Math.round((bgtActAbs / maxStack) * maxBarH);
  const bgtFctH = Math.round((bgtFctAbs / maxStack) * maxBarH);
  const realActH = Math.round((realActAbs / maxStack) * maxBarH);
  const realFctH = Math.round((realFctAbs / maxStack) * maxBarH);

  const bgtTotalSigned = excelSign ? -summary.bgtTotal : summary.bgtTotal;
  const realTotalSigned = excelSign ? -summary.realTotal : summary.realTotal;
  const deltaPct =
    bgtTotalSigned !== 0
      ? ((realTotalSigned - bgtTotalSigned) / Math.abs(bgtTotalSigned)) * 100
      : 0;

  return (
    <div className="bg-white rounded-2xl border border-[#D5DCD2] p-4 shadow-2xs flex flex-col justify-between">
      <div>
        <div className="text-xs font-extrabold text-[#1E3A32] mb-2">{title}</div>
        <div className="overflow-x-auto">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="border-b border-[#E6EBE4] text-[#52605A] font-bold">
                <th className="py-1.5 text-left">Cenário</th>
                <th className="py-1.5 text-right">ACT (1–{cutoffMonth})</th>
                <th className="py-1.5 text-right">FCT ({cutoffMonth + 1}–12)</th>
                <th className="py-1.5 text-right">Total</th>
                <th className="py-1.5 text-right">Δ %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4] tabular-nums">
              <tr>
                <td className="py-1.5 font-bold text-[#52605A]">RE Bgt</td>
                <td className="py-1.5 text-right font-semibold text-[#1E3A32]">
                  {fmt(summary.bgtActPeriod, 2)}
                </td>
                <td className="py-1.5 text-right font-semibold text-[#1E3A32]">
                  {fmt(summary.bgtFctPeriod, 2)}
                </td>
                <td className="py-1.5 text-right font-extrabold text-[#1E3A32]">
                  {fmt(summary.bgtTotal, 2)}
                </td>
                <td className="py-1.5 text-right text-[#68756E]">—</td>
              </tr>
              <tr>
                <td className="py-1.5 font-bold text-[#315F52]">RE Act + Fct</td>
                <td className="py-1.5 text-right font-semibold text-[#1E3A32]">
                  {fmt(summary.realActPeriod, 2)}
                </td>
                <td className="py-1.5 text-right font-semibold text-[#1E3A32]">
                  {fmt(summary.realFctPeriod, 2)}
                </td>
                <td className="py-1.5 text-right font-extrabold text-[#1E3A32]">
                  {fmt(summary.realTotal, 2)}
                </td>
                <td
                  className={`py-1.5 text-right font-extrabold ${
                    deltaPct <= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {deltaPct > 0 ? '+' : ''}
                  {deltaPct.toFixed(1).replace('.', ',')}%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Gráfico de Barras Empilhadas em SVG */}
      <div className="mt-4 pt-3 border-t border-[#E6EBE4] flex flex-col items-center">
        <svg width="240" height={svgH} viewBox={`0 0 240 ${svgH}`} aria-label={title}>
          <line x1="20" y1={svgH - 22} x2="220" y2={svgH - 22} stroke="#D5DCD2" strokeWidth="1" />

          {/* Coluna 1: RE Bgt */}
          <rect
            x="48"
            y={svgH - 22 - bgtActH}
            width="46"
            height={Math.max(2, bgtActH)}
            fill="#CBD5CE"
            rx="2"
          />
          {bgtFctH > 0 && (
            <rect
              x="48"
              y={svgH - 22 - bgtActH - bgtFctH}
              width="46"
              height={bgtFctH}
              fill="#94A3B8"
              rx="2"
            />
          )}
          <text x="71" y={svgH - 6} textAnchor="middle" fontSize="10" fontWeight="700" fill="#52605A">
            RE Bgt
          </text>

          {/* Coluna 2: RE Act + Fct */}
          <rect
            x="146"
            y={svgH - 22 - realActH}
            width="46"
            height={Math.max(2, realActH)}
            fill="#315F52"
            rx="2"
          />
          {realFctH > 0 && (
            <rect
              x="146"
              y={svgH - 22 - realActH - realFctH}
              width="46"
              height={realFctH}
              fill="#4F927F"
              rx="2"
            />
          )}
          <text x="169" y={svgH - 6} textAnchor="middle" fontSize="10" fontWeight="700" fill="#1E3A32">
            RE Act + Fct
          </text>
        </svg>

        <div className="flex flex-wrap items-center justify-center gap-3 text-[10px] font-semibold text-[#52605A] mt-1">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#315F52]" /> ACT Realizado
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#4F927F]" /> FCT (M+2)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#CBD5CE]" /> Budget Base
          </span>
        </div>
      </div>
    </div>
  );
};

const AnaliseSummaryTable: React.FC<{
  title: string;
  subtitle: string;
  rows: RealEstateAnaliseRow[];
  unit: 'mi' | 'full';
  excelSign: boolean;
}> = ({ title, subtitle, rows, unit, excelSign }) => {
  const fmt = (v: number) => formatExcelNumber(v, { unit, decimals: 1, excelSign });

  return (
    <div className="bg-white rounded-2xl border border-[#D5DCD2] overflow-hidden shadow-2xs">
      <div className="px-4 py-3 bg-[#315F52] text-white">
        <div className="text-xs sm:text-sm font-extrabold tracking-tight">{title}</div>
        <div className="text-[11px] text-white/80 mt-0.5">{subtitle}</div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-[#3D6F61] text-white text-[11px] font-bold">
              <th className="py-2 px-3 text-left">Linha</th>
              <th className="py-2 px-3 text-right">BGT 26</th>
              <th className="py-2 px-3 text-right">ACT + FCT 26</th>
              <th className="py-2 px-3 text-right">Δ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6EBE4]">
            {rows.map((r) => {
              const isRoot = r.level === 0;
              const isSection = r.level === 1;
              return (
                <tr
                  key={r.id}
                  className={
                    isRoot
                      ? 'bg-[#EBF2EE] text-[#1E3A32] font-extrabold'
                      : isSection
                        ? 'bg-[#F3F6F3] text-[#1E3A32] font-extrabold'
                        : 'bg-white text-[#52605A] hover:bg-[#FAFBF9]'
                  }
                >
                  <td
                    className={`py-2 px-3 whitespace-nowrap ${
                      r.level === 2 ? 'pl-6 font-medium' : ''
                    }`}
                  >
                    {r.label}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                    {fmt(r.bgt26)}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                    {fmt(r.actFct26)}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap font-bold">
                    {fmt(r.delta)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const RealEstateExcelView: React.FC<RealEstateExcelViewProps> = ({
  data,
  isLoading,
  error,
  actCutoffMonth,
  includeOverheadCc,
  unit: controlledUnit,
  excelSign: controlledExcelSign,
  onChangeCutoffMonth,
  onChangeIncludeOverheadCc,
  onChangeUnit,
  onChangeExcelSign,
  onRetry,
  onExportModelExcel,
  isExporting,
  selectedAnomes = 'ALL',
  hasActualOnlyFilter = false,
  activeFiltersSummary = [],
}) => {
  const [subTab, setSubTab] = useState<ExcelSubTab>('base_pl');
  const [localUnit, setLocalUnit] = useState<'mi' | 'full'>('mi');
  const [localExcelSign, setLocalExcelSign] = useState<boolean>(true);

  const unit = controlledUnit ?? localUnit;
  const excelSign = controlledExcelSign ?? localExcelSign;
  const handleChangeUnit = onChangeUnit ?? setLocalUnit;
  const handleChangeExcelSign = onChangeExcelSign ?? setLocalExcelSign;

  return (
    <div className="flex flex-col space-y-5">
      {/* Barra de navegação das abas do Excel (Base P&L | Análise) + Controles */}
      <section className="bg-white rounded-2xl border border-[#D5DCD2] shadow-xs p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-[#F3F6F3] p-1 border border-[#D5DCD2]">
            <button
              type="button"
              onClick={() => setSubTab('base_pl')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                subTab === 'base_pl'
                  ? 'bg-[#315F52] text-white shadow-2xs'
                  : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Aba 1 · Base P&amp;L (BGT · FCT 8+4 · FCST 10+2 · ACT+FCT)</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('analise')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                subTab === 'analise'
                  ? 'bg-[#315F52] text-white shadow-2xs'
                  : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Aba 2 · Análise (Resumo)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onExportModelExcel(excelSign)}
            disabled={isExporting || isLoading || !data}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#315F52] hover:bg-[#274D42] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Exportar Modelo P&amp;L (.xlsx)</span>
          </button>
        </div>

        {/* Controles do modelo P&L */}
        <div className="pt-3 border-t border-[#E6EBE4] flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#52605A]">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#315F52]" />
            Parâmetros do Modelo:
          </span>

          <div className="flex items-center gap-1.5">
            <label htmlFor="re-excel-cutoff" className="text-[11px] font-bold text-[#52605A]">
              Corte ACT / FCT (M+2):
            </label>
            <select
              id="re-excel-cutoff"
              value={actCutoffMonth}
              onChange={(e) => onChangeCutoffMonth(Number(e.target.value))}
              className="h-8 rounded-lg border border-[#CCD8C7] bg-[#FAFBF9] px-2.5 text-xs font-semibold text-[#1E3A32] outline-none"
            >
              {REAL_ESTATE_CUTOFF_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex rounded-lg bg-[#F3F6F3] p-0.5 border border-[#D5DCD2]">
            <button
              type="button"
              onClick={() => onChangeIncludeOverheadCc(true)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                includeOverheadCc ? 'bg-[#315F52] text-white' : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              AREA Real Estate + Overhead/PDD (CC BR01932625)
            </button>
            <button
              type="button"
              onClick={() => onChangeIncludeOverheadCc(false)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                !includeOverheadCc ? 'bg-[#315F52] text-white' : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              Somente AREA = Real Estate
            </button>
          </div>

          <div className="inline-flex rounded-lg bg-[#F3F6F3] p-0.5 border border-[#D5DCD2]">
            <button
              type="button"
              onClick={() => handleChangeUnit('mi')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                unit === 'mi' ? 'bg-[#315F52] text-white' : 'text-[#52605A]'
              }`}
            >
              R$ Mi
            </button>
            <button
              type="button"
              onClick={() => handleChangeUnit('full')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                unit === 'full' ? 'bg-[#315F52] text-white' : 'text-[#52605A]'
              }`}
            >
              R$ Exato
            </button>
          </div>

          <div className="inline-flex rounded-lg bg-[#F3F6F3] p-0.5 border border-[#D5DCD2]">
            <button
              type="button"
              onClick={() => handleChangeExcelSign(true)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                excelSign ? 'bg-[#315F52] text-white' : 'text-[#52605A]'
              }`}
              title="Exibe OPEX positivo e Receita entre parênteses igual ao Excel de Real Estate"
            >
              Padrão Excel (OPEX +)
            </button>
            <button
              type="button"
              onClick={() => handleChangeExcelSign(false)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                !excelSign ? 'bg-[#315F52] text-white' : 'text-[#52605A]'
              }`}
              title="Exibe Receita positiva e OPEX negativo conforme DRE contábil do BigQuery"
            >
              Padrão BigQuery (OPEX -)
            </button>
          </div>
        </div>
      </section>

      {error && subTab === 'analise' && (
        <DatabaseUpdatingNotice compact errorMessage={error} onRetry={onRetry} />
      )}

      {subTab === 'base_pl' ? (
        <RealEstateBasePlSection
          data={data}
          isLoading={isLoading}
          error={error}
          unit={unit}
          excelSign={excelSign}
          onRetry={onRetry}
          selectedAnomes={selectedAnomes}
          hasActualOnlyFilter={hasActualOnlyFilter}
          activeFiltersSummary={activeFiltersSummary}
        />
      ) : isLoading && !data ? (
        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-8 space-y-4 animate-pulse">
          <div className="h-6 w-64 bg-[#E6EBE4] rounded" />
          <div className="h-72 bg-[#F3F6F3] rounded-xl" />
        </div>
      ) : !data ? null : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-4">
            <AnaliseSummaryTable
              title="Visão P&L (Sem Comodato e Venda de Prédio)"
              subtitle="Comparativo FY 2026 · Valores em R$ Mi (ou R$)"
              rows={data.analise.visaoPl}
              unit={unit}
              excelSign={excelSign}
            />
          </div>

          <div className="xl:col-span-4">
            <AnaliseSummaryTable
              title="Visão Gerencial Real Estate (Sem Estação Técnica e Comodato)"
              subtitle="Exclui estações técnicas, PDD e venda de prédio"
              rows={data.analise.visaoGerencial}
              unit={unit}
              excelSign={excelSign}
            />
          </div>

          <div className="xl:col-span-4 space-y-5">
            <StackedSummaryChart
              title="Visão Gerencial · RE Bgt vs. RE Act + Fct"
              summary={data.analise.chartSummaryGerencial}
              unit={unit}
              excelSign={excelSign}
              cutoffMonth={data.actCutoffMonth}
            />
            <StackedSummaryChart
              title="Visão P&L · RE Bgt vs. RE Act + Fct"
              summary={data.analise.chartSummaryPl}
              unit={unit}
              excelSign={excelSign}
              cutoffMonth={data.actCutoffMonth}
            />
          </div>
        </div>
      )}
    </div>
  );
};
