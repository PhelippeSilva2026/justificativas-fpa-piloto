import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import * as XLSX from 'xlsx';
import { buildFastXlsxBuffer } from './excelExport';
import { parseAnomesList } from './anomesUtils';

export interface RhFilterParams {
  natureza?: 'ALL' | 'OPEX' | 'CAPEX';
  empresa?: string;
  centroCusto?: string;
  mes?: string;
}

interface RhRazaoRecord {
  empresa: string;
  empresaNorm: 'VTAL' | 'NIO' | 'TECTO' | 'GLOBENET' | 'UM_TELECOM' | 'OTHER';
  linhaDre: string;
  subLinhaDre?: string;
  linhaDreNorm: string;
  natureza: 'OPEX' | 'CAPEX' | 'OUTRO';
  centroCusto: string;
  centroCustoDesc: string;
  mesKey: string;
  mesLabel: string;
  mesOrder: number;
  valor: number;
  rawBucket: string;
}

interface RhCostSharingRecord {
  origem: 'VTAL' | 'NIO' | 'TECTO' | 'OTHER';
  destino: 'VTAL' | 'NIO' | 'TECTO' | 'OTHER';
  empresa: string;
  linhaDre: string;
  natureza: 'OPEX' | 'CAPEX' | 'OUTRO';
  centroCusto: string;
  mesKey: string;
  mesLabel: string;
  mesOrder: number;
  valor: number;
  isSignedLeg?: boolean;
  legOwner?: 'VTAL' | 'NIO' | 'TECTO' | 'OTHER';
  legDirection?: 'OUT' | 'IN';
  legCounterparty?: 'VTAL' | 'NIO' | 'TECTO' | 'OTHER';
}

interface PersistedRhDataset {
  meta: {
    fileName: string;
    uploadedAt: string;
    razaoRowsCount: number;
    costSharingRowsCount: number;
    sourceScaleIsReais: boolean;
    detectedSheets: string[];
  };
  razao: RhRazaoRecord[];
  costSharing: RhCostSharingRecord[];
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE_PATH = path.join(process.cwd(), 'server', 'bucket_cache', 'rh_2027_dataset.json');
const SOURCE_XLSX_PATH = path.join(process.cwd(), 'server', 'bucket_cache', 'rh_2027_source.xlsx');
const BUNDLED_GZ_PATHS = [
  path.join(__dirname, 'data', 'rh_2027_dataset.json.gz'),
  path.join(process.cwd(), 'server', 'data', 'rh_2027_dataset.json.gz'),
];
const BUNDLED_JSON_PATHS = [
  path.join(__dirname, 'data', 'rh_2027_dataset.json'),
  path.join(process.cwd(), 'server', 'data', 'rh_2027_dataset.json'),
];
let memoryDataset: PersistedRhDataset | null = null;

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function normKey(str: unknown): string {
  return stripAccents(String(str ?? ''))
    .toLowerCase()
    .replace(/[_\-./]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePtNumber(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  const raw = String(val ?? '').trim();
  if (!raw || raw === '-' || raw === '—') return 0;

  let isNeg = false;
  let cleaned = raw;
  if (/^\(.*\)$/.test(cleaned)) {
    isNeg = true;
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (cleaned.startsWith('-')) {
    isNeg = true;
    cleaned = cleaned.slice(1).trim();
  }
  cleaned = cleaned.replace(/[R$\s]/g, '');

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    cleaned = cleaned.replace(',', '.');
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return 0;
  return isNeg ? -parsed : parsed;
}

const MONTH_NAMES_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  janeiro: 1,
  january: 1,
  fev: 2,
  fevereiro: 2,
  feb: 2,
  february: 2,
  mar: 3,
  marco: 3,
  march: 3,
  abr: 4,
  abril: 4,
  apr: 4,
  april: 4,
  mai: 5,
  maio: 5,
  may: 5,
  jun: 6,
  junho: 6,
  june: 6,
  jul: 7,
  julho: 7,
  july: 7,
  ago: 8,
  agosto: 8,
  aug: 8,
  august: 8,
  set: 9,
  setembro: 9,
  sep: 9,
  september: 9,
  out: 10,
  outubro: 10,
  oct: 10,
  october: 10,
  nov: 11,
  novembro: 11,
  november: 11,
  dez: 12,
  dezembro: 12,
  dec: 12,
  december: 12,
};

function parseMonthInfo(val: unknown): { key: string; label: string; order: number } {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const m = val.getUTCMonth() + 1;
    const y = val.getUTCFullYear();
    const mm = String(m).padStart(2, '0');
    return {
      key: `${y}/${mm}`,
      label: `${MONTH_NAMES_PT[m - 1]}/${String(y).slice(-2)}`,
      order: y * 100 + m,
    };
  }

  if (typeof val === 'number' && Number.isFinite(val)) {
    if (val >= 1 && val <= 12) {
      const m = Math.trunc(val);
      return {
        key: String(m).padStart(2, '0'),
        label: MONTH_NAMES_PT[m - 1],
        order: m,
      };
    }
    if (val > 40000 && val < 60000) {
      const d = XLSX.SSF.parse_date_code(val);
      if (d && d.m >= 1 && d.m <= 12) {
        const mm = String(d.m).padStart(2, '0');
        return {
          key: `${d.y}/${mm}`,
          label: `${MONTH_NAMES_PT[d.m - 1]}/${String(d.y).slice(-2)}`,
          order: d.y * 100 + d.m,
        };
      }
    }
    if (val >= 202401 && val <= 203512) {
      const y = Math.floor(val / 100);
      const m = val % 100;
      if (m >= 1 && m <= 12) {
        const mm = String(m).padStart(2, '0');
        return {
          key: `${y}/${mm}`,
          label: `${MONTH_NAMES_PT[m - 1]}/${String(y).slice(-2)}`,
          order: y * 100 + m,
        };
      }
    }
  }

  const raw = String(val ?? '').trim();
  if (!raw) {
    return { key: '__EMPTY__', label: 'Sem Mês', order: 999999 };
  }

  const normalized = stripAccents(raw).toLowerCase();

  const ym = normalized.match(/^(\d{4})[/\-.](\d{1,2})$/);
  if (ym) {
    const y = Number(ym[1]);
    const m = Number(ym[2]);
    if (m >= 1 && m <= 12) {
      const mm = String(m).padStart(2, '0');
      return {
        key: `${y}/${mm}`,
        label: `${MONTH_NAMES_PT[m - 1]}/${String(y).slice(-2)}`,
        order: y * 100 + m,
      };
    }
  }

  const my = normalized.match(/^(\d{1,2})[/\-.](\d{4})$/);
  if (my) {
    const m = Number(my[1]);
    const y = Number(my[2]);
    if (m >= 1 && m <= 12) {
      const mm = String(m).padStart(2, '0');
      return {
        key: `${y}/${mm}`,
        label: `${MONTH_NAMES_PT[m - 1]}/${String(y).slice(-2)}`,
        order: y * 100 + m,
      };
    }
  }

  const monYear = normalized.match(/^([a-z]+)[/\-.\s]*(\d{2,4})?$/);
  if (monYear && MONTH_NAME_MAP[monYear[1]]) {
    const m = MONTH_NAME_MAP[monYear[1]];
    const yRaw = monYear[2];
    const y = yRaw ? (yRaw.length === 2 ? 2000 + Number(yRaw) : Number(yRaw)) : 2027;
    const mm = String(m).padStart(2, '0');
    return {
      key: yRaw ? `${y}/${mm}` : mm,
      label: yRaw ? `${MONTH_NAMES_PT[m - 1]}/${String(y).slice(-2)}` : MONTH_NAMES_PT[m - 1],
      order: yRaw ? y * 100 + m : m,
    };
  }

  const mOnly = normalized.match(/^0?(\d{1,2})$/);
  if (mOnly) {
    const m = Number(mOnly[1]);
    if (m >= 1 && m <= 12) {
      return {
        key: String(m).padStart(2, '0'),
        label: MONTH_NAMES_PT[m - 1],
        order: m,
      };
    }
  }

  return { key: raw, label: raw, order: 999900 };
}

function classifyEmpresa(raw: string): RhRazaoRecord['empresaNorm'] {
  const k = normKey(raw);
  if (!k) return 'OTHER';
  if (k.includes('um telecom') || k.includes('umtelecom')) return 'UM_TELECOM';
  if (k.includes('globenet') || k === 'gnet' || k.includes('gnet')) return 'GLOBENET';
  if (k.includes('tecto') || k === 'br30' || k === 'br31') return 'TECTO';
  if (k.includes('nio') || k === 'br20') return 'NIO';
  if (k.includes('vtal') || k.includes('v tal') || k.includes('vital') || k === 'br10') return 'VTAL';
  return 'OTHER';
}

function displayEmpresaName(empNorm: RhRazaoRecord['empresaNorm'], raw: string): string {
  if (empNorm === 'VTAL') return 'Vtal';
  if (empNorm === 'NIO') return 'Nio';
  if (empNorm === 'TECTO') return 'Tecto';
  if (empNorm === 'GLOBENET') return 'Globenet';
  if (empNorm === 'UM_TELECOM') return 'Um Telecom';
  return raw.trim() || 'Outras';
}

function classifyNatureza(raw: unknown): 'OPEX' | 'CAPEX' | 'OUTRO' {
  const k = normKey(raw);
  if (!k) return 'OUTRO';
  if (k.includes('capex') && !k.includes('opex')) return 'CAPEX';
  if (k.includes('opex') && !k.includes('capex')) return 'OPEX';
  if (k === 'cap' || k.startsWith('capex')) return 'CAPEX';
  if (k === 'op' || k.startsWith('opex')) return 'OPEX';
  return 'OUTRO';
}

function detectHeaderAndRows(sheet: XLSX.WorkSheet, hintKeywords: string[]): {
  headers: string[];
  records: Record<string, unknown>[];
} {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (!matrix || matrix.length === 0) return { headers: [], records: [] };

  let headerRowIdx = 0;
  let bestScore = -1;
  const maxScan = Math.min(15, matrix.length);
  for (let i = 0; i < maxScan; i += 1) {
    const row = Array.isArray(matrix[i]) ? matrix[i] : [];
    const nonEmpty = row.map((c) => normKey(c)).filter(Boolean);
    if (nonEmpty.length < 2) continue;
    let score = nonEmpty.length * 0.2;
    for (const cell of nonEmpty) {
      for (const kw of hintKeywords) {
        if (cell.includes(kw)) score += 3;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = i;
    }
  }

  const rawHeaders = (matrix[headerRowIdx] || []) as unknown[];
  const headers = rawHeaders.map((h, idx) => String(h ?? '').trim() || `COL_${idx}`);
  const records: Record<string, unknown>[] = [];

  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const rowArr = (matrix[r] || []) as unknown[];
    const hasValue = rowArr.some((v) => String(v ?? '').trim() !== '');
    if (!hasValue) continue;
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c += 1) {
      obj[headers[c]] = rowArr[c];
    }
    records.push(obj);
  }

  return { headers, records };
}

function pickCol(headers: string[], candidates: string[]): string | null {
  const normalizedMap = headers.map((h) => ({ orig: h, norm: normKey(h) }));
  for (const cand of candidates) {
    const exact = normalizedMap.find((h) => h.norm === cand);
    if (exact) return exact.orig;
  }
  for (const cand of candidates) {
    const partial = normalizedMap.find((h) => h.norm.includes(cand));
    if (partial) return partial.orig;
  }
  return null;
}

/**
 * Descobre dinamicamente qual coluna da planilha realmente contém valores OPEX / CAPEX.
 */
function discoverNaturezaCol(headers: string[], records: Record<string, unknown>[]): string | null {
  const sample = records.slice(0, 800);
  let bestCol: string | null = null;
  let bestScore = 0;

  for (const h of headers) {
    const hNorm = normKey(h);
    // Evita usar colunas descritivas livres como texto/descrição
    if (
      hNorm.includes('texto') ||
      hNorm.includes('historico') ||
      hNorm.includes('observa') ||
      hNorm.includes('justificativa')
    ) {
      continue;
    }

    let opexHits = 0;
    let capexHits = 0;
    let exactHits = 0;

    for (const row of sample) {
      const valNorm = normKey(row[h]);
      if (!valNorm) continue;
      if (valNorm === 'opex') {
        opexHits += 1;
        exactHits += 1;
      } else if (valNorm === 'capex') {
        capexHits += 1;
        exactHits += 1;
      } else if (valNorm.includes('opex') && !valNorm.includes('capex')) {
        opexHits += 0.5;
      } else if (valNorm.includes('capex') && !valNorm.includes('opex')) {
        capexHits += 0.5;
      }
    }

    const totalHits = opexHits + capexHits;
    const headerBonus =
      hNorm.includes('opex') || hNorm.includes('capex') || hNorm.includes('natureza') || hNorm.includes('despesa')
        ? 50
        : 0;
    const bothBonus = opexHits > 0 && capexHits > 0 ? 150 : 0;
    const score = totalHits + exactHits * 2 + headerBonus + bothBonus;

    if (totalHits >= 5 && score > bestScore) {
      bestScore = score;
      bestCol = h;
    }
  }

  if (bestCol) return bestCol;
  return pickCol(headers, ['capex / opex', 'capex/opex', 'opex/capex', 'capex opex', 'opex_capex', 'natureza']);
}

function resolveRazaoBucket(
  empNorm: RhRazaoRecord['empresaNorm'],
  linhaDreRaw: string,
  subLinhaRaw = ''
): { bucket: string; canonicalEmp: 'VTAL' | 'NIO' | 'TECTO' | 'OTHER' } {
  const k = normKey(linhaDreRaw);
  const subK = normKey(subLinhaRaw);
  const combined = `${k} ${subK}`.trim();

  if (!k || k === 'sem linha' || k === 'sem classificacao' || k === '-') {
    return {
      bucket: 'UNMAPPED',
      canonicalEmp: empNorm === 'NIO' ? 'NIO' : empNorm === 'TECTO' ? 'TECTO' : 'VTAL',
    };
  }

  // Globenet sublines
  if (empNorm === 'GLOBENET' || k.includes('globenet') || k.includes('gnet')) {
    if (combined.includes('engenharia') || combined.includes('operacao')) {
      return { bucket: 'VTAL_GLOBENET_ENG', canonicalEmp: 'VTAL' };
    }
    if (combined.includes('comercial') || combined.includes('sales')) {
      return { bucket: 'VTAL_GLOBENET_COM', canonicalEmp: 'VTAL' };
    }
    if (combined.includes('overhead') || combined.includes('holding')) {
      return { bucket: 'VTAL_GLOBENET_OH', canonicalEmp: 'VTAL' };
    }
    return { bucket: 'VTAL_GLOBENET_OUTROS', canonicalEmp: 'VTAL' };
  }

  // B2B / Um Telecom
  if (empNorm === 'UM_TELECOM' || k.includes('um telecom') || k.includes('umtelecom')) {
    return { bucket: 'VTAL_B2B_UM_TELECOM', canonicalEmp: 'VTAL' };
  }
  if (k.includes('b2b')) {
    return { bucket: 'VTAL_B2B_VTAL', canonicalEmp: 'VTAL' };
  }

  // Mobile
  if (k.includes('mobile') || k.includes('movel')) {
    return { bucket: 'VTAL_MOBILE', canonicalEmp: 'VTAL' };
  }

  // Negócios Nio / Tecto
  if (k.includes('negocio') && k.includes('nio')) {
    return { bucket: 'NIO_NEGOCIOS', canonicalEmp: 'NIO' };
  }
  if (k.includes('negocio') && k.includes('tecto')) {
    return { bucket: 'TECTO_NEGOCIOS', canonicalEmp: 'TECTO' };
  }

  // Vtal: "Holding" = Overhead Vtal (212,7M), enquanto "Overhead" na linha do DRE = Outros (24,1M)
  if (empNorm === 'VTAL' && k === 'overhead') {
    return { bucket: 'VTAL_OUTROS', canonicalEmp: 'VTAL' };
  }

  // Holding / Overhead
  if (k.includes('holding') || k.includes('overhead')) {
    if (k.includes('nio') || empNorm === 'NIO') {
      return { bucket: 'NIO_OVERHEAD', canonicalEmp: 'NIO' };
    }
    if (k.includes('tecto') || empNorm === 'TECTO') {
      return { bucket: 'TECTO_OVERHEAD', canonicalEmp: 'TECTO' };
    }
    return { bucket: 'VTAL_OVERHEAD', canonicalEmp: 'VTAL' };
  }

  // Nio / Tecto fallback
  if (empNorm === 'NIO' || k.includes('nio')) {
    return { bucket: 'NIO_NEGOCIOS', canonicalEmp: 'NIO' };
  }
  if (empNorm === 'TECTO' || k.includes('tecto')) {
    return { bucket: 'TECTO_NEGOCIOS', canonicalEmp: 'TECTO' };
  }

  // Vtal direct areas
  if (k.includes('engenharia') || k.includes('operacao')) {
    return { bucket: 'VTAL_ENG', canonicalEmp: 'VTAL' };
  }
  if (k.includes('comercial')) {
    return { bucket: 'VTAL_COMERCIAL', canonicalEmp: 'VTAL' };
  }
  if (k.includes('outro')) {
    return { bucket: 'VTAL_OUTROS', canonicalEmp: 'VTAL' };
  }

  return { bucket: 'UNMAPPED', canonicalEmp: 'VTAL' };
}

function parseCsEntity(raw: unknown): 'VTAL' | 'NIO' | 'TECTO' | 'OTHER' {
  const k = normKey(raw);
  if (!k) return 'OTHER';
  if (k.includes('nio') || k === 'br20') return 'NIO';
  if (k.includes('tecto') || k === 'br30' || k === 'br31') return 'TECTO';
  if (k.includes('vtal') || k.includes('v tal') || k.includes('vital') || k === 'br10') return 'VTAL';
  return 'OTHER';
}

function findBundledRhWorkbookPath(): string | null {
  const dirs = [
    process.cwd(),
    path.join(process.cwd(), 'server', 'data'),
    path.join(__dirname, 'data'),
    path.join(process.cwd(), 'server', 'bucket_cache'),
  ];
  for (const dir of dirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      const entries = fs.readdirSync(dir);
      const match = entries.find((name) => {
        const lower = normKey(name);
        return (
          (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) &&
          (lower.includes('quadro hr') || lower.includes('reporte fpa') || lower.includes('rh 2027') || lower.includes('rh_2027'))
        );
      });
      if (match) return path.join(dir, match);
    } catch {}
  }
  return null;
}

function ensureDatasetLoaded(): PersistedRhDataset | null {
  if (memoryDataset) return memoryDataset;

  // 1. Cache de upload local (server/bucket_cache)
  try {
    if (fs.existsSync(DATA_FILE_PATH)) {
      const raw = fs.readFileSync(DATA_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedRhDataset;
      if (parsed && Array.isArray(parsed.razao) && parsed.razao.length > 0) {
        memoryDataset = parsed;
        return memoryDataset;
      }
    }
  } catch (err) {
    console.warn('[RH] Erro ao ler cache local de RH 2027:', (err as Error).message);
  }

  // 2. Base empacotada no código (server/data/rh_2027_dataset.json.gz) para produção/Publish
  for (const gzPath of BUNDLED_GZ_PATHS) {
    try {
      if (fs.existsSync(gzPath)) {
        const compressed = fs.readFileSync(gzPath);
        const raw = zlib.gunzipSync(compressed).toString('utf-8');
        const parsed = JSON.parse(raw) as PersistedRhDataset;
        if (parsed && Array.isArray(parsed.razao) && parsed.razao.length > 0) {
          memoryDataset = parsed;
          return memoryDataset;
        }
      }
    } catch (err) {
      console.warn('[RH] Erro ao ler base empacotada .gz:', (err as Error).message);
    }
  }

  // 3. Fallback JSON não compactado em server/data
  for (const jsonPath of BUNDLED_JSON_PATHS) {
    try {
      if (fs.existsSync(jsonPath)) {
        const raw = fs.readFileSync(jsonPath, 'utf-8');
        const parsed = JSON.parse(raw) as PersistedRhDataset;
        if (parsed && Array.isArray(parsed.razao) && parsed.razao.length > 0) {
          memoryDataset = parsed;
          return memoryDataset;
        }
      }
    } catch (err) {
      console.warn('[RH] Erro ao ler base empacotada .json:', (err as Error).message);
    }
  }

  // 4. Fallback automático: se existir planilha .xlsx do RH na raiz ou em server/data
  try {
    const xlsxPath = findBundledRhWorkbookPath();
    if (xlsxPath) {
      const buffer = fs.readFileSync(xlsxPath);
      importRhWorkbookBuffer(buffer, path.basename(xlsxPath));
      if (memoryDataset) return memoryDataset;
    }
  } catch (err) {
    console.warn('[RH] Erro ao importar planilha RH automática:', (err as Error).message);
  }

  return null;
}

export function importRhWorkbookBuffer(buffer: Buffer, fileName: string): PersistedRhDataset['meta'] {
  try {
    const dir = path.dirname(DATA_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(SOURCE_XLSX_PATH, buffer);
  } catch {}

  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sheetNames = wb.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('Planilha Excel sem abas legíveis.');
  }

  const findSheetName = (candidates: string[]): string | undefined => {
    const normSheets = sheetNames.map((name) => ({ orig: name, norm: normKey(name) }));
    for (const cand of candidates) {
      const exact = normSheets.find((s) => s.norm === cand);
      if (exact) return exact.orig;
    }
    for (const cand of candidates) {
      const partial = normSheets.find((s) => s.norm.includes(cand));
      if (partial) return partial.orig;
    }
    return undefined;
  };

  const razaoSheetName = findSheetName(['razao', 'base razao', 'razao rh']);
  if (!razaoSheetName) {
    throw new Error(
      `Aba "RAZAO" (ou "Razão") não encontrada na planilha. Abas detectadas: ${sheetNames.join(', ')}`
    );
  }

  const csSheetName = findSheetName(['cost sharing', 'co sharing', 'cosharing', 'costsharing']);
  const ccBaseSheetName = findSheetName(['depara cc x dre', 'depara', 'base ccs', 'base cc', 'ccs rh']);

  const ccMap = new Map<string, { linhaDre?: string; subLinhaDre?: string; empresa?: string; desc?: string }>();
  if (ccBaseSheetName) {
    const ccData = detectHeaderAndRows(wb.Sheets[ccBaseSheetName], [
      'centro',
      'cc',
      'linha',
      'dre',
      'empresa',
    ]);
    const ccCol = pickCol(ccData.headers, ['centro de custo', 'centro custo', 'ccusto', 'cc']);
    const linhaCol = pickCol(ccData.headers, ['linha do dre', 'linha dre', 'dre']);
    const subLinhaCol = pickCol(ccData.headers, ['sublinha', 'sub linha', 'area', 'grupo', 'detalhe', 'diretoria']);
    const empCol = pickCol(ccData.headers, ['empresa', 'bu', 'company']);
    const descCol = pickCol(ccData.headers, ['descricao', 'denominacao', 'nome']);
    if (ccCol) {
      for (const row of ccData.records) {
        const ccVal = String(row[ccCol] ?? '').trim().toUpperCase();
        if (!ccVal) continue;
        ccMap.set(ccVal, {
          linhaDre: linhaCol ? String(row[linhaCol] ?? '').trim() : undefined,
          subLinhaDre: subLinhaCol ? String(row[subLinhaCol] ?? '').trim() : undefined,
          empresa: empCol ? String(row[empCol] ?? '').trim() : undefined,
          desc: descCol ? String(row[descCol] ?? '').trim() : undefined,
        });
      }
    }
  }

  // 1. Parse aba RAZAO
  const razaoParsed = detectHeaderAndRows(wb.Sheets[razaoSheetName], [
    'linha do dre',
    'linha',
    'empresa',
    'centro',
    'valor',
    'mes',
    'capex',
    'opex',
  ]);
  const rHeaders = razaoParsed.headers;
  const colLinhaDre = pickCol(rHeaders, ['linha do dre', 'linha dre', 'linha_dre', 'dre rh', 'agrupamento']);
  const colSubLinha = pickCol(rHeaders, ['sublinha', 'sub linha', 'linha gnet', 'area', 'diretoria', 'pacote']);
  const colEmpresa = pickCol(rHeaders, ['empresa', 'bu', 'company', 'sociedade']);
  const colNatureza = discoverNaturezaCol(rHeaders, razaoParsed.records);
  const colCc = pickCol(rHeaders, ['centro de custo', 'centro custo', 'ccusto', 'centro_custo', 'cc']);
  const colCcDesc = pickCol(rHeaders, ['descricao cc', 'denominacao', 'descricao centro de custo', 'desc cc']);
  const colMes = pickCol(rHeaders, ['mes', 'competencia', 'anomes', 'periodo', 'month']);
  const colValor = pickCol(rHeaders, ['valor', 'budget 2027', 'budget', 'total', 'montante', 'vlr']);

  if (!colValor) {
    throw new Error(
      `Não encontrei coluna de Valor na aba "${razaoSheetName}". Colunas encontradas: ${rHeaders.join(', ')}`
    );
  }

  const razaoRecords: RhRazaoRecord[] = [];
  let sumAbsRazao = 0;

  for (const row of razaoParsed.records) {
    const valor = parsePtNumber(row[colValor]);
    if (Math.abs(valor) < 1e-9) continue;

    const ccRaw = colCc ? String(row[colCc] ?? '').trim().toUpperCase() : '';
    const ccLookup = ccRaw ? ccMap.get(ccRaw) : undefined;
    const rawEmpresa = (colEmpresa ? String(row[colEmpresa] ?? '').trim() : '') || ccLookup?.empresa || '';
    const rawLinhaDre = (colLinhaDre ? String(row[colLinhaDre] ?? '').trim() : '') || ccLookup?.linhaDre || '';
    const rawSubLinha = (colSubLinha ? String(row[colSubLinha] ?? '').trim() : '') || ccLookup?.subLinhaDre || '';
    const rawCcDesc = (colCcDesc ? String(row[colCcDesc] ?? '').trim() : '') || ccLookup?.desc || '';
    const empNorm = classifyEmpresa(rawEmpresa);
    const { bucket } = resolveRazaoBucket(empNorm, rawLinhaDre, rawSubLinha);
    const nat = colNatureza ? classifyNatureza(row[colNatureza]) : 'OUTRO';
    const mesInfo = colMes ? parseMonthInfo(row[colMes]) : { key: '__EMPTY__', label: 'Sem Mês', order: 999999 };

    const linhaLower = normKey(rawLinhaDre);
    if (linhaLower === 'total' || linhaLower === 'total geral') continue;

    sumAbsRazao += Math.abs(valor);
    razaoRecords.push({
      empresa: displayEmpresaName(empNorm, rawEmpresa),
      empresaNorm: empNorm,
      linhaDre: rawLinhaDre || 'Sem Linha do DRE',
      subLinhaDre: rawSubLinha || undefined,
      linhaDreNorm: normKey(rawLinhaDre),
      natureza: nat,
      centroCusto: ccRaw || 'Sem CC',
      centroCustoDesc: rawCcDesc,
      mesKey: mesInfo.key,
      mesLabel: mesInfo.label,
      mesOrder: mesInfo.order,
      valor,
      rawBucket: bucket,
    });
  }

  // 2. Parse aba COST SHARING
  const costSharingRecords: RhCostSharingRecord[] = [];
  if (csSheetName) {
    const csParsed = detectHeaderAndRows(wb.Sheets[csSheetName], [
      'origem',
      'destino',
      'empresa',
      'valor',
      'rateio',
      'mes',
      'centro',
    ]);
    const cHeaders = csParsed.headers;
    const csOrigem = pickCol(cHeaders, ['origem', 'empresa origem', 'de', 'cedente', 'from']);
    const csDestino = pickCol(cHeaders, ['destino', 'empresa destino', 'para', 'recebedor', 'to']);
    const csEmpresa = pickCol(cHeaders, ['empresa', 'bu']);
    const csLinha = pickCol(cHeaders, ['linha do dre', 'linha', 'descricao', 'contrapartida', 'cost sharing']);
    const csNat = discoverNaturezaCol(cHeaders, csParsed.records);
    const csCc = pickCol(cHeaders, ['centro de custo', 'centro custo', 'ccusto', 'cc']);
    const csMes = pickCol(cHeaders, ['mes', 'competencia', 'anomes', 'periodo', 'month']);
    const csValor = pickCol(cHeaders, ['valor', 'montante', 'total', 'vlr', 'debito', 'rateio']);

    if (csValor) {
      for (const row of csParsed.records) {
        const valor = parsePtNumber(row[csValor]);
        if (Math.abs(valor) < 1e-9) continue;

        const nat = csNat ? classifyNatureza(row[csNat]) : 'OUTRO';
        const ccRaw = csCc ? String(row[csCc] ?? '').trim().toUpperCase() : 'Sem CC';
        const mesInfo = csMes ? parseMonthInfo(row[csMes]) : { key: '__EMPTY__', label: 'Sem Mês', order: 999999 };
        const rawEmpresa = csEmpresa ? String(row[csEmpresa] ?? '').trim() : '';
        const rawLinha = csLinha ? String(row[csLinha] ?? '').trim() : '';

        if (csOrigem && csDestino) {
          const orig = parseCsEntity(row[csOrigem]);
          const dest = parseCsEntity(row[csDestino]);
          if (orig !== 'OTHER' && dest !== 'OTHER' && orig !== dest) {
            costSharingRecords.push({
              origem: orig,
              destino: dest,
              empresa: rawEmpresa || orig,
              linhaDre: rawLinha || `Cost Sharing (${orig} -> ${dest})`,
              natureza: nat,
              centroCusto: ccRaw || 'Sem CC',
              mesKey: mesInfo.key,
              mesLabel: mesInfo.label,
              mesOrder: mesInfo.order,
              valor,
              isSignedLeg: false,
            });
            continue;
          }
        }

        const owner = parseCsEntity(rawEmpresa);
        const linhaK = normKey(rawLinha);
        const counterparty = parseCsEntity(
          linhaK
            .replace('rateio da holding', '')
            .replace('origem', '')
            .replace('cost sharing', '')
            .replace(/[><()]/g, '')
        );
        if (owner !== 'OTHER' && counterparty !== 'OTHER' && owner !== counterparty) {
          costSharingRecords.push({
            origem: counterparty,
            destino: owner,
            empresa: rawEmpresa || owner,
            linhaDre: rawLinha,
            natureza: nat,
            centroCusto: ccRaw || 'Sem CC',
            mesKey: mesInfo.key,
            mesLabel: mesInfo.label,
            mesOrder: mesInfo.order,
            valor,
            isSignedLeg: true,
            legOwner: owner,
            legDirection: 'IN',
            legCounterparty: counterparty,
          });
        }
      }
    }
  }

  const sourceScaleIsReais = sumAbsRazao > 500_000;
  const dataset: PersistedRhDataset = {
    meta: {
      fileName,
      uploadedAt: new Date().toISOString(),
      razaoRowsCount: razaoRecords.length,
      costSharingRowsCount: costSharingRecords.length,
      sourceScaleIsReais,
      detectedSheets: sheetNames,
    },
    razao: razaoRecords,
    costSharing: costSharingRecords,
  };

  try {
    fs.writeFileSync(DATA_FILE_PATH, JSON.stringify(dataset), 'utf-8');
  } catch {}
  memoryDataset = dataset;
  return dataset.meta;
}

export function getRhDashboardData(filters: RhFilterParams) {
  const dataset = ensureDatasetLoaded();
  if (!dataset) {
    return {
      hasDataset: false,
      meta: null,
      options: {
        empresas: [],
        costCenters: [],
        months: [],
      },
      quadro: null,
      breakdown: [],
      unmappedLines: [],
    };
  }

  const empMap = new Map<string, number>();
  const ccMap = new Map<string, { desc: string; rows: number }>();
  const monthMap = new Map<string, { label: string; order: number; rows: number }>();

  for (const r of dataset.razao) {
    empMap.set(r.empresa, (empMap.get(r.empresa) || 0) + 1);
    const prevCc = ccMap.get(r.centroCusto) || { desc: r.centroCustoDesc, rows: 0 };
    ccMap.set(r.centroCusto, { desc: prevCc.desc || r.centroCustoDesc, rows: prevCc.rows + 1 });
    if (r.mesKey !== '__EMPTY__') {
      const prevM = monthMap.get(r.mesKey) || { label: r.mesLabel, order: r.mesOrder, rows: 0 };
      monthMap.set(r.mesKey, { label: prevM.label, order: prevM.order, rows: prevM.rows + 1 });
    }
  }

  const empresas = Array.from(empMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([value, rows]) => ({ value, label: value, rows }));

  const costCenters = Array.from(ccMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0], 'pt-BR', { numeric: true }))
    .map(([value, info]) => ({
      value,
      label: info.desc ? `${value} · ${info.desc}` : value,
      rows: info.rows,
    }));

  const months = Array.from(monthMap.entries())
    .sort((a, b) => a[1].order - b[1].order)
    .map(([value, info]) => ({
      value,
      label: info.label,
      rows: info.rows,
    }));

  const natFilter = filters.natureza && filters.natureza !== 'ALL' ? filters.natureza : null;
  const empFilter = filters.empresa && filters.empresa !== 'ALL' ? filters.empresa : null;
  const ccFilter = filters.centroCusto && filters.centroCusto !== 'ALL' ? filters.centroCusto : null;
  const mesFilterList = parseAnomesList(filters.mes);
  const mesFilterSet = new Set(mesFilterList);

  /**
   * Segregação contábil da aba RAZAO:
   * - Lançamentos CAPEX positivos (+115,2M) compõem CAPEX.
   * - Lançamentos CAPEX negativos (-115,2M) representam a transferência redutora do OPEX e,
   *   somados aos demais lançamentos de pessoal (+883,7M), resultam no OPEX líquido (768,6M).
   */
  const resolveEffectiveNatureza = (r: RhRazaoRecord): 'OPEX' | 'CAPEX' => {
    if (r.natureza === 'CAPEX') {
      return r.valor < 0 ? 'OPEX' : 'CAPEX';
    }
    return 'OPEX';
  };

  const filteredRazao = dataset.razao.filter((r) => {
    if (natFilter && resolveEffectiveNatureza(r) !== natFilter) return false;
    if (empFilter && r.empresa !== empFilter) return false;
    if (ccFilter && r.centroCusto !== ccFilter) return false;
    if (mesFilterSet.size > 0 && !mesFilterSet.has(r.mesKey)) return false;
    return true;
  });

  const empFilterEntity = empFilter ? parseCsEntity(empFilter) : null;
  const filteredCs = dataset.costSharing.filter((c) => {
    if (ccFilter && c.centroCusto !== 'Sem CC' && c.centroCusto !== ccFilter) return false;
    if (mesFilterSet.size > 0 && c.mesKey !== '__EMPTY__' && !mesFilterSet.has(c.mesKey)) return false;
    return true;
  });

  const sums: Record<string, number> = {
    VTAL_OVERHEAD: 0,
    VTAL_ENG: 0,
    VTAL_COMERCIAL: 0,
    VTAL_OUTROS: 0,
    VTAL_GLOBENET_ENG: 0,
    VTAL_GLOBENET_COM: 0,
    VTAL_GLOBENET_OH: 0,
    VTAL_GLOBENET_OUTROS: 0,
    VTAL_B2B_VTAL: 0,
    VTAL_B2B_UM_TELECOM: 0,
    VTAL_MOBILE: 0,
    NIO_OVERHEAD: 0,
    NIO_NEGOCIOS: 0,
    TECTO_OVERHEAD: 0,
    TECTO_NEGOCIOS: 0,
    UNMAPPED: 0,
  };

  let totalGrupoRazao = 0;
  let opexTotal = 0;
  let capexTotal = 0;
  const distinctCcs = new Set<string>();
  const unmappedMap = new Map<string, { empresa: string; linhaDre: string; total: number; rows: number }>();
  const breakdownMap = new Map<string, {
    empresa: string;
    linhaDre: string;
    natureza: string;
    centroCusto: string;
    centroCustoDesc: string;
    opex: number;
    capex: number;
    total: number;
    rowsCount: number;
  }>();

  for (const r of filteredRazao) {
    const effNat = resolveEffectiveNatureza(r);
    totalGrupoRazao += r.valor;
    if (effNat === 'OPEX') opexTotal += r.valor;
    else capexTotal += r.valor;
    if (r.centroCusto !== 'Sem CC') distinctCcs.add(r.centroCusto);

    const { bucket } = resolveRazaoBucket(r.empresaNorm, r.linhaDre, r.subLinhaDre || '');
    if (bucket === 'UNMAPPED') {
      sums.UNMAPPED += r.valor;
      const uKey = `${r.empresa}::${r.linhaDre}`;
      const prev = unmappedMap.get(uKey) || { empresa: r.empresa, linhaDre: r.linhaDre, total: 0, rows: 0 };
      unmappedMap.set(uKey, {
        empresa: r.empresa,
        linhaDre: r.linhaDre,
        total: prev.total + r.valor,
        rows: prev.rows + 1,
      });
    } else {
      sums[bucket] = (sums[bucket] || 0) + r.valor;
    }

    const bKey = `${r.empresa}::${r.linhaDre}::${r.centroCusto}`;
    const bPrev = breakdownMap.get(bKey) || {
      empresa: r.empresa,
      linhaDre: r.linhaDre,
      natureza: effNat,
      centroCusto: r.centroCusto,
      centroCustoDesc: r.centroCustoDesc,
      opex: 0,
      capex: 0,
      total: 0,
      rowsCount: 0,
    };
    bPrev.opex += effNat === 'OPEX' ? r.valor : 0;
    bPrev.capex += effNat === 'CAPEX' ? r.valor : 0;
    bPrev.total += r.valor;
    bPrev.rowsCount += 1;
    bPrev.natureza =
      Math.abs(bPrev.opex) > 0.01 && Math.abs(bPrev.capex) > 0.01
        ? 'OPEX + CAPEX'
        : Math.abs(bPrev.capex) > 0.01
          ? 'CAPEX'
          : 'OPEX';
    breakdownMap.set(bKey, bPrev);
  }

  // Consolida rateio da Holding entre Vtal, Nio e Tecto (com segregação OPEX vs CAPEX)
  const csPairs = {
    VTAL_NIO: { total: 0, negAbs: 0 },
    VTAL_TECTO: { total: 0, negAbs: 0 },
    NIO_TECTO: { total: 0, negAbs: 0 },
    NIO_VTAL: { total: 0, negAbs: 0 },
  };

  for (const c of filteredCs) {
    const lk = normKey(c.linhaDre);
    if (lk && !lk.includes('rateio') && !lk.includes('cost sharing') && !lk.includes('holding')) {
      continue;
    }

    let orig = c.origem;
    let dest = c.destino;
    const signedTransfer = c.valor;

    if (c.isSignedLeg && c.legOwner) {
      dest = c.legOwner;
      if (lk.includes('origem')) {
        const afterOrigem = lk.split('origem').pop() || '';
        const parsedOrig = parseCsEntity(afterOrigem);
        if (parsedOrig !== 'OTHER') orig = parsedOrig;
      } else if (c.legCounterparty) {
        orig = c.legCounterparty;
      }
    }

    const pairKey =
      orig === 'VTAL' && dest === 'NIO'
        ? 'VTAL_NIO'
        : orig === 'VTAL' && dest === 'TECTO'
          ? 'VTAL_TECTO'
          : orig === 'NIO' && dest === 'TECTO'
            ? 'NIO_TECTO'
            : orig === 'NIO' && dest === 'VTAL'
              ? 'NIO_VTAL'
              : null;

    if (!pairKey) continue;

    // Se a própria aba COST SHARING tiver coluna OPEX/CAPEX explícita no futuro, respeita
    if (c.natureza === 'OPEX' || c.natureza === 'CAPEX') {
      if (!natFilter || c.natureza === natFilter) {
        csPairs[pairKey].total += signedTransfer;
      }
    } else {
      csPairs[pairKey].total += signedTransfer;
      if (signedTransfer < 0) {
        csPairs[pairKey].negAbs += Math.abs(signedTransfer);
      }
    }
  }

  const pickCsVal = (pair: { total: number; negAbs: number }) => {
    if (!natFilter) return pair.total;
    if (pair.negAbs > 0) {
      if (natFilter === 'CAPEX') return pair.negAbs;
      return pair.total - pair.negAbs;
    }
    return pair.total;
  };

  const csVtalToNio = pickCsVal(csPairs.VTAL_NIO);
  const csVtalToTecto = pickCsVal(csPairs.VTAL_TECTO);
  const csNioToTecto = pickCsVal(csPairs.NIO_TECTO);
  const csNioToVtal = pickCsVal(csPairs.NIO_VTAL);

  const showVtalCs = !empFilterEntity || empFilterEntity === 'VTAL';
  const showNioCs = !empFilterEntity || empFilterEntity === 'NIO';
  const showTectoCs = !empFilterEntity || empFilterEntity === 'TECTO';

  const vtalCsOutNio = showVtalCs ? -csVtalToNio : 0;
  const vtalCsOutTecto = showVtalCs ? -csVtalToTecto : 0;
  const vtalCsInNio = showVtalCs ? csNioToVtal : 0;

  const nioCsOutVtal = showNioCs ? -csNioToVtal : 0;
  const nioCsOutTecto = showNioCs ? -csNioToTecto : 0;
  const nioCsInVtal = showNioCs ? csVtalToNio : 0;

  const tectoCsInVtal = showTectoCs ? csVtalToTecto : 0;
  const tectoCsInNio = showTectoCs ? csNioToTecto : 0;

  const vtalHoldingTotal = sums.VTAL_OVERHEAD + vtalCsOutNio + vtalCsOutTecto + vtalCsInNio;
  const globenetTotal =
    sums.VTAL_GLOBENET_ENG + sums.VTAL_GLOBENET_COM + sums.VTAL_GLOBENET_OH + sums.VTAL_GLOBENET_OUTROS;
  const b2bTotal = sums.VTAL_B2B_VTAL + sums.VTAL_B2B_UM_TELECOM;
  const vtalBoardTotal =
    vtalHoldingTotal +
    sums.VTAL_ENG +
    sums.VTAL_COMERCIAL +
    sums.VTAL_OUTROS +
    globenetTotal +
    b2bTotal +
    sums.VTAL_MOBILE;

  const nioHoldingTotal = sums.NIO_OVERHEAD + nioCsOutVtal + nioCsOutTecto + nioCsInVtal;
  const nioBoardTotal = nioHoldingTotal + sums.NIO_NEGOCIOS;

  const tectoHoldingTotal = sums.TECTO_OVERHEAD + tectoCsInVtal + tectoCsInNio;
  const tectoBoardTotal = tectoHoldingTotal + sums.TECTO_NEGOCIOS;

  const costSharingLiquido =
    vtalCsOutNio +
    vtalCsOutTecto +
    vtalCsInNio +
    nioCsOutVtal +
    nioCsOutTecto +
    nioCsInVtal +
    tectoCsInVtal +
    tectoCsInNio;

  const diferenca = totalGrupoRazao - (vtalBoardTotal + nioBoardTotal + tectoBoardTotal);

  return {
    hasDataset: true,
    meta: dataset.meta,
    options: {
      empresas,
      costCenters,
      months,
    },
    quadro: {
      totalGrupoRazao,
      vtalGrupo: vtalBoardTotal,
      nioGrupo: nioBoardTotal,
      tectoGrupo: tectoBoardTotal,
      diferenca,
      costSharingLiquido,
      ccSemLinhaDre: sums.UNMAPPED,

      vtal: {
        total: vtalBoardTotal,
        holding: {
          total: vtalHoldingTotal,
          overheadVtal: sums.VTAL_OVERHEAD,
          csOutNio: vtalCsOutNio,
          csOutTecto: vtalCsOutTecto,
          csInNio: vtalCsInNio,
        },
        engenhariaOperacao: sums.VTAL_ENG,
        comercial: sums.VTAL_COMERCIAL,
        outros: sums.VTAL_OUTROS,
        globenet: {
          total: globenetTotal,
          engenhariaOperacao: sums.VTAL_GLOBENET_ENG,
          comercial: sums.VTAL_GLOBENET_COM,
          overhead: sums.VTAL_GLOBENET_OH,
          outros: sums.VTAL_GLOBENET_OUTROS,
        },
        b2b: {
          total: b2bTotal,
          b2bVtal: sums.VTAL_B2B_VTAL,
          umTelecom: sums.VTAL_B2B_UM_TELECOM,
        },
        mobile: sums.VTAL_MOBILE,
      },

      nio: {
        total: nioBoardTotal,
        holding: {
          total: nioHoldingTotal,
          overheadNio: sums.NIO_OVERHEAD,
          csOutVtal: nioCsOutVtal,
          csOutTecto: nioCsOutTecto,
          csInVtal: nioCsInVtal,
        },
        negociosNio: sums.NIO_NEGOCIOS,
      },

      tecto: {
        total: tectoBoardTotal,
        holding: {
          total: tectoHoldingTotal,
          overheadTecto: sums.TECTO_OVERHEAD,
          csInVtal: tectoCsInVtal,
          csInNio: tectoCsInNio,
        },
        negociosTecto: sums.TECTO_NEGOCIOS,
      },

      opexTotal,
      capexTotal,
      distinctCcs: distinctCcs.size,
    },
    breakdown: Array.from(breakdownMap.values())
      .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
      .map((item) => ({
        key: `${item.empresa}::${item.linhaDre}::${item.centroCusto}`,
        ...item,
      })),
    unmappedLines: Array.from(unmappedMap.values()).sort((a, b) => Math.abs(b.total) - Math.abs(a.total)),
  };
}

export async function exportRhExcelBuffer(filters: RhFilterParams): Promise<Buffer> {
  const dash = getRhDashboardData(filters);
  if (!dash.hasDataset || !dash.quadro) {
    return buildFastXlsxBuffer(
      [{ Mensagem: 'Nenhuma base RH 2027 importada até o momento.' }],
      'Quadro_HR_2027'
    );
  }

  const dashOpex = getRhDashboardData({ ...filters, natureza: 'OPEX' });
  const dashCapex = getRhDashboardData({ ...filters, natureza: 'CAPEX' });

  const q = dash.quadro;
  const qOpex = dashOpex.quadro;
  const qCapex = dashCapex.quadro;
  const divisor = dash.meta?.sourceScaleIsReais ? 1_000_000 : 1;
  const fmtVal = (v: number | undefined) => Number((((v ?? 0) as number) / divisor).toFixed(2));

  const row = (bloco: string, empresa: string, linha: string, tot: number, opex?: number, capex?: number) => ({
    BLOCO: bloco,
    EMPRESA: empresa,
    LINHA: linha,
    OPEX_MM: fmtVal(opex),
    CAPEX_MM: fmtVal(capex),
    TOTAL_MM: fmtVal(tot),
  });

  const rowsForSheet: Record<string, unknown>[] = [
    row('Total Grupo (RAZAO)', 'Grupo', 'Total Grupo (RAZAO)', q.totalGrupoRazao, qOpex?.totalGrupoRazao, qCapex?.totalGrupoRazao),
    row('Total Grupo (RAZAO)', 'Vtal', 'Vtal (inclui Um Telecom no B2B)', q.vtalGrupo, qOpex?.vtalGrupo, qCapex?.vtalGrupo),
    row('Total Grupo (RAZAO)', 'Nio', 'Nio', q.nioGrupo, qOpex?.nioGrupo, qCapex?.nioGrupo),
    row('Total Grupo (RAZAO)', 'Tecto', 'Tecto', q.tectoGrupo, qOpex?.tectoGrupo, qCapex?.tectoGrupo),
    row('Conciliação', '-', 'Diferença (deve ser 0)', q.diferenca, qOpex?.diferenca, qCapex?.diferenca),
    row('Conciliação', '-', 'Cost sharing líquido (deve ser 0)', q.costSharingLiquido, qOpex?.costSharingLiquido, qCapex?.costSharingLiquido),
    row('Conciliação', '-', 'CC sem linha do DRE (deve ser 0)', q.ccSemLinhaDre, qOpex?.ccSemLinhaDre, qCapex?.ccSemLinhaDre),

    row('Abertura Vtal', 'Vtal', 'Holding', q.vtal.holding.total, qOpex?.vtal.holding.total, qCapex?.vtal.holding.total),
    row('Abertura Vtal', 'Vtal', 'Overhead Vtal', q.vtal.holding.overheadVtal, qOpex?.vtal.holding.overheadVtal, qCapex?.vtal.holding.overheadVtal),
    row('Abertura Vtal', 'Vtal', 'Cost Sharing ( > Nio)', q.vtal.holding.csOutNio, qOpex?.vtal.holding.csOutNio, qCapex?.vtal.holding.csOutNio),
    row('Abertura Vtal', 'Vtal', 'Cost Sharing ( > Tecto)', q.vtal.holding.csOutTecto, qOpex?.vtal.holding.csOutTecto, qCapex?.vtal.holding.csOutTecto),
    row('Abertura Vtal', 'Vtal', 'Cost Sharing ( < Nio)', q.vtal.holding.csInNio, qOpex?.vtal.holding.csInNio, qCapex?.vtal.holding.csInNio),
    row('Abertura Vtal', 'Vtal', 'Engenharia e Operação', q.vtal.engenhariaOperacao, qOpex?.vtal.engenhariaOperacao, qCapex?.vtal.engenhariaOperacao),
    row('Abertura Vtal', 'Vtal', 'Comercial', q.vtal.comercial, qOpex?.vtal.comercial, qCapex?.vtal.comercial),
    row('Abertura Vtal', 'Vtal', 'Outros', q.vtal.outros, qOpex?.vtal.outros, qCapex?.vtal.outros),
    row('Abertura Vtal', 'Vtal', 'Globenet', q.vtal.globenet.total, qOpex?.vtal.globenet.total, qCapex?.vtal.globenet.total),
    row('Abertura Vtal', 'Vtal', 'Globenet · Engenharia e Operação', q.vtal.globenet.engenhariaOperacao, qOpex?.vtal.globenet.engenhariaOperacao, qCapex?.vtal.globenet.engenhariaOperacao),
    row('Abertura Vtal', 'Vtal', 'Globenet · Comercial', q.vtal.globenet.comercial, qOpex?.vtal.globenet.comercial, qCapex?.vtal.globenet.comercial),
    row('Abertura Vtal', 'Vtal', 'Globenet · Overhead', q.vtal.globenet.overhead, qOpex?.vtal.globenet.overhead, qCapex?.vtal.globenet.overhead),
    row('Abertura Vtal', 'Vtal', 'Globenet · Outros', q.vtal.globenet.outros, qOpex?.vtal.globenet.outros, qCapex?.vtal.globenet.outros),
    row('Abertura Vtal', 'Vtal', '* B2B', q.vtal.b2b.total, qOpex?.vtal.b2b.total, qCapex?.vtal.b2b.total),
    row('Abertura Vtal', 'Vtal', 'B2B Vtal', q.vtal.b2b.b2bVtal, qOpex?.vtal.b2b.b2bVtal, qCapex?.vtal.b2b.b2bVtal),
    row('Abertura Vtal', 'Vtal', 'Um Telecom', q.vtal.b2b.umTelecom, qOpex?.vtal.b2b.umTelecom, qCapex?.vtal.b2b.umTelecom),
    row('Abertura Vtal', 'Vtal', '* Mobile', q.vtal.mobile, qOpex?.vtal.mobile, qCapex?.vtal.mobile),

    row('Abertura Nio', 'Nio', 'Holding', q.nio.holding.total, qOpex?.nio.holding.total, qCapex?.nio.holding.total),
    row('Abertura Nio', 'Nio', 'Overhead Nio', q.nio.holding.overheadNio, qOpex?.nio.holding.overheadNio, qCapex?.nio.holding.overheadNio),
    row('Abertura Nio', 'Nio', 'Cost Sharing ( > Vtal)', q.nio.holding.csOutVtal, qOpex?.nio.holding.csOutVtal, qCapex?.nio.holding.csOutVtal),
    row('Abertura Nio', 'Nio', 'Cost Sharing ( > Tecto)', q.nio.holding.csOutTecto, qOpex?.nio.holding.csOutTecto, qCapex?.nio.holding.csOutTecto),
    row('Abertura Nio', 'Nio', 'Cost Sharing ( < Vtal)', q.nio.holding.csInVtal, qOpex?.nio.holding.csInVtal, qCapex?.nio.holding.csInVtal),
    row('Abertura Nio', 'Nio', 'Negócios Nio', q.nio.negociosNio, qOpex?.nio.negociosNio, qCapex?.nio.negociosNio),

    row('Abertura Tecto', 'Tecto', 'Holding', q.tecto.holding.total, qOpex?.tecto.holding.total, qCapex?.tecto.holding.total),
    row('Abertura Tecto', 'Tecto', 'Overhead Tecto', q.tecto.holding.overheadTecto, qOpex?.tecto.holding.overheadTecto, qCapex?.tecto.holding.overheadTecto),
    row('Abertura Tecto', 'Tecto', 'Cost Sharing ( < Vtal)', q.tecto.holding.csInVtal, qOpex?.tecto.holding.csInVtal, qCapex?.tecto.holding.csInVtal),
    row('Abertura Tecto', 'Tecto', 'Cost Sharing ( < Nio)', q.tecto.holding.csInNio, qOpex?.tecto.holding.csInNio, qCapex?.tecto.holding.csInNio),
    row('Abertura Tecto', 'Tecto', 'Negócios Tecto', q.tecto.negociosTecto, qOpex?.tecto.negociosTecto, qCapex?.tecto.negociosTecto),
  ];

  return buildFastXlsxBuffer(rowsForSheet, 'Quadro_HR_Budget_2027');
}
