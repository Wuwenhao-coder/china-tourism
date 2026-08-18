import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildPricingWorkbook } from '../../../src/renderer/export/excel/buildPricingWorkbook';
import { FIXTURE_EXPORT_INPUT } from '../../fixtures/exportInput';

const SHEET_NAMES = [
  '产品与版本信息',
  '三季成本明细',
  '人数档盈亏',
  '三季对比',
  '多平台多币种报价',
  '核价参数'
] as const;

async function loadExportedWorkbook(
  input = structuredClone(FIXTURE_EXPORT_INPUT)
): Promise<ExcelJS.Workbook> {
  const bytes = await buildPricingWorkbook(input);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes) as never);
  return workbook;
}

describe('buildPricingWorkbook', () => {
  it('creates the six required auditable sheets with frozen headers and bounded styles', async () => {
    const workbook = await loadExportedWorkbook();

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(SHEET_NAMES);
    for (const sheet of workbook.worksheets) {
      expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
      expect(sheet.getRow(1).font.bold).toBe(true);
      expect(sheet.getColumn(1).width).toBeGreaterThanOrEqual(14);
      expect(sheet.getColumn(sheet.columnCount).width).toBeLessThanOrEqual(24);
    }

    for (const name of ['三季成本明细', '人数档盈亏', '三季对比', '多平台多币种报价']) {
      expect(workbook.getWorksheet(name)!.autoFilter).toEqual(name === '三季成本明细'
        ? 'A1:H1'
        : name === '人数档盈亏'
          ? 'A1:E1'
          : name === '三季对比'
            ? 'A1:E1'
            : 'A1:G1');
    }
  });

  it('writes product and selected immutable version fields including an Excel date', async () => {
    const workbook = await loadExportedWorkbook();
    const sheet = workbook.getWorksheet('产品与版本信息')!;

    expect(sheet.getSheetValues().slice(1)).toEqual([
      [undefined, '产品名称', '上海市区精品一日游'],
      [undefined, '产品编号', 'SH-DT-001'],
      [undefined, '版本', 'V1'],
      [undefined, '版本名称', '初始核价'],
      [undefined, '车型快照名称', '22座中巴'],
      [undefined, '车型快照 ID', 'coach-22'],
      [undefined, '车型快照核载人数', 22],
      [undefined, '车型默认最大可售人数', 20],
      [undefined, '车型原始淡季价', 2800],
      [undefined, '车型原始旺季价', 3000],
      [undefined, '车型原始极旺季价', 3400],
      [undefined, '保存时间', expect.any(Date)]
    ]);
    for (const address of ['B7', 'B8', 'B9', 'B10', 'B11']) {
      expect(sheet.getCell(address).type).toBe(ExcelJS.ValueType.Number);
    }
    expect(sheet.getCell('B12').value).toEqual(new Date('2026-07-21T00:00:00.000Z'));
    expect(sheet.getCell('B12').numFmt).toBe('yyyy-mm-dd hh:mm');
  });

  it('exports three-season cost snapshot values as numeric cells', async () => {
    const workbook = await loadExportedWorkbook();
    const sheet = workbook.getWorksheet('三季成本明细')!;

    expect(sheet.getRow(1).values).toEqual([
      undefined,
      '项目',
      '分类',
      '备注',
      '计费规则',
      '数量',
      '淡季',
      '旺季',
      '极旺季'
    ]);
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getRow(2).values).toEqual([
      undefined,
      '固定成本',
      '交通',
      '含司机',
      'fixed',
      1,
      2800,
      3000,
      3400
    ]);
    expect(sheet.getCell('F2').type).toBe(ExcelJS.ValueType.Number);
    expect(sheet.getCell('H3').type).toBe(ExcelJS.ValueType.Number);
  });

  it('displays all tier monetary values as integers without rounding stored precision', async () => {
    const workbook = await loadExportedWorkbook();
    const sheet = workbook.getWorksheet('人数档盈亏')!;
    const persisted = FIXTURE_EXPORT_INPUT.version.results;

    expect(sheet.rowCount).toBe(21);
    expect(sheet.getRow(1).values).toEqual([
      undefined,
      '游客数',
      '总成本',
      '人均成本',
      '扣平台后总收入',
      '总利润'
    ]);
    expect(sheet.getCell('A2').value).toBe(1);
    expect(sheet.getCell('A21').value).toBe(20);
    expect(sheet.getCell('B2').value).toBe(persisted.tiers[0]!.totalCost);
    expect(sheet.getCell('E21').value).toBe(persisted.tiers[19]!.profit);
    expect(sheet.getCell('C8').type).toBe(ExcelJS.ValueType.Number);
    expect(sheet.getCell('C8').value).toBe(persisted.tiers[6]!.unitCost);
    expect(sheet.getCell('C8').value).not.toBe(Math.round(persisted.tiers[6]!.unitCost));
    for (let row = 2; row <= 21; row += 1) {
      for (const column of ['B', 'C', 'D', 'E']) {
        expect(sheet.getCell(`${column}${row}`).numFmt).toBe('#,##0;[Red]-#,##0');
      }
    }
  });

  it('exports the three persisted season results without recalculating them', async () => {
    const workbook = await loadExportedWorkbook();
    const sheet = workbook.getWorksheet('三季对比')!;

    expect(sheet.rowCount).toBe(4);
    expect(sheet.getColumn(1).values.slice(1)).toEqual(['季节', 'low', 'peak', 'superPeak']);
    for (const [offset, season] of (['low', 'peak', 'superPeak'] as const).entries()) {
      const row = offset + 2;
      const persisted = FIXTURE_EXPORT_INPUT.seasonResults[season];
      expect(sheet.getCell(row, 2).value).toBe(persisted.benchmarkUnitCost);
      expect(sheet.getCell(row, 3).value).toBe(persisted.netUnitQuote);
      expect(sheet.getCell(row, 4).value).toBe(persisted.breakEvenPax);
      expect(sheet.getCell(row, 5).value).toBe(persisted.tiers.at(-1)!.profit);
    }
  });

  it('exports exactly one CNY column plus every built-in and custom snapshot currency', async () => {
    const workbook = await loadExportedWorkbook();
    const sheet = workbook.getWorksheet('多平台多币种报价')!;
    const persisted = FIXTURE_EXPORT_INPUT.version.results.platforms[1]!;
    const headers = sheet.getRow(1).values as ExcelJS.CellValue[];

    expect(headers).toEqual([
      undefined,
      '平台',
      '费率',
      'CNY',
      'USD',
      'JPY',
      'KRW',
      'EUR'
    ]);
    expect(headers.filter((value) => value === 'CNY')).toHaveLength(1);
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getCell('B3').value).toBe(0.18);
    expect(sheet.getCell('B3').numFmt).toBe('0.00%');
    expect(sheet.getCell('C3').value).toBe(persisted.cnyPrice);
    expect(sheet.getCell('C3').value).not.toBe(Number(persisted.cnyPrice.toFixed(2)));
    expect(sheet.getCell('D3').value).toBe(persisted.currencyPrices.USD);
    expect(sheet.getCell('G3').value).toBe(persisted.currencyPrices.EUR);
    expect(sheet.getCell('G3').type).toBe(ExcelJS.ValueType.Number);
    for (let row = 2; row <= 3; row += 1) {
      for (const column of ['C', 'D', 'E', 'F', 'G']) {
        expect(sheet.getCell(`${column}${row}`).numFmt).toBe('#,##0.00;[Red]-#,##0.00');
      }
    }
  });

  it('detects a CNY snapshot code case-insensitively without adding a duplicate quote column', async () => {
    const input = structuredClone(FIXTURE_EXPORT_INPUT);
    input.version.inputs.currencies[0]!.code = 'cNy';

    const workbook = await loadExportedWorkbook(input);
    const headers = workbook.getWorksheet('多平台多币种报价')!
      .getRow(1).values as ExcelJS.CellValue[];

    expect(headers).toEqual([
      undefined,
      '平台',
      '费率',
      'CNY',
      'USD',
      'JPY',
      'KRW',
      'EUR'
    ]);
    expect(headers.filter((value) => String(value).toUpperCase() === 'CNY')).toHaveLength(1);
  });

  it('exports markup mode and all currency-rate snapshots as typed audit parameters', async () => {
    const workbook = await loadExportedWorkbook();
    const sheet = workbook.getWorksheet('核价参数')!;

    expect(sheet.getSheetValues().slice(1, 9)).toEqual([
      [undefined, '车型核载人数', 22],
      [undefined, '最大可售人数', 20],
      [undefined, '定价基准人数', 10],
      [undefined, '随车人员配置', '司机＋导游'],
      [undefined, '预留座位数', 2],
      [undefined, '季节', 'peak'],
      [undefined, '定价方式', 'markup'],
      [undefined, '成本加价率', 0.2]
    ]);
    expect(sheet.getCell('B8').type).toBe(ExcelJS.ValueType.Number);
    expect(sheet.getCell('B8').numFmt).toBe('0.00%');

    const expectedRates = [
      ['CNY', 1],
      ['USD', 7.3],
      ['JPY', 0.049],
      ['KRW', 0.0052],
      ['EUR', 7.85]
    ] as const;
    expect(sheet.rowCount).toBe(13);
    expectedRates.forEach(([code, rate], index) => {
      const row = index + 9;
      expect(sheet.getCell(row, 1).value).toBe(`1 ${code} =`);
      expect(sheet.getCell(row, 2).value).toBe(rate);
      expect(sheet.getCell(row, 2).type).toBe(ExcelJS.ValueType.Number);
      expect(sheet.getCell(row, 2).numFmt ?? 'General').toBe('General');
      expect(sheet.getCell(row, 3).value).toBe('CNY');
    });
  });

  it('exports the persisted staffing mode and reserved seats', async () => {
    const input = structuredClone(FIXTURE_EXPORT_INPUT);
    input.version.inputs.staffingMode = 'driverOnly';

    const workbook = await loadExportedWorkbook(input);
    const rows = workbook.getWorksheet('核价参数')!.getSheetValues().slice(1);

    expect(rows).toContainEqual([undefined, '随车人员配置', '仅司机']);
    expect(rows).toContainEqual([undefined, '预留座位数', 1]);
  });

  it('exports a fixed net quote parameter without recalculating persisted quote results', async () => {
    const input = structuredClone(FIXTURE_EXPORT_INPUT);
    input.version.inputs.pricingMode = { kind: 'fixed', netUnitQuote: 777.1234 };
    const persistedCnyQuote = input.version.results.platforms[0]!.cnyPrice;

    const workbook = await loadExportedWorkbook(input);
    const parameters = workbook.getWorksheet('核价参数')!;
    const quotes = workbook.getWorksheet('多平台多币种报价')!;

    expect(parameters.getCell('A8').value).toBe('固定平台前净人均价');
    expect(parameters.getCell('B8').value).toBe(777.1234);
    expect(parameters.getCell('B8').type).toBe(ExcelJS.ValueType.Number);
    expect(parameters.getCell('B8').numFmt).toBe('#,##0.00;[Red]-#,##0.00');
    expect(quotes.getCell('C2').value).toBe(persistedCnyQuote);
  });
});
