import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { RhBreakdownRow, RhQuadroData, RhUnitMode } from '../../types/rh';

interface RhBudgetBoardProps {
  quadro: RhQuadroData;
  sourceScaleIsReais: boolean;
  unit: RhUnitMode;
  scopeLabel: string;
  breakdown: RhBreakdownRow[];
  unmappedLines: Array<{ empresa: string; linhaDre: string; total: number; rows: number }>;
}

function formatBoardVal(
  rawValue: number,
  sourceScaleIsReais: boolean,
  unit: RhUnitMode,
  showZeroAsZero = false
): string {
  const scaled =
    unit === 'mm'
      ? sourceScaleIsReais
        ? rawValue / 1_000_000
        : rawValue
      : sourceScaleIsReais
        ? rawValue
        : rawValue * 1_000_000;

  const threshold = unit === 'mm' ? 0.049 : 0.49;
  if (Math.abs(scaled) < threshold) {
    if (showZeroAsZero) {
      return unit === 'mm' ? '0,0' : '0,00';
    }
    return '-';
  }

  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: unit === 'mm' ? 1 : 2,
    maximumFractionDigits: unit === 'mm' ? 1 : 2,
  }).format(Math.abs(scaled));

  return scaled < 0 ? `(${formatted})` : formatted;
}

interface LineRowProps {
  label: string;
  value: string;
  variant?: 'header' | 'subtotal' | 'item' | 'subitem' | 'recon';
  star?: boolean;
  warn?: boolean;
  onClick?: () => void;
  active?: boolean;
}

const BoardLine: React.FC<LineRowProps> = ({
  label,
  value,
  variant = 'item',
  star = false,
  warn = false,
  onClick,
  active = false,
}) => {
  if (variant === 'header') {
    return (
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#315F52] text-white">
        <span className="text-sm font-bold tracking-tight truncate">{label}</span>
        <span className="text-sm font-bold font-mono tabular-nums shrink-0">{value}</span>
      </div>
    );
  }

  if (variant === 'subtotal') {
    const Wrapper = onClick ? 'button' : 'div';
    return (
      <Wrapper
        type={onClick ? 'button' : undefined}
        onClick={onClick}
        className={`w-full flex items-center justify-between gap-3 px-4 py-2 bg-[#EBF0EC] text-[#1E3A32] border-y border-[#D5DCD2] ${
          onClick ? 'hover:bg-[#E1E9E3] cursor-pointer text-left transition-colors' : ''
        } ${active ? 'ring-1 ring-inset ring-[#315F52]' : ''}`}
      >
        <span className="text-[13px] font-bold tracking-tight truncate">
          {star && <span className="mr-1.5 text-[#315F52]">*</span>}
          {label}
        </span>
        <span className="text-[13px] font-bold font-mono tabular-nums shrink-0">{value}</span>
      </Wrapper>
    );
  }

  if (variant === 'recon') {
    return (
      <div
        className={`flex items-center justify-between gap-3 px-4 py-1.5 text-xs italic border-t border-[#E6EBE4] ${
          warn ? 'bg-amber-50 text-amber-900 font-semibold' : 'bg-[#F3F6F3] text-[#52605A]'
        }`}
      >
        <span className="truncate">{label}</span>
        <span className="font-mono tabular-nums shrink-0">{value}</span>
      </div>
    );
  }

  if (variant === 'subitem') {
    const isNeg = value.startsWith('(');
    const Wrapper = onClick ? 'button' : 'div';
    return (
      <Wrapper
        type={onClick ? 'button' : undefined}
        onClick={onClick}
        className={`w-full flex items-center justify-between gap-3 pl-7 pr-4 py-1.5 text-[13px] text-[#2F3B36] hover:bg-[#FAFBF9] transition-colors ${
          onClick ? 'cursor-pointer text-left' : ''
        } ${active ? 'bg-[#EBF0EC] font-semibold' : ''}`}
      >
        <span className="truncate">{label}</span>
        <span
          className={`font-mono tabular-nums shrink-0 ${
            isNeg ? 'text-[#9A3412]' : 'text-[#1E3A32]'
          }`}
        >
          {value}
        </span>
      </Wrapper>
    );
  }

  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full flex items-center justify-between gap-3 px-4 py-2 text-[13px] font-bold text-[#1E3A32] border-t border-[#EEF1EE] hover:bg-[#FAFBF9] transition-colors ${
        onClick ? 'cursor-pointer text-left' : ''
      } ${active ? 'bg-[#EBF0EC]' : ''}`}
    >
      <span className="truncate">
        {star && <span className="mr-1.5 text-[#315F52]">*</span>}
        {label}
      </span>
      <span className="font-mono tabular-nums shrink-0">{value}</span>
    </Wrapper>
  );
};

export const RhBudgetBoard: React.FC<RhBudgetBoardProps> = ({
  quadro,
  sourceScaleIsReais,
  unit,
  scopeLabel,
  breakdown,
  unmappedLines,
}) => {
  const [showBreakdown, setShowBreakdown] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [lineFocus, setLineFocus] = useState<{ empresa?: string; match?: string; label: string } | null>(null);

  const fmt = (v: number, showZero = false) =>
    formatBoardVal(v, sourceScaleIsReais, unit, showZero);

  const unitLabel = unit === 'mm' ? 'R$ milhões' : 'R$';

  const vtalShare =
    quadro.totalGrupoRazao !== 0 ? (quadro.vtalGrupo / quadro.totalGrupoRazao) * 100 : 0;
  const nioShare =
    quadro.totalGrupoRazao !== 0 ? (quadro.nioGrupo / quadro.totalGrupoRazao) * 100 : 0;
  const tectoShare =
    quadro.totalGrupoRazao !== 0 ? (quadro.tectoGrupo / quadro.totalGrupoRazao) * 100 : 0;

  const opexShare =
    quadro.totalGrupoRazao !== 0 ? (quadro.opexTotal / quadro.totalGrupoRazao) * 100 : 0;
  const capexShare =
    quadro.totalGrupoRazao !== 0 ? (quadro.capexTotal / quadro.totalGrupoRazao) * 100 : 0;

  const handleFocusLine = (empresa: string, match: string, label: string) => {
    setLineFocus((prev) =>
      prev?.label === label && prev?.empresa === empresa ? null : { empresa, match, label }
    );
    setShowBreakdown(true);
  };

  const filteredBreakdown = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return breakdown.filter((b) => {
      if (lineFocus) {
        if (lineFocus.empresa && !b.empresa.toLowerCase().includes(lineFocus.empresa.toLowerCase())) {
          return false;
        }
        if (lineFocus.match) {
          const tokens = lineFocus.match.toLowerCase().split('|');
          const lineLower = b.linhaDre.toLowerCase();
          if (!tokens.some((tok) => lineLower.includes(tok))) return false;
        }
      }
      if (!q) return true;
      return (
        b.empresa.toLowerCase().includes(q) ||
        b.linhaDre.toLowerCase().includes(q) ||
        b.natureza.toLowerCase().includes(q) ||
        b.centroCusto.toLowerCase().includes(q) ||
        b.centroCustoDesc.toLowerCase().includes(q)
      );
    });
  }, [breakdown, searchText, lineFocus]);

  const breakdownTotals = useMemo(() => {
    return filteredBreakdown.reduce(
      (acc, r) => {
        acc.opex += r.opex;
        acc.capex += r.capex;
        acc.total += r.total;
        return acc;
      },
      { opex: 0, capex: 0, total: 0 }
    );
  }, [filteredBreakdown]);

  const difWarn = Math.abs(quadro.diferenca) >= (sourceScaleIsReais ? 50_000 : 0.05);
  const csWarn = Math.abs(quadro.costSharingLiquido) >= (sourceScaleIsReais ? 50_000 : 0.05);
  const unmappedWarn = Math.abs(quadro.ccSemLinhaDre) >= (sourceScaleIsReais ? 50_000 : 0.05);

  return (
    <div className="space-y-6">
      {/* Título do Quadro + Unidade */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base sm:text-lg font-extrabold text-[#1E3A32] tracking-tight">
          Quadro HR – Budget 2027 ({unitLabel}, {scopeLabel})
        </h2>
        <span className="text-xs font-medium text-[#52605A] tabular-nums">
          {quadro.distinctCcs} centros de custo considerados
        </span>
      </div>

      {/* Topo: Total Grupo (RAZAO) + Resumo OPEX/CAPEX e Participação */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-5 bg-white border border-[#D5DCD2] shadow-xs rounded-2xl overflow-hidden">
          <BoardLine
            label="Total Grupo (RAZAO)"
            value={fmt(quadro.totalGrupoRazao, true)}
            variant="header"
          />
          <div className="divide-y divide-[#EEF1EE]">
            <div className="flex items-center justify-between gap-3 px-4 py-2 text-[13px] text-[#1E3A32]">
              <span className="truncate">Vtal (inclui Um Telecom no B2B)</span>
              <span className="font-mono tabular-nums font-semibold shrink-0">
                {fmt(quadro.vtalGrupo)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-2 text-[13px] text-[#1E3A32]">
              <span className="truncate">Nio</span>
              <span className="font-mono tabular-nums font-semibold shrink-0">
                {fmt(quadro.nioGrupo)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-2 text-[13px] text-[#1E3A32]">
              <span className="truncate">Tecto</span>
              <span className="font-mono tabular-nums font-semibold shrink-0">
                {fmt(quadro.tectoGrupo)}
              </span>
            </div>
          </div>
          <BoardLine
            label="Diferença (deve ser 0)"
            value={fmt(quadro.diferenca, true)}
            variant="recon"
            warn={difWarn}
          />
          <BoardLine
            label="Cost sharing líquido (deve ser 0)"
            value={fmt(quadro.costSharingLiquido, true)}
            variant="recon"
            warn={csWarn}
          />
          <BoardLine
            label="CC sem linha do DRE (deve ser 0)"
            value={fmt(quadro.ccSemLinhaDre)}
            variant="recon"
            warn={unmappedWarn}
          />
        </div>

        {/* Painel de Distribuição Executiva */}
        <div className="xl:col-span-7 bg-white border border-[#D5DCD2] shadow-xs rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="pb-3 sm:pb-0 sm:pr-4 border-b sm:border-b-0 sm:border-r border-[#E6EBE4]">
              <p className="text-[11px] font-bold text-[#52605A] truncate">
                Total Grupo ({unitLabel})
              </p>
              <p className="text-2xl font-extrabold text-[#1E3A32] font-mono tabular-nums mt-1">
                {fmt(quadro.totalGrupoRazao, true)}
              </p>
              <p className="text-[11px] text-[#52605A] mt-0.5 tabular-nums">100,0% do orçamento</p>
            </div>
            <div className="pb-3 sm:pb-0 sm:pr-4 border-b sm:border-b-0 sm:border-r border-[#E6EBE4]">
              <p className="text-[11px] font-bold text-[#52605A] truncate">OPEX ({unitLabel})</p>
              <p className="text-2xl font-extrabold text-[#315F52] font-mono tabular-nums mt-1">
                {fmt(quadro.opexTotal, true)}
              </p>
              <p className="text-[11px] text-[#52605A] mt-0.5 tabular-nums">
                {opexShare.toFixed(1)}% do total
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-[#52605A] truncate">CAPEX ({unitLabel})</p>
              <p className="text-2xl font-extrabold text-[#24473D] font-mono tabular-nums mt-1">
                {fmt(quadro.capexTotal, true)}
              </p>
              <p className="text-[11px] text-[#52605A] mt-0.5 tabular-nums">
                {capexShare.toFixed(1)}% do total
              </p>
            </div>
          </div>

          {/* Participação por empresa */}
          <div className="space-y-2.5 pt-2 border-t border-[#E6EBE4]">
            <p className="text-xs font-bold text-[#1E3A32]">Composição do Grupo por Empresa</p>
            <div className="space-y-2">
              {[
                {
                  name: 'Vtal (inclui Um Telecom no B2B)',
                  val: quadro.vtalGrupo,
                  pct: vtalShare,
                  color: 'bg-[#315F52]',
                },
                {
                  name: 'Nio',
                  val: quadro.nioGrupo,
                  pct: nioShare,
                  color: 'bg-[#5B8779]',
                },
                {
                  name: 'Tecto',
                  val: quadro.tectoGrupo,
                  pct: tectoShare,
                  color: 'bg-[#94B0A6]',
                },
              ].map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#2F3B36] truncate">{item.name}</span>
                    <span className="font-mono tabular-nums text-[#1E3A32] font-bold shrink-0">
                      {fmt(item.val, true)} · {item.pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#EEF2EE] rounded-full overflow-hidden">
                    <div
                      className={`h-full ${item.color} rounded-full transition-all duration-300`}
                      style={{ width: `${Math.max(0, Math.min(100, item.pct))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Abertura por Empresa: 3 Colunas (Vtal | Nio | Tecto) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-[#1E3A32] tracking-tight">
            Abertura por empresa
          </h3>
          <span className="text-[11px] text-[#52605A]">
            Clique em uma linha para filtrar o detalhamento por Centro de Custo (OPEX / CAPEX)
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          {/* Coluna 1: Vtal */}
          <div className="bg-white border border-[#D5DCD2] shadow-xs rounded-2xl overflow-hidden">
            <BoardLine label="Vtal" value={fmt(quadro.vtal.total, true)} variant="header" />

            <BoardLine
              label="Holding"
              value={fmt(quadro.vtal.holding.total, true)}
              variant="subtotal"
              onClick={() => handleFocusLine('Vtal', 'Holding', 'Vtal · Holding')}
              active={lineFocus?.label === 'Vtal · Holding'}
            />
            <div className="divide-y divide-[#F2F4F2]">
              <BoardLine
                label="Overhead Vtal"
                value={fmt(quadro.vtal.holding.overheadVtal)}
                variant="subitem"
                onClick={() => handleFocusLine('Vtal', 'Holding', 'Vtal · Overhead Vtal')}
                active={lineFocus?.label === 'Vtal · Overhead Vtal'}
              />
              <BoardLine label="Cost Sharing ( > Nio)" value={fmt(quadro.vtal.holding.csOutNio)} variant="subitem" />
              <BoardLine label="Cost Sharing ( > Tecto)" value={fmt(quadro.vtal.holding.csOutTecto)} variant="subitem" />
              <BoardLine label="Cost Sharing ( < Nio)" value={fmt(quadro.vtal.holding.csInNio)} variant="subitem" />
            </div>

            <BoardLine
              label="Engenharia e Operação"
              value={fmt(quadro.vtal.engenhariaOperacao)}
              onClick={() => handleFocusLine('Vtal', 'Operações e Engenharia|Engenharia', 'Vtal · Engenharia e Operação')}
              active={lineFocus?.label === 'Vtal · Engenharia e Operação'}
            />
            <BoardLine
              label="Comercial"
              value={fmt(quadro.vtal.comercial)}
              onClick={() => handleFocusLine('Vtal', 'Comercial', 'Vtal · Comercial')}
              active={lineFocus?.label === 'Vtal · Comercial'}
            />
            <BoardLine
              label="Outros"
              value={fmt(quadro.vtal.outros)}
              onClick={() => handleFocusLine('Vtal', 'Overhead|Outros', 'Vtal · Outros')}
              active={lineFocus?.label === 'Vtal · Outros'}
            />

            <BoardLine
              label="Globenet"
              value={fmt(quadro.vtal.globenet.total)}
              variant="subtotal"
              onClick={() => handleFocusLine('Globenet', '', 'Globenet')}
              active={lineFocus?.label === 'Globenet'}
            />
            <div className="divide-y divide-[#F2F4F2]">
              <BoardLine label="Engenharia e Operação" value={fmt(quadro.vtal.globenet.engenhariaOperacao)} variant="subitem" />
              <BoardLine label="Comercial" value={fmt(quadro.vtal.globenet.comercial)} variant="subitem" />
              <BoardLine label="Overhead" value={fmt(quadro.vtal.globenet.overhead)} variant="subitem" />
              <BoardLine label="Outros" value={fmt(quadro.vtal.globenet.outros)} variant="subitem" />
            </div>

            <BoardLine
              label="B2B"
              value={fmt(quadro.vtal.b2b.total)}
              variant="subtotal"
              star
              onClick={() => handleFocusLine('', 'B2B|Um', 'B2B (Vtal + Um Telecom)')}
              active={lineFocus?.label === 'B2B (Vtal + Um Telecom)'}
            />
            <div className="divide-y divide-[#F2F4F2]">
              <BoardLine
                label="B2B Vtal"
                value={fmt(quadro.vtal.b2b.b2bVtal)}
                variant="subitem"
                onClick={() => handleFocusLine('Vtal', 'B2B', 'B2B Vtal')}
                active={lineFocus?.label === 'B2B Vtal'}
              />
              <BoardLine
                label="Um Telecom"
                value={fmt(quadro.vtal.b2b.umTelecom)}
                variant="subitem"
                onClick={() => handleFocusLine('Um Telecom', '', 'Um Telecom')}
                active={lineFocus?.label === 'Um Telecom'}
              />
            </div>

            <BoardLine
              label="Mobile"
              value={fmt(quadro.vtal.mobile)}
              star
              onClick={() => handleFocusLine('Vtal', 'Mobile', 'Vtal · Mobile')}
              active={lineFocus?.label === 'Vtal · Mobile'}
            />
          </div>

          {/* Coluna 2: Nio */}
          <div className="bg-white border border-[#D5DCD2] shadow-xs rounded-2xl overflow-hidden">
            <BoardLine label="Nio" value={fmt(quadro.nio.total, true)} variant="header" />

            <BoardLine
              label="Holding"
              value={fmt(quadro.nio.holding.total, true)}
              variant="subtotal"
              onClick={() => handleFocusLine('Nio', 'Holding', 'Nio · Holding')}
              active={lineFocus?.label === 'Nio · Holding'}
            />
            <div className="divide-y divide-[#F2F4F2]">
              <BoardLine
                label="Overhead Nio"
                value={fmt(quadro.nio.holding.overheadNio)}
                variant="subitem"
                onClick={() => handleFocusLine('Nio', 'Holding', 'Nio · Overhead Nio')}
                active={lineFocus?.label === 'Nio · Overhead Nio'}
              />
              <BoardLine label="Cost Sharing ( > Vtal)" value={fmt(quadro.nio.holding.csOutVtal)} variant="subitem" />
              <BoardLine label="Cost Sharing ( > Tecto)" value={fmt(quadro.nio.holding.csOutTecto)} variant="subitem" />
              <BoardLine label="Cost Sharing ( < Vtal)" value={fmt(quadro.nio.holding.csInVtal)} variant="subitem" />
            </div>

            <BoardLine
              label="Negócios Nio"
              value={fmt(quadro.nio.negociosNio)}
              onClick={() => handleFocusLine('Nio', 'Negócio', 'Nio · Negócios Nio')}
              active={lineFocus?.label === 'Nio · Negócios Nio'}
            />
          </div>

          {/* Coluna 3: Tecto */}
          <div className="bg-white border border-[#D5DCD2] shadow-xs rounded-2xl overflow-hidden">
            <BoardLine label="Tecto" value={fmt(quadro.tecto.total, true)} variant="header" />

            <BoardLine
              label="Holding"
              value={fmt(quadro.tecto.holding.total, true)}
              variant="subtotal"
            />
            <div className="divide-y divide-[#F2F4F2]">
              <BoardLine label="Overhead Tecto" value={fmt(quadro.tecto.holding.overheadTecto)} variant="subitem" />
              <BoardLine label="Cost Sharing ( < Vtal)" value={fmt(quadro.tecto.holding.csInVtal)} variant="subitem" />
              <BoardLine label="Cost Sharing ( < Nio)" value={fmt(quadro.tecto.holding.csInNio)} variant="subitem" />
            </div>

            <BoardLine
              label="Negócios Tecto"
              value={fmt(quadro.tecto.negociosTecto)}
              onClick={() => handleFocusLine('Tecto', 'Negócio', 'Tecto · Negócios Tecto')}
              active={lineFocus?.label === 'Tecto · Negócios Tecto'}
            />
          </div>
        </div>
      </section>

      {/* Notas do Quadro */}
      <div className="text-xs text-[#52605A] space-y-1 px-1">
        <p className="italic">*Equipes não comerciais não estão alocadas na BU;</p>
        <p className="font-bold text-[#1E3A32] pt-1">Notas</p>
        <ul className="list-disc pl-5 space-y-0.5 italic">
          <li>
            Fonte dos valores: abas RAZAO (coluna &quot;Linha do DRE&quot;, classificada pela base de CCs do RH) e COST SHARING.
          </li>
          <li>
            Holding: &quot;Overhead&quot; = custo registrado nos CCs de Holding da empresa; o rateio 60% V.tal / 38% Nio / 2% Tecto vem dos lançamentos de débito da aba COST SHARING.
          </li>
        </ul>
      </div>

      {/* Alerta caso existam linhas na aba RAZAO sem correspondência direta no Quadro */}
      {unmappedLines.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
          <p className="text-xs font-bold text-amber-900">
            Linhas da aba RAZAO sem mapeamento direto no Quadro ({unmappedLines.length})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {unmappedLines.slice(0, 9).map((u) => (
              <div
                key={`${u.empresa}::${u.linhaDre}`}
                className="flex items-center justify-between gap-2 text-xs text-amber-900 bg-white/80 border border-amber-200 rounded-lg px-3 py-1.5"
              >
                <span className="truncate">
                  {u.empresa} · {u.linhaDre}
                </span>
                <span className="font-mono tabular-nums font-bold shrink-0">
                  {fmt(u.total, true)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Detalhamento por Linha do DRE & Centro de Custo segregado por OPEX / CAPEX */}
      <section className="bg-white border border-[#D5DCD2] shadow-xs rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowBreakdown((prev) => !prev)}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAFBF9] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            {showBreakdown ? (
              <ChevronDown className="w-4 h-4 text-[#315F52] shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#315F52] shrink-0" />
            )}
            <span className="text-sm font-bold text-[#1E3A32] truncate">
              Detalhamento por Linha do DRE e Centro de Custo — Segregação OPEX / CAPEX ({filteredBreakdown.length})
            </span>
          </div>
          <span className="text-xs font-semibold text-[#52605A] shrink-0">
            {showBreakdown ? 'Ocultar' : 'Expandir'}
          </span>
        </button>

        {showBreakdown && (
          <div className="border-t border-[#E6EBE4] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-[#68756E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Filtrar por empresa, linha DRE, OPEX/CAPEX ou CC..."
                  className="w-full h-9 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] focus:bg-white pl-8 pr-3 text-xs font-medium text-[#1E3A32] outline-none focus:border-[#315F52]"
                />
              </div>

              {lineFocus && (
                <button
                  type="button"
                  onClick={() => setLineFocus(null)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-[#315F52] hover:bg-[#274D42] text-white rounded-lg transition-colors cursor-pointer"
                >
                  <span>Linha: {lineFocus.label}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="overflow-x-auto max-h-[460px] border border-[#E6EBE4] rounded-xl">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[#F3F6F3] text-[#52605A] sticky top-0 z-10">
                  <tr className="border-b border-[#D5DCD2]">
                    <th className="text-left font-bold px-3 py-2.5">Empresa</th>
                    <th className="text-left font-bold px-3 py-2.5">Linha do DRE</th>
                    <th className="text-left font-bold px-3 py-2.5">Centro de Custo</th>
                    <th className="text-left font-bold px-3 py-2.5">Natureza</th>
                    <th className="text-right font-bold px-3 py-2.5">OPEX ({unitLabel})</th>
                    <th className="text-right font-bold px-3 py-2.5">CAPEX ({unitLabel})</th>
                    <th className="text-right font-bold px-3 py-2.5">Total ({unitLabel})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1EE]">
                  {filteredBreakdown.map((row) => (
                    <tr key={row.key} className="hover:bg-[#FAFBF9]">
                      <td className="px-3 py-2 font-semibold text-[#1E3A32] whitespace-nowrap">
                        {row.empresa}
                      </td>
                      <td className="px-3 py-2 text-[#1E3A32]">{row.linhaDre}</td>
                      <td className="px-3 py-2 text-[#52605A]">
                        {row.centroCustoDesc
                          ? `${row.centroCusto} · ${row.centroCustoDesc}`
                          : row.centroCusto}
                      </td>
                      <td className="px-3 py-2 text-[#52605A] whitespace-nowrap">
                        {row.natureza}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[#315F52]">
                        {fmt(row.opex)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[#24473D]">
                        {fmt(row.capex)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-[#1E3A32]">
                        {fmt(row.total, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-[#EBF0EC] border-t border-[#D5DCD2] sticky bottom-0">
                  <tr>
                    <td colSpan={4} className="px-3 py-2.5 font-extrabold text-[#1E3A32]">
                      Total das linhas exibidas ({filteredBreakdown.length})
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-extrabold text-[#315F52]">
                      {fmt(breakdownTotals.opex, true)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-extrabold text-[#24473D]">
                      {fmt(breakdownTotals.capex, true)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-extrabold text-[#1E3A32]">
                      {fmt(breakdownTotals.total, true)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
