import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  X,
} from 'lucide-react';
import { CapexExportModalState, CapexExportPart } from '../../types/capex';
import { formatInt } from './capexFormatters';

interface CapexExportModalProps {
  state: CapexExportModalState;
  onCancel: () => void;
  onClose: () => void;
  onDownloadPartAgain: (jobId: string, part: CapexExportPart) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${mb.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} MB`;
}

export const CapexExportModal: React.FC<CapexExportModalProps> = ({
  state,
  onCancel,
  onClose,
  onDownloadPartAgain,
}) => {
  if (!state.open) return null;

  const isWorking = state.stage === 'preparing' || state.stage === 'downloading';
  const isCompleted = state.stage === 'completed';
  const isError = state.stage === 'error';
  const totalParts = state.parts.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="capex-export-modal-title"
    >
      <div className="w-full max-w-lg bg-white rounded-2xl border border-[#D5DCD2] shadow-xl overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-5 py-4 border-b border-[#E6EBE4] flex items-center justify-between gap-3 bg-[#FAFBF9]">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                isError
                  ? 'bg-rose-100 text-rose-700'
                  : isCompleted
                  ? 'bg-[#EBF2EE] text-[#315F52]'
                  : 'bg-[#315F52] text-white'
              }`}
            >
              {isError ? (
                <AlertCircle className="w-4 h-4" />
              ) : isCompleted ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Loader2 className="w-4 h-4 animate-spin" />
              )}
            </div>
            <div>
              <h3
                id="capex-export-modal-title"
                className="text-sm font-extrabold text-[#1E3A32]"
              >
                {isCompleted
                  ? 'Download concluído com sucesso'
                  : isError
                  ? 'Falha na exportação CSV'
                  : 'Exportando Relatório CAPEX (CSV)'}
              </h3>
              <p className="text-[11px] text-[#52605A]">
                Formato CSV · Divisão automática em partes acima de 95 MB
              </p>
            </div>
          </div>

          {!isWorking && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#52605A] hover:text-[#1E3A32] hover:bg-[#E6EBE4]/60 cursor-pointer"
              aria-label="Fechar janela"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Corpo */}
        <div className="p-5 space-y-4">
          {/* Barra de Progresso Real */}
          {!isError && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#1E3A32] truncate pr-2">
                  {state.phaseLabel}
                </span>
                <span className="font-extrabold tabular-nums text-[#315F52] shrink-0">
                  {state.percent}%
                </span>
              </div>

              <div className="w-full h-3 bg-[#E6EBE4] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#315F52] transition-[width] duration-300 ease-out rounded-full"
                  style={{ width: `${Math.max(2, Math.min(100, state.percent))}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#52605A] tabular-nums">
                <span>
                  {state.totalRows > 0
                    ? `${formatInt(state.processedRows)} de ${formatInt(state.totalRows)} registros`
                    : 'Calculando volume de registros...'}
                </span>
                <span>
                  {state.stage === 'downloading'
                    ? `${formatBytes(state.downloadedBytes)} de ${formatBytes(state.totalBytes)}`
                    : state.totalBytes > 0
                    ? `${formatBytes(state.totalBytes)} gerados`
                    : ''}
                </span>
              </div>
            </div>
          )}

          {/* Mensagem de Confirmação após Conclusão */}
          {isCompleted && (
            <div className="rounded-xl border border-[#C6D8CE] bg-[#EBF2EE] p-3.5 space-y-2">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#315F52] mt-0.5 shrink-0" />
                <div className="text-xs text-[#1E3A32] space-y-1">
                  <p className="font-bold">
                    {totalParts === 1
                      ? 'Arquivo CSV baixado com sucesso!'
                      : `${totalParts} arquivos CSV baixados com sucesso!`}
                  </p>
                  <p className="text-[11px] text-[#3F4A45]">
                    {totalParts === 1
                      ? `O arquivo ${state.parts[0]?.fileName || 'CAPEX_SAP_Personalizado.csv'} (${formatBytes(state.totalBytes)}) foi salvo no seu computador.`
                      : `Como o volume total (${formatBytes(state.totalBytes)}) ultrapassou o limite de 100 MB, a exportação foi dividida automaticamente em ${totalParts} partes CSV.`}
                  </p>
                </div>
              </div>

              {/* Lista dos arquivos gerados (permite baixar qualquer parte novamente sem reconsultar o banco) */}
              {state.jobId && state.parts.length > 0 && (
                <div className="pt-2 border-t border-[#C6D8CE] space-y-1.5 max-h-[180px] overflow-y-auto">
                  {state.parts.map((part) => (
                    <div
                      key={part.index}
                      className="flex items-center justify-between gap-2 bg-white rounded-lg border border-[#D5DCD2] px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileSpreadsheet className="w-3.5 h-3.5 text-[#315F52] shrink-0" />
                        <span className="font-mono font-semibold text-[#1E3A32] truncate">
                          {part.fileName}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                        <span className="text-[#52605A]">
                          {formatInt(part.rowCount)} lin. · {formatBytes(part.sizeBytes)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDownloadPartAgain(state.jobId!, part)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#F3F6F3] hover:bg-[#E6EBE4] font-bold text-[#315F52] cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>Baixar</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Mensagem de Erro */}
          {isError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 font-semibold">
              {state.errorMessage || 'Ocorreu um erro inesperado ao gerar o arquivo CSV.'}
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-5 py-3.5 border-t border-[#E6EBE4] bg-[#FAFBF9] flex items-center justify-between gap-3">
          {isWorking ? (
            <>
              <span className="text-[11px] text-[#52605A]">
                Aguarde a conclusão para evitar downloads duplicados.
              </span>
              <button
                type="button"
                onClick={onCancel}
                className="px-3.5 py-1.5 rounded-lg border border-[#D5DCD2] bg-white hover:border-rose-400 text-xs font-bold text-rose-700 cursor-pointer whitespace-nowrap"
              >
                Cancelar
              </button>
            </>
          ) : (
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg bg-[#315F52] hover:bg-[#274D42] text-xs font-bold text-white cursor-pointer"
              >
                Fechar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
