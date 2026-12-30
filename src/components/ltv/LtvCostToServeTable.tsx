import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { LtvExecutiveDashboardData } from '../../types/ltv';
import { InfoPremiseButton, LtvPremisesModal } from './LtvPremisesModal';

interface LtvCostToServeTableProps {
  dashboard: LtvExecutiveDashboardData;
}

const YEAR_2026_MONTHS = [
  { key: '202601', label: 'Jan/26' },
  { key: '202602', label: 'Fev/26' },
  { key: '202603', label: 'Mar/26' },
  { key: '202604', label: 'Abr/26' },
  { key: '202605', label: 'Mai/26' },
  { key: '202606', label: 'Jun/26' },
  { key: '202607', label: 'Jul/26' },
  { key: '202608', label: 'Ago/26' },
  { key: '202609', label: 'Set/26' },
  { key: '202610', label: 'Out/26' },
  { key: '202611', label: 'Nov/26' },
  { key: '202612', label: 'Dez/26' },
];

const fmtInt = (v: number) => (v === 0 ? '—' : Math.round(v).toLocaleString('pt-BR'));

const fmtRs = (v: number) => {
  if (v === 0) return '—';
  const abs = Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  return v < 0 ? `(${abs})` : abs;
};

const fmtMn = (v: number) => {
  if (v === 0) return '—';
  const mn = v / 1e6;
  const abs = Math.abs(mn).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return mn < 0 ? `(${abs})` : abs;
};

const fmtUnit = (v: number) => {
  if (v === 0) return '—';
  const abs = Math.abs(v).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return v < 0 ? `(${abs})` : abs;
};

const fmtDecimal2 = (v: number) =>
  v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Inverte sinal do FP&A (despesas passam a positivas, igual ao CAC; receitas redutoras como Fee ficam negativas)
const toPositiveCost = (v: number) => (v === 0 ? 0 : -v);

const THAB_IMPOSTO = 0.0925;
const THAB_BRUTO = 532.24;
const THAB_PIS_IMP = THAB_BRUTO * THAB_IMPOSTO; // 49.23
const THAB_LIQUIDO = THAB_BRUTO - THAB_PIS_IMP; // 483.01
const THAB_BASE_REC = -0.2;
const THAB_ALIQ_REC = -0.0925;
const THAB_RECUP = -THAB_BRUTO * THAB_BASE_REC * THAB_ALIQ_REC; // -9.85
const THAB_BRUTO_REC = THAB_BRUTO + THAB_RECUP; // 522.39
const THAB_SERVICES = 305.0;
const THAB_MATERIALS = 85.0;
const THAB_ONT = 132.39;

export const LtvCostToServeTable: React.FC<LtvCostToServeTableProps> = ({ dashboard }) => {
  const [openPisImposto, setOpenPisImposto] = useState(false);
  const [openRecuperacao, setOpenRecuperacao] = useState(false);
  const [showPremises, setShowPremises] = useState(false);

  const cs = dashboard.custoServir;
  const months = YEAR_2026_MONTHS.map((m) => m.key);
  const monthLabel = (m: string) =>
    dashboard.monthLabels[m] || YEAR_2026_MONTHS.find((x) => x.key === m)?.label || m;
  const cosLines = cs.lines.filter((l) => l.includedInCos);
  const contentLine = cs.lines.find((l) => !l.includedInCos);

  return (
    <section className="bg-white rounded-xl border border-[#BFD3C8] overflow-hidden space-y-0">
      <div className="px-5 py-3.5 border-b border-[#BFD3C8] bg-[#EAF3EE] flex items-center gap-2.5">
        <h2 className="text-lg sm:text-xl font-extrabold text-[#15362C]">
          1. Custo de Servir
        </h2>
        <InfoPremiseButton
          label="Custo de Servir"
          onClick={() => setShowPremises(true)}
        />
      </div>

      <div className="p-4 bg-white space-y-6">
        {/* Bloco Principal: Custo de Servir */}
        <div className="overflow-x-auto border border-[#BFD3C8] rounded-lg">
          <table className="w-full border-collapse text-[14.5px]">
          <thead>
            <tr className="bg-[#15362C] text-white font-bold">
              <th className="py-2.5 px-4 text-left sticky left-0 z-10 bg-[#15362C] min-w-[270px] w-[270px] border-r border-[#295749]">
                Financial Model Nio
              </th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap border-r border-[#295749] min-w-[72px] w-[72px]">
                Unit
              </th>
              {months.map((m) => (
                <th key={m} className="py-2.5 px-3 text-right whitespace-nowrap min-w-[92px]">
                  {monthLabel(m)}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#E6EBE4]">
            {/* AOP (HC) */}
            <tr className="bg-[#F0F5F2] font-bold text-[#1E3A32]">
              <td className="py-2 px-4 sticky left-0 z-10 bg-[#F0F5F2] border-r border-[#E2E8E0]">
                AOP (HC)
              </td>
              <td className="py-2 px-3 text-center text-[13px] font-semibold text-[#52605A] border-r border-[#E2E8E0]">
                HC
              </td>
              {months.map((m) => (
                <td key={m} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                  {fmtInt(cs.aopByMonth[m] || 0)}
                </td>
              ))}
            </tr>

            {/* Valores absolutos (R$) positivos */}
            {cosLines.map((line) => (
              <tr key={`rs-${line.id}`} className="hover:bg-[#FAFBF9] text-[#1E3A32]">
                <td className="py-2 px-4 sticky left-0 z-10 bg-white border-r border-[#E2E8E0]">
                  {line.label}
                </td>
                <td className="py-2 px-3 text-center text-[13px] text-[#52605A] border-r border-[#E2E8E0]">
                  R$
                </td>
                {months.map((m) => {
                  const val = toPositiveCost(line.byMonthValue[m] || 0);
                  return (
                    <td
                      key={m}
                      className={`py-2 px-3 text-right tabular-nums whitespace-nowrap ${
                        line.id === 'fee' && val < 0 ? 'text-[#1E6B42]' : ''
                      }`}
                    >
                      {fmtRs(val)}
                    </td>
                  );
                })}
              </tr>
            ))}

            {/* COS Total (R$ mn) */}
            <tr className="bg-[#CBE3D6] font-extrabold text-[#123026] border-t-2 border-[#76A88F]">
              <td className="py-2.5 px-4 sticky left-0 z-10 bg-[#CBE3D6] border-r border-[#9FC3AF]">
                COS
              </td>
              <td className="py-2.5 px-3 text-center text-[13px] font-bold text-[#1D523E] border-r border-[#9FC3AF]">
                R$ mn
              </td>
              {months.map((m) => (
                <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                  {fmtMn(toPositiveCost(cs.cosByMonthValue[m] || 0))}
                </td>
              ))}
            </tr>

            {/* COS Unit (R$/HC) */}
            <tr className="bg-[#1E6B4B] text-white font-extrabold border-t border-[#145037]">
              <td className="py-2.5 px-4 sticky left-0 z-10 bg-[#1E6B4B] border-r border-[#2E7D5C]">
                COS Unit
              </td>
              <td className="py-2.5 px-3 text-center text-[13px] font-semibold text-[#D3EFE2] border-r border-[#2E7D5C]">
                R$/HC
              </td>
              {months.map((m) => (
                <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                  {fmtUnit(toPositiveCost(cs.cosByMonthUnitHc[m] || 0))}
                </td>
              ))}
            </tr>

            {/* Abertura unitária por linha (R$/HC) */}
            {cosLines.map((line) => (
              <tr key={`unit-${line.id}`} className="hover:bg-[#FAFBF9] text-[#2F4039]">
                <td className="py-2 px-4 pl-7 sticky left-0 z-10 bg-white border-r border-[#E2E8E0]">
                  {line.label}
                </td>
                <td className="py-2 px-3 text-center text-[13px] text-[#52605A] border-r border-[#E2E8E0]">
                  R$/HC
                </td>
                {months.map((m) => {
                  const val = toPositiveCost(line.byMonthUnitHc[m] || 0);
                  return (
                    <td
                      key={m}
                      className={`py-2 px-3 text-right tabular-nums whitespace-nowrap ${
                        line.id === 'fee' && val < 0 ? 'text-[#1E6B42]' : ''
                      }`}
                    >
                      {fmtUnit(val)}
                    </td>
                  );
                })}
              </tr>
            ))}

            {/* Content Acquisition */}
            {contentLine && (
              <>
                <tr className="bg-[#F6F9F7] text-[#1E3A32] font-bold border-t-2 border-[#D5DCD2]">
                  <td className="py-2 px-4 sticky left-0 z-10 bg-[#F6F9F7] border-r border-[#E2E8E0]">
                    Content Acquisition
                  </td>
                  <td className="py-2 px-3 text-center text-[13px] text-[#52605A] border-r border-[#E2E8E0]">
                    R$ mn
                  </td>
                  {months.map((m) => (
                    <td key={m} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                      {fmtMn(toPositiveCost(contentLine.byMonthValue[m] || 0))}
                    </td>
                  ))}
                </tr>
                <tr className="hover:bg-[#FAFBF9] text-[#2F4039]">
                  <td className="py-2 px-4 pl-7 sticky left-0 z-10 bg-white border-r border-[#E2E8E0]">
                    Content Acquisition
                  </td>
                  <td className="py-2 px-3 text-center text-[13px] text-[#52605A] border-r border-[#E2E8E0]">
                    R$/HC
                  </td>
                  {months.map((m) => (
                    <td key={m} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                      {fmtUnit(toPositiveCost(contentLine.byMonthUnitHc[m] || 0))}
                    </td>
                  ))}
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>

        {/* Bloco Thab Liquido / Bruto com agrupamento de linhas fiel ao modelo */}
        <div className="overflow-x-auto border border-[#BFD3C8] rounded-lg">
          <table className="w-full border-collapse text-[14.5px]">
          <thead>
            <tr className="bg-[#15362C] text-white font-bold">
              <th className="py-2.5 px-4 text-left sticky left-0 z-10 bg-[#15362C] min-w-[270px] w-[270px] border-r border-[#295749]">
                Financial Model Nio (Thab)
              </th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap border-r border-[#295749] min-w-[72px] w-[72px]">
                Unit
              </th>
              {YEAR_2026_MONTHS.map((m) => (
                <th key={m.key} className="py-2.5 px-3 text-right whitespace-nowrap min-w-[92px]">
                  {m.label}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#E6EBE4]">
            {/* Thab Liquido */}
            <tr className="bg-[#F6F9F7] font-extrabold text-[#1E3A32]">
              <td className="py-2 px-4 sticky left-0 z-10 bg-[#F6F9F7] border-r border-[#E2E8E0]">
                Thab Liquido
              </td>
              <td className="py-2 px-3 text-center text-[13px] font-semibold text-[#52605A] border-r border-[#E2E8E0]">
                R$
              </td>
              {YEAR_2026_MONTHS.map((m) => (
                <td key={m.key} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                  {fmtDecimal2(THAB_LIQUIDO)}
                </td>
              ))}
            </tr>

            {/* Pis / Cofins imposto (agrupamento -> Imposto) */}
            <tr
              onClick={() => setOpenPisImposto((v) => !v)}
              className="hover:bg-[#FAFBF9] text-[#1E3A32] cursor-pointer"
            >
              <td className="py-2 px-4 sticky left-0 z-10 bg-white border-r border-[#E2E8E0] whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5">
                  {openPisImposto ? (
                    <ChevronDown className="w-4 h-4 text-[#315F52] shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#315F52] shrink-0" />
                  )}
                  <span>Pis / Cofins imposto</span>
                </span>
              </td>
              <td className="py-2 px-3 text-center text-[13px] text-[#52605A] border-r border-[#E2E8E0]">
                R$
              </td>
              {YEAR_2026_MONTHS.map((m) => (
                <td key={m.key} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                  {fmtDecimal2(THAB_PIS_IMP)}
                </td>
              ))}
            </tr>

            {openPisImposto && (
              <tr className="bg-[#FAFBF9] text-[#52605A] italic">
                <td className="py-1.5 px-4 pl-10 sticky left-0 z-10 bg-[#FAFBF9] border-r border-[#E2E8E0]">
                  Imposto
                </td>
                <td className="py-1.5 px-3 text-center text-[13px] border-r border-[#E2E8E0]">
                  %
                </td>
                {YEAR_2026_MONTHS.map((m) => (
                  <td key={m.key} className="py-1.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {fmtDecimal2(THAB_IMPOSTO)}
                  </td>
                ))}
              </tr>
            )}

            {/* Thab Bruto */}
            <tr className="bg-[#CBE3D6] font-extrabold text-[#123026] border-t-2 border-[#76A88F]">
              <td className="py-2 px-4 sticky left-0 z-10 bg-[#CBE3D6] border-r border-[#9FC3AF]">
                Thab Bruto
              </td>
              <td className="py-2 px-3 text-center text-[13px] font-semibold text-[#1D523E] border-r border-[#9FC3AF]">
                R$
              </td>
              {YEAR_2026_MONTHS.map((m) => (
                <td key={m.key} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                  {fmtDecimal2(THAB_BRUTO)}
                </td>
              ))}
            </tr>

            {/* Recuperação Pis / Cofins (agrupamento -> 2 linhas %) */}
            <tr
              onClick={() => setOpenRecuperacao((v) => !v)}
              className="hover:bg-[#FAFBF9] text-[#1E3A32] cursor-pointer"
            >
              <td className="py-2 px-4 sticky left-0 z-10 bg-white border-r border-[#E2E8E0] whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5">
                  {openRecuperacao ? (
                    <ChevronDown className="w-4 h-4 text-[#315F52] shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#315F52] shrink-0" />
                  )}
                  <span>Recuperação Pis / Cofins</span>
                </span>
              </td>
              <td className="py-2 px-3 text-center text-[13px] text-[#52605A] border-r border-[#E2E8E0]">
                R$
              </td>
              {YEAR_2026_MONTHS.map((m) => (
                <td key={m.key} className="py-2 px-3 text-right tabular-nums whitespace-nowrap text-[#1E6B42]">
                  {fmtDecimal2(THAB_RECUP)}
                </td>
              ))}
            </tr>

            {openRecuperacao && (
              <>
                <tr className="bg-[#FAFBF9] text-[#52605A] italic">
                  <td className="py-1.5 px-4 pl-10 sticky left-0 z-10 bg-[#FAFBF9] border-r border-[#E2E8E0] whitespace-nowrap">
                    % Base p/Recuperação de PIS/COFINS
                  </td>
                  <td className="py-1.5 px-3 text-center text-[13px] border-r border-[#E2E8E0]">
                    %
                  </td>
                  {YEAR_2026_MONTHS.map((m) => (
                    <td key={m.key} className="py-1.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {fmtDecimal2(THAB_BASE_REC)}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[#FAFBF9] text-[#52605A] italic">
                  <td className="py-1.5 px-4 pl-10 sticky left-0 z-10 bg-[#FAFBF9] border-r border-[#E2E8E0] whitespace-nowrap">
                    PIS/COFINS Regime não cumulativo
                  </td>
                  <td className="py-1.5 px-3 text-center text-[13px] border-r border-[#E2E8E0]">
                    %
                  </td>
                  {YEAR_2026_MONTHS.map((m) => (
                    <td key={m.key} className="py-1.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {fmtDecimal2(THAB_ALIQ_REC)}
                    </td>
                  ))}
                </tr>
              </>
            )}

            {/* Thab Bruto C/ Recuperação */}
            <tr className="bg-[#F6F9F7] font-semibold text-[#1E3A32]">
              <td className="py-2 px-4 sticky left-0 z-10 bg-[#F6F9F7] border-r border-[#E2E8E0]">
                Thab Bruto C/ Recuperação
              </td>
              <td className="py-2 px-3 text-center text-[13px] text-[#52605A] border-r border-[#E2E8E0]">
                R$
              </td>
              {YEAR_2026_MONTHS.map((m) => (
                <td key={m.key} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                  {fmtDecimal2(THAB_BRUTO_REC)}
                </td>
              ))}
            </tr>

            {/* Services */}
            <tr className="hover:bg-[#FAFBF9] font-extrabold text-[#1E3A32]">
              <td className="py-2 px-4 sticky left-0 z-10 bg-white border-r border-[#E2E8E0]">
                Services
              </td>
              <td className="py-2 px-3 text-center text-[13px] font-semibold text-[#52605A] border-r border-[#E2E8E0]">
                R$
              </td>
              {YEAR_2026_MONTHS.map((m) => (
                <td key={m.key} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                  {fmtDecimal2(THAB_SERVICES)}
                </td>
              ))}
            </tr>

            {/* Materials */}
            <tr className="hover:bg-[#FAFBF9] font-extrabold text-[#1E3A32]">
              <td className="py-2 px-4 sticky left-0 z-10 bg-white border-r border-[#E2E8E0]">
                Materials
              </td>
              <td className="py-2 px-3 text-center text-[13px] font-semibold text-[#52605A] border-r border-[#E2E8E0]">
                R$
              </td>
              {YEAR_2026_MONTHS.map((m) => (
                <td key={m.key} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                  {fmtDecimal2(THAB_MATERIALS)}
                </td>
              ))}
            </tr>

            {/* ONT */}
            <tr className="hover:bg-[#FAFBF9] font-extrabold text-[#1E3A32]">
              <td className="py-2 px-4 sticky left-0 z-10 bg-white border-r border-[#E2E8E0]">
                ONT
              </td>
              <td className="py-2 px-3 text-center text-[13px] font-semibold text-[#52605A] border-r border-[#E2E8E0]">
                R$
              </td>
              {YEAR_2026_MONTHS.map((m) => (
                <td key={m.key} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                  {fmtDecimal2(THAB_ONT)}
                </td>
              ))}
            </tr>
          </tbody>
          </table>
        </div>
      </div>

      <LtvPremisesModal
        topic={showPremises ? 'custo_servir' : null}
        onClose={() => setShowPremises(false)}
      />
    </section>
  );
};
