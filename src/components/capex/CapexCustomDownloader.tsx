import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  Columns3,
  Download,
  Filter,
  Loader2,
  RotateCcw,
  Search,
  Square,
} from 'lucide-react';
import {
  CapexBuilderOptions,
  CapexBuilderState,
  CapexPreviewResponse,
} from '../../types/capex';
import { CapexMonthBar } from './CapexMonthBar';
import { formatBrlMm, formatInt } from './capexFormatters';
import { DATABASE_UPDATING_SHORT_MESSAGE } from '../DatabaseUpdatingNotice';
import { isCredentialErrorMessage } from '../../utils/gcpCredentialsSync';

interface CapexCustomDownloaderProps {
  options: CapexBuilderOptions | null;
  isOptionsLoading: boolean;
  builder: CapexBuilderState;
  onChangeBuilder: (patch: Partial<CapexBuilderState>) => void;
  onResetBuilder: () => void;
  preview: CapexPreviewResponse | null;
  isPreviewLoading: boolean;
  previewError: string | null;
  onExportCsv: () => void;
  isExporting: boolean;
  exportError: string | null;
}

const COLUMN_GROUPS: { key: string; label: string }[] = [
  { key: 'identificacao', label: 'Identificação & Relatório' },
  { key: 'projeto', label: 'Projeto / PEP / Ordem' },
  { key: 'fpa', label: 'Classificação FP&A' },
  { key: 'contabil', label: 'Contábil, Compras & Fornecedor' },
  { key: 'valores', label: 'Valores & Moedas' },
];

export const CapexCustomDownloader: React.FC<CapexCustomDownloaderProps> = ({
  options,
  isOptionsLoading,
  builder,
  onChangeBuilder,
  onResetBuilder,
  preview,
  isPreviewLoading,
  previewError,
  onExportCsv,
  isExporting,
  exportError,
}) => {
  const [showColumnsDrawer, setShowColumnsDrawer] = useState(false);

  const toggleArrayValue = (key: keyof CapexBuilderState, val: string) => {
    const current = (builder[key] as string[]) || [];
    const next = current.includes(val)
      ? current.filter((item) => item !== val)
      : [...current, val];
    onChangeBuilder({ [key]: next } as Partial<CapexBuilderState>);
  };

  // Filtra a lista de PEPs conforme as iniciais digitadas + relatórios/áreas selecionados
  const matchingProjects = useMemo(() => {
    if (!options) return [];
    const q = builder.projectPrefix.trim().toUpperCase();
    return options.projects.filter((p) => {
      if (
        builder.areas.length > 0 &&
        !builder.areas.includes(p.area)
      ) {
        return false;
      }
      if (
        builder.reports.length > 0 &&
        !p.reports.some((r) => builder.reports.includes(r))
      ) {
        return false;
      }
      if (!q) return true;
      const codeUpper = p.code.toUpperCase();
      const codeSlash = codeUpper.replace(/\./g, '/');
      return (
        codeUpper.startsWith(q) ||
        codeSlash.startsWith(q) ||
        codeUpper.includes(q) ||
        codeSlash.includes(q) ||
        p.description.toUpperCase().includes(q)
      );
    });
  }, [options, builder.projectPrefix, builder.areas, builder.reports]);

  const hasPrefixFilter = builder.projectPrefix.trim().length > 0;
  const isAutoSelectedByPrefix =
    hasPrefixFilter && builder.selectedProjects.length === 0 && matchingProjects.length > 0;

  const displayedProjects = useMemo(
    () => matchingProjects.slice(0, 250),
    [matchingProjects]
  );

  const handleSelectAllFilteredProjects = () => {
    if (hasPrefixFilter) {
      onChangeBuilder({ selectedProjects: [] });
      return;
    }
    const codes = matchingProjects.slice(0, 250).map((p) => p.code);
    const merged = Array.from(new Set([...builder.selectedProjects, ...codes]));
    onChangeBuilder({ selectedProjects: merged });
  };

  const handleToggleProjectRow = (code: string) => {
    if (isAutoSelectedByPrefix) {
      if (matchingProjects.length <= 300 && matchingProjects.length > 1) {
        onChangeBuilder({
          selectedProjects: matchingProjects
            .filter((p) => p.code !== code)
            .map((p) => p.code),
        });
      } else {
        onChangeBuilder({ selectedProjects: [code] });
      }
      return;
    }
    toggleArrayValue('selectedProjects', code);
  };

  const applyColumnPreset = (preset: 'default' | 'all' | 'pep') => {
    if (!options) return;
    if (preset === 'all') {
      onChangeBuilder({ columns: options.availableColumns.map((c) => c.key) });
    } else if (preset === 'pep') {
      onChangeBuilder({
        columns: [
          'origem_extracao',
          'anomes',
          'empresa',
          'tipo_objeto',
          'codigo_projeto_pep',
          'descricao_projeto_regra',
          'pep_derivado',
          'ordem_derivada',
          'area_norm',
          'NIVEL_3',
          'CLASSIFICACAO_FPA',
          'tipo_lancamento',
          'fornecedor',
          'texto',
          'montante_em_mi',
          'valor_moeda_objeto',
        ],
      });
    } else {
      onChangeBuilder({
        columns: options.availableColumns.filter((c) => c.defaultSelected).map((c) => c.key),
      });
    }
  };

  if (isOptionsLoading && !options) {
    return (
      <section className="bg-white rounded-2xl border border-[#D5DCD2] p-6 animate-pulse space-y-4">
        <div className="h-5 w-64 bg-[#E6EBE4] rounded" />
        <div className="h-14 w-full bg-[#F3F6F3] rounded-xl" />
        <div className="h-44 w-full bg-[#F3F6F3] rounded-xl" />
      </section>
    );
  }

  if (!options) return null;

  const totalRows = preview?.totalRows ?? 0;

  return (
    <section className="bg-white rounded-2xl border border-[#D5DCD2] p-5 space-y-5">
      {/* Cabeçalho do Construtor de Download */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6EBE4]">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-[#315F52]" />
          <h2 className="text-base font-extrabold text-[#1E3A32] tracking-tight">
            Download Personalizado
          </h2>
        </div>

        <button
          type="button"
          onClick={onResetBuilder}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D5DCD2] bg-[#FAFBF9] hover:bg-[#F3F6F3] text-xs font-bold text-[#1E3A32] cursor-pointer transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#315F52]" />
          <span>Limpar filtros</span>
        </button>
      </div>

      {/* 1. Tipo de Relatório SAP + Tipo de PEP */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-bold text-[#1E3A32]">
            1. Tipo de Relatório SAP
            <span className="font-normal text-[#52605A] ml-1.5">
              · {builder.reports.length === 0 ? 'Todos selecionados' : `${builder.reports.length} selecionado(s)`}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onChangeBuilder({ reports: [] })}
              className={`px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                builder.reports.length === 0
                  ? 'bg-[#315F52] text-white'
                  : 'bg-[#F3F6F3] text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              Todos
            </button>
            {options.reports.map((rep) => {
              const active = builder.reports.includes(rep.value);
              return (
                <button
                  key={rep.value}
                  type="button"
                  onClick={() => toggleArrayValue('reports', rep.value)}
                  className={`px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#315F52] text-white'
                      : 'bg-[#F3F6F3] text-[#52605A] hover:text-[#1E3A32]'
                  }`}
                >
                  {rep.label}
                  <span className={`ml-1.5 text-[11px] tabular-nums ${active ? 'text-white/80' : 'text-[#68756E]'}`}>
                    ({formatInt(Math.round(rep.rows / 1000))}k)
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-bold text-[#1E3A32]">
            2. Tipo de PEP / Objeto
            <span className="font-normal text-[#52605A] ml-1.5">
              · {builder.pepTypes.length === 0 ? 'Todos' : `${builder.pepTypes.length} selecionado(s)`}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onChangeBuilder({ pepTypes: [] })}
              className={`px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                builder.pepTypes.length === 0
                  ? 'bg-[#315F52] text-white'
                  : 'bg-[#F3F6F3] text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              Todos
            </button>
            {options.pepTypes.map((pt) => {
              const active = builder.pepTypes.includes(pt.value);
              return (
                <button
                  key={pt.value}
                  type="button"
                  onClick={() => toggleArrayValue('pepTypes', pt.value)}
                  className={`px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#315F52] text-white'
                      : 'bg-[#F3F6F3] text-[#52605A] hover:text-[#1E3A32]'
                  }`}
                >
                  {pt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. Barra de Competência Multi-Mês */}
      <CapexMonthBar
        months={options.months}
        selectedMonths={builder.months}
        onChangeMonths={(months) => onChangeBuilder({ months })}
      />

      {/* 4. Filtros Rápidos: Área, Empresa, Tipo de Lançamento, Tipo Doc e Busca Livre */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
        <div>
          <label className="block text-[11px] font-bold text-[#52605A] mb-1">
            Área
          </label>
          <select
            value={builder.areas.length === 1 ? builder.areas[0] : 'ALL'}
            onChange={(e) =>
              onChangeBuilder({ areas: e.target.value === 'ALL' ? [] : [e.target.value] })
            }
            className="w-full h-9 px-2.5 rounded-lg border border-[#D5DCD2] bg-white text-xs font-semibold text-[#1E3A32] focus:outline-none focus:border-[#315F52]"
          >
            <option value="ALL">Todas as Áreas ({options.areas.length})</option>
            {options.areas.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label} ({formatInt(a.rows)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#52605A] mb-1">
            Empresa SAP
          </label>
          <select
            value={builder.empresas.length === 1 ? builder.empresas[0] : 'ALL'}
            onChange={(e) =>
              onChangeBuilder({ empresas: e.target.value === 'ALL' ? [] : [e.target.value] })
            }
            className="w-full h-9 px-2.5 rounded-lg border border-[#D5DCD2] bg-white text-xs font-semibold text-[#1E3A32] focus:outline-none focus:border-[#315F52]"
          >
            <option value="ALL">Todas (BR10, BR20, BR30)</option>
            {options.empresas.map((emp) => (
              <option key={emp.value} value={emp.value}>
                {emp.label} ({formatInt(emp.rows)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#52605A] mb-1">
            Tipo de Lançamento
          </label>
          <select
            value={builder.entryTypes.length === 1 ? builder.entryTypes[0] : 'ALL'}
            onChange={(e) =>
              onChangeBuilder({ entryTypes: e.target.value === 'ALL' ? [] : [e.target.value] })
            }
            className="w-full h-9 px-2.5 rounded-lg border border-[#D5DCD2] bg-white text-xs font-semibold text-[#1E3A32] focus:outline-none focus:border-[#315F52]"
          >
            <option value="ALL">Todos (S · Débito / H · Crédito)</option>
            {options.entryTypes.map((et) => (
              <option key={et.value} value={et.value}>
                {et.label} ({formatInt(et.rows)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#52605A] mb-1">
            Tipo de Documento
          </label>
          <select
            value={builder.docTypes.length === 1 ? builder.docTypes[0] : 'ALL'}
            onChange={(e) =>
              onChangeBuilder({ docTypes: e.target.value === 'ALL' ? [] : [e.target.value] })
            }
            className="w-full h-9 px-2.5 rounded-lg border border-[#D5DCD2] bg-white text-xs font-semibold text-[#1E3A32] focus:outline-none focus:border-[#315F52]"
          >
            <option value="ALL">Todos os Tipos Doc.</option>
            {options.docTypes.map((dt) => (
              <option key={dt.value} value={dt.value}>
                {dt.label} ({formatInt(dt.rows)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#52605A] mb-1">
            Busca Livre (Texto / Fornecedor / Doc)
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#68756E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={builder.textSearch}
              onChange={(e) => onChangeBuilder({ textSearch: e.target.value })}
              placeholder="Conta, fornecedor, nº doc..."
              className="w-full h-9 pl-8 pr-2.5 rounded-lg border border-[#D5DCD2] bg-white text-xs text-[#1E3A32] placeholder:text-[#8E9B95] focus:outline-none focus:border-[#315F52]"
            />
          </div>
        </div>
      </div>

      {/* 5. Seleção de Projetos / PEPs por Iniciais */}
      <div className="border border-[#D5DCD2] rounded-xl p-4 bg-[#FAFBF9] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-extrabold text-[#1E3A32]">
              Projetos / PEPs por Iniciais
              <span className="font-normal text-[#52605A] ml-2">
                · {formatInt(matchingProjects.length)} encontrados
                {isAutoSelectedByPrefix && (
                  <span className="font-semibold text-[#315F52]">
                    {' '}· Todos os {formatInt(matchingProjects.length)} selecionados
                  </span>
                )}
                {builder.selectedProjects.length > 0 &&
                  ` · ${builder.selectedProjects.length} selecionado(s) para extração`}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isAutoSelectedByPrefix && (
              <button
                type="button"
                onClick={() => onChangeBuilder({ projectPrefix: '', selectedProjects: [] })}
                className="px-2.5 py-1 rounded-md bg-white border border-[#D5DCD2] hover:border-rose-400 text-[11px] font-bold text-rose-700 cursor-pointer whitespace-nowrap"
              >
                Limpar filtro
              </button>
            )}
            {!isAutoSelectedByPrefix && matchingProjects.length > 0 && (
              <button
                type="button"
                onClick={handleSelectAllFilteredProjects}
                className="px-2.5 py-1 rounded-md bg-white border border-[#D5DCD2] hover:border-[#315F52] text-[11px] font-bold text-[#1E3A32] cursor-pointer whitespace-nowrap"
              >
                {hasPrefixFilter
                  ? `Selecionar todos (${formatInt(matchingProjects.length)})`
                  : `Marcar filtrados (${Math.min(matchingProjects.length, 250)})`}
              </button>
            )}
            {builder.selectedProjects.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeBuilder({ selectedProjects: [] })}
                className="px-2.5 py-1 rounded-md bg-white border border-[#D5DCD2] hover:border-rose-400 text-[11px] font-bold text-rose-700 cursor-pointer whitespace-nowrap"
              >
                {hasPrefixFilter
                  ? 'Restaurar todos filtrados'
                  : `Limpar marcados (${builder.selectedProjects.length})`}
              </button>
            )}
          </div>
        </div>

        {/* Input das iniciais + prefixos rápidos */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-3.5 h-3.5 text-[#315F52] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={builder.projectPrefix}
              onChange={(e) =>
                onChangeBuilder({ projectPrefix: e.target.value, selectedProjects: [] })
              }
              placeholder="Digite as iniciais do projeto ou descrição (ex: BRI.E, BRI.O, BRC.31, DWDM...)"
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#D5DCD2] bg-white text-xs font-medium text-[#1E3A32] placeholder:text-[#8E9B95] focus:outline-none focus:border-[#315F52]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {options.quickPrefixes.map((qp) => {
              const active = builder.projectPrefix.toUpperCase() === qp.prefix.toUpperCase();
              return (
                <button
                  key={qp.prefix}
                  type="button"
                  onClick={() =>
                    onChangeBuilder({
                      projectPrefix: active ? '' : qp.prefix,
                      selectedProjects: [],
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#315F52] text-white'
                      : 'bg-white border border-[#D5DCD2] text-[#52605A] hover:text-[#1E3A32]'
                  }`}
                >
                  {qp.prefix}* ({qp.projectCount})
                </button>
              );
            })}
          </div>
        </div>

        {/* Lista imediata dos projetos encontrados */}
        <div className="max-h-[340px] overflow-y-auto bg-white border border-[#D5DCD2] rounded-lg divide-y divide-[#E6EBE4]">
          {displayedProjects.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#68756E]">
              Nenhum projeto encontrado para "{builder.projectPrefix}".
            </div>
          ) : (
            displayedProjects.map((proj) => {
              const checked =
                isAutoSelectedByPrefix || builder.selectedProjects.includes(proj.code);
              return (
                <button
                  key={proj.code}
                  type="button"
                  onClick={() => handleToggleProjectRow(proj.code)}
                  className={`w-full text-left px-3 py-2 flex items-center gap-2.5 text-xs cursor-pointer transition-colors ${
                    checked ? 'bg-[#EBF2EE]' : 'hover:bg-[#FAFBF9]'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-[#315F52] shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-[#8E9B95] shrink-0" />
                  )}
                  <span className="font-mono font-bold text-[#1E3A32] shrink-0">
                    {proj.code}
                  </span>
                  <span className="text-[#52605A] truncate">{proj.description}</span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* 6. Campos / Colunas SAP do Relatório Personalizado */}
      <div className="border border-[#D5DCD2] rounded-xl p-4 bg-white space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Columns3 className="w-4 h-4 text-[#315F52]" />
            <span className="text-xs font-extrabold text-[#1E3A32]">
              Campos do Relatório SAP ({builder.columns.length} de {options.availableColumns.length} selecionados)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyColumnPreset('default')}
              className="px-2.5 py-1 rounded-md bg-[#F3F6F3] hover:bg-[#E6EBE4] text-[11px] font-bold text-[#1E3A32] cursor-pointer whitespace-nowrap"
            >
              Padrão Executivo
            </button>
            <button
              type="button"
              onClick={() => applyColumnPreset('pep')}
              className="px-2.5 py-1 rounded-md bg-[#F3F6F3] hover:bg-[#E6EBE4] text-[11px] font-bold text-[#1E3A32] cursor-pointer whitespace-nowrap"
            >
              Foco PEP / Ordem
            </button>
            <button
              type="button"
              onClick={() => applyColumnPreset('all')}
              className="px-2.5 py-1 rounded-md bg-[#F3F6F3] hover:bg-[#E6EBE4] text-[11px] font-bold text-[#1E3A32] cursor-pointer whitespace-nowrap"
            >
              Todos os Campos SAP
            </button>
            <button
              type="button"
              onClick={() => setShowColumnsDrawer((v) => !v)}
              className="px-2.5 py-1 rounded-md border border-[#D5DCD2] hover:border-[#315F52] text-[11px] font-bold text-[#315F52] cursor-pointer whitespace-nowrap"
            >
              {showColumnsDrawer ? 'Ocultar lista de campos' : 'Personalizar campos'}
            </button>
          </div>
        </div>

        {showColumnsDrawer && (
          <div className="pt-2 border-t border-[#E6EBE4] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {COLUMN_GROUPS.map((grp) => {
              const cols = options.availableColumns.filter((c) => c.group === grp.key);
              return (
                <div key={grp.key} className="space-y-1.5">
                  <div className="text-[11px] font-extrabold text-[#315F52]">
                    {grp.label}
                  </div>
                  <div className="space-y-1">
                    {cols.map((col) => {
                      const checked = builder.columns.includes(col.key);
                      return (
                        <label
                          key={col.key}
                          className="flex items-center gap-2 text-xs text-[#1E3A32] cursor-pointer select-none py-0.5"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleArrayValue('columns', col.key)}
                            className="accent-[#315F52] rounded cursor-pointer"
                          />
                          <span>{col.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 7. Barra de Resumo + Botão de Download CSV */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#F3F6F3] border border-[#D5DCD2] px-4 py-3.5">
        <div className="space-y-0.5">
          <div className="text-xs font-extrabold text-[#1E3A32] tabular-nums flex items-center gap-2">
            {isPreviewLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#315F52]" />
                <span>Calculando prévia no BigQuery...</span>
              </>
            ) : (
              <span>
                {formatInt(totalRows)} registros selecionados · Montante MI:{' '}
                {formatBrlMm(preview?.totalMontanteMi ?? 0)} · Moeda Obj.:{' '}
                {formatBrlMm(preview?.totalValorMoedaObjeto ?? 0)}
              </span>
            )}
          </div>
          {(previewError || exportError) && (
            <p
              className={`text-[11px] font-semibold ${
                isCredentialErrorMessage(previewError || exportError)
                  ? 'text-amber-800'
                  : 'text-[#315F52]'
              }`}
            >
              {isCredentialErrorMessage(previewError || exportError)
                ? previewError || exportError
                : DATABASE_UPDATING_SHORT_MESSAGE}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onExportCsv}
            disabled={isExporting || isPreviewLoading || totalRows === 0}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#315F52] hover:bg-[#274D42] text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>{isExporting ? 'Exportando CSV...' : 'Baixar CSV'}</span>
          </button>
        </div>
      </div>
    </section>
  );
};
