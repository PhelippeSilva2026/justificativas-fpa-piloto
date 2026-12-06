import React, { useRef, useState } from 'react';
import { AlertTriangle, KeyRound, Loader2, RefreshCw, Upload } from 'lucide-react';
import {
  isCredentialErrorMessage,
  uploadServiceAccountJson,
} from '../utils/gcpCredentialsSync';

interface DatabaseUpdatingNoticeProps {
  onRetry?: () => void;
  retryLabel?: string;
  compact?: boolean;
  secondaryAction?: React.ReactNode;
  errorMessage?: string | null;
}

export const DATABASE_UPDATING_SHORT_MESSAGE =
  'A base de dados está em atualização neste momento. Esse processo é rápido — aguarde alguns minutinhos e atualize a página.';

export const DatabaseUpdatingNotice: React.FC<DatabaseUpdatingNoticeProps> = ({
  onRetry,
  retryLabel = 'Atualizar página',
  compact = false,
  secondaryAction,
  errorMessage,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploadingKey, setIsUploadingKey] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleRetry = () => {
    if (onRetry) {
      onRetry();
    } else {
      window.location.reload();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingKey(true);
    setUploadError(null);
    try {
      const text = await file.text();
      await uploadServiceAccountJson(text);
      handleRetry();
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Erro ao carregar arquivo JSON.');
    } finally {
      setIsUploadingKey(false);
    }
  };

  if (isCredentialErrorMessage(errorMessage)) {
    return (
      <div
        className={`bg-white border border-amber-300 rounded-2xl shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          compact ? 'px-4 py-3.5' : 'p-6'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0 ${
              compact ? 'w-8 h-8' : 'w-10 h-10 mt-0.5'
            }`}
          >
            {compact ? (
              <KeyRound className="w-4 h-4 text-amber-700" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-700" />
            )}
          </div>
          <div className="space-y-1 min-w-0">
            <h3 className={`${compact ? 'text-xs' : 'text-sm'} font-extrabold text-[#1E3A32]`}>
              Conexão com o BigQuery sem credencial de Service Account
            </h3>
            <p className={`${compact ? 'text-[11px]' : 'text-xs'} text-[#52605A] leading-relaxed max-w-2xl`}>
              O banco não está em atualização: este ambiente reiniciou ou foi publicado sem a chave JSON da Service Account (que não é incluída automaticamente no código-fonte por segurança). Carregue o arquivo <code className="font-mono">.json</code> para restaurar os dados imediatamente ou configure a variável <code className="font-mono">GCP_SERVICE_ACCOUNT_KEY</code>.
            </p>
            {uploadError && (
              <p className="text-[11px] font-bold text-rose-700 pt-0.5">{uploadError}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isUploadingKey}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#315F52] hover:bg-[#274D42] text-white text-xs font-bold cursor-pointer transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {isUploadingKey ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>{isUploadingKey ? 'Conectando...' : 'Carregar chave .json'}</span>
          </button>

          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D5DCD2] bg-[#FAFBF9] hover:bg-[#F3F6F3] text-[#1E3A32] text-xs font-bold cursor-pointer transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#315F52]" />
            <span>Tentar novamente</span>
          </button>
          {secondaryAction}
        </div>
      </div>
    );
  }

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
