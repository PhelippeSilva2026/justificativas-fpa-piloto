import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Search, X } from 'lucide-react';
import { LtvFileSlot, LtvSheetPreviewData } from '../../types/ltv';

interface LtvSheetPreviewProps {
  slot: LtvFileSlot;
  sheetName: string;
  title?: string;
}

const PAGE_SIZE = 60;

export const LtvSheetPreview: React.FC<LtvSheetPreviewProps> = ({
  slot,
  sheetName,
  title,
}) => {
  const [data, setData] = useState<LtvSheetPreviewData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setOffset(0);
  }, [slot, sheetName, searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    const params = new URLSearchParams({
      slot,
      sheet: sheetName,
      offset: String(offset),
      limit: String(PAGE_SIZE),
    });
    if (searchQuery) params.set('search', searchQuery);

    fetch(`/api/ltv/preview?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        const text = await res.text();
        let json: { success?: boolean; message?: string; data?: LtvSheetPreviewData } | null = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          throw new Error(
            res.status === 502 || res.status === 504
              ? 'Tempo limite excedido ao ler prévia do arquivo. Tente novamente.'
              : `Resposta inesperada do servidor ao ler prévia (HTTP ${res.status}).`
          );
        }
        if (!res.ok || !json?.success || !json.data) {
          throw new Error(json?.message || 'Erro ao carregar prévia da aba.');
        }
        return json.data;
      })
      .then((payload) => {
        setData(payload);
        setIsLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Falha ao ler arquivo.');
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [slot, sheetName, offset, searchQuery]);

  const totalPages = data ? Math.max(1, Math.ceil(data.totalRows / PAGE_SIZE)) : 1;
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;

  return (
    <section className="bg-white rounded-2xl border border-[#D5DCD2] p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h3 className="text-sm font-extrabold text-[#1E3A32] truncate">
            {title || sheetName}
          </h3>
          <div className="text-[11px] text-[#52605A] tabular-nums">
            Aba: <span className="font-semibold text-[#1E3A32]">{sheetName}</span>
            {data ? ` · ${data.totalRows.toLocaleString('pt-BR')} linha(s)` : ''}
          </div>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#68756E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Buscar nesta aba..."
            className="h-8 w-52 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] focus:bg-white pl-8 pr-7 text-xs font-medium text-[#1E3A32] placeholder:text-[#9AA8A1] outline-none focus:border-[#315F52]"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#68756E] hover:text-[#1E3A32] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {data?.cellA1 && slot === 'mapa' && (
        <div className="bg-[#F6F9F7] border border-[#DCE5DE] rounded-xl px-3.5 py-2 text-xs text-[#315F52]">
          <span className="font-extrabold text-[#1E3A32]">Origem (Célula A1):</span>{' '}
          <span>{data.cellA1}</span>
        </div>
      )}

      {error ? (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-800">
          {error}
        </div>
      ) : isLoading && !data ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs font-semibold text-[#52605A]">
          <Loader2 className="w-4 h-4 animate-spin text-[#315F52]" />
          <span>Lendo aba do arquivo...</span>
        </div>
      ) : !data || data.rows.length === 0 ? (
        <div className="py-8 text-center text-xs text-[#68756E]">
          Nenhum registro encontrado nesta aba.
        </div>
      ) : (
        <>
          <div className={`overflow-x-auto border border-[#D5DCD2] rounded-xl ${isLoading ? 'opacity-60' : ''}`}>
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-[#274D42] text-white font-bold">
                  <th className="py-2 px-2.5 text-right border-r border-[#467768] w-10">#</th>
                  {data.headers.map((h, i) => (
                    <th
                      key={`${h}-${i}`}
                      className="py-2 px-2.5 text-left whitespace-nowrap max-w-[260px] truncate"
                      title={h}
                    >
                      {slot === 'mapa' ? `Col ${i + 1}` : h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBE4]">
                {data.rows.map((row, rIdx) => (
                  <tr key={`${offset + rIdx}`} className="hover:bg-[#FAFBF9]">
                    <td className="py-1.5 px-2.5 text-right text-[#68756E] tabular-nums border-r border-[#E6EBE4] bg-[#FAFBF9]">
                      {offset + rIdx + 1}
                    </td>
                    {row.map((cell, cIdx) => (
                      <td
                        key={`${rIdx}-${cIdx}`}
                        className="py-1.5 px-2.5 text-[#1E3A32] whitespace-nowrap max-w-[280px] truncate tabular-nums"
                        title={cell}
                      >
                        {cell || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-[11px] text-[#52605A]">
              <span className="tabular-nums">
                Página {currentPage} de {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={offset === 0}
                  onClick={() => setOffset((v) => Math.max(0, v - PAGE_SIZE))}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-[#D5DCD2] bg-white hover:bg-[#F3F6F3] font-semibold text-[#1E3A32] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Anterior</span>
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setOffset((v) => v + PAGE_SIZE)}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-[#D5DCD2] bg-white hover:bg-[#F3F6F3] font-semibold text-[#1E3A32] disabled:opacity-40 cursor-pointer"
                >
                  <span>Próxima</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
