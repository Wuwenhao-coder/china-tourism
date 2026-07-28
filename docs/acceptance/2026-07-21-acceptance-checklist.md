# 旅游商品核价工具验收记录

- 原验收日期：2026-07-22；最新发布刷新：2026-07-26（源码提交 `46db267`）
- 验收版本：0.1.0
- 结论：最新车型快照审计代码通过 262 项单元/组件检查、生产构建和 3 项源码 Electron 流程，并重新生成、校验了 Setup 与 Portable。当前两份新产物均未签名；本机企业 Code Integrity 3077/3033 明确阻止 Portable 解包载荷启动，因此本轮只确认规格第 1～17 项的源码/文件行为，第 18 项独立普通 Windows 启动不标记为通过。
- 单独限制：本机企业级 Smart App Control/Code Integrity 策略禁止启动未签名的 NSIS 安装器，因此“NSIS 实际安装和卸载”专项不标记为通过。拦截发生在安装写入前，未关闭或绕过系统安全策略。
- 安全提示口径：普通 SmartScreen 信誉提示在确认公司可信来源后可能提供“更多信息→仍要运行”；企业 Code Integrity/组织策略拒绝通常没有该入口，必须停止并联系 IT 或发布负责人，不能关闭或绕过安全控制。

## 清洁配置验收口径

为了不创建/删除 Windows 登录账号，也不触碰用户其他数据，本次将“清洁 Windows 用户配置”安全解释为：

1. 在项目忽略的临时验收目录中创建两个全新 `--user-data-dir`，源端和目标端完全隔离。
2. 安装目录、两个配置目录在执行前均校验为工作树 `.superpowers` 下的子目录。
3. 源端使用本次打包产生的 `win-unpacked` 同一应用载荷，目标端使用正式 Portable 产物；均不依赖开发服务器。
4. 验收后检查无本工具或 Electron 残留进程，并清理临时配置、导出文件和截图。

## 产物

| 文件 | 字节数 | SHA-256 | 签名 |
|---|---:|---|---|
| `旅游商品核价工具-Setup-0.1.0.exe` | 105,808,374 | `DEAF142F2DC51AD9D637A5645C3FA8FDFF006ADEE0CACD9241A70CC9B28192E4` | 未签名（`NotSigned`） |
| `旅游商品核价工具-Portable-0.1.0.exe` | 105,578,458 | `F3C1A10DAE4F5C6C807CEEA7A0B7C998843C5C7452A0FCFE274C41442901997E` | 未签名（`NotSigned`） |

本版本没有配置付费代码签名证书和自定义图标；打包日志确认使用 Electron 默认图标。README 已明确向同事告知这两点及 SmartScreen 的安全处理原则。

## 18 项规格验收

| # | 验收项 | 结果 | 证据 |
|---:|---|---|---|
| 1 | 22 人车型默认生成 1 至 20 人核价档 | 通过 | `capacity.test.ts` “defaults a 22-seat vehicle to 20 tourists”；`core-workbench.spec.ts` |
| 2 | 自定义最大可售人数 16 时只生成 1 至 16 人 | 通过 | `capacity.test.ts` “accepts a lower product limit”；`core-workbench.spec.ts` |
| 3 | 不允许将 22 人车的最大可售人数设为 21 或更高 | 通过 | `capacity.test.ts` “rejects a value above capacity minus two”；`WorkbenchPage.test.tsx` 输入 21 的中文校验 |
| 4 | 淡季、旺季、极/超旺季切换和三季对比正确 | 通过 | `costs.test.ts` 三季固定样例；`TierResultsTable.test.tsx` “compares low, peak, and super-peak results” |
| 5 | 固定成本和按游客计费成本随人数正确变化 | 通过 | `costs.test.ts` “combines fixed and tourist-only costs”、“counts per-traveler costs for 20 tourists only” |
| 6 | 成本加价率和固定报价两条路径正确 | 通过 | `calculator.test.ts` “prices the approved example”和“uses the manually selected fixed net unit quote without rounding” |
| 7 | 0%、12%、18% 平台费率的倒算价和扣费后收入正确 | 通过 | `calculator.test.ts` “uses each platform fee independently…”同时断言 0%、12%、18% |
| 8 | 首次保本人数等于逐档利润第一次非负的人数 | 通过 | `calculator.test.ts` 固定样例：7 人 -123，8 人 288，保本点 8 |
| 9 | 满载仍亏损时显示警告和满载亏损金额 | 通过 | `calculator.test.ts` 无保本点样例；`TierResultsTable.test.tsx` 断言中文警告与满载档 `-¥900` |
| 10 | 第 3 部分人民币显示整数，内部精度不受影响 | 通过 | `format.test.ts` 整数格式；`buildPricingWorkbook.test.ts` “without rounding stored precision”；`TierResultsTable.test.tsx` |
| 11 | 第 4 部分同时显示 CNY/USD/JPY/KRW 且保留两位小数 | 通过 | `PlatformCurrencyTable.test.tsx` “shows CNY USD JPY and KRW together with two decimals” |
| 12 | 产品和多个历史版本关闭重启后不变 | 通过 | `product-version-exchange.spec.ts` 源码 Electron 隔离配置流程 |
| 13 | 历史版本只能复制为新版本，原版本不变 | 通过 | `versionRepository.test.ts` “V2 while V1 remains…immutable”；`App.test.tsx` 历史草稿复制流程 |
| 14 | 商品内覆盖车型价格或最大可售人数不修改车型库 | 通过 | `WorkbenchPage.test.tsx` “edits all three seasonal prices…and marks a vehicle override”；`product-version-exchange.spec.ts` 验证两端基础资料保留 |
| 15 | 方案包在另一配置中导入后数据和核价结果一致 | 通过 | `product-version-exchange.spec.ts` 源端/目标端隔离配置导入流程 |
| 16 | 同编号方案导入不覆盖本机数据 | 通过 | `planPackage.test.ts` “imports as a copy on a code conflict without overwriting…”；`product-version-exchange.spec.ts` |
| 17 | Excel 可打开，六表完整且与所选版本一致 | 通过 | `export-files.spec.ts` 真实文件写入并用 ExcelJS 重新读取 |
| 18 | 没有开发环境时可在普通 Windows 独立启动使用 | **本轮受外部策略阻塞** | 新 Portable 探测在窗口启动前退出码 1；同一时刻 Code Integrity 3077/3033 指向该 Portable 解包载荷不满足企业签名级别 |

## 自动门槛结果

| 命令 | 结果 |
|---|---|
| `npm.cmd run check` | 通过：26 个测试文件、262 项测试 |
| `npm.cmd run build` | 通过：TypeScript、页面、Electron 主进程与预加载均构建成功 |
| `npx.cmd playwright test tests/e2e/core-workbench.spec.ts tests/e2e/export-files.spec.ts tests/e2e/product-version-exchange.spec.ts` | 通过：源码 Electron 3/3 |
| `npx.cmd playwright test tests/e2e/packaged-app.spec.ts` | **未通过（外部策略）**：新 Portable 在启动前退出码 1；Code Integrity 3077/3033 确认企业签名级别拦截 |
| `npm.cmd run dist:win` | 通过：首次受限网络缺 Electron 缓存失败；获网络权限后同命令生成 x64 NSIS 与 Portable |
| `powershell -ExecutionPolicy Bypass -File scripts/verify-package.ps1` | 通过：两个正式产物均存在且大小合理 |

Windows 下 `npm.cmd check` 会被 npm 解析为未知命令；按 `package.json` 脚本的正确等价语法 `npm.cmd run check` 执行。打包首次在受限网络中因 Electron 缓存下载被拒绝，获得允许后按相同命令重跑成功。

2026-07-26 的 Electron 自动化在当前受管测试主机上需要测试代码显式禁用测试进程沙箱才能启动 Chromium 子进程；`rg` 复核 `src`、`electron-builder.yml`、`package.json`、`README.md` 的生产范围中 `--no-sandbox` 匹配为 0，仅 `tests/e2e` 有 4 处。新未签名 Portable 的测试探测即使带测试参数仍被企业 Code Integrity 阻止，所以本轮源码功能结果与“普通用户沙箱启动”证据严格分开记录。

## NSIS 安装/卸载专项

- 结果：**受外部安全策略阻塞，不标记为通过**。
- 已先校验自定义安装目录位于项目忽略的临时目录中；安装器在写入前被拦截，所以没有安装内容可卸载。
- 当前 Portable 探测的系统证据为 2026-07-26 10:53:33 的 Code Integrity 3077/3033：Portable 解包载荷不符合企业签名级别策略（Policy ID `{0283ac0f-fff1-49ae-ada1-8a933130cad6}`）。两份正式产物 Authenticode 均为 `NotSigned`。
- 该策略拒绝不同于可选择“仍要运行”的 SmartScreen 信誉提示；在此设备上没有用户级绕过路径，应停止重试并联系 IT 或发布负责人提供组织信任的签名产物。
- 未尝试关闭 Smart App Control、修改企业策略或安装自签根证书。
- 发布前建议：使用组织信任的 Windows 代码签名证书签名，然后在不强制拦截该签名的普通 Windows 验收机上补做 NSIS 安装→启动→卸载。
