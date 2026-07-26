# 旅游商品核价工具验收记录

- 原验收日期：2026-07-22；最终修复复验：2026-07-26
- 验收版本：0.1.0
- 结论：原规格中 18 项功能验收全部通过。2026-07-26 最终修复复验新增了渲染器信任、无效草稿阻断、费率边界、车型/成本快照、50 MiB 全量备份、永久删除、CNY 规范化和数据库 v2→v3 迁移覆盖；单元/组件、生产构建和源码 Electron 流程通过。新生成的未签名 Portable 在当前企业策略设备上仍被外部执行策略阻断，未宣称本轮在该设备上完成普通沙箱启动复验。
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
| `旅游商品核价工具-Setup-0.1.0.exe` | 105,807,754 | `3D6213811395708B41A2B0C877D5A2822187A1801B0F024D745912183A2F5386` | 未签名 |
| `旅游商品核价工具-Portable-0.1.0.exe` | 105,577,928 | `9EF4DF0971BEABAE1A1D1986C50C8BA0EFE4CF82C830E76191294EA0B2D66343` | 未签名 |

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
| 12 | 产品和多个历史版本关闭重启后不变 | 通过 | `product-version-exchange.spec.ts`；隔离打包载荷实测 V1 重启后存在，保本点仍为 5 |
| 13 | 历史版本只能复制为新版本，原版本不变 | 通过 | `versionRepository.test.ts` “V2 while V1 remains…immutable”；`App.test.tsx` 历史草稿复制流程 |
| 14 | 商品内覆盖车型价格或最大可售人数不修改车型库 | 通过 | `WorkbenchPage.test.tsx` “edits all three seasonal prices…and marks a vehicle override”；`product-version-exchange.spec.ts` 验证两端基础资料保留 |
| 15 | 方案包在另一配置中导入后数据和核价结果一致 | 通过 | `product-version-exchange.spec.ts`；实际 Portable 第二隔离配置导入 `.tourplan`，源端/目标端保本点均为 5 |
| 16 | 同编号方案导入不覆盖本机数据 | 通过 | `planPackage.test.ts` “imports as a copy on a code conflict without overwriting…”；`product-version-exchange.spec.ts` |
| 17 | Excel 可打开，六表完整且与所选版本一致 | 通过 | `export-files.spec.ts` 真实文件写入并用 ExcelJS 重新读取；隔离打包载荷实测 12,944 字节、6 表、ACCEPT-001/V1 一致 |
| 18 | 没有开发环境时可在普通 Windows 独立启动使用 | 通过 | `packaged-app.spec.ts` 从 Portable EXE 的 `file://` 页面启动且重启保留数据；第二全新配置实际导入并读取保本点 |

## 自动门槛结果

| 命令 | 结果 |
|---|---|
| `npm.cmd run check` | 通过：25 个测试文件、245 项测试 |
| `npm.cmd run build` | 通过：TypeScript、页面、Electron 主进程与预加载均构建成功 |
| `npm.cmd run test:e2e` | 源码 Electron 3/3 通过；同轮打包前完整流程 4/4 通过。新打包后 Portable 子项被当前主机的未签名代码执行策略阻断，不能作为普通沙箱启动通过证据 |
| `npm.cmd run dist:win` | 通过：生成 x64 NSIS 安装版和 Portable 免安装版 |
| `powershell -ExecutionPolicy Bypass -File scripts/verify-package.ps1` | 通过：两个正式产物均存在且大小合理 |
| 隔离打包载荷/Portable 迁移脚本 | 2026-07-22 原验收通过；2026-07-26 未在受策略阻断的新未签名产物上重复宣称通过 |

Windows 下 `npm.cmd check` 会被 npm 解析为未知命令；按 `package.json` 脚本的正确等价语法 `npm.cmd run check` 执行。打包首次在受限网络中因 Electron 缓存下载被拒绝，获得允许后按相同命令重跑成功。

2026-07-26 的 Electron 自动化在当前受管测试主机上需要测试代码显式禁用测试进程沙箱才能启动 Chromium 子进程；该测试参数只存在于 `tests/e2e`，没有进入应用主进程、打包配置、README 启动方式或正式快捷方式。未加该测试参数时，Electron 记录 GPU 子进程 `0xC0000135`/renderer launch failure；新未签名 Portable/解包 EXE 又受到企业 Code Integrity 执行阻断。因此本轮端到端功能结果与“普通用户沙箱启动”证据分开记录。

## NSIS 安装/卸载专项

- 结果：**受外部安全策略阻塞，不标记为通过**。
- 已先校验自定义安装目录位于项目忽略的临时目录中；安装器在写入前被拦截，所以没有安装内容可卸载。
- 系统证据为 Code Integrity 3077/3033：未签名安装器不符合当前企业签名级别策略。文件没有 `Zone.Identifier`，因此不是“解除锁定”可解决的下载标记问题。
- 该策略拒绝不同于可选择“仍要运行”的 SmartScreen 信誉提示；在此设备上没有用户级绕过路径，应停止重试并联系 IT 或发布负责人提供组织信任的签名产物。
- 未尝试关闭 Smart App Control、修改企业策略或安装自签根证书。
- 发布前建议：使用组织信任的 Windows 代码签名证书签名，然后在不强制拦截该签名的普通 Windows 验收机上补做 NSIS 安装→启动→卸载。
