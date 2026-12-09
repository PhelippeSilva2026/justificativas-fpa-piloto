import React from 'react';
import { AVAILABLE_REPORT_PERIODS, isPeriodEditableForCompany } from '../utils/reportingPeriod';
import { CompanyLogo } from './CompanyLogo';
import { FileSpreadsheet, Presentation, Layers, ArrowLeft, Loader2, Eye, Pencil, ChevronDown, Clock } from 'lucide-react';
import { DREWorkbook, CompanyId } from '../types';
import { COMPANIES } from '../utils/companyConfigs';

interface NavbarProps {
  workbook: DREWorkbook | null;
  currentFileName: string;
  monthPrevious: string;
  monthCurrent: string;
  selectedPeriod: string;
  onSelectPeriod: (period: string) => void;
  onExportCurrentSlide: () => void;
  onExportAllSlides: () => void;
  onLoadSample: () => void;
  onOpenGcpModal: () => void;
  isExporting: boolean;
  activeView: 'dashboard' | 'presentation';
  onToggleView: (view: 'dashboard' | 'presentation') => void;
  totalSlides: number;
  currentCompany: CompanyId;
  onSelectCompany: (company: CompanyId) => void;
  onGoToPortal: () => void;
  selectedDiretoria: string;
  selectedArea: string;
  onExportRazaoExcel: () => void;
  isExportingExcel: boolean;
}

function getExcelButtonLabel(
  companyId: CompanyId,
  selectedDiretoria: string,
  selectedArea: string
): string {
  if (companyId === 'tecto') {
    return 'Razão Detalhada Tecto';
  }

  if (companyId === 'vtal') {
    if (!selectedArea || selectedArea === 'ALL') {
      return 'Razão Executiva Vtal';
    }
    return `Razão ${selectedArea}`;
  }

  // NIO (NIVEL_2 = 'Nio')
  if (!selectedDiretoria || selectedDiretoria === 'ALL') {
    return 'Razão Executiva Nio';
  }

  const shortDirMap: Record<string, string> = {
    'CSC e Controladoria': 'Razão CSC e Contr.',
    'Crédito, Cobrança e Fraude': 'Razão Créd., Cob. e Fraude',
    'Suporte de Operações': 'Razão Sup. Operações',
    'Transformação de Negócios': 'Razão Transf. Negócios',
    'Performance e Suporte': 'Razão Perf. e Suporte',
  };

  return shortDirMap[selectedDiretoria] || `Razão ${selectedDiretoria}`;
}

export const Navbar: React.FC<NavbarProps> = ({
  monthPrevious,
  selectedPeriod,
  onSelectPeriod,
  onExportAllSlides,
  isExporting,
  activeView,
  onToggleView,
  totalSlides,
  currentCompany,
  onSelectCompany,
  onGoToPortal,
  selectedDiretoria,
  selectedArea,
  onExportRazaoExcel,
  isExportingExcel,
}) => {
  const [periodMenuOpen, setPeriodMenuOpen] = React.useState(false);
  const availablePeriods = AVAILABLE_REPORT_PERIODS;

  const company = COMPANIES[currentCompany] || COMPANIES.nio;
  const excelLabel = getExcelButtonLabel(currentCompany, selectedDiretoria, selectedArea);

  // Cores dinâmicas do header por empresa
  const headerBgClass =
    currentCompany === 'vtal'
      ? 'bg-[#242424] border-black'
      : currentCompany === 'tecto'
      ? 'bg-[#242424] border-black'
      : 'bg-[#14412A] border-[#192B1C]';

  const accentColorText =
    currentCompany === 'vtal'
      ? 'text-[#80B5A6]'
      : currentCompany === 'tecto'
      ? 'text-[#80B5A6]'
      : 'text-[#39FF00]';

  const exportBtnBg =
    currentCompany === 'vtal'
      ? 'bg-[#4F927F] text-white hover:bg-[#437F6E]'
      : currentCompany === 'tecto'
      ? 'bg-[#4F927F] text-white hover:bg-[#437F6E]'
      : 'bg-[#39FF00] text-[#192B1C] hover:bg-[#32e000]';

  return (
    <header className={`sticky top-0 z-40 ${headerBgClass} text-white border-b shadow-md transition-colors duration-300`}>
      <div className="w-full px-4 sm:px-6 lg:px-8 py-1.5 flex justify-end border-b border-white/10 bg-black/15">
        <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-white/90 tracking-tight">
          <Clock className="w-3.5 h-3.5 text-white/75 shrink-0" />
          <span>Atualização automática diária às 10h e às 14h</span>
        </span>
      </div>
      <div className="w-full px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4">
        {/* LOGO, BOTÃO INÍCIO E MARCA DA EMPRESA */}
        <div className="flex items-center gap-3">
          {/* Botão de Retorno para Fechamento e Justificativas */}
          <button
            type="button"
            onClick={onGoToPortal}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/15 transition-all shadow-xs cursor-pointer group"
            title="Voltar para Fechamento e Justificativas"
          >
            <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
            <span className="hidden sm:inline">Voltar</span>
          </button>

          {/* Logo da Empresa Selecionada */}
          <div className="flex items-center gap-3">
            <div className={`flex items-center cursor-pointer ${currentCompany !== 'nio' ? 'bg-[#E5E7E6] rounded-xl p-1.5 shadow-sm' : ''}`} onClick={onGoToPortal} title="Voltar para Fechamento e Justificativas">
              <CompanyLogo companyId={currentCompany} size="md" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-white tracking-tight leading-none">
                  Plataforma Financeira
                </h1>
              </div>
            </div>
          </div>
        </div>

        {/* SELETOR DE EMPRESAS (NIO | VTAL | TECTO) */}
        <div className="hidden md:flex items-center bg-black/25 p-1 rounded-2xl border border-white/15">
          {(['nio', 'vtal', 'tecto'] as CompanyId[]).map((cid) => {
            const isSelected = currentCompany === cid;
            const cInfo = COMPANIES[cid];
            return (
              <button
                key={cid}
                type="button"
                onClick={() => onSelectCompany(cid)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? `${cid === 'vtal' || cid === 'tecto' ? 'bg-[#4F927F] text-white' : 'bg-[#39FF00] text-[#14412A]'} shadow-sm`
                    : 'text-white/75 hover:text-white hover:bg-white/10'
                }`}
              >
                <span>{cInfo.shortName}</span>
              </button>
            );
          })}
        </div>

        {/* SELETOR INTERATIVO DE PERÍODO DRE */}
        <div className="hidden xl:flex items-center gap-2 bg-black/25 px-2.5 py-1.5 rounded-2xl border border-white/15 text-xs shadow-inner">
          <span className="text-white/70 font-medium">Período:</span>
          <div className="relative">
            <button
              type="button"
              onClick={() => setPeriodMenuOpen((open) => !open)}
              className={`min-w-[92px] bg-black/40 font-bold text-xs px-2.5 py-1 rounded-lg border border-white/30 cursor-pointer inline-flex items-center justify-between gap-2 ${accentColorText}`}
              title={isPeriodEditableForCompany(selectedPeriod, currentCompany) ? 'Período liberado para edição' : 'Período disponível somente para consulta'}
            >
              <span>{selectedPeriod}</span>
              {isPeriodEditableForCompany(selectedPeriod, currentCompany) ? <Pencil className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              <ChevronDown className="w-3 h-3 text-white/60" />
            </button>
            {periodMenuOpen && (
              <div className="absolute top-full left-0 mt-1 z-50 min-w-[112px] rounded-xl border border-white/20 bg-[#173F2B] p-1 shadow-xl">
                {availablePeriods.map((p) => {
                  const editable = isPeriodEditableForCompany(p, currentCompany);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        onSelectPeriod(p);
                        setPeriodMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/15 ${selectedPeriod === p ? 'bg-white/10' : ''}`}
                      title={editable ? 'Edição liberada' : 'Somente consulta'}
                    >
                      <span>{p}</span>
                      {editable ? <Pencil className="w-3 h-3 text-[#39FF00]" /> : <Eye className="w-3 h-3 text-white/70" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="text-[11px] text-white/60 pl-1 border-l border-white/20">
            <span className="text-white/90 font-semibold">M-1: {monthPrevious}</span>
          </div>
        </div>

        {/* BOTÕES DE AÇÃO */}
        <div className="flex items-center gap-2">
          {/* Alternar Modo Visualização */}
          <div className="hidden lg:flex items-center bg-black/25 p-1 rounded-full border border-white/15">
            <button
              type="button"
              onClick={() => onToggleView('dashboard')}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                activeView === 'dashboard'
                  ? 'bg-white/20 text-white shadow-xs'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              Edição & Gráficos
            </button>
            <button
              type="button"
              onClick={() => onToggleView('presentation')}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                activeView === 'presentation'
                  ? 'bg-white/20 text-white shadow-xs'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              <Presentation className={`w-3.5 h-3.5 ${accentColorText}`} />
              Slide 16:9
            </button>
          </div>

          {/* Extração do Razão Detalhado ou Resumo Executivo em Excel conforme filtro */}
          <button
            type="button"
            onClick={onExportRazaoExcel}
            disabled={isExportingExcel}
            className={`px-3.5 sm:px-4 py-2 rounded-full font-extrabold text-xs active:scale-95 transition-all shadow-md flex items-center gap-1.5 sm:gap-2 cursor-pointer disabled:opacity-60 ${exportBtnBg}`}
            title={`Baixar planilha Excel (.xlsx): ${excelLabel}`}
          >
            {isExportingExcel ? (
              <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate max-w-[180px] sm:max-w-[240px]">
              {isExportingExcel ? 'Extraindo Excel...' : excelLabel}
            </span>
          </button>

          {/* Exportar Deck Completo */}
          {totalSlides > 1 && (
            <button
              type="button"
              onClick={onExportAllSlides}
              disabled={isExporting}
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-full bg-white text-[#14412A] font-bold text-xs hover:bg-[#F6F2EE] transition-colors shadow-sm cursor-pointer"
              title={`Exportar apresentação completa da ${company.shortName} com todas as ${totalSlides} subcategorias`}
            >
              <Layers className="w-3.5 h-3.5 text-[#14412A]" />
              Deck ({totalSlides})
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
