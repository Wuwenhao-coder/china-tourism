import ExcelJS, { type Worksheet } from 'exceljs';
import type { PricingVersionRecord, ProductRecord } from '../../domain/library/types';
import type { Season } from '../../domain/pricing/types';
import { excelStyles } from './styles';

export interface WorkbookExportInput {
  product: ProductRecord;
  version: PricingVersionRecord;
  seasonResults: Record<Season, PricingVersionRecord['results']>;
}

const SHEET_NAMES = [
  '产品与版本信息',
  '三季成本明细',
  '人数档盈亏',
  '三季对比',
  '多平台多币种报价',
  '核价参数'
] as const;

const SEASONS: Season[] = ['low', 'peak', 'superPeak'];

function addSheet(workbook: ExcelJS.Workbook, name: string): Worksheet {
  return workbook.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: false }],
    properties: { defaultRowHeight: 20 }
  });
}

function styleHeader(sheet: Worksheet): void {
  const row = sheet.getRow(1);
  row.height = 26;
  row.font = excelStyles.titleFont;
  row.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: excelStyles.titleFill }
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      bottom: { style: 'medium', color: { argb: 'FF172033' } }
    };
  });
}

function styleKeyValueSheet(sheet: Worksheet): void {
  styleHeader(sheet);
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const label = sheet.getCell(rowNumber, 1);
    label.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: excelStyles.headerFill }
    };
    label.font = excelStyles.headerFont;
  }
}

function styleTable(sheet: Worksheet): void {
  styleHeader(sheet);
  const lastHeaderCell = sheet.getRow(1).getCell(sheet.columnCount).address;
  sheet.autoFilter = `A1:${lastHeaderCell}`;

  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    if (rowNumber % 2 === 0) {
      sheet.getRow(rowNumber).eachCell((cell) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF7F9FC' }
        };
      });
    }
  }
}

function setWidths(sheet: Worksheet, widths: number[]): void {
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
}

function addProductVersionSheet(workbook: ExcelJS.Workbook, input: WorkbookExportInput): void {
  const sheet = addSheet(workbook, SHEET_NAMES[0]);
  sheet.addRows([
    ['产品名称', input.product.name],
    ['产品编号', input.product.code],
    ['版本', `V${input.version.versionNumber}`],
    ['版本名称', input.version.name],
    ['保存时间', new Date(input.version.createdAt)]
  ]);
  sheet.getCell('B5').numFmt = 'yyyy-mm-dd hh:mm';
  setWidths(sheet, [18, 24]);
  styleKeyValueSheet(sheet);
}

function addSeasonCostsSheet(workbook: ExcelJS.Workbook, input: WorkbookExportInput): void {
  const sheet = addSheet(workbook, SHEET_NAMES[1]);
  sheet.addRow(['项目', '计费规则', '数量', '淡季', '旺季', '极旺季']);
  input.version.inputs.costs.forEach((cost) => {
    sheet.addRow([
      cost.name,
      cost.billingRule,
      cost.quantity,
      cost.prices.low,
      cost.prices.peak,
      cost.prices.superPeak
    ]);
  });
  setWidths(sheet, [20, 16, 14, 16, 16, 16]);
  styleTable(sheet);
}

function addTierResultsSheet(workbook: ExcelJS.Workbook, input: WorkbookExportInput): void {
  const sheet = addSheet(workbook, SHEET_NAMES[2]);
  sheet.addRow(['游客数', '总成本', '人均成本', '扣平台后总收入', '总利润']);
  input.version.results.tiers.forEach((tier) => {
    sheet.addRow([
      tier.pax,
      tier.totalCost,
      tier.unitCost,
      tier.netRevenue,
      tier.profit
    ]);
  });
  for (let row = 2; row <= sheet.rowCount; row += 1) {
    for (let column = 2; column <= 5; column += 1) {
      sheet.getCell(row, column).numFmt = excelStyles.wholeCny;
    }
  }
  sheet.getColumn(1).numFmt = '#,##0';
  setWidths(sheet, [14, 18, 18, 22, 18]);
  styleTable(sheet);
}

function addSeasonComparisonSheet(workbook: ExcelJS.Workbook, input: WorkbookExportInput): void {
  const sheet = addSheet(workbook, SHEET_NAMES[3]);
  sheet.addRow(['季节', '基准人均成本', '平台前人均报价', '保本人数', '满载利润']);
  SEASONS.forEach((season) => {
    const result = input.seasonResults[season];
    sheet.addRow([
      season,
      result.benchmarkUnitCost,
      result.netUnitQuote,
      result.breakEvenPax,
      result.tiers.at(-1)?.profit ?? 0
    ]);
  });
  for (let row = 2; row <= sheet.rowCount; row += 1) {
    sheet.getCell(row, 2).numFmt = excelStyles.quoteCny;
    sheet.getCell(row, 3).numFmt = excelStyles.quoteCny;
    sheet.getCell(row, 4).numFmt = '#,##0';
    sheet.getCell(row, 5).numFmt = excelStyles.quoteCny;
  }
  setWidths(sheet, [16, 20, 22, 16, 20]);
  styleTable(sheet);
}

function addPlatformQuotesSheet(workbook: ExcelJS.Workbook, input: WorkbookExportInput): void {
  const sheet = addSheet(workbook, SHEET_NAMES[4]);
  const currencyCodes = input.version.inputs.currencies.map((currency) => currency.code);
  sheet.addRow(['平台', '费率', 'CNY', ...currencyCodes]);
  input.version.results.platforms.forEach((platform) => {
    sheet.addRow([
      platform.name,
      platform.feeRate,
      platform.cnyPrice,
      ...currencyCodes.map((code) => platform.currencyPrices[code] ?? null)
    ]);
  });
  for (let row = 2; row <= sheet.rowCount; row += 1) {
    sheet.getCell(row, 2).numFmt = excelStyles.percent2;
    sheet.getCell(row, 3).numFmt = excelStyles.quoteCny;
    for (let column = 4; column <= sheet.columnCount; column += 1) {
      sheet.getCell(row, column).numFmt = excelStyles.number2;
    }
  }
  setWidths(sheet, [20, 14, 18, ...currencyCodes.map(() => 16)]);
  styleTable(sheet);
}

function addPricingParametersSheet(workbook: ExcelJS.Workbook, input: WorkbookExportInput): void {
  const sheet = addSheet(workbook, SHEET_NAMES[5]);
  sheet.addRows([
    ['车型核载人数', input.version.inputs.capacity],
    ['最大可售人数', input.version.results.maxSellable],
    ['定价基准人数', input.version.inputs.benchmarkPax],
    ['季节', input.version.inputs.season],
    ['定价方式', input.version.inputs.pricingMode.kind]
  ]);
  sheet.getCell('B1').numFmt = '#,##0';
  sheet.getCell('B2').numFmt = '#,##0';
  sheet.getCell('B3').numFmt = '#,##0';
  setWidths(sheet, [20, 18]);
  styleKeyValueSheet(sheet);
}

export async function buildPricingWorkbook(input: WorkbookExportInput): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'China Tourism Pricing';
  workbook.created = new Date(input.version.createdAt);

  addProductVersionSheet(workbook, input);
  addSeasonCostsSheet(workbook, input);
  addTierResultsSheet(workbook, input);
  addSeasonComparisonSheet(workbook, input);
  addPlatformQuotesSheet(workbook, input);
  addPricingParametersSheet(workbook, input);

  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
