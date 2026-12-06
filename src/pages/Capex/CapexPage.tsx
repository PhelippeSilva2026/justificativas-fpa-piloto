import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Layers, RefreshCw } from 'lucide-react';
import {
  CapexBuilderOptions,
  CapexBuilderState,
  CapexExecutiveData,
  CapexExportJobStatusResponse,
  CapexExportModalState,
  CapexExportPart,
  CapexPreviewResponse,
} from '../../types/capex';
import { CapexExecutiveSection } from '../../components/capex/CapexExecutiveSection';
import { CapexCustomDownloader } from '../../components/capex/CapexCustomDownloader';
import { CapexExportModal } from '../../components/capex/CapexExportModal';
import { DATABASE_UPDATING_SHORT_MESSAGE, DatabaseUpdatingNotice } from '../../components/DatabaseUpdatingNotice';
import { GCP_CREDENTIALS_UPDATED_EVENT, fetchWithAutoCredSync, isCredentialErrorMessage, syncStoredCredentialsIfNeeded } from '../../utils/gcpCredentialsSync';

interface CapexPageProps {
  onBackToHub: () => void;
}

const INITIAL_BUILDER: CapexBuilderState = {
  reports: [],
  months: [],
  areas: [],
  empresas: [],
  pepTypes: [],
  entryTypes: [],
  docTypes: [],
  projectPrefix: '',
  selectedProjects: [],
  textSearch: '',
  columns: [],
};

const INITIAL_EXPORT_MODAL: CapexExportModalState = {
  open: false,
  stage: 'preparing',
  jobId: null,
  percent: 0,
  phaseLabel: '',
  totalRows: 0,
  processedRows: 0,
  totalBytes: 0,
  downloadedBytes: 0,
  currentPartIndex: 0,
  parts: [],
  errorMessage: null,
};

function triggerBlobSave(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const CapexPage: React.FC<CapexPageProps> = ({ onBackToHub }) => {
  const [executive, setExecutive] = useState<CapexExecutiveData | null>(null);
  const [isExecLoading, setIsExecLoading] = useState(true);
  const [execError, setExecError] = useState<string | null>(null);

  const [options, setOptions] = useState<CapexBuilderOptions | null>(null);
  const [isOptionsLoading, setIsOptionsLoading] = useState(true);

  const [builder, setBuilder] = useState<CapexBuilderState>(INITIAL_BUILDER);
  const [debouncedBuilder, setDebouncedBuilder] = useState<CapexBuilderState>(INITIAL_BUILDER);

  const [preview, setPreview] = useState<CapexPreviewResponse | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [exportError, setExportError] = useState<string | null>(null);
  const [exportModal, setExportModal] = useState<CapexExportModalState>(INITIAL_EXPORT_MODAL);
  const exportAbortRef = useRef<AbortController | null>(null);
  const exportCancelledRef = useRef(false);

  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    void syncStoredCredentialsIfNeeded().then((synced) => {
      if (synced) setReloadNonce((n) => n + 1);
    });
    const onCredsUpdated = () => setReloadNonce((n) => n + 1);
    window.addEventListener(GCP_CREDENTIALS_UPDATED_EVENT, onCredsUpdated);
    return () => {
      window.removeEventListener(GCP_CREDENTIALS_UPDATED_EVENT, onCredsUpdated);
      exportCancelledRef.current = true;
      exportAbortRef.current?.abort();
    };
  }, []);

  // Carrega Visão Executiva e Opções do Construtor SAP em paralelo
  useEffect(() => {
    const controller = new AbortController();
    const refreshSuffix = reloadNonce > 0 ? '?refresh=1' : '';

    setIsExecLoading(true);
    setExecError(null);
    fetchWithAutoCredSync(`/api/capex/executive${refreshSuffix}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.message || 'Erro ao carregar resumo executivo CAPEX.');
        }
        return json.data as CapexExecutiveData;
      })
      .then((data) => {
        setExecutive(data);
        setIsExecLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setExecError(err?.message || 'Falha ao consultar BigQuery CAPEX.');
        setIsExecLoading(false);
      });

    setIsOptionsLoading(true);
    fetchWithAutoCredSync(`/api/capex/builder-options${refreshSuffix}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.message || 'Erro ao carregar filtros CAPEX.');
        }
        return json.data as CapexBuilderOptions;
      })
      .then((opts) => {
        setOptions(opts);
        setBuilder((prev) =>
          prev.columns.length === 0
            ? {
                ...prev,
                columns: opts.availableColumns
                  .filter((c) => c.defaultSelected)
                  .map((c) => c.key),
              }
            : prev
        );
        setIsOptionsLoading(false);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.warn('[CAPEX Options] Falha:', err);
          setIsOptionsLoading(false);
        }
      });

    return () => controller.abort();
  }, [reloadNonce]);

  // Debounce curto ao digitar iniciais de projeto / texto livre
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedBuilder(builder);
    }, 280);
    return () => clearTimeout(timer);
  }, [builder]);

  // Atualiza totais do relatório personalizado sem carregar tabela de pré-visualização
  useEffect(() => {
    if (debouncedBuilder.columns.length === 0 && !options) return;
    const controller = new AbortController();
    setIsPreviewLoading(true);
    setPreviewError(null);

    fetchWithAutoCredSync('/api/capex/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        reports: debouncedBuilder.reports,
        months: debouncedBuilder.months,
        areas: debouncedBuilder.areas,
        empresas: debouncedBuilder.empresas,
        pepTypes: debouncedBuilder.pepTypes,
        entryTypes: debouncedBuilder.entryTypes,
        docTypes: debouncedBuilder.docTypes,
        projectPrefix: debouncedBuilder.projectPrefix,
        selectedProjects: debouncedBuilder.selectedProjects,
        textSearch: debouncedBuilder.textSearch,
        columns: debouncedBuilder.columns,
        limit: 0,
      }),
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.message || 'Erro ao gerar prévia CAPEX.');
        }
        return json.data as CapexPreviewResponse;
      })
      .then((data) => {
        setPreview(data);
        setIsPreviewLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setPreviewError(err?.message || 'Falha ao consultar prévia CAPEX.');
        setIsPreviewLoading(false);
      });

    return () => controller.abort();
  }, [debouncedBuilder, options, reloadNonce]);

  const handleChangeBuilder = useCallback((patch: Partial<CapexBuilderState>) => {
    setBuilder((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetBuilder = useCallback(() => {
    setBuilder({
      ...INITIAL_BUILDER,
      columns: options
        ? options.availableColumns.filter((c) => c.defaultSelected).map((c) => c.key)
        : [],
    });
  }, [options]);

  const handleSelectAreaFromExec = useCallback((area: string) => {
    setBuilder((prev) => {
      const same = prev.areas.length === 1 && prev.areas[0] === area;
      return { ...prev, areas: same ? [] : [area] };
    });
  }, []);

  const downloadPartWithProgress = useCallback(
    async (
      jobId: string,
      part: CapexExportPart,
      signal: AbortSignal,
      onChunkBytes: (deltaBytes: number) => void
    ) => {
      const res = await fetch(`/api/capex/export/download/${jobId}/${part.index}`, {
        signal,
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.message || `Erro ao baixar ${part.fileName}.`);
      }

      if (!res.body) {
        const blob = await res.blob();
        onChunkBytes(blob.size);
        triggerBlobSave(blob, part.fileName);
        return;
      }

      const reader = res.body.getReader();
      const chunks: BlobPart[] = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          onChunkBytes(value.byteLength);
        }
      }

      const blob = new Blob(chunks, { type: 'text/csv;charset=utf-8' });
      triggerBlobSave(blob, part.fileName);
    },
    []
  );

  const handleExportCsv = useCallback(async () => {
    if (exportModal.open && (exportModal.stage === 'preparing' || exportModal.stage === 'downloading')) {
      return;
    }

    exportCancelledRef.current = false;
    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;

    setExportError(null);
    setExportModal({
      ...INITIAL_EXPORT_MODAL,
      open: true,
      stage: 'preparing',
      percent: 2,
      phaseLabel: 'Iniciando preparação do arquivo CSV...',
    });

    try {
      const startRes = await fetch('/api/capex/export/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          reports: builder.reports,
          months: builder.months,
          areas: builder.areas,
          empresas: builder.empresas,
          pepTypes: builder.pepTypes,
          entryTypes: builder.entryTypes,
          docTypes: builder.docTypes,
          projectPrefix: builder.projectPrefix,
          selectedProjects: builder.selectedProjects,
          textSearch: builder.textSearch,
          columns: builder.columns,
        }),
      });

      const startJson = await startRes.json().catch(() => ({}));
      if (!startRes.ok || !startJson?.success || !startJson?.jobId) {
        throw new Error(startJson?.message || 'Não foi possível iniciar a exportação CSV.');
      }

      const jobId = String(startJson.jobId);
      setExportModal((prev) => ({ ...prev, jobId }));

      // 1. Acompanha progresso real de geração no servidor (0% -> 75%)
      let readyJob: CapexExportJobStatusResponse | null = null;
      while (!exportCancelledRef.current) {
        await new Promise((r) => setTimeout(r, 400));
        if (exportCancelledRef.current) return;

        const statusRes = await fetch(`/api/capex/export/status/${jobId}`, {
          signal: controller.signal,
        });
        const statusJson = await statusRes.json().catch(() => ({}));
        if (!statusRes.ok || !statusJson?.success || !statusJson?.job) {
          throw new Error(statusJson?.message || 'Falha ao consultar progresso da exportação.');
        }

        const job = statusJson.job as CapexExportJobStatusResponse;
        if (job.status === 'error') {
          throw new Error(job.errorMessage || 'Erro ao gerar arquivo CSV.');
        }
        if (job.status === 'cancelled') {
          return;
        }

        const prepPercent =
          job.status === 'counting'
            ? 3
            : job.status === 'ready'
            ? 75
            : 5 + Math.round((job.percent / 100) * 70);

        setExportModal((prev) => ({
          ...prev,
          stage: 'preparing',
          jobId,
          percent: prepPercent,
          phaseLabel: job.phaseLabel,
          totalRows: job.totalRows,
          processedRows: job.processedRows,
          totalBytes: job.totalBytesWritten,
          parts: job.parts,
        }));

        if (job.status === 'ready') {
          readyJob = job;
          break;
        }
      }

      if (!readyJob || exportCancelledRef.current) return;

      // 2. Baixa todas as partes com progresso real de transferência (75% -> 100%)
      const totalBytes = readyJob.parts.reduce((acc, p) => acc + p.sizeBytes, 0);
      let downloadedBytes = 0;

      for (let i = 0; i < readyJob.parts.length; i += 1) {
        if (exportCancelledRef.current) return;
        const part = readyJob.parts[i];
        const partLabel =
          readyJob.parts.length > 1
            ? `Baixando parte ${i + 1} de ${readyJob.parts.length} (${part.fileName})...`
            : `Baixando ${part.fileName}...`;

        setExportModal((prev) => ({
          ...prev,
          stage: 'downloading',
          currentPartIndex: i,
          totalBytes,
          downloadedBytes,
          phaseLabel: partLabel,
        }));

        await downloadPartWithProgress(jobId, part, controller.signal, (deltaBytes) => {
          downloadedBytes += deltaBytes;
          const dlPct =
            totalBytes > 0
              ? 75 + Math.min(25, Math.round((downloadedBytes / totalBytes) * 25))
              : 95;
          setExportModal((prev) => ({
            ...prev,
            downloadedBytes,
            percent: dlPct,
          }));
        });

        if (readyJob.parts.length > 1 && i < readyJob.parts.length - 1) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }

      if (exportCancelledRef.current) return;

      setExportModal((prev) => ({
        ...prev,
        stage: 'completed',
        percent: 100,
        downloadedBytes: totalBytes,
        totalBytes,
        phaseLabel:
          readyJob!.parts.length > 1
            ? `${readyJob!.parts.length} partes CSV baixadas com sucesso.`
            : 'Download concluído com sucesso.',
      }));
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError' || exportCancelledRef.current) {
        return;
      }
      const rawMsg = err instanceof Error ? err.message : '';
      const isCredErr = isCredentialErrorMessage(rawMsg);
      const displayMsg = isCredErr ? rawMsg : DATABASE_UPDATING_SHORT_MESSAGE;
      setExportError(displayMsg);
      setExportModal((prev) => ({
        ...prev,
        stage: 'error',
        errorMessage: displayMsg,
        phaseLabel: isCredErr
          ? 'Conexão sem credencial de Service Account.'
          : 'Base em atualização no momento.',
      }));
    }
  }, [builder, downloadPartWithProgress, exportModal.open, exportModal.stage]);

  const handleCancelExport = useCallback(() => {
    exportCancelledRef.current = true;
    exportAbortRef.current?.abort();
    const jobId = exportModal.jobId;
    if (jobId) {
      fetch(`/api/capex/export/cancel/${jobId}`, { method: 'POST' }).catch(() => {});
    }
    setExportModal(INITIAL_EXPORT_MODAL);
  }, [exportModal.jobId]);

  const handleCloseExportModal = useCallback(() => {
    setExportModal(INITIAL_EXPORT_MODAL);
  }, []);

  const handleDownloadPartAgain = useCallback(
    (jobId: string, part: CapexExportPart) => {
      const controller = new AbortController();
      downloadPartWithProgress(jobId, part, controller.signal, () => {}).catch((err) => {
        setExportError(err instanceof Error ? err.message : 'Erro ao baixar parte.');
      });
    },
    [downloadPartWithProgress]
  );

  const isExporting =
    exportModal.open &&
    (exportModal.stage === 'preparing' || exportModal.stage === 'downloading');

  return (
    <div className="w-full min-h-full bg-[#F4F6F4] px-5 sm:px-7 lg:px-8 py-6 flex flex-col space-y-6 pb-12">
      {/* Cabeçalho da página */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#52605A] hover:text-[#1E3A32] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar à Plataforma Financeira</span>
          </button>

          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#315F52] text-white flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#1E3A32] tracking-tight">
              CAPEX
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setReloadNonce((n) => n + 1)}
          disabled={isExecLoading || isOptionsLoading}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#D5DCD2] bg-white hover:bg-[#FAFBF9] text-xs font-bold text-[#1E3A32] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-[#315F52] ${
              isExecLoading || isOptionsLoading ? 'animate-spin' : ''
            }`}
          />
          <span>Atualizar</span>
        </button>
      </header>

      {execError && (
        <DatabaseUpdatingNotice
          errorMessage={execError}
          onRetry={() => setReloadNonce((n) => n + 1)}
        />
      )}

      {/* Bloco 1: Visão Executiva */}
      <CapexExecutiveSection
        data={executive}
        isLoading={isExecLoading}
        activeAreaFilter={builder.areas.length === 1 ? builder.areas[0] : undefined}
        onSelectAreaForDownload={handleSelectAreaFromExec}
      />

      {/* Bloco 2: Download Personalizado SAP (Sempre CSV com divisão automática <= 95 MB) */}
      <CapexCustomDownloader
        options={options}
        isOptionsLoading={isOptionsLoading}
        builder={builder}
        onChangeBuilder={handleChangeBuilder}
        onResetBuilder={handleResetBuilder}
        preview={preview}
        isPreviewLoading={isPreviewLoading}
        previewError={previewError}
        onExportCsv={handleExportCsv}
        isExporting={isExporting}
        exportError={exportError}
      />

      {/* Janela Modal de Progresso Real & Confirmação de Download */}
      <CapexExportModal
        state={exportModal}
        onCancel={handleCancelExport}
        onClose={handleCloseExportModal}
        onDownloadPartAgain={handleDownloadPartAgain}
      />
    </div>
  );
};

export default CapexPage;
