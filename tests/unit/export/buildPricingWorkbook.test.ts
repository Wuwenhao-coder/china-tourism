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

async function loadExportedWorkbook(): Promise<ExcelJS.Workbook> {
  const bytes = await buildPricingWorkbook(structuredClone(FIXTURE_EXPORT_INPUT));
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
        ? 'A1:F1'
        : name === '人数档盈亏'
          ? 'A1:E1'
          : name === '三季对比'
            ? 'A1:E1'
            : 'A1:F1');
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
      [undefined, '保存时间', expect.any(Date)]
    ]);
    expect(sheet.getCell('B5').value).toEqual(new Date('2026-07-21T00:00:00.000Z'));
    expect(sheet.getCell('B5').numFmt).toBe('yyyy-mm-dd hh:mm');
  });

  it('exports three-season cost snapshot values as numeric cells', async () => {
    const workbook = await loadExportedWorkbook();
    const sheet = workbook.getWorksheet('三季成本明细')!;

    expect(sheet.getRow(1).values).toEqual([
      undefined,
      '项目',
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
      'fixed',
      1,
      2800,
      3000,
      3400
    ]);
    expect(sheet.getCell('D2').type).toBe(ExcelJS.ValueType.Number);
    expect(sheet.getCell('F3').type).toBe(ExcelJS.ValueType.Number);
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

  it('displays every CNY and foreign-currency quote to two decimals without rounding stored precision', async () => {
    const workbook = await loadExportedWorkbook();
    const sheet = workbook.getWorksheet('多平台多币种报价')!;
    const persisted = FIXTURE_EXPORT_INPUT.version.results.platforms[1]!;

    expect(sheet.getRow(1).values).toEqual([
      undefined,
      '平台',
      '费率',
      'CNY',
      'USD',
      'JPY',
      'KRW'
    ]);
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getCell('B3').value).toBe(0.18);
    expect(sheet.getCell('B3').numFmt).toBe('0.00%');
    expect(sheet.getCell('C3').value).toBe(persisted.cnyPrice);
    expect(sheet.getCell('C3').value).not.toBe(Number(persisted.cnyPrice.toFixed(2)));
    expect(sheet.getCell('D3').value).toBe(persisted.currencyPrices.USD);
    expect(sheet.getCell('F3').type).toBe(ExcelJS.ValueType.Number);
    for (let row = 2; row <= 3; row += 1) {
      for (const column of ['C', 'D', 'E', 'F']) {
        expect(sheet.getCell(`${column}${row}`).numFmt).toBe('#,##0.00;[Red]-#,##0.00');
      }
    }
  });

  it('exports persisted pricing parameters as typed values', async () => {
    const workbook = await loadExportedWorkbook();
    const sheet = workbook.getWorksheet('核价参数')!;

    expect(sheet.getSheetValues().slice(1)).toEqual([
      [undefined, '车型核载人数', 22],
      [undefined, '最大可售人数', 20],
      [undefined, '定价基准人数', 10],
      [undefined, '季节', 'peak'],
      [undefined, '定价方式', 'markup']
    ]);
    expect(sheet.getCell('B1').type).toBe(ExcelJS.ValueType.Number);
    expect(sheet.getCell('B2').type).toBe(ExcelJS.ValueType.Number);
    expect(sheet.getCell('B3').type).toBe(ExcelJS.ValueType.Number);
  });
});
