import ExcelJS, { type Worksheet } from 'exceljs';
import type { PricingVersionRecord, ProductRecord } from '../../domain/library/types';
import { reservedSeatsFor } from '../../domain/pricing/staffing';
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

interface NormalizedCurrencySnapshot {
  code: string;
  sourceCode: string;
  cnyPerUnit: number;
}

function normalizeCurrencySnapshots(
  currencies: PricingVersionRecord['inputs']['currencies']
): NormalizedCurrencySnapshot[] {
  const seenCodes = new Set<string>();
  const snapshots: NormalizedCurrencySnapshot[] = [];

  currencies.forEach((currency) => {
    const code = currency.code.trim().toUpperCase();
    if (code.length === 0 || seenCodes.has(code)) return;

    seenCodes.add(code);
    snapshots.push({
      code,
      sourceCode: currency.code,
      cnyPerUnit: currency.cnyPerUnit
    });
  });

  return snapshots;
}

function readPersistedCurrencyPrice(
  prices: Record<string, number>,
  currency: NormalizedCurrencySnapshot
): number | null {
  const exactValue = prices[currency.sourceCode];
  if (exactValue !== undefined) return exactValue;

  const normalizedEntry = Object.entries(prices).find(
    ([code]) => code.trim().toUpperCase() === currency.code
  );
  return normalizedEntry?.[1] ?? null;
}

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
  const vehicleSnapshot = input.version.inputs.vehicleSnapshot;
  sheet.addRows([
    ['产品名称', input.product.name],
    ['产品编号', input.product.code],
    ['版本', `V${input.version.versionNumber}`],
    ['版本名称', input.version.name],
    ['车型快照名称', vehicleSnapshot?.name ?? '手动输入'],
    ['车型快照 ID', vehicleSnapshot?.id ?? 'legacy-manual'],
    ['车型快照核载人数', vehicleSnapshot?.capacity ?? input.version.inputs.capacity],
    ['车型默认最大可售人数', vehicleSnapshot?.defaultMaxSellable ?? input.version.inputs.capacity - 2],
    ['车型原始淡季价', vehicleSnapshot?.prices.low ?? 0],
    ['车型原始旺季价', vehicleSnapshot?.prices.peak ?? 0],
    ['车型原始极旺季价', vehicleSnapshot?.prices.superPeak ?? 0],
    ['保存时间', new Date(input.version.createdAt)]
  ]);
  sheet.getCell('B12').numFmt = 'yyyy-mm-dd hh:mm';
  setWidths(sheet, [18, 24]);
  styleKeyValueSheet(sheet);
}

function addSeasonCostsSheet(workbook: ExcelJS.Workbook, input: WorkbookExportInput): void {
  const sheet = addSheet(workbook, SHEET_NAMES[1]);
  sheet.addRow(['项目', '分类', '备注', '计费规则', '数量', '淡季', '旺季', '极旺季']);
  input.version.inputs.costs.forEach((cost) => {
    sheet.addRow([
      cost.name,
      cost.category ?? '',
      cost.note ?? '',
      cost.billingRule,
      cost.quantity,
      cost.prices.low,
      cost.prices.peak,
      cost.prices.superPeak
    ]);
  });
  setWidths(sheet, [20, 16, 24, 16, 14, 16, 16, 16]);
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
  const foreignCurrencies = normalizeCurrencySnapshots(
    input.version.inputs.currencies
  ).filter((currency) => currency.code !== 'CNY');
  sheet.addRow(['平台', '费率', 'CNY', ...foreignCurrencies.map((currency) => currency.code)]);
  input.version.results.platforms.forEach((platform) => {
    sheet.addRow([
      platform.name,
      platform.feeRate,
      platform.cnyPrice,
      ...foreignCurrencies.map((currency) =>
        readPersistedCurrencyPrice(platform.currencyPrices, currency)
      )
    ]);
  });
  for (let row = 2; row <= sheet.rowCount; row += 1) {
    sheet.getCell(row, 2).numFmt = excelStyles.percent2;
    sheet.getCell(row, 3).numFmt = excelStyles.quoteCny;
    for (let column = 4; column <= sheet.columnCount; column += 1) {
      sheet.getCell(row, column).numFmt = excelStyles.number2;
    }
  }
  setWidths(sheet, [20, 14, 18, ...foreignCurrencies.map(() => 16)]);
  styleTable(sheet);
}

function addPricingParametersSheet(workbook: ExcelJS.Workbook, input: WorkbookExportInput): void {
  const sheet = addSheet(workbook, SHEET_NAMES[5]);
  const pricingMode = input.version.inputs.pricingMode;
  const modeParameter = pricingMode.kind === 'markup'
    ? ['成本加价率', pricingMode.rate]
    : ['固定平台前净人均价', pricingMode.netUnitQuote];
  const staffingMode = input.version.inputs.staffingMode;
  const currencies = normalizeCurrencySnapshots(input.version.inputs.currencies);
  sheet.addRows([
    ['车型核载人数', input.version.inputs.capacity],
    ['最大可售人数', input.version.results.maxSellable],
    ['定价基准人数', input.version.inputs.benchmarkPax],
    ['随车人员配置', staffingMode === 'driverOnly' ? '仅司机' : '司机＋导游'],
    ['预留座位数', reservedSeatsFor(staffingMode)],
    ['季节', input.version.inputs.season],
    ['定价方式', pricingMode.kind],
    modeParameter,
    ...currencies.map((currency) => [
      `1 ${currency.code} =`,
      currency.cnyPerUnit,
      'CNY'
    ])
  ]);
  sheet.getCell('B1').numFmt = '#,##0';
  sheet.getCell('B2').numFmt = '#,##0';
  sheet.getCell('B3').numFmt = '#,##0';
  sheet.getCell('B5').numFmt = '#,##0';
  sheet.getCell('B8').numFmt = pricingMode.kind === 'markup'
    ? excelStyles.percent2
    : excelStyles.quoteCny;
  for (let row = 9; row <= sheet.rowCount; row += 1) {
    sheet.getCell(row, 2).numFmt = 'General';
  }
  setWidths(sheet, [24, 18, 14]);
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
