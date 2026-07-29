# 删除货币符号与平台卖价标题调整验收

## 完成范围

- `基础资料 > 币种汇率` 删除“符号”列。
- 历史数据库、旧方案包和备份中的 `symbol` 字段继续兼容读取；新币种保存时
  以大写币种代码作为内部兼容值。
- 工作台标题由“不同渠道对应卖价”改为“多平台对应卖价”。
- 平台卖价统一显示为 `CNY 147.02`、`EUR 18.15` 等“币种代码 + 两位小数”，
  不再显示 `¥`、`$`、`₩`、`€`。
- 商品历史详情的币种快照表同步删除“符号”列。
- 车型名称编辑能力未改动。

## 自动验收

| 检查 | 结果 |
|---|---|
| `npm.cmd run check` | 通过：30 个测试文件、310 项测试全部通过 |
| `npx.cmd playwright test` | 通过：5 项通过、1 项按设计跳过 |
| 三视口 Electron 视觉检查 | 通过：1280×720、1600×900、1920×1080；横向溢出均为 0；最小可见字号均为 12px |
| `npm.cmd run dist:win` | 通过：重新生成 x64 Setup、Portable 和 `win-unpacked` |
| `scripts/verify-package.ps1` | 通过：Setup 与 Portable 均存在且结构有效 |
| fresh `app.asar` 直接检查 | 通过：包含“多平台对应卖价”；不包含旧标题、“美元符号”或旧 `EUR €18.15` 文案 |
| fresh Portable 普通启动 | 通过：`1 passed (7.0s)`，`consoleProblems=[]`，两屏与五个核心结果区均存在 |

## 视觉证据

- `artifacts/design-qa/settings-currency-no-symbol.png`
- `artifacts/design-qa/currency-symbol-removal-comparison.png`
- `artifacts/design-qa/workbench-v2-1280x720.png`

## 本次 Windows 产物

| 产物 | 生成时间（Asia/Shanghai） | 字节数 | SHA-256 | Authenticode |
|---|---|---:|---|---|
| `旅游商品核价工具-Setup-0.1.0.exe` | 2026-07-29 21:01:18 +08:00 | 105,811,233 | `99348F1E613EA49F34DA5802F67ECC621A320864E9DD016352BC141E6C926608` | `NotSigned` |
| `旅游商品核价工具-Portable-0.1.0.exe` | 2026-07-29 21:01:21 +08:00 | 105,581,412 | `C76A27E13226F3475BACE7994812A8CDC99C476A4BACBA631E5B2B96118B0416` | `NotSigned` |
| `release/win-unpacked/resources/app.asar` | 2026-07-29 21:00:56 +08:00 | 43,474,899 | `1F3492FA944663035727D6F0691B668BA4F16EFF207E94B2CB00CBD88B03A7DC` | 不适用 |
