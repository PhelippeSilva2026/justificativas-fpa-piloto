import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
import { buildFastXlsxBuffer } from './excelExport';
import type {
  LtvCommissionGroupRow,
  LtvCommissionSummary,
  LtvFileSlot,
  LtvSheetPreviewData,
  LtvSheetSummary,
  LtvStateResponse,
  LtvUploadedFileMeta,
} from '../src/types/ltv';

const LTV_DATA_DIR = path.resolve(process.cwd(), 'server', 'data', 'ltv');
const LTV_UPLOADS_DIR = path.resolve(LTV_DATA_DIR, 'uploads');
const LTV_STATE_FILE = path.resolve(LTV_DATA_DIR, 'state.json');

const ALLOWED_SLOTS: readonly LtvFileSlot[] = ['mapa', 'comissao', 'terceira_base'];
const ALLOWED_EXTENSIONS = new Set(['.csv', '.xlsx', '.xls', '.xlsm', '.txt']);
const UPLOAD_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const MAX_CHUNK_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_BYTES = 250 * 1024 * 1024;
const MAX_CHUNKS = 500;
const STALE_UPLOAD_MS = 2 * 60 * 60 * 1000;

interface PersistedLtvState {
  files: Record<LtvFileSlot, LtvUploadedFileMeta | null>;
  commission: LtvCommissionSummary | null;
}

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function ensureLtvDir() {
  ensureDir(LTV_DATA_DIR);
}

function resolveConfinedPath(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Caminho de arquivo inválido.');
  }
  return resolvedTarget;
}

export function isValidLtvSlot(value: string): value is LtvFileSlot {
  return (ALLOWED_SLOTS as readonly string[]).includes(value);
}

export function isValidUploadId(value: string): boolean {
  return UPLOAD_ID_REGEX.test(value);
}

function cleanupStaleUploads() {
  try {
    if (!fs.existsSync(LTV_UPLOADS_DIR)) return;
    const now = Date.now();
    for (const entry of fs.readdirSync(LTV_UPLOADS_DIR)) {
      if (!UPLOAD_ID_REGEX.test(entry)) continue;
      const entryPath = resolveConfinedPath(LTV_UPLOADS_DIR, entry);
      try {
        const stat = fs.statSync(entryPath);
        if (stat.isDirectory() && now - stat.mtimeMs > STALE_UPLOAD_MS) {
          fs.rmSync(entryPath, { recursive: true, force: true });
        }
      } catch {
        // ignore race conditions on cleanup
      }
    }
  } catch {
    // non-fatal
  }
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeFileName(raw: string, fallback: string): string {
  const base = path
    .basename(String(raw || fallback))
    .replace(/[^\w.\-() \u00C0-\u017F]/g, '_')
    .trim();
  return base || fallback;
}

function detectSheetCategory(sheetName: string): LtvSheetSummary['matchedCategory'] {
  const n = normalizeText(sheetName);
  if (n.includes('comiss')) return 'comissao';
  if (n.includes('midia') || n.includes('media')) return 'midia';
  if (n.includes('advert') || (n.includes('marketing') && !n.includes('field'))) return 'advertising';
  if (n.includes('field')) return 'field_marketing';
  if (n.includes('brand') || n.includes('building')) return 'brand_building';
  if (n.includes('servir') || n.includes('cost to serve') || n.includes('cts')) return 'custo_servir';
  return 'outro';
}

function detectDelimiter(sampleLine: string): string {
  const candidates = [';', ',', '\t', '|'];
  let best = ';';
  let bestCount = -1;
  for (const delim of candidates) {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < sampleLine.length; i += 1) {
      const ch = sampleLine[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === delim && !inQuotes) count += 1;
    }
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return best;
}

interface CsvFormatInfo {
  nodeEncoding: BufferEncoding;
  encodingLabel: string;
  bomBytes: number;
  delimiter: string;
  delimiterLabel: string;
}

function detectCsvFormat(filePath: string): CsvFormatInfo {
  const sampleSize = 64 * 1024;
  const buf = Buffer.alloc(sampleSize);
  const fd = fs.openSync(filePath, 'r');
  let bytesRead = 0;
  try {
    bytesRead = fs.readSync(fd, buf, 0, sampleSize, 0);
  } finally {
    fs.closeSync(fd);
  }
  const sample = buf.subarray(0, bytesRead);

  let nodeEncoding: BufferEncoding = 'utf8';
  let encodingLabel = 'UTF-8';
  let bomBytes = 0;

  if (sample.length >= 3 && sample[0] === 0xef && sample[1] === 0xbb && sample[2] === 0xbf) {
    nodeEncoding = 'utf8';
    encodingLabel = 'UTF-8 (BOM)';
    bomBytes = 3;
  } else {
    const utf8Text = sample.toString('utf8');
    // Ignore trailing partial multibyte char if truncated at sampleSize boundary
    const trimmed = bytesRead === sampleSize ? utf8Text.slice(0, -4) : utf8Text;
    const replacementCount = (trimmed.match(/\uFFFD/g) || []).length;
    if (replacementCount > 0) {
      nodeEncoding = 'latin1';
      encodingLabel = 'ISO-8859-1 (Latin-1)';
    }
  }

  const text = sample.subarray(bomBytes).toString(nodeEncoding);
  const firstNonEmpty = text.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
  const delimiter = detectDelimiter(firstNonEmpty);
  return {
    nodeEncoding,
    encodingLabel,
    bomBytes,
    delimiter,
    delimiterLabel: delimiter === '\t' ? 'TAB' : delimiter,
  };
}

/**
 * Streaming RFC-4180 CSV parser that runs in O(1) memory even for 200MB+ files.
 * Handles quoted fields, escaped double-quotes (""), CRLF/LF, and quoted newlines.
 */
async function streamCsvRows(
  filePath: string,
  format: CsvFormatInfo,
  onRow: (row: string[], rowIndex: number) => void | boolean
): Promise<number> {
  const { nodeEncoding, bomBytes, delimiter } = format;
  return new Promise<number>((resolve, reject) => {
    const stream = fs.createReadStream(filePath, {
      start: bomBytes,
      highWaterMark: 64 * 1024,
    });
    stream.setEncoding(nodeEncoding);

    let currentRow: string[] = [];
    let currentField = '';
    let inQuotes = false;
    let pendingQuote = false;
    let pendingCR = false;
    let rowIndex = 0;
    let stopped = false;

    const emitRow = () => {
      currentRow.push(currentField.trim());
      currentField = '';
      if (currentRow.some((cell) => cell !== '')) {
        const res = onRow(currentRow, rowIndex);
        rowIndex += 1;
        if (res === false) {
          stopped = true;
          stream.destroy();
        }
      }
      currentRow = [];
    };

    stream.on('data', (chunk: string | Buffer) => {
      if (stopped) return;
      const text = typeof chunk === 'string' ? chunk : chunk.toString(nodeEncoding);
      for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];

        if (pendingCR) {
          pendingCR = false;
          if (ch === '\n') continue;
        }

        if (pendingQuote) {
          pendingQuote = false;
          if (ch === '"') {
            currentField += '"';
            continue;
          }
          inQuotes = false;
          // fall through to process `ch` outside quotes
        }

        if (inQuotes) {
          if (ch === '"') {
            pendingQuote = true;
          } else {
            currentField += ch;
          }
        } else if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          currentRow.push(currentField.trim());
          currentField = '';
        } else if (ch === '\r') {
          pendingCR = true;
          emitRow();
          if (stopped) return;
        } else if (ch === '\n') {
          emitRow();
          if (stopped) return;
        } else {
          currentField += ch;
        }
      }
    });

    stream.on('end', () => {
      if (!stopped && (currentField !== '' || currentRow.length > 0)) {
        emitRow();
      }
      resolve(rowIndex);
    });

    stream.on('close', () => {
      if (stopped) resolve(rowIndex);
    });

    stream.on('error', (err) => {
      if (stopped) resolve(rowIndex);
      else reject(err);
    });
  });
}

function parseLocalizedNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  let str = String(raw ?? '').trim();
  if (!str || str === '-' || str === '—') return 0;

  let negative = false;
  if (str.startsWith('(') && str.endsWith(')')) {
    negative = true;
    str = str.slice(1, -1).trim();
  }
  str = str.replace(/R\$/gi, '').replace(/\s+/g, '');
  if (str.startsWith('-')) {
    negative = true;
    str = str.slice(1);
  } else if (str.startsWith('+')) {
    str = str.slice(1);
  }

  const lastComma = str.lastIndexOf(',');
  const lastDot = str.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const parts = str.split(',');
    if (parts.length === 2 && parts[1].length <= 4) {
      str = str.replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  }

  str = str.replace(/[^0-9.]/g, '');
  const num = Number(str);
  if (!Number.isFinite(num)) return 0;
  return negative ? -num : num;
}

function formatCellValue(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    return cell.toISOString().slice(0, 10);
  }
  return String(cell).trim();
}

function pickHeaderRowIndex(rows: string[][], maxScan = 15): number {
  let bestIdx = 0;
  let bestScore = -1;
  const limit = Math.min(rows.length, maxScan);
  for (let i = 0; i < limit; i += 1) {
    const row = rows[i] || [];
    const nonEmpty = row.filter((c) => c.trim() !== '').length;
    if (nonEmpty < 2) continue;
    const textCells = row.filter(
      (c) => c.trim() !== '' && Number.isNaN(Number(c.replace(/[.,R$\s-]/g, '')))
    ).length;
    const score = nonEmpty + textCells * 0.5;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function findColumn(
  headers: string[],
  predicates: Array<(norm: string) => boolean>
): { index: number; name: string } | null {
  for (const pred of predicates) {
    for (let i = 0; i < headers.length; i += 1) {
      const norm = normalizeText(headers[i]);
      if (norm && pred(norm)) {
        return { index: i, name: headers[i] };
      }
    }
  }
  return null;
}

function normalizePeriodo(raw: string): string {
  const clean = raw.trim();
  if (!clean) return 'Sem período';
  const iso = clean.match(/^(\d{4})[-/](\d{1,2})/);
  if (iso) {
    return `${iso[1]}/${iso[2].padStart(2, '0')}`;
  }
  const br = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (br) {
    return `${br[3]}/${br[2].padStart(2, '0')}`;
  }
  const compact = clean.match(/^(20\d{2})(\d{2})$/);
  if (compact) {
    return `${compact[1]}/${compact[2]}`;
  }
  return clean;
}

interface CommissionColumnMap {
  canalAgrupado: { index: number; name: string } | null;
  canalNovo: { index: number; name: string } | null;
  qtd: { index: number; name: string } | null;
  totalComissao: { index: number; name: string } | null;
  periodo: { index: number; name: string } | null;
  investimentoMidia: { index: number; name: string } | null;
}

class CommissionAccumulator {
  private readonly cols: CommissionColumnMap;
  private readonly groupsMap = new Map<
    string,
    {
      qtd: number;
      totalComissao: number;
      rows: number;
      byMonth: Record<string, { qtd: number; totalComissao: number }>;
      children: Map<
        string,
        {
          qtd: number;
          totalComissao: number;
          rows: number;
          byMonth: Record<string, { qtd: number; totalComissao: number }>;
        }
      >;
    }
  >();
  private readonly monthsMap = new Map<string, { qtd: number; totalComissao: number }>();
  private totalQtd = 0;
  private totalComissao = 0;
  private totalMidia = 0;
  private totalRows = 0;

  constructor(headers: string[]) {
    this.cols = {
      canalAgrupado: findColumn(headers, [
        (n) => n === 'canal agrupado',
        (n) => n.includes('canal') && n.includes('agrup'),
      ]),
      canalNovo: findColumn(headers, [
        (n) => n === 'canal novo',
        (n) => n.includes('canal') && n.includes('novo'),
        (n) => n === 'canal',
      ]),
      qtd: findColumn(headers, [
        (n) => n === 'qtd',
        (n) => n === 'quantidade',
        (n) => n.includes('qtd') || n.includes('quantid') || n.includes('gross'),
      ]),
      totalComissao: findColumn(headers, [
        (n) => n === 'total comissao',
        (n) => n.includes('total') && n.includes('comiss'),
        (n) => n.includes('comissao') && !n.includes('unit'),
        (n) => n.includes('valor') && n.includes('comiss'),
      ]),
      periodo: findColumn(headers, [
        (n) => n === 'anomes' || n === 'ano mes' || n === 'competencia' || n === 'periodo',
        (n) => n.includes('mes') && !n.includes('mesmo'),
        (n) =>
          n.includes('data') &&
          (n.includes('ativ') || n.includes('venda') || n.includes('instal') || n.includes('ref')),
        (n) => n.includes('data'),
      ]),
      investimentoMidia: findColumn(headers, [
        (n) => n === 'investimento midia',
        (n) => n.includes('invest') && n.includes('midia'),
      ]),
    };
  }

  addRow(row: string[]) {
    if (!row || row.every((c) => c.trim() === '')) return;
    const grupo =
      (this.cols.canalAgrupado ? row[this.cols.canalAgrupado.index] : '')?.trim() ||
      'Sem canal_agrupado';
    const child =
      (this.cols.canalNovo ? row[this.cols.canalNovo.index] : '')?.trim() || 'Sem canal_novo';
    const qtd = this.cols.qtd ? parseLocalizedNumber(row[this.cols.qtd.index]) : 0;
    const comissao = this.cols.totalComissao
      ? parseLocalizedNumber(row[this.cols.totalComissao.index])
      : 0;
    const midia = this.cols.investimentoMidia
      ? parseLocalizedNumber(row[this.cols.investimentoMidia.index])
      : 0;
    const periodo = this.cols.periodo
      ? normalizePeriodo(row[this.cols.periodo.index] || '')
      : 'Consolidado';

    this.totalQtd += qtd;
    this.totalComissao += comissao;
    this.totalMidia += midia;
    this.totalRows += 1;

    const mAcc = this.monthsMap.get(periodo) || { qtd: 0, totalComissao: 0 };
    mAcc.qtd += qtd;
    mAcc.totalComissao += comissao;
    this.monthsMap.set(periodo, mAcc);

    let gAcc = this.groupsMap.get(grupo);
    if (!gAcc) {
      gAcc = { qtd: 0, totalComissao: 0, rows: 0, byMonth: {}, children: new Map() };
      this.groupsMap.set(grupo, gAcc);
    }
    gAcc.qtd += qtd;
    gAcc.totalComissao += comissao;
    gAcc.rows += 1;
    if (!gAcc.byMonth[periodo]) gAcc.byMonth[periodo] = { qtd: 0, totalComissao: 0 };
    gAcc.byMonth[periodo].qtd += qtd;
    gAcc.byMonth[periodo].totalComissao += comissao;

    let cAcc = gAcc.children.get(child);
    if (!cAcc) {
      cAcc = { qtd: 0, totalComissao: 0, rows: 0, byMonth: {} };
      gAcc.children.set(child, cAcc);
    }
    cAcc.qtd += qtd;
    cAcc.totalComissao += comissao;
    cAcc.rows += 1;
    if (!cAcc.byMonth[periodo]) cAcc.byMonth[periodo] = { qtd: 0, totalComissao: 0 };
    cAcc.byMonth[periodo].qtd += qtd;
    cAcc.byMonth[periodo].totalComissao += comissao;
  }

  build(): {
    summary: LtvCommissionSummary;
    midiaDetected: { columnName: string; total: number } | null;
  } {
    const missingColumns: string[] = [];
    if (!this.cols.canalAgrupado) missingColumns.push('canal_agrupado');
    if (!this.cols.canalNovo) missingColumns.push('canal_novo');
    if (!this.cols.qtd) missingColumns.push('QTD');
    if (!this.cols.totalComissao) missingColumns.push('TOTAL_COMISSAO');

    const months = Array.from(this.monthsMap.keys()).sort((a, b) => a.localeCompare(b));
    const monthTotals = months.map((periodo) => {
      const m = this.monthsMap.get(periodo)!;
      return {
        periodo,
        qtd: m.qtd,
        totalComissao: m.totalComissao,
        custoUnitario: m.qtd > 0 ? m.totalComissao / m.qtd : 0,
      };
    });

    let distinctCanalNovo = 0;
    const groups: LtvCommissionGroupRow[] = Array.from(this.groupsMap.entries())
      .map(([canalAgrupado, g]) => {
        const children = Array.from(g.children.entries())
          .map(([canalNovo, c]) => {
            distinctCanalNovo += 1;
            return {
              canalNovo,
              qtd: c.qtd,
              totalComissao: c.totalComissao,
              custoUnitario: c.qtd > 0 ? c.totalComissao / c.qtd : 0,
              shareFinanceiro:
                this.totalComissao !== 0 ? (c.totalComissao / this.totalComissao) * 100 : 0,
              shareFisico: this.totalQtd !== 0 ? (c.qtd / this.totalQtd) * 100 : 0,
              rows: c.rows,
              byMonth: c.byMonth,
            };
          })
          .sort((a, b) => Math.abs(b.totalComissao) - Math.abs(a.totalComissao));

        return {
          canalAgrupado,
          qtd: g.qtd,
          totalComissao: g.totalComissao,
          custoUnitario: g.qtd > 0 ? g.totalComissao / g.qtd : 0,
          shareFinanceiro:
            this.totalComissao !== 0 ? (g.totalComissao / this.totalComissao) * 100 : 0,
          shareFisico: this.totalQtd !== 0 ? (g.qtd / this.totalQtd) * 100 : 0,
          rows: g.rows,
          byMonth: g.byMonth,
          children,
        };
      })
      .sort((a, b) => Math.abs(b.totalComissao) - Math.abs(a.totalComissao));

    const summary: LtvCommissionSummary = {
      totalQtd: this.totalQtd,
      totalComissao: this.totalComissao,
      custoMedioUnitario: this.totalQtd > 0 ? this.totalComissao / this.totalQtd : 0,
      totalRows: this.totalRows,
      distinctCanalAgrupado: groups.length,
      distinctCanalNovo,
      months,
      monthTotals,
      groups,
      detectedColumns: {
        canalAgrupado: this.cols.canalAgrupado?.name ?? null,
        canalNovo: this.cols.canalNovo?.name ?? null,
        qtd: this.cols.qtd?.name ?? null,
        totalComissao: this.cols.totalComissao?.name ?? null,
        periodo: this.cols.periodo?.name ?? null,
      },
      missingColumns,
    };

    const midiaDetected = this.cols.investimentoMidia
      ? { columnName: this.cols.investimentoMidia.name, total: this.totalMidia }
      : null;

    return { summary, midiaDetected };
  }
}

function readPersistedState(): PersistedLtvState {
  ensureLtvDir();
  if (!fs.existsSync(LTV_STATE_FILE)) {
    return {
      files: { mapa: null, comissao: null, terceira_base: null },
      commission: null,
    };
  }
  try {
    const raw = fs.readFileSync(LTV_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedLtvState>;
    return {
      files: {
        mapa: parsed.files?.mapa ?? null,
        comissao: parsed.files?.comissao ?? null,
        terceira_base: parsed.files?.terceira_base ?? null,
      },
      commission: parsed.commission ?? null,
    };
  } catch {
    return {
      files: { mapa: null, comissao: null, terceira_base: null },
      commission: null,
    };
  }
}

function writePersistedState(state: PersistedLtvState) {
  ensureLtvDir();
  fs.writeFileSync(LTV_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

function getSlotFilePath(savedPathName: string): string {
  const safeBase = path.basename(savedPathName);
  return resolveConfinedPath(LTV_DATA_DIR, safeBase);
}

export function getLtvState(): LtvStateResponse {
  return readPersistedState();
}

function validateFileNameAndExt(slot: LtvFileSlot, rawFileName: string) {
  const safeName = sanitizeFileName(rawFileName, `${slot}.xlsx`);
  const ext = path.extname(safeName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Formato "${ext || 'desconhecido'}" não suportado. Envie arquivos .csv, .xlsx, .xls ou .xlsm.`
    );
  }
  return { safeName, ext };
}

function formatCommissionNotes(
  commission: LtvCommissionSummary,
  midiaDetected: { columnName: string; total: number } | null
): string[] {
  const notes: string[] = [];
  if (commission.missingColumns.length > 0) {
    notes.push(`Colunas não detectadas automaticamente: ${commission.missingColumns.join(', ')}.`);
  } else {
    notes.push(
      `Colunas mapeadas: ${commission.detectedColumns.canalAgrupado} → ${commission.detectedColumns.canalNovo} | Físico: ${commission.detectedColumns.qtd} | Financeiro: ${commission.detectedColumns.totalComissao}.`
    );
  }
  if (midiaDetected) {
    const formatted = new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      maximumFractionDigits: 0,
    }).format(midiaDetected.total);
    notes.push(`Coluna ${midiaDetected.columnName} detectada (soma: ${formatted}).`);
  }
  return notes;
}

async function processSavedLtvFile(
  slot: LtvFileSlot,
  fullPath: string,
  safeName: string,
  savedPathName: string,
  fileSizeBytes: number
): Promise<LtvStateResponse> {
  const state = readPersistedState();
  const prevMeta = state.files[slot];
  if (prevMeta?.savedPathName && prevMeta.savedPathName !== savedPathName) {
    const prevPath = getSlotFilePath(prevMeta.savedPathName);
    if (fs.existsSync(prevPath)) {
      fs.unlinkSync(prevPath);
    }
  }

  const ext = path.extname(safeName).toLowerCase();
  const isCsv = ext === '.csv' || ext === '.txt';

  let sheets: LtvSheetSummary[] = [];
  let encodingLabel: string | undefined;
  let delimiterLabel: string | undefined;
  let commission = state.commission;
  let detectedColumns: LtvUploadedFileMeta['detectedColumns'];
  const notes: string[] = [];

  if (isCsv) {
    const format = detectCsvFormat(fullPath);
    encodingLabel = format.encodingLabel;
    delimiterLabel = format.delimiterLabel;

    // Pass 1: peek top 12 rows to detect header row and cell A1
    const sampleRows: string[][] = [];
    await streamCsvRows(fullPath, format, (row) => {
      sampleRows.push(row);
      if (sampleRows.length >= 12) return false;
      return true;
    });

    const headerIdx = pickHeaderRowIndex(sampleRows, 10);
    const headersRaw = (sampleRows[headerIdx] || []).map((h, i) => h.trim() || `Coluna_${i + 1}`);
    const cellA1 = String(sampleRows[0]?.[0] ?? '').trim();
    const maxSampleCols = sampleRows.reduce((max, r) => Math.max(max, r.length), headersRaw.length);

    let accumulator: CommissionAccumulator | null =
      slot === 'comissao' ? new CommissionAccumulator(headersRaw) : null;
    let totalPhysicalRows = 0;

    // Pass 2: stream full file with constant memory
    await streamCsvRows(fullPath, format, (row, idx) => {
      totalPhysicalRows = idx + 1;
      if (accumulator && idx > headerIdx) {
        accumulator.addRow(row);
      }
    });

    const dataRowCount = Math.max(0, totalPhysicalRows - (headerIdx + 1));
    sheets = [
      {
        name: path.basename(safeName, ext) || 'CSV',
        rowCount: dataRowCount,
        colCount: maxSampleCols,
        cellA1,
        headers: headersRaw.filter((h) => h.trim() !== '').slice(0, 60),
        matchedCategory: detectSheetCategory(safeName),
      },
    ];

    if (accumulator) {
      const built = accumulator.build();
      commission = built.summary;
      detectedColumns = commission.detectedColumns;
      notes.push(...formatCommissionNotes(commission, built.midiaDetected));
    }
  } else {
    const workbook = XLSX.readFile(fullPath, { cellDates: true });
    let primaryHeaders: string[] = [];
    let primaryHeaderIdx = 0;
    let primaryMatrix: string[][] | null = null;

    sheets = workbook.SheetNames.map((name, sheetPos) => {
      const ws = workbook.Sheets[name];
      const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        defval: '',
        blankrows: false,
      });
      const matrix = rawMatrix.map((row) =>
        Array.isArray(row) ? row.map((cell) => formatCellValue(cell)) : []
      );
      const cellA1 = String(matrix[0]?.[0] ?? '').trim();
      const headerIdx = pickHeaderRowIndex(matrix, 10);
      const headers = (matrix[headerIdx] || []).filter((h) => h.trim() !== '').slice(0, 60);
      const rowCount = Math.max(0, matrix.length - 1);
      const colCount = matrix.reduce((max, r) => Math.max(max, r.length), 0);

      if (sheetPos === 0 && slot === 'comissao') {
        primaryMatrix = matrix;
        primaryHeaderIdx = headerIdx;
        primaryHeaders = (matrix[headerIdx] || []).map((h, i) => h.trim() || `Coluna_${i + 1}`);
      }

      return {
        name,
        rowCount,
        colCount,
        cellA1,
        headers,
        matchedCategory: detectSheetCategory(name),
      };
    });

    if (slot === 'mapa') {
      notes.push(`${sheets.length} aba(s) detectada(s) no arquivo modelo LTV.`);
    }

    if (slot === 'comissao' && primaryMatrix) {
      const accumulator = new CommissionAccumulator(primaryHeaders);
      const rows = (primaryMatrix as string[][]).slice(primaryHeaderIdx + 1);
      for (const row of rows) accumulator.addRow(row);
      const built = accumulator.build();
      commission = built.summary;
      detectedColumns = commission.detectedColumns;
      notes.push(...formatCommissionNotes(commission, built.midiaDetected));
    }
  }

  const totalRows =
    slot === 'mapa'
      ? sheets.reduce((sum, s) => sum + s.rowCount, 0)
      : sheets[0]?.rowCount ?? 0;

  state.files[slot] = {
    slot,
    fileName: safeName,
    savedPathName,
    fileSizeBytes,
    uploadedAt: new Date().toISOString(),
    rowCount: totalRows,
    headers: sheets[0]?.headers ?? [],
    sheets,
    encoding: encodingLabel,
    delimiter: delimiterLabel,
    notes,
    detectedColumns,
  };
  state.commission = commission;
  writePersistedState(state);

  return state;
}

export async function importLtvFileBuffer(
  slot: LtvFileSlot,
  buffer: Buffer,
  rawFileName: string
): Promise<LtvStateResponse> {
  ensureLtvDir();
  const { safeName, ext } = validateFileNameAndExt(slot, rawFileName);
  if (buffer.length === 0) {
    throw new Error('O arquivo enviado está vazio.');
  }
  if (buffer.length > MAX_TOTAL_BYTES) {
    throw new Error('Arquivo acima do limite permitido (250 MB).');
  }

  const savedPathName = `${slot}${ext}`;
  const fullPath = getSlotFilePath(savedPathName);
  fs.writeFileSync(fullPath, buffer);

  return processSavedLtvFile(slot, fullPath, safeName, savedPathName, buffer.length);
}

export function appendLtvUploadChunk(
  uploadId: string,
  chunkIndex: number,
  chunkBuffer: Buffer
): { receivedBytes: number; chunkIndex: number } {
  if (!isValidUploadId(uploadId)) {
    throw new Error('Identificador de upload inválido.');
  }
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= MAX_CHUNKS) {
    throw new Error('Índice de parte inválido.');
  }
  if (!Buffer.isBuffer(chunkBuffer) || chunkBuffer.length === 0) {
    throw new Error('Parte do arquivo vazia.');
  }
  if (chunkBuffer.length > MAX_CHUNK_BYTES) {
    throw new Error('Parte do arquivo excede o limite de 8 MB.');
  }

  ensureDir(LTV_UPLOADS_DIR);
  cleanupStaleUploads();

  const uploadDir = resolveConfinedPath(LTV_UPLOADS_DIR, uploadId);
  ensureDir(uploadDir);

  const chunkName = `chunk_${String(chunkIndex).padStart(5, '0')}`;
  const chunkPath = resolveConfinedPath(uploadDir, chunkName);
  fs.writeFileSync(chunkPath, chunkBuffer);

  return { receivedBytes: chunkBuffer.length, chunkIndex };
}

async function copyFileIntoWriteStream(srcPath: string, destStream: fs.WriteStream): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const rs = fs.createReadStream(srcPath);
    rs.on('error', reject);
    destStream.once('error', reject);
    rs.on('end', () => resolve());
    rs.pipe(destStream, { end: false });
  });
}

export async function finalizeLtvChunkUpload(
  slot: LtvFileSlot,
  uploadId: string,
  rawFileName: string,
  totalChunks: number
): Promise<LtvStateResponse> {
  if (!isValidUploadId(uploadId)) {
    throw new Error('Identificador de upload inválido.');
  }
  if (!Number.isInteger(totalChunks) || totalChunks <= 0 || totalChunks > MAX_CHUNKS) {
    throw new Error('Quantidade de partes inválida.');
  }

  ensureLtvDir();
  const { safeName, ext } = validateFileNameAndExt(slot, rawFileName);
  const uploadDir = resolveConfinedPath(LTV_UPLOADS_DIR, uploadId);
  if (!fs.existsSync(uploadDir)) {
    throw new Error('Sessão de upload expirada ou não encontrada. Tente enviar novamente.');
  }

  const chunkPaths: string[] = [];
  let totalBytes = 0;
  for (let i = 0; i < totalChunks; i += 1) {
    const chunkPath = resolveConfinedPath(uploadDir, `chunk_${String(i).padStart(5, '0')}`);
    if (!fs.existsSync(chunkPath)) {
      throw new Error(`Parte ${i + 1} de ${totalChunks} não foi recebida. Tente enviar novamente.`);
    }
    const stat = fs.statSync(chunkPath);
    totalBytes += stat.size;
    if (totalBytes > MAX_TOTAL_BYTES) {
      fs.rmSync(uploadDir, { recursive: true, force: true });
      throw new Error('Arquivo acima do limite permitido (250 MB).');
    }
    chunkPaths.push(chunkPath);
  }

  const savedPathName = `${slot}${ext}`;
  const tempMergedPath = resolveConfinedPath(LTV_DATA_DIR, `.${slot}.${uploadId}.tmp`);
  const finalPath = getSlotFilePath(savedPathName);

  try {
    const ws = fs.createWriteStream(tempMergedPath);
    for (const chunkPath of chunkPaths) {
      await copyFileIntoWriteStream(chunkPath, ws);
    }
    await new Promise<void>((resolve, reject) => {
      ws.end(() => resolve());
      ws.once('error', reject);
    });

    fs.renameSync(tempMergedPath, finalPath);
    fs.rmSync(uploadDir, { recursive: true, force: true });

    return await processSavedLtvFile(slot, finalPath, safeName, savedPathName, totalBytes);
  } catch (err) {
    try {
      if (fs.existsSync(tempMergedPath)) fs.unlinkSync(tempMergedPath);
    } catch {
      // ignore
    }
    try {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    throw err;
  }
}

export function deleteLtvFileSlot(slot: LtvFileSlot): LtvStateResponse {
  const state = readPersistedState();
  const prev = state.files[slot];
  if (prev?.savedPathName) {
    const fullPath = getSlotFilePath(prev.savedPathName);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  }
  state.files[slot] = null;
  if (slot === 'comissao') {
    state.commission = null;
  }
  writePersistedState(state);
  return state;
}

export async function getLtvSheetPreview(
  slot: LtvFileSlot,
  sheetName?: string,
  options: { offset?: number; limit?: number; search?: string } = {}
): Promise<LtvSheetPreviewData> {
  const state = readPersistedState();
  const meta = state.files[slot];
  if (!meta) {
    throw new Error('Nenhum arquivo enviado para esta base ainda.');
  }
  const fullPath = getSlotFilePath(meta.savedPathName);
  if (!fs.existsSync(fullPath)) {
    throw new Error('Arquivo salvo não encontrado no servidor. Envie novamente.');
  }

  const offset = Math.max(0, Math.trunc(options.offset || 0));
  const limit = Math.min(200, Math.max(10, Math.trunc(options.limit || 80)));
  const searchTerm = (options.search || '').trim().toLowerCase();

  const ext = path.extname(meta.fileName).toLowerCase();
  if (ext === '.csv' || ext === '.txt') {
    const format = detectCsvFormat(fullPath);
    const sampleRows: string[][] = [];
    await streamCsvRows(fullPath, format, (row) => {
      sampleRows.push(row);
      if (sampleRows.length >= 12) return false;
      return true;
    });

    const headerIdx = pickHeaderRowIndex(sampleRows, 10);
    const rawHeaders = sampleRows[headerIdx] || [];
    const maxCols = Math.min(
      40,
      sampleRows.reduce((m, r) => Math.max(m, r.length), rawHeaders.length)
    );
    const cellA1 = String(sampleRows[0]?.[0] ?? '').trim();
    const headers = Array.from({ length: maxCols }, (_, i) => rawHeaders[i]?.trim() || `Col ${i + 1}`);

    const windowRows: string[][] = [];
    let matchedCount = 0;

    await streamCsvRows(fullPath, format, (row, idx) => {
      if (idx <= headerIdx) return;
      if (searchTerm) {
        const hit = row.some((cell) => cell.toLowerCase().includes(searchTerm));
        if (!hit) return;
      }
      if (matchedCount >= offset && windowRows.length < limit) {
        windowRows.push(Array.from({ length: maxCols }, (_, i) => String(row[i] ?? '')));
      }
      matchedCount += 1;
    });

    return {
      slot,
      sheetName: meta.sheets[0]?.name || path.basename(meta.fileName, ext) || 'CSV',
      cellA1,
      headers,
      totalRows: matchedCount,
      offset,
      limit,
      rows: windowRows,
    };
  }

  const workbook = XLSX.readFile(fullPath, { cellDates: true });
  const targetName =
    (sheetName ? workbook.SheetNames.find((n) => n === sheetName) : workbook.SheetNames[0]) ||
    workbook.SheetNames[0];
  if (!targetName) {
    throw new Error('Aba não encontrada no arquivo.');
  }

  const ws = workbook.Sheets[targetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: '',
    blankrows: false,
  });
  const matrix = rawMatrix.map((row) =>
    Array.isArray(row) ? row.map((cell) => formatCellValue(cell)) : []
  );

  const cellA1 = String(matrix[0]?.[0] ?? '').trim();
  const maxCols = Math.min(40, matrix.reduce((m, r) => Math.max(m, r.length), 0));

  const headerIdx = pickHeaderRowIndex(matrix, 10);
  const rawHeaders = matrix[headerIdx] || [];
  const headers = Array.from({ length: maxCols }, (_, i) => rawHeaders[i]?.trim() || `Col ${i + 1}`);

  let dataRows = matrix.slice(slot === 'mapa' ? 0 : headerIdx + 1).map((r) =>
    Array.from({ length: maxCols }, (_, i) => String(r[i] ?? ''))
  );

  if (searchTerm) {
    dataRows = dataRows.filter((row) =>
      row.some((cell) => cell.toLowerCase().includes(searchTerm))
    );
  }

  return {
    slot,
    sheetName: targetName,
    cellA1,
    headers,
    totalRows: dataRows.length,
    offset,
    limit,
    rows: dataRows.slice(offset, offset + limit),
  };
}

export async function exportLtvCommissionExcelBuffer(): Promise<Buffer> {
  const state = readPersistedState();
  const rows: Array<Record<string, unknown>> = [];

  if (state.commission) {
    for (const group of state.commission.groups) {
      for (const child of group.children) {
        rows.push({
          CANAL_AGRUPADO: group.canalAgrupado,
          CANAL_NOVO: child.canalNovo,
          QTD_FISICO: child.qtd,
          TOTAL_COMISSAO: Math.round(child.totalComissao * 100) / 100,
          CUSTO_UNITARIO_R$: Math.round(child.custoUnitario * 100) / 100,
          SHARE_FINANCEIRO_PCT: Math.round(child.shareFinanceiro * 100) / 100,
          SHARE_FISICO_PCT: Math.round(child.shareFisico * 100) / 100,
          REGISTROS: child.rows,
        });
      }
    }
  }

  if (rows.length === 0) {
    rows.push({ Mensagem: 'Nenhuma base de comissão carregada no módulo LTV.' });
  }

  return buildFastXlsxBuffer(rows, 'LTV_Comissao_Consolidada');
}
