import React from 'react';
import { RefreshCw } from 'lucide-react';

interface DatabaseUpdatingNoticeProps {
  onRetry?: () => void;
  retryLabel?: string;
  compact?: boolean;
  secondaryAction?: React.ReactNode;
}

export const DATABASE_UPDATING_SHORT_MESSAGE =
  'A base de dados está em atualização neste momento. Esse processo é rápido — aguarde alguns minutinhos e atualize a página.';

export const DatabaseUpdatingNotice: React.FC<DatabaseUpdatingNoticeProps> = ({
  onRetry,
  retryLabel = 'Atualizar página',
  compact = false,
  secondaryAction,
}) => {
  const handleRetry = () => {
    if (onRetry) {
      onRetry();
    } else {
      window.location.reload();
    }
  };

  if (compact) {
    return (
      <div className="bg-white border border-[#D5DCD2] rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#EBF2EE] text-[#315F52] flex items-center justify-center shrink-0">
            <RefreshCw className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[#1E3A32]">
              Base de dados em atualização
            </p>
            <p className="text-[11px] text-[#52605A]">
              Atualização rápida em andamento. Aguarde alguns minutinhos e tente atualizar novamente.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#315F52] hover:bg-[#274D42] text-white text-xs font-bold cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{retryLabel}</span>
          </button>
          {secondaryAction}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#D5DCD2] rounded-2xl p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-[#EBF2EE] text-[#315F52] flex items-center justify-center shrink-0 mt-0.5">
          <RefreshCw className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-extrabold text-[#1E3A32]">
            Base de dados em atualização neste momento
          </h3>
          <p className="text-xs text-[#52605A] leading-relaxed max-w-2xl">
            Os dados mais recentes estão sendo carregados automaticamente agora. Esse processo é rápido — aguarde alguns minutinhos e clique em atualizar para visualizar a base completa.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#315F52] hover:bg-[#274D42] text-white text-xs font-bold cursor-pointer transition-colors whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{retryLabel}</span>
        </button>
        {secondaryAction}
      </div>
    </div>
  );
};
