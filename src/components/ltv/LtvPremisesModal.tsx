import React, { useEffect } from 'react';
import { Info, X } from 'lucide-react';

export type LtvPremiseTopic =
  | 'custo_servir'
  | 'cac_overview'
  | 'comissao'
  | 'midia'
  | 'advertising'
  | 'field_marketing'
  | 'brand_building';

interface PremiseDetail {
  title: string;
  sourceBadge: string;
  sourceTone: 'gerencial' | 'fpa' | 'hibrido';
  summary: string;
  sections: Array<{
    heading: string;
    items: string[];
  }>;
}

const PREMISES_BY_TOPIC: Record<LtvPremiseTopic, PremiseDetail> = {
  custo_servir: {
    title: 'Premissas — 1. Custo de Servir',
    sourceBadge: 'Banco de dados FP&A + Base de físicos',
    sourceTone: 'hibrido',
    summary:
      'Apresenta os custos mensais de atendimento e suporte ao cliente em valores positivos (como despesa), divididos pela base física de HC (AOP) para apurar o custo unitário.',
    sections: [
      {
        heading: 'Origem dos dados',
        items: [
          'Valores financeiros (R$): consultados em tempo real no banco de dados FP&A (ACTUAL 2026 via BigQuery VW_LTV_FPA_ACTUAL_2026), mapeados pelo de-para de CLASSIFICACAO_FPA para CLASS_LTV.',
          'Volume físico (AOP / HC): obtido da base de físicos (EXT_LTV_FISICOS no BigQuery, alimentada via GCS LTV/).',
        ],
      },
      {
        heading: 'Linhas e cálculo',
        items: [
          'COS (R$ mn): soma de Customer Service, Collections, Billing, Messaging Service e Fee.',
          'COS Unit (R$/HC): COS total dividido por AOP (HC) no mês.',
          'Content Acquisition: exibido separadamente abaixo do COS (não entra na soma do COS principal).',
          'Convenção de sinais: despesas são apresentadas como valores positivos; créditos ou receitas redutoras (como Fee) aparecem entre parênteses.',
        ],
      },
      {
        heading: 'Bloco Financial Model Nio (Thab)',
        items: [
          'Thab Líquido = Thab Bruto (532,24) − PIS/COFINS imposto (9,25% = 49,23) → 483,01.',
          'Recuperação PIS/COFINS = -532,24 × (-0,20 base) × (-0,0925 alíquota) → -9,85.',
          'Thab Bruto c/ Recuperação = 522,39 (Services: 305,00 | Materials: 85,00 | ONT: 132,39).',
        ],
      },
    ],
  },
  cac_overview: {
    title: 'Premissas — 2. CAC & Gross Adds',
    sourceBadge: 'Gerencial (Comissão/Mídia digital) + FP&A (Marketing)',
    sourceTone: 'hibrido',
    summary:
      'O quadro de Gross Adds no topo é único e compartilhado como denominador de todos os cinco blocos de CAC abaixo.',
    sections: [
      {
        heading: 'Origem de cada bloco de CAC',
        items: [
          'Comissão e Mídia digital: tanto o volume físico (QTD / Gross Adds) quanto os valores financeiros (TOTAL_COMISSAO e INVESTIMENTO_MIDIA) vêm da base GERENCIAL (TB_COMISSAO_PAINEL.csv) — NÃO vêm do banco de dados FP&A.',
          'Advertising / Marketing, Field Marketing e Brand Building: os valores financeiros vêm do banco de dados FP&A (ACTUAL 2026 via BigQuery), enquanto o denominador físico (Gross Adds) vem da mesma base gerencial (QTD).',
        ],
      },
      {
        heading: 'Regra de Gross Adds',
        items: [
          'Agrupamento principal por CANAL_AGRUPADO, com abertura por CANAL_NOVO ao clicar em cada grupo.',
          'Total Geral ex - INORGÂNICO (M&A): exclui somente o grupo INORGÂNICO (M&A), mantendo LOCAL, DIGITAL, REMOTOS e OUTROS.',
          'Total Geral: soma de todos os canais, incluindo INORGÂNICO (M&A).',
        ],
      },
    ],
  },
  comissao: {
    title: 'Premissas — Comissão',
    sourceBadge: 'Fonte: Base Gerencial (não FP&A)',
    sourceTone: 'gerencial',
    summary:
      'Importante: o valor financeiro de Comissão vem exclusivamente da base gerencial (TB_COMISSAO_PAINEL.csv) e NÃO do banco de dados contábil/FP&A.',
    sections: [
      {
        heading: 'Origem dos dados',
        items: [
          'Financeiro: coluna TOTAL_COMISSAO da base gerencial TB_COMISSAO_PAINEL.csv (disponibilizada no bucket LTV/ e lida pela tabela EXT_LTV_COMISSAO_RESUMO). Não utiliza valores do ACTUAL 2026 do FP&A.',
          'Físico (Gross Adds): coluna QTD da mesma base gerencial TB_COMISSAO_PAINEL.csv.',
        ],
      },
      {
        heading: 'Aberturas e cálculo',
        items: [
          'Abertura por CANAL_AGRUPADO e drill por CANAL_NOVO.',
          'Unitário Comissão (R$/Gross) = TOTAL_COMISSAO ÷ Gross Adds do respectivo canal ou total.',
          'Total Geral ex - INORGÂNICO (M&A): soma todos os canais exceto INORGÂNICO (M&A) — mantém OUTROS.',
        ],
      },
    ],
  },
  midia: {
    title: 'Premissas — Mídia digital',
    sourceBadge: 'Fonte: Base Gerencial (não FP&A)',
    sourceTone: 'gerencial',
    summary:
      'Importante: o valor financeiro de Mídia digital vem exclusivamente da base gerencial (TB_COMISSAO_PAINEL.csv) e NÃO do banco de dados contábil/FP&A.',
    sections: [
      {
        heading: 'Origem dos dados',
        items: [
          'Financeiro: coluna INVESTIMENTO_MIDIA da base gerencial TB_COMISSAO_PAINEL.csv (disponibilizada no bucket LTV/ e lida pela tabela EXT_LTV_COMISSAO_RESUMO). Não utiliza valores do ACTUAL 2026 do FP&A.',
          'Físico (Gross Adds): coluna QTD da mesma base gerencial TB_COMISSAO_PAINEL.csv.',
        ],
      },
      {
        heading: 'Aberturas e cálculo',
        items: [
          'Abertura por CANAL_AGRUPADO e drill por CANAL_NOVO.',
          'Unitário Mídia digital (R$/Gross) = INVESTIMENTO_MIDIA ÷ Gross Adds do respectivo canal ou total.',
          'Total Geral ex - INORGÂNICO (M&A): soma todos os canais exceto INORGÂNICO (M&A) — mantém OUTROS.',
        ],
      },
    ],
  },
  advertising: {
    title: 'Premissas — Advertising / Marketing',
    sourceBadge: 'Fonte financeira: Banco de dados FP&A',
    sourceTone: 'fpa',
    summary:
      'Consolida as despesas de Comunicação e Marca diretamente do banco de dados FP&A (ACTUAL 2026), excluindo Field Marketing.',
    sections: [
      {
        heading: 'Origem dos dados',
        items: [
          'Financeiro: banco de dados FP&A em tempo real (ACTUAL 2026 / VW_LTV_FPA_ACTUAL_2026 no BigQuery).',
          'Regra de filtro: CLASS_LTV = "Advertising / Marketing" (NIO_N2 = Comunicação e Marca, exceto Field Marketing_Field Marketing).',
          'Físico (denominador): Gross Adds único da base gerencial (QTD de TB_COMISSAO_PAINEL.csv).',
        ],
      },
      {
        heading: 'Cálculo e exibição',
        items: [
          'Valores exibidos como despesa positiva (estornos/créditos que reduzem o gasto aparecem entre parênteses).',
          'Clique na linha "Total Advertising / Marketing (R$)" para abrir o detalhamento por CLASSIFICACAO_FPA.',
          'Unitário ex - INORGÂNICO: Despesa ÷ Gross Adds ex-M&A | Unitário Total Geral: Despesa ÷ Gross Adds Total.',
        ],
      },
    ],
  },
  field_marketing: {
    title: 'Premissas — Field Marketing',
    sourceBadge: 'Fonte financeira: Banco de dados FP&A',
    sourceTone: 'fpa',
    summary:
      'Consolida as despesas de Field Marketing diretamente do banco de dados FP&A (ACTUAL 2026).',
    sections: [
      {
        heading: 'Origem dos dados',
        items: [
          'Financeiro: banco de dados FP&A em tempo real (ACTUAL 2026 / VW_LTV_FPA_ACTUAL_2026 no BigQuery).',
          'Regra de filtro: CLASS_LTV = "Field Marketing" (CLASSIFICACAO_FPA = Field Marketing_Field Marketing).',
          'Físico (denominador): Gross Adds único da base gerencial (QTD de TB_COMISSAO_PAINEL.csv).',
        ],
      },
      {
        heading: 'Cálculo e exibição',
        items: [
          'Valores exibidos como despesa positiva (créditos redutores entre parênteses).',
          'Unitário ex - INORGÂNICO: Despesa ÷ Gross Adds ex-M&A | Unitário Total Geral: Despesa ÷ Gross Adds Total.',
        ],
      },
    ],
  },
  brand_building: {
    title: 'Premissas — Brand Building',
    sourceBadge: 'Fonte financeira: Banco de dados FP&A',
    sourceTone: 'fpa',
    summary:
      'Consolida as despesas de construção e posicionamento de marca diretamente do banco de dados FP&A (ACTUAL 2026).',
    sections: [
      {
        heading: 'Origem dos dados',
        items: [
          'Financeiro: banco de dados FP&A em tempo real (ACTUAL 2026 / VW_LTV_FPA_ACTUAL_2026 no BigQuery).',
          'Regra de filtro: CLASS_LTV = "Brand Building" (NIO_N2 = Brand Building / Nova Marca_Comunicação).',
          'Físico (denominador): Gross Adds único da base gerencial (QTD de TB_COMISSAO_PAINEL.csv).',
        ],
      },
      {
        heading: 'Cálculo e exibição',
        items: [
          'Valores exibidos como despesa positiva (créditos redutores entre parênteses).',
          'Unitário ex - INORGÂNICO: Despesa ÷ Gross Adds ex-M&A | Unitário Total Geral: Despesa ÷ Gross Adds Total.',
        ],
      },
    ],
  },
};

export const InfoPremiseButton: React.FC<{
  onClick: () => void;
  label: string;
}> = ({ onClick, label }) => (
  <button
    type="button"
    title={`Ver premissas de ${label}`}
    aria-label={`Ver premissas de ${label}`}
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
    className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-[#96B8A6] bg-white text-[#1E6B4B] hover:bg-[#1E6B4B] hover:text-white hover:border-[#1E6B4B] transition-colors cursor-pointer shrink-0"
  >
    <Info className="w-3.5 h-3.5" />
  </button>
);

export const LtvPremisesModal: React.FC<{
  topic: LtvPremiseTopic | null;
  onClose: () => void;
}> = ({ topic, onClose }) => {
  useEffect(() => {
    if (!topic) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [topic, onClose]);

  if (!topic) return null;
  const detail = PREMISES_BY_TOPIC[topic];

  const badgeStyles =
    detail.sourceTone === 'gerencial'
      ? 'bg-amber-50 text-amber-900 border-amber-200'
      : detail.sourceTone === 'fpa'
        ? 'bg-[#E5F2EB] text-[#154A34] border-[#B2D3C2]'
        : 'bg-[#EEF3F1] text-[#1E3A32] border-[#C5D5CD]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={detail.title}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl border border-[#BFD3C8] shadow-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-[#EAF3EE] border-b border-[#BFD3C8] px-5 py-4 flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <h3 className="text-lg font-extrabold text-[#15362C] leading-snug">
              {detail.title}
            </h3>
            <span
              className={`inline-block text-xs font-bold px-2.5 py-0.5 rounded-full border ${badgeStyles}`}
            >
              {detail.sourceBadge}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#BFD3C8] bg-white text-[#355A4D] hover:bg-[#15362C] hover:text-white hover:border-[#15362C] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-[14.5px] text-[#263831]">
          <p className="leading-relaxed bg-[#F7FAF8] border border-[#DCE8E1] rounded-lg px-4 py-3 font-medium text-[#17392E]">
            {detail.summary}
          </p>

          {detail.sections.map((sec) => (
            <div key={sec.heading} className="space-y-2">
              <h4 className="text-sm font-extrabold uppercase tracking-wide text-[#1E6B4B]">
                {sec.heading}
              </h4>
              <ul className="space-y-1.5 list-disc pl-5 text-[#2F4039] leading-relaxed">
                {sec.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
