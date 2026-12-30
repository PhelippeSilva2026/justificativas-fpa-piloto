import ExcelJS from 'exceljs';
import type {
  LtvCacChannelBlock,
  LtvCacFpaBlock,
  LtvExecutiveDashboardData,
} from '../src/types/ltv';

const YEAR_2026_MONTHS = [
  { key: '202601', label: 'Jan/26' },
  { key: '202602', label: 'Fev/26' },
  { key: '202603', label: 'Mar/26' },
  { key: '202604', label: 'Abr/26' },
  { key: '202605', label: 'Mai/26' },
  { key: '202606', label: 'Jun/26' },
  { key: '202607', label: 'Jul/26' },
  { key: '202608', label: 'Ago/26' },
  { key: '202609', label: 'Set/26' },
  { key: '202610', label: 'Out/26' },
  { key: '202611', label: 'Nov/26' },
  { key: '202612', label: 'Dez/26' },
];

const C = {
  bannerBg: 'FFEAF3EE',
  bannerText: 'FF15362C',
  bannerBorder: 'FFBFD3C8',
  headerBg: 'FF15362C',
  headerBorder: 'FF295749',
  headerText: 'FFFFFFFF',
  groupBg: 'FFF2F7F4',
  groupText: 'FF17392E',
  softBg: 'FFECF3EF',
  subgroupBg: 'FFE2EFE8',
  subtotalBg: 'FFCBE3D6',
  subtotalText: 'FF123026',
  subtotalBorder: 'FF76A88F',
  totalBg: 'FF1E6B4B',
  totalText: 'FFFFFFFF',
  totalBorder: 'FF145037',
  detailText: 'FF2F4039',
  greenText: 'FF1E6B42',
  cellBorder: 'FFDDE7E1',
  mutedText: 'FF456358',
};

const FONT_NAME = 'Calibri';

const FMT_INT = '#,##0;(#,##0);"-"';
const FMT_RS = '#,##0;(#,##0);"-"';
const FMT_DEC2 = '#,##0.00;(#,##0.00);"-"';

const cleanNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const toPositiveCost = (v: unknown): number => {
  const n = cleanNum(v);
  return n === 0 ? 0 : -n;
};

const fillSolid = (argb: string): ExcelJS.Fill => ({
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb },
});

function styleRowCells(
  row: ExcelJS.Row,
  totalCols: number,
  opts: {
    bg?: string;
    fg?: string;
    bold?: boolean;
    italic?: boolean;
    size?: number;
    borderTop?: { style: ExcelJS.BorderStyle; color: string };
    borderBottom?: { style: ExcelJS.BorderStyle; color: string };
    borderSide?: string;
    numFmt?: string;
    height?: number;
    indent?: number;
  }
) {
  if (opts.height) row.height = opts.height;
  for (let c = 1; c <= totalCols; c++) {
    const cell = row.getCell(c);
    if (opts.bg) cell.fill = fillSolid(opts.bg);
    cell.font = {
      name: FONT_NAME,
      size: opts.size ?? 10,
      bold: Boolean(opts.bold),
      italic: Boolean(opts.italic),
      color: { argb: opts.fg ?? C.detailText },
    };
    const sideColor = opts.borderSide ?? C.cellBorder;
    cell.border = {
      top: opts.borderTop
        ? { style: opts.borderTop.style, color: { argb: opts.borderTop.color } }
        : { style: 'thin', color: { argb: sideColor } },
      bottom: opts.borderBottom
        ? { style: opts.borderBottom.style, color: { argb: opts.borderBottom.color } }
        : { style: 'thin', color: { argb: sideColor } },
      left: { style: 'thin', color: { argb: sideColor } },
      right: { style: 'thin', color: { argb: sideColor } },
    };
    if (c === 1) {
      cell.alignment = { vertical: 'middle', horizontal: 'left', indent: opts.indent ?? 0 };
    } else if (c === 2) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      if (opts.numFmt) cell.numFmt = opts.numFmt;
    }
  }
}

export async function buildLtvSingleSheetExcelBuffer(
  data: LtvExecutiveDashboardData
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Life Time Value';
  wb.created = new Date();

  const ws = wb.addWorksheet('Life Time Value', {
    views: [{ showGridLines: false }],
    properties: {
      defaultRowHeight: 20,
    },
  });

  const FIRST_DATA_COL = 3; // C
  const LAST_COL = FIRST_DATA_COL + YEAR_2026_MONTHS.length - 1; // N (14)

  ws.getColumn(1).width = 40;
  ws.getColumn(2).width = 11;
  for (let i = 0; i < YEAR_2026_MONTHS.length; i++) {
    ws.getColumn(FIRST_DATA_COL + i).width = 14.5;
  }

  let r = 1;

  const addBlankRow = (height = 12) => {
    const row = ws.getRow(r++);
    row.height = height;
  };

  const addPageTitle = () => {
    ws.mergeCells(r, 1, r, LAST_COL);
    const row = ws.getRow(r);
    row.height = 32;
    const cell = row.getCell(1);
    cell.value = 'Life Time Value';
    cell.font = { name: FONT_NAME, size: 18, bold: true, color: { argb: C.bannerText } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    r++;

    ws.mergeCells(r, 1, r, LAST_COL);
    const noteTopRow = ws.getRow(r);
    noteTopRow.height = 20;
    const noteTopCell = noteTopRow.getCell(1);
    noteTopCell.value = 'Dezembro em fechamento';
    noteTopCell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF92400E' } };
    noteTopCell.alignment = { vertical: 'middle', horizontal: 'left' };
    r++;

    addBlankRow(10);
  };

  const addSectionBanner = (title: string) => {
    ws.mergeCells(r, 1, r, LAST_COL);
    const row = ws.getRow(r);
    row.height = 28;
    for (let c = 1; c <= LAST_COL; c++) {
      const cell = row.getCell(c);
      cell.fill = fillSolid(C.bannerBg);
      const border: Partial<ExcelJS.Borders> = {
        top: { style: 'medium', color: { argb: C.bannerBorder } },
        bottom: { style: 'thin', color: { argb: C.bannerBorder } },
      };
      if (c === 1) border.left = { style: 'medium', color: { argb: C.bannerBorder } };
      if (c === LAST_COL) border.right = { style: 'medium', color: { argb: C.bannerBorder } };
      cell.border = border;
    }
    const titleCell = row.getCell(1);
    titleCell.value = title;
    titleCell.font = { name: FONT_NAME, size: 13, bold: true, color: { argb: C.bannerText } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    r++;
    addBlankRow(8);
  };

  const addSubgroupBanner = (title: string) => {
    ws.mergeCells(r, 1, r, LAST_COL);
    const row = ws.getRow(r);
    row.height = 24;
    for (let c = 1; c <= LAST_COL; c++) {
      const cell = row.getCell(c);
      cell.fill = fillSolid(C.subgroupBg);
      const border: Partial<ExcelJS.Borders> = {
        top: { style: 'thin', color: { argb: C.bannerBorder } },
        bottom: { style: 'thin', color: { argb: C.bannerBorder } },
      };
      if (c === 1) border.left = { style: 'thick', color: { argb: C.totalBg } };
      if (c === LAST_COL) border.right = { style: 'thin', color: { argb: C.bannerBorder } };
      cell.border = border;
    }
    const cell = row.getCell(1);
    cell.value = title;
    cell.font = { name: FONT_NAME, size: 11.5, bold: true, color: { argb: C.bannerText } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    r++;
    addBlankRow(6);
  };

  const addTableHeader = (label: string, unitLabel = 'Unit') => {
    const row = ws.getRow(r);
    row.getCell(1).value = label;
    row.getCell(2).value = unitLabel;
    YEAR_2026_MONTHS.forEach((m, idx) => {
      row.getCell(FIRST_DATA_COL + idx).value = m.label;
    });
    styleRowCells(row, LAST_COL, {
      bg: C.headerBg,
      fg: C.headerText,
      bold: true,
      size: 10,
      borderSide: C.headerBorder,
      height: 24,
    });
    r++;
  };

  // ==================== TÍTULO ====================
  addPageTitle();

  // ==================== 1. CUSTO DE SERVIR ====================
  addSectionBanner('1. Custo de Servir');
  addTableHeader('Financial Model Nio', 'Unit');

  const cs = data.custoServir;
  const cosLines = cs.lines.filter((l) => l.includedInCos);
  const contentLine = cs.lines.find((l) => !l.includedInCos);

  // AOP (HC)
  {
    const row = ws.getRow(r++);
    row.getCell(1).value = 'AOP (HC)';
    row.getCell(2).value = 'HC';
    YEAR_2026_MONTHS.forEach((m, idx) => {
      row.getCell(FIRST_DATA_COL + idx).value = Math.round(cleanNum(cs.aopByMonth[m.key]));
    });
    styleRowCells(row, LAST_COL, {
      bg: C.softBg,
      fg: C.groupText,
      bold: true,
      numFmt: FMT_INT,
      height: 21,
    });
    row.getCell(2).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: C.mutedText } };
  }

  // Valores absolutos (R$) positivos
  for (const line of cosLines) {
    const row = ws.getRow(r++);
    row.getCell(1).value = line.label;
    row.getCell(2).value = 'R$';
    YEAR_2026_MONTHS.forEach((m, idx) => {
      row.getCell(FIRST_DATA_COL + idx).value = Math.round(toPositiveCost(line.byMonthValue[m.key]));
    });
    styleRowCells(row, LAST_COL, {
      bg: 'FFFFFFFF',
      fg: C.groupText,
      numFmt: FMT_RS,
      height: 20,
    });
    row.getCell(2).font = { name: FONT_NAME, size: 9, color: { argb: C.mutedText } };
    if (line.id === 'fee') {
      YEAR_2026_MONTHS.forEach((m, idx) => {
        if (toPositiveCost(line.byMonthValue[m.key]) < 0) {
          row.getCell(FIRST_DATA_COL + idx).font = {
            name: FONT_NAME,
            size: 10,
            color: { argb: C.greenText },
          };
        }
      });
    }
  }

  // COS Total (R$ mn)
  {
    const row = ws.getRow(r++);
    row.getCell(1).value = 'COS';
    row.getCell(2).value = 'R$ mn';
    YEAR_2026_MONTHS.forEach((m, idx) => {
      row.getCell(FIRST_DATA_COL + idx).value =
        Math.round((toPositiveCost(cs.cosByMonthValue[m.key]) / 1e6) * 100) / 100;
    });
    styleRowCells(row, LAST_COL, {
      bg: C.subtotalBg,
      fg: C.subtotalText,
      bold: true,
      numFmt: FMT_DEC2,
      borderTop: { style: 'medium', color: C.subtotalBorder },
      borderSide: 'FF9FC3AF',
      height: 22,
    });
    row.getCell(2).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: 'FF1D523E' } };
  }

  // COS Unit (R$/HC)
  {
    const row = ws.getRow(r++);
    row.getCell(1).value = 'COS Unit';
    row.getCell(2).value = 'R$/HC';
    YEAR_2026_MONTHS.forEach((m, idx) => {
      row.getCell(FIRST_DATA_COL + idx).value =
        Math.round(toPositiveCost(cs.cosByMonthUnitHc[m.key]) * 100) / 100;
    });
    styleRowCells(row, LAST_COL, {
      bg: C.totalBg,
      fg: C.totalText,
      bold: true,
      numFmt: FMT_DEC2,
      borderTop: { style: 'thin', color: C.totalBorder },
      borderSide: 'FF2E7D5C',
      height: 23,
    });
    row.getCell(2).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: 'FFD3EFE2' } };
  }

  // Unitário por linha (R$/HC)
  for (const line of cosLines) {
    const row = ws.getRow(r++);
    row.getCell(1).value = line.label;
    row.getCell(2).value = 'R$/HC';
    YEAR_2026_MONTHS.forEach((m, idx) => {
      row.getCell(FIRST_DATA_COL + idx).value =
        Math.round(toPositiveCost(line.byMonthUnitHc[m.key]) * 100) / 100;
    });
    styleRowCells(row, LAST_COL, {
      bg: 'FFFFFFFF',
      fg: C.detailText,
      numFmt: FMT_DEC2,
      indent: 1,
      height: 20,
    });
    row.getCell(2).font = { name: FONT_NAME, size: 9, color: { argb: C.mutedText } };
    if (line.id === 'fee') {
      YEAR_2026_MONTHS.forEach((m, idx) => {
        if (toPositiveCost(line.byMonthUnitHc[m.key]) < 0) {
          row.getCell(FIRST_DATA_COL + idx).font = {
            name: FONT_NAME,
            size: 10,
            color: { argb: C.greenText },
          };
        }
      });
    }
  }

  // Content Acquisition
  if (contentLine) {
    const rowMn = ws.getRow(r++);
    rowMn.getCell(1).value = 'Content Acquisition';
    rowMn.getCell(2).value = 'R$ mn';
    YEAR_2026_MONTHS.forEach((m, idx) => {
      rowMn.getCell(FIRST_DATA_COL + idx).value =
        Math.round((toPositiveCost(contentLine.byMonthValue[m.key]) / 1e6) * 100) / 100;
    });
    styleRowCells(rowMn, LAST_COL, {
      bg: C.softBg,
      fg: C.groupText,
      bold: true,
      numFmt: FMT_DEC2,
      borderTop: { style: 'medium', color: C.bannerBorder },
      height: 21,
    });
    rowMn.getCell(2).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: C.mutedText } };

    const rowUnit = ws.getRow(r++);
    rowUnit.getCell(1).value = 'Content Acquisition';
    rowUnit.getCell(2).value = 'R$/HC';
    YEAR_2026_MONTHS.forEach((m, idx) => {
      rowUnit.getCell(FIRST_DATA_COL + idx).value =
        Math.round(toPositiveCost(contentLine.byMonthUnitHc[m.key]) * 100) / 100;
    });
    styleRowCells(rowUnit, LAST_COL, {
      bg: 'FFFFFFFF',
      fg: C.detailText,
      numFmt: FMT_DEC2,
      indent: 1,
      height: 20,
    });
    rowUnit.getCell(2).font = { name: FONT_NAME, size: 9, color: { argb: C.mutedText } };
  }

  addBlankRow(14);

  // ==================== BLOCO THAB (somente valores, mesmo layout) ====================
  addTableHeader('Financial Model Nio (Thab)', 'Unit');
  const THAB_IMPOSTO = 0.0925;
  const THAB_BRUTO = 532.24;
  const THAB_PIS_IMP = Math.round(THAB_BRUTO * THAB_IMPOSTO * 100) / 100; // 49.23
  const THAB_LIQUIDO = Math.round((THAB_BRUTO - THAB_PIS_IMP) * 100) / 100; // 483.01
  const THAB_BASE_REC = -0.2;
  const THAB_ALIQ_REC = -0.0925;
  const THAB_RECUP = Math.round(-THAB_BRUTO * THAB_BASE_REC * THAB_ALIQ_REC * 100) / 100; // -9.85
  const THAB_BRUTO_REC = Math.round((THAB_BRUTO + THAB_RECUP) * 100) / 100; // 522.39
  const THAB_SERVICES = 305.0;
  const THAB_MATERIALS = 85.0;
  const THAB_ONT = Math.round((THAB_BRUTO_REC - THAB_SERVICES - THAB_MATERIALS) * 100) / 100; // 132.39

  const addThabRow = (
    label: string,
    unit: string,
    value: number,
    opts: Parameters<typeof styleRowCells>[2] & { indentLevel?: number }
  ) => {
    const row = ws.getRow(r++);
    if (opts.indentLevel) row.outlineLevel = opts.indentLevel;
    row.getCell(1).value = label;
    row.getCell(2).value = unit;
    YEAR_2026_MONTHS.forEach((_m, idx) => {
      row.getCell(FIRST_DATA_COL + idx).value = value;
    });
    styleRowCells(row, LAST_COL, { ...opts, numFmt: FMT_DEC2 });
  };

  addThabRow('Thab Liquido', 'R$', THAB_LIQUIDO, {
    bg: C.softBg,
    fg: C.groupText,
    bold: true,
    height: 21,
  });
  addThabRow('Pis / Cofins imposto', 'R$', THAB_PIS_IMP, {
    bg: 'FFFFFFFF',
    fg: C.groupText,
    height: 20,
  });
  addThabRow('Imposto', '%', THAB_IMPOSTO, {
    bg: 'FFFAFBF9',
    fg: C.mutedText,
    italic: true,
    indent: 2,
    height: 19,
  });
  addThabRow('Thab Bruto', 'R$', THAB_BRUTO, {
    bg: C.subtotalBg,
    fg: C.subtotalText,
    bold: true,
    borderTop: { style: 'medium', color: C.subtotalBorder },
    borderSide: 'FF9FC3AF',
    height: 22,
  });
  addThabRow('Recuperação Pis / Cofins', 'R$', THAB_RECUP, {
    bg: 'FFFFFFFF',
    fg: C.greenText,
    height: 20,
  });
  addThabRow('% Base p/Recuperação de PIS/COFINS', '%', THAB_BASE_REC, {
    bg: 'FFFAFBF9',
    fg: C.mutedText,
    italic: true,
    indent: 2,
    height: 19,
  });
  addThabRow('PIS/COFINS Regime não cumulativo', '%', THAB_ALIQ_REC, {
    bg: 'FFFAFBF9',
    fg: C.mutedText,
    italic: true,
    indent: 2,
    height: 19,
  });
  addThabRow('Thab Bruto C/ Recuperação', 'R$', THAB_BRUTO_REC, {
    bg: C.softBg,
    fg: C.groupText,
    bold: true,
    height: 21,
  });
  addThabRow('Services', 'R$', THAB_SERVICES, {
    bg: 'FFFFFFFF',
    fg: C.groupText,
    bold: true,
    height: 20,
  });
  addThabRow('Materials', 'R$', THAB_MATERIALS, {
    bg: 'FFFFFFFF',
    fg: C.groupText,
    bold: true,
    height: 20,
  });
  addThabRow('ONT', 'R$', THAB_ONT, {
    bg: 'FFFFFFFF',
    fg: C.groupText,
    bold: true,
    height: 20,
  });

  addBlankRow(18);

  // ==================== 2. CAC — CUSTO DE AQUISIÇÃO DO CLIENTE ====================
  addSectionBanner('2. CAC — Custo de Aquisição do Cliente');

  const writeChannelSection = (
    title: string,
    unitLabel: string,
    block: LtvCacChannelBlock,
    mode: 'qtd' | 'valor' | 'unit'
  ) => {
    addTableHeader(title, unitLabel);
    const numFmt = mode === 'qtd' ? FMT_INT : mode === 'valor' ? FMT_RS : FMT_DEC2;
    const roundVal = (v: number) =>
      mode === 'unit' ? Math.round(cleanNum(v) * 100) / 100 : Math.round(cleanNum(v));

    for (const g of block.groups) {
      const hasMultipleChildren =
        g.children.length > 1 ||
        (g.children.length === 1 && g.children[0].canalNovo !== g.canalAgrupado);

      const gRow = ws.getRow(r++);
      gRow.getCell(1).value = g.canalAgrupado;
      gRow.getCell(2).value = unitLabel;
      YEAR_2026_MONTHS.forEach((m, idx) => {
        const raw =
          mode === 'qtd'
            ? g.byMonthQtd[m.key]
            : mode === 'valor'
              ? g.byMonthValue[m.key]
              : g.byMonthUnit[m.key];
        gRow.getCell(FIRST_DATA_COL + idx).value = roundVal(cleanNum(raw));
      });
      styleRowCells(gRow, LAST_COL, {
        bg: C.groupBg,
        fg: C.groupText,
        bold: true,
        numFmt,
        indent: 0,
        height: 21,
      });
      gRow.getCell(2).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: C.mutedText } };

      if (hasMultipleChildren) {
        for (const c of g.children) {
          const cRow = ws.getRow(r++);
          cRow.getCell(1).value = c.canalNovo;
          cRow.getCell(2).value = unitLabel;
          YEAR_2026_MONTHS.forEach((m, idx) => {
            const raw =
              mode === 'qtd'
                ? c.byMonthQtd[m.key]
                : mode === 'valor'
                  ? c.byMonthValue[m.key]
                  : c.byMonthUnit[m.key];
            cRow.getCell(FIRST_DATA_COL + idx).value = roundVal(cleanNum(raw));
          });
          styleRowCells(cRow, LAST_COL, {
            bg: 'FFFFFFFF',
            fg: C.detailText,
            numFmt,
            indent: 2,
            height: 19,
          });
          cRow.getCell(2).font = { name: FONT_NAME, size: 8.5, color: { argb: C.mutedText } };
        }
      }
    }

    // Total Geral ex - INORGÂNICO (M&A)
    {
      const row = ws.getRow(r++);
      row.getCell(1).value = 'Total Geral ex - INORGÂNICO (M&A)';
      row.getCell(2).value = unitLabel;
      YEAR_2026_MONTHS.forEach((m, idx) => {
        const raw =
          mode === 'qtd'
            ? block.byMonthQtdExMa[m.key]
            : mode === 'valor'
              ? block.groups
                  .filter((g) => !g.isInorganic)
                  .reduce((s, g) => s + cleanNum(g.byMonthValue[m.key]), 0)
              : block.byMonthUnitExMa[m.key];
        row.getCell(FIRST_DATA_COL + idx).value = roundVal(cleanNum(raw));
      });
      styleRowCells(row, LAST_COL, {
        bg: C.subtotalBg,
        fg: C.subtotalText,
        bold: true,
        numFmt,
        borderTop: { style: 'medium', color: C.subtotalBorder },
        borderSide: 'FF9FC3AF',
        height: 22,
      });
      row.getCell(2).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: 'FF1D523E' } };
    }

    // Total Geral
    {
      const row = ws.getRow(r++);
      row.getCell(1).value = 'Total Geral';
      row.getCell(2).value = unitLabel;
      YEAR_2026_MONTHS.forEach((m, idx) => {
        const raw =
          mode === 'qtd'
            ? block.byMonthQtdTotal[m.key]
            : mode === 'valor'
              ? block.byMonthValueTotal[m.key]
              : block.byMonthUnitTotal[m.key];
        row.getCell(FIRST_DATA_COL + idx).value = roundVal(cleanNum(raw));
      });
      styleRowCells(row, LAST_COL, {
        bg: C.totalBg,
        fg: C.totalText,
        bold: true,
        numFmt,
        borderTop: { style: 'thin', color: C.totalBorder },
        borderSide: 'FF2E7D5C',
        height: 23,
      });
      row.getCell(2).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: 'FFD3EFE2' } };
    }
  };

  // Gross Adds único no topo
  writeChannelSection('GROSS ADDS (Base única CAC)', 'QTD', data.cac.comissao, 'qtd');
  addBlankRow(14);

  // Comissão (Base Gerencial)
  addSubgroupBanner('Comissão');
  writeChannelSection('DESPESA COMISSÃO (R$)', 'R$', data.cac.comissao, 'valor');
  addBlankRow(12);
  writeChannelSection('UNITÁRIO COMISSÃO (R$/Gross)', 'R$/Gross', data.cac.comissao, 'unit');
  addBlankRow(16);

  // Mídia digital (Base Gerencial)
  addSubgroupBanner('Mídia digital');
  writeChannelSection('INVESTIMENTO MÍDIA DIGITAL (R$)', 'R$', data.cac.midia, 'valor');
  addBlankRow(12);
  writeChannelSection('UNITÁRIO MÍDIA DIGITAL (R$/Gross)', 'R$/Gross', data.cac.midia, 'unit');
  addBlankRow(16);

  // Blocos FP&A: Advertising / Marketing, Field Marketing, Brand Building
  const writeFpaBlock = (blk: LtvCacFpaBlock) => {
    addSubgroupBanner(blk.label);
    addTableHeader(`DESPESA ${blk.label.toUpperCase()} (R$)`, 'R$');

    const totRow = ws.getRow(r++);
    totRow.getCell(1).value = `Total ${blk.label} (R$)`;
    totRow.getCell(2).value = 'R$';
    YEAR_2026_MONTHS.forEach((m, idx) => {
      totRow.getCell(FIRST_DATA_COL + idx).value = Math.round(toPositiveCost(blk.byMonthValue[m.key]));
    });
    styleRowCells(totRow, LAST_COL, {
      bg: C.totalBg,
      fg: C.totalText,
      bold: true,
      numFmt: FMT_RS,
      borderTop: { style: 'thin', color: C.totalBorder },
      borderSide: 'FF2E7D5C',
      height: 23,
    });
    totRow.getCell(2).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: 'FFD3EFE2' } };

    for (const b of blk.breakdown) {
      const bRow = ws.getRow(r++);
      bRow.getCell(1).value = b.classificacaoFpa;
      bRow.getCell(2).value = 'R$';
      YEAR_2026_MONTHS.forEach((m, idx) => {
        bRow.getCell(FIRST_DATA_COL + idx).value = Math.round(toPositiveCost(b.byMonth[m.key]));
      });
      styleRowCells(bRow, LAST_COL, {
        bg: 'FFFFFFFF',
        fg: C.detailText,
        numFmt: FMT_RS,
        indent: 2,
        height: 19,
      });
      bRow.getCell(2).font = { name: FONT_NAME, size: 8.5, color: { argb: C.mutedText } };
    }

    addBlankRow(12);
    addTableHeader(`UNITÁRIO ${blk.label.toUpperCase()} (R$/Gross)`, 'R$/Gross');

    {
      const row = ws.getRow(r++);
      row.getCell(1).value = 'Unitário ex - INORGÂNICO (R$/Gross)';
      row.getCell(2).value = 'R$/Gross';
      YEAR_2026_MONTHS.forEach((m, idx) => {
        row.getCell(FIRST_DATA_COL + idx).value =
          Math.round(toPositiveCost(blk.byMonthUnitExMa[m.key]) * 100) / 100;
      });
      styleRowCells(row, LAST_COL, {
        bg: C.subtotalBg,
        fg: C.subtotalText,
        bold: true,
        numFmt: FMT_DEC2,
        height: 22,
        borderSide: 'FF9FC3AF',
      });
      row.getCell(2).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: 'FF1D523E' } };
    }

    {
      const row = ws.getRow(r++);
      row.getCell(1).value = 'Unitário Total Geral (R$/Gross)';
      row.getCell(2).value = 'R$/Gross';
      YEAR_2026_MONTHS.forEach((m, idx) => {
        row.getCell(FIRST_DATA_COL + idx).value =
          Math.round(toPositiveCost(blk.byMonthUnitTotal[m.key]) * 100) / 100;
      });
      styleRowCells(row, LAST_COL, {
        bg: C.totalBg,
        fg: C.totalText,
        bold: true,
        numFmt: FMT_DEC2,
        borderTop: { style: 'thin', color: C.totalBorder },
        borderSide: 'FF2E7D5C',
        height: 23,
      });
      row.getCell(2).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: 'FFD3EFE2' } };
    }

    addBlankRow(16);
  };

  writeFpaBlock(data.cac.advertising);
  writeFpaBlock(data.cac.field_marketing);
  writeFpaBlock(data.cac.brand_building);

  ws.pageSetup = {
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
  };

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
