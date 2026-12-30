import React, { useState } from 'react';

export interface LtvChartPoint {
  label: string;
  value: number;
  secondaryValue?: number;
}

interface LtvSimpleChartProps {
  title: string;
  subtitle?: string;
  data: LtvChartPoint[];
  barColor?: string;
  secondaryColor?: string;
  barLabel?: string;
  secondaryLabel?: string;
  valueFormatter: (v: number) => string;
  secondaryFormatter?: (v: number) => string;
  height?: number;
}

export const LtvSimpleChart: React.FC<LtvSimpleChartProps> = ({
  title,
  subtitle,
  data,
  barColor = '#315F52',
  secondaryColor = '#B87A2B',
  barLabel = 'Valor',
  secondaryLabel,
  valueFormatter,
  secondaryFormatter,
  height = 250,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <section className="bg-white rounded-2xl border border-[#D5DCD2] p-5 sm:p-6">
        <h3 className="text-base font-extrabold text-[#1E3A32]">{title}</h3>
        <p className="mt-3 text-sm text-[#52605A]">Sem dados disponíveis para exibir no gráfico.</p>
      </section>
    );
  }

  const absValues = data.map((d) => Math.abs(d.value));
  const maxVal = Math.max(...absValues, 1);

  const hasSecondary = Boolean(secondaryLabel) && data.some((d) => typeof d.secondaryValue === 'number');
  const secValues = hasSecondary ? data.map((d) => Math.abs(d.secondaryValue ?? 0)) : [];
  const maxSec = hasSecondary ? Math.max(...secValues, 1) : 1;

  const width = 880;
  const padLeft = 18;
  const padRight = 18;
  const padTop = 32;
  const padBottom = 38;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;
  const slotW = innerW / data.length;
  const barW = Math.min(48, Math.max(18, slotW * 0.56));

  const linePoints = hasSecondary
    ? data
        .map((d, i) => {
          const x = padLeft + i * slotW + slotW / 2;
          const v = Math.abs(d.secondaryValue ?? 0);
          const y = padTop + innerH - (v / maxSec) * (innerH * 0.85);
          return `${x},${y}`;
        })
        .join(' ')
    : '';

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <section className="bg-white rounded-2xl border border-[#D5DCD2] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-base sm:text-lg font-extrabold text-[#1E3A32]">{title}</h3>
          {subtitle && <p className="text-[13px] text-[#52605A]">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[13px] font-semibold text-[#52605A]">
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm inline-block" style={{ backgroundColor: barColor }} />
            <span>{barLabel}</span>
          </span>
          {hasSecondary && secondaryLabel && (
            <span className="inline-flex items-center gap-2">
              <span className="w-3.5 h-0.5 inline-block" style={{ backgroundColor: secondaryColor }} />
              <span>{secondaryLabel}</span>
            </span>
          )}
        </div>
      </div>

      {/* Hover summary readout (sempre legível, sem tooltip flutuante cortado) */}
      <div className="min-h-[26px] text-[13px] font-semibold text-[#1E3A32] tabular-nums">
        {hovered ? (
          <span>
            {hovered.label}:{' '}
            <span className="font-extrabold">{valueFormatter(hovered.value)}</span>
            {hasSecondary && typeof hovered.secondaryValue === 'number' && secondaryFormatter && (
              <>
                {' '}
                · {secondaryLabel}:{' '}
                <span className="font-extrabold" style={{ color: secondaryColor }}>
                  {secondaryFormatter(hovered.secondaryValue)}
                </span>
              </>
            )}
          </span>
        ) : (
          <span className="text-[#68756E]">Passe o mouse sobre uma barra para ver o valor detalhado.</span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[600px] h-auto block"
          role="img"
          aria-label={title}
        >
          {/* Guias horizontais suaves */}
          {[0.25, 0.5, 0.75, 1].map((pct) => {
            const y = padTop + innerH - pct * innerH;
            return (
              <line
                key={pct}
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="#E6EBE4"
                strokeWidth="1"
              />
            );
          })}

          {/* Baseline */}
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={padTop + innerH}
            y2={padTop + innerH}
            stroke="#C7D1C5"
            strokeWidth="1.5"
          />

          {/* Barras */}
          {data.map((d, i) => {
            const mag = Math.abs(d.value);
            const barH = Math.max(2, (mag / maxVal) * (innerH * 0.9));
            const x = padLeft + i * slotW + (slotW - barW) / 2;
            const y = padTop + innerH - barH;
            const isHovered = hoveredIdx === i;
            return (
              <g
                key={`${d.label}-${i}`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                <rect
                  x={padLeft + i * slotW}
                  y={padTop}
                  width={slotW}
                  height={innerH + padBottom}
                  fill="transparent"
                />
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx="5"
                  fill={barColor}
                  opacity={hoveredIdx === null || isHovered ? 1 : 0.45}
                />
                <text
                  x={padLeft + i * slotW + slotW / 2}
                  y={Math.max(18, y - 8)}
                  textAnchor="middle"
                  fill={isHovered ? '#1E3A32' : '#52605A'}
                  fontSize="12"
                  fontWeight={isHovered ? '700' : '600'}
                >
                  {valueFormatter(d.value)}
                </text>
                <text
                  x={padLeft + i * slotW + slotW / 2}
                  y={padTop + innerH + 22}
                  textAnchor="middle"
                  fill="#1E3A32"
                  fontSize="12.5"
                  fontWeight="700"
                >
                  {d.label}
                </text>
              </g>
            );
          })}

          {/* Linha secundária opcional */}
          {hasSecondary && (
            <>
              <polyline
                fill="none"
                stroke={secondaryColor}
                strokeWidth="2.5"
                strokeLinejoin="round"
                points={linePoints}
              />
              {data.map((d, i) => {
                const x = padLeft + i * slotW + slotW / 2;
                const v = Math.abs(d.secondaryValue ?? 0);
                const y = padTop + innerH - (v / maxSec) * (innerH * 0.85);
                return (
                  <circle
                    key={`pt-${i}`}
                    cx={x}
                    cy={y}
                    r={hoveredIdx === i ? 5 : 3.5}
                    fill="#FFFFFF"
                    stroke={secondaryColor}
                    strokeWidth="2.5"
                  />
                );
              })}
            </>
          )}
        </svg>
      </div>
    </section>
  );
};
