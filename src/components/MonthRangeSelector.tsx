import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import {
  buildRangeAnomesValue,
  formatMonthFilterSummary,
  formatMonthKey,
  MONTH_FULL_NAMES_PT,
  parseAnomesMonthNums,
} from '../utils/anomesRange';

interface MonthRangeSelectorProps {
  value: string;
  onChange: (nextValue: string) => void;
  year?: number;
  zeroPad?: boolean;
  hideSummaryHeader?: boolean;
}

const MONTHS = MONTH_FULL_NAMES_PT.map((full, idx) => ({
  num: idx + 1,
  full,
}));

export const MonthRangeSelector: React.FC<MonthRangeSelectorProps> = ({
  value,
  onChange,
  year = 2026,
  zeroPad = false,
  hideSummaryHeader = false,
}) => {
  const [anchorMonth, setAnchorMonth] = useState<number | null>(null);
  const dragStartRef = useRef<number | null>(null);
  const dragMovedRef = useRef(false);

  useEffect(() => {
    const handleMouseUp = () => {
      dragStartRef.current = null;
    };
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  const selectedMonthNums = useMemo(() => parseAnomesMonthNums(value), [value]);
  const selectedSet = useMemo(() => new Set(selectedMonthNums), [selectedMonthNums]);
  const summaryLabel = useMemo(() => formatMonthFilterSummary(value), [value]);

  const handleMonthMouseDown = (monthNum: number) => {
    dragStartRef.current = monthNum;
    dragMovedRef.current = false;
  };

  const handleMonthMouseEnter = (monthNum: number) => {
    const start = dragStartRef.current;
    if (start === null || start === monthNum) return;
    dragMovedRef.current = true;
    onChange(buildRangeAnomesValue(start, monthNum, year, zeroPad));
  };

  const handleMonthClick = (monthNum: number, e: React.MouseEvent) => {
    if (dragMovedRef.current) {
      dragMovedRef.current = false;
      return;
    }

    if (e.shiftKey) {
      const start = anchorMonth ?? (selectedMonthNums.length > 0 ? selectedMonthNums[0] : 1);
      setAnchorMonth(start);
      onChange(buildRangeAnomesValue(start, monthNum, year, zeroPad));
      return;
    }

    setAnchorMonth(monthNum);

    if (selectedMonthNums.length === 0) {
      onChange(formatMonthKey(monthNum, year, zeroPad));
      return;
    }

    const next = new Set(selectedMonthNums);
    if (next.has(monthNum)) {
      next.delete(monthNum);
    } else {
      next.add(monthNum);
    }

    if (next.size === 0 || next.size === 12) {
      onChange('ALL');
      return;
    }

    const sorted = Array.from(next).sort((a, b) => a - b);
    onChange(sorted.map((m) => formatMonthKey(m, year, zeroPad)).join(','));
  };

  const isAllMode = selectedMonthNums.length === 0 || selectedMonthNums.length === 12;

  return (
    <div className="space-y-2 select-none">
      {!hideSummaryHeader && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px]">
            <Calendar className="w-3.5 h-3.5 text-[#315F52] shrink-0" />
            <span className="font-bold text-[#52605A]">Meses:</span>
            <span className="font-bold text-[#1D4B3B] bg-[#E4F2EA] border border-[#B8D8C6] rounded-md px-2 py-0.5 leading-tight">
              {summaryLabel}
            </span>
          </div>

          {!isAllMode && (
            <button
              type="button"
              onClick={() => {
                setAnchorMonth(null);
                onChange('ALL');
              }}
              className="text-[11px] font-semibold text-[#315F52] hover:text-[#1E3A32] hover:underline cursor-pointer whitespace-nowrap"
            >
              Todos (Jan–Dez)
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-12 gap-1.5">
        {MONTHS.map((m) => {
          const isActive = isAllMode || selectedSet.has(m.num);

          return (
            <button
              key={m.num}
              type="button"
              onMouseDown={() => handleMonthMouseDown(m.num)}
              onMouseEnter={() => handleMonthMouseEnter(m.num)}
              onClick={(e) => handleMonthClick(m.num, e)}
              className={`h-9 px-2 rounded-xl text-xs font-bold transition-colors border cursor-pointer truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315F52]/40 ${
                isActive
                  ? 'bg-[#E4F2EA] text-[#1D4B3B] border-[#9EC7B2] hover:bg-[#D5ECDF] hover:border-[#315F52] shadow-2xs'
                  : 'bg-white/75 text-[#8E9B95] border-[#E6EBE4] hover:text-[#1E3A32] hover:border-[#B5C4B2] hover:bg-white'
              }`}
            >
              {m.full}
            </button>
          );
        })}
      </div>
    </div>
  );
};
