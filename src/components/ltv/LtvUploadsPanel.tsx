import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { LtvFileSlot, LtvUploadedFileMeta } from '../../types/ltv';

export interface LtvUploadProgress {
  slot: LtvFileSlot;
  percent: number;
  stage: 'uploading' | 'processing';
}

interface LtvUploadsPanelProps {
  files: Record<LtvFileSlot, LtvUploadedFileMeta | null>;
  uploadingSlot: LtvFileSlot | null;
  uploadProgress?: LtvUploadProgress | null;
  onUploadFile: (slot: LtvFileSlot, file: File) => void;
  onDeleteFile: (slot: LtvFileSlot) => void;
  onInspectSheet: (slot: LtvFileSlot, sheetName: string) => void;
}

const SLOT_CONFIG: Array<{
  slot: LtvFileSlot;
  order: string;
  title: string;
  expectedName: string;
  description: string;
  accept: string;
}> = [
  {
    slot: 'mapa',
    order: '01',
    title: 'Mapa Principal LTV',
    expectedName: '2026_informações_LTV_mapa.xlsx',
    description:
      'Arquivo modelo com as 5 abas de CAC (Comissão, Mídia, Advertising, Field Marketing, Brand Building), notas de origem na célula A1 e Custo de Servir.',
    accept: '.xlsx,.xls,.xlsm',
  },
  {
    slot: 'comissao',
    order: '02',
    title: 'Base de Comissões (Painel)',
    expectedName: 'TB_COMISSAO_PAINEL.csv',
    description:
      'Base operacional recorrente com canal_agrupado, canal_novo, físico (QTD) e financeiro (TOTAL_COMISSAO).',
    accept: '.csv,.xlsx,.xls,.txt',
  },
  {
    slot: 'terceira_base',
    order: '03',
    title: 'Terceira Base Complementar',
    expectedName: 'Arquivo complementar (.csv ou .xlsx)',
    description:
      'Base adicional de apoio (ex.: Custo de Servir ou detalhamento auxiliar) para análise e mapeamento.',
    accept: '.csv,.xlsx,.xls,.xlsm,.txt',
  },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDatePtBr(iso: string): string {
  try {
    const dt = new Date(iso);
    return dt.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

const UploadCard: React.FC<{
  config: (typeof SLOT_CONFIG)[number];
  meta: LtvUploadedFileMeta | null;
  isUploading: boolean;
  progress: LtvUploadProgress | null;
  onUploadFile: (slot: LtvFileSlot, file: File) => void;
  onDeleteFile: (slot: LtvFileSlot) => void;
  onInspectSheet: (slot: LtvFileSlot, sheetName: string) => void;
}> = ({ config, meta, isUploading, progress, onUploadFile, onDeleteFile, onInspectSheet }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFile = (file: File | undefined) => {
    if (!file || isUploading) return;
    onUploadFile(config.slot, file);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const dropped = e.dataTransfer.files?.[0];
        handleFile(dropped);
      }}
      className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
        isDragging
          ? 'border-[#315F52] bg-[#F1F6F3]'
          : meta
            ? 'border-[#B9D1C5]'
            : 'border-[#D5DCD2]'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={config.accept}
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="text-[11px] font-bold text-[#52605A]">
              {config.order}. {config.expectedName}
            </div>
            <h3 className="text-sm font-extrabold text-[#1E3A32] leading-snug">
              {config.title}
            </h3>
          </div>
          {meta && (
            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" aria-label="Arquivo carregado" />
          )}
        </div>

        <p className="text-xs text-[#52605A] leading-relaxed">{config.description}</p>

        {meta ? (
          <div className="pt-3 border-t border-[#E6EBE4] space-y-2.5 text-xs">
            <div className="flex items-start gap-2 min-w-0">
              <FileSpreadsheet className="w-4 h-4 text-[#315F52] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-bold text-[#1E3A32] truncate" title={meta.fileName}>
                  {meta.fileName}
                </div>
                <div className="text-[11px] text-[#52605A] tabular-nums">
                  {formatBytes(meta.fileSizeBytes)} · {meta.rowCount.toLocaleString('pt-BR')} linhas ·{' '}
                  {formatDatePtBr(meta.uploadedAt)}
                  {meta.delimiter ? ` · sep. "${meta.delimiter}"` : ''}
                  {meta.encoding ? ` · ${meta.encoding}` : ''}
                </div>
              </div>
            </div>

            {meta.notes && meta.notes.length > 0 && (
              <div className="text-[11px] text-[#315F52] leading-relaxed">
                {meta.notes.join(' ')}
              </div>
            )}

            {meta.sheets.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-bold text-[#52605A]">
                  {meta.sheets.length === 1 ? 'Prévia disponível:' : `Abas detectadas (${meta.sheets.length}):`}
                </div>
                <div className="flex flex-col divide-y divide-[#EEF2EE]">
                  {meta.sheets.slice(0, 8).map((sh) => (
                    <div
                      key={sh.name}
                      className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-[#1E3A32] truncate block">
                          {sh.name}
                        </span>
                        <span className="text-[#68756E] tabular-nums">
                          {sh.rowCount.toLocaleString('pt-BR')} linhas · {sh.colCount} colunas
                          {sh.cellA1 ? ` · A1: "${sh.cellA1.slice(0, 48)}${sh.cellA1.length > 48 ? '…' : ''}"` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onInspectSheet(config.slot, sh.name)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#315F52] hover:text-[#1E3A32] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Ver</span>
                      </button>
                    </div>
                  ))}
                  {meta.sheets.length > 8 && (
                    <div className="pt-1.5 text-[11px] text-[#68756E]">
                      + {meta.sheets.length - 8} aba(s) adicional(is) no arquivo.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="pt-3 border-t border-dashed border-[#D5DCD2] text-[11px] text-[#68756E]">
            Arraste o arquivo aqui ou clique no botão abaixo para enviar ({config.accept}).
          </div>
        )}
      </div>

      <div className="space-y-2 pt-2">
        {isUploading && progress && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#315F52] tabular-nums">
              <span>{progress.stage === 'uploading' ? 'Enviando partes...' : 'Processando base...'}</span>
              <span>{Math.min(100, Math.max(0, Math.round(progress.percent)))}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#E6EBE4] overflow-hidden">
              <div
                className="h-full bg-[#315F52] transition-all duration-150"
                style={{ width: `${Math.min(100, Math.max(4, progress.percent))}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={isUploading}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
              meta
                ? 'bg-[#F3F6F3] hover:bg-[#E6EBE4] text-[#1E3A32] border border-[#D5DCD2]'
                : 'bg-[#315F52] hover:bg-[#274D42] text-white'
            }`}
          >
            {isUploading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>
                  {progress?.stage === 'uploading'
                    ? `Enviando ${Math.round(progress.percent)}%...`
                    : 'Processando...'}
                </span>
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                <span>{meta ? 'Substituir arquivo' : 'Anexar arquivo'}</span>
              </>
            )}
          </button>

        {meta && (
          <button
            type="button"
            onClick={() => onDeleteFile(config.slot)}
            disabled={isUploading}
            title="Remover arquivo"
            aria-label={`Remover ${config.title}`}
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#D5DCD2] bg-white hover:bg-red-50 hover:border-red-200 text-[#52605A] hover:text-red-700 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
        </div>
      </div>
    </div>
  );
};

export const LtvUploadsPanel: React.FC<LtvUploadsPanelProps> = ({
  files,
  uploadingSlot,
  uploadProgress,
  onUploadFile,
  onDeleteFile,
  onInspectSheet,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
      {SLOT_CONFIG.map((cfg) => (
        <UploadCard
          key={cfg.slot}
          config={cfg}
          meta={files[cfg.slot]}
          isUploading={uploadingSlot === cfg.slot}
          progress={uploadProgress?.slot === cfg.slot ? uploadProgress : null}
          onUploadFile={onUploadFile}
          onDeleteFile={onDeleteFile}
          onInspectSheet={onInspectSheet}
        />
      ))}
    </div>
  );
};
