# 旅游商品核价工具验收记录

- 原验收日期：2026-07-22；历史发布刷新：2026-07-26（源码提交 `46db267`）；当前执行结论刷新：2026-07-29。
- 验收版本：0.1.0
- **当前执行结论（2026-07-29）：fresh Portable 已在本机通过普通 Windows 启动。**重新打包后的 Portable 使用隔离 `user-data-dir` 和远程调试端口启动，没有 `--no-sandbox`；`file://.../resources/app.asar/dist/index.html` 正常打开 Workbench V2，并完成关闭与残留进程清理。因此规格第 18 项“没有开发环境时可在普通 Windows 独立启动使用”在 **2026-07-29 本机 fresh 产物**口径下通过。
- **历史结论（2026-07-26）：Portable 曾被本机企业 Code Integrity 3077/3033 阻止。**下方原 18 项表、旧产物哈希和当日 item 18 阻塞记录均作为历史证据保留，不再代表当前执行结论。
- 签名与跨设备限制：2026-07-29 fresh Setup/Portable 仍为 `NotSigned`。本机普通启动通过不等于其他企业策略设备一定允许未签名载荷；跨组织分发仍应使用组织信任的 Windows 代码签名，并在目标策略设备补做安装、启动和卸载验收。
- 单独限制：本机企业级 Smart App Control/Code Integrity 策略禁止启动未签名的 NSIS 安装器，因此“NSIS 实际安装和卸载”专项不标记为通过。拦截发生在安装写入前，未关闭或绕过系统安全策略。
- 安全提示口径：普通 SmartScreen 信誉提示在确认公司可信来源后可能提供“更多信息→仍要运行”；企业 Code Integrity/组织策略拒绝通常没有该入口，必须停止并联系 IT 或发布负责人，不能关闭或绕过安全控制。

## 清洁配置验收口径

为了不创建/删除 Windows 登录账号，也不触碰用户其他数据，本次将“清洁 Windows 用户配置”安全解释为：

1. 在项目忽略的临时验收目录中创建两个全新 `--user-data-dir`，源端和目标端完全隔离。
2. 安装目录、两个配置目录在执行前均校验为工作树 `.superpowers` 下的子目录。
3. 源端使用本次打包产生的 `win-unpacked` 同一应用载荷，目标端使用正式 Portable 产物；均不依赖开发服务器。
4. 验收后检查无本工具或 Electron 残留进程，并清理临时配置、导出文件和截图。

## 历史产物（2026-07-26）

| 文件 | 字节数 | SHA-256 | 签名 |
|---|---:|---|---|
| `旅游商品核价工具-Setup-0.1.0.exe` | 105,808,374 | `DEAF142F2DC51AD9D637A5645C3FA8FDFF006ADEE0CACD9241A70CC9B28192E4` | 未签名（`NotSigned`） |
| `旅游商品核价工具-Portable-0.1.0.exe` | 105,578,458 | `F3C1A10DAE4F5C6C807CEEA7A0B7C998843C5C7452A0FCFE274C41442901997E` | 未签名（`NotSigned`） |

本版本没有配置付费代码签名证书和自定义图标；打包日志确认使用 Electron 默认图标。README 已明确向同事告知这两点及 SmartScreen 的安全处理原则。

## 历史 18 项规格验收基线（2026-07-26）

以下表格保留 2026-07-26 当时的结论。第 18 项“受外部策略阻塞”是历史状态；
当前 2026-07-29 fresh Portable 的本机普通启动通过结果见本文开头和后续
“fresh Portable 普通启动与 Code Integrity”章节。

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
| 18 | 没有开发环境时可在普通 Windows 独立启动使用 | **历史状态（2026-07-26）：受外部策略阻塞** | 当日 Portable 探测在窗口启动前退出码 1；同一时刻 Code Integrity 3077/3033 指向该 Portable 解包载荷不满足企业签名级别。当前 2026-07-29 本机 fresh Portable 已通过普通启动 |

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

## 2026-07-29 核价工作台 V2 布局验收补充

### 范围与发布口径

- Workbench V2 实现范围：`c9e0f8b..b62b74f`；本轮验收时实现 HEAD 为 `b62b74f`。该范围是计划提交后的 8 个实际实现/审查修复提交。
- `git status --short` 初始无输出；`git diff --stat HEAD~6..HEAD` 仅包含 Workbench V2 组件、样式、组件/Electron 测试、`design-qa.md` 和五张验收截图；`git diff --check` 退出码 0。
- 已复核 `package.json`，应用版本保持 `0.1.0`；没有数据库 schema、定价公式、导入/导出、备份或发布版本改动。
- 用户已明确最终交付物为 Windows 本地 Electron 软件。Google Chrome 100% 用于视觉反馈核对；Chrome 125% 和 150% **未执行、不标记为通过，也不再作为发布门槛**。本轮没有生成这两个缩放比例的截图。

### 自动化门槛

| 命令 | 退出码 | 真实结果 |
|---|---:|---|
| `npm.cmd run check` | 0 | TypeScript project build 通过；Vitest `31 passed (31)` 个测试文件、`310 passed (310)` 项测试 |
| `npm.cmd run build` | 0 | renderer 139 modules、Electron main 5 modules、preload 2 modules 构建成功；仅保留既有的大 chunk 提示 |
| `npx.cmd playwright test` | 0 | 完整 Electron/文件工作流 `5 passed, 1 skipped`；默认跳过需要显式 opt-in 的普通 Portable V2 smoke，其他核心核价、导出、Portable 持久化、版本交换和三视口布局均通过 |
| `npx.cmd playwright test tests/e2e/packaged-app.spec.ts` | 0 | 在重新打包后复验 fresh Portable，独立启动、重启与本地数据持久化 `1 passed` |
| `$env:RUN_PACKAGED_V2_SMOKE='1'; npx.cmd playwright test packaged-v2-smoke.spec.ts` | 0 | CSP 更新后的 fresh Portable 普通启动探测 `1 passed (6.7s)`；实际启动参数只有隔离 user-data-dir 和 remote-debugging-port，`consoleProblems=[]` |
| `npm.cmd run dist:win` | 0 | 首次在受限网络内因缺失 Electron 缓存失败；按权限规范允许下载后，用同一命令成功生成 x64 Setup、Portable 和 `win-unpacked` |
| `powershell -ExecutionPolicy Bypass -File scripts/verify-package.ps1` | 0 | 输出 `Verified 旅游商品核价工具-Setup-0.1.0.exe and 旅游商品核价工具-Portable-0.1.0.exe` |

### V2 页面与视觉证据

- 两阶段工作台保持全部既有任务：第一阶段集中行程人数和成本项目；第二阶段包含定价方式、渠道卖价、关键盈亏/趋势和 1～N 人逐档结果。
- 第二阶段联动已经由组件测试和 Electron 流程共同覆盖：季节与定价输入会联动渠道报价、利润指标、利润趋势和逐档结果；多平台/单平台、当前季节/三季对比可切换。
- 宽屏 Chrome/Electron 中成本表达到内容区右缘；三视口实测右缘差均为 23px。1280px 时表内横向滚动，1600px 与 1920px 时完整展开。
- Electron 1280×720、1600×900、1920×1080 的 computed visible-font audit 均未发现小于 12px 的可见文字；页面整体横向溢出均为 0。
- USD、JPY、KRW 代码保持可见，并使用 `is-usd`、`is-jpy`、`is-krw` 三种不同背景；CNY 使用中性色。
- Google Chrome 100%（2048×921 CSS px）实测页面横向溢出 0、成本区右缘差 23px、最小可见字号 12px、渠道卡等高、利润区位于逐档区左侧，console warning/error 为空。
- 五张截图：
  - `artifacts/design-qa/workbench-v2-1280x720.png`
  - `artifacts/design-qa/workbench-v2-1600.png`
  - `artifacts/design-qa/workbench-v2-1920.png`
  - `artifacts/design-qa/workbench-v2-chrome-2048x921.png`
  - `artifacts/design-qa/workbench-v2-chrome-profit-panels.png`

### Windows 产物与 `app.asar`

| 产物 | 生成时间（Asia/Shanghai） | 字节数 | SHA-256 | Authenticode |
|---|---|---:|---|---|
| `旅游商品核价工具-Setup-0.1.0.exe` | 2026-07-29 19:48:24.891 +08:00 | 105,811,054 | `F3DA7FFD8CDE316E272949624BD8B5EC53846C92F6FBC1316B53962228063EA1` | `NotSigned` |
| `旅游商品核价工具-Portable-0.1.0.exe` | 2026-07-29 19:48:28.585 +08:00 | 105,581,246 | `C937734DB123FD226A2CDEB3491A72CFEE4B137B5694736EB60E128BAA519D21` | `NotSigned` |
| `release/win-unpacked/resources/app.asar` | 2026-07-29 19:48:03.324 +08:00 | 43,475,232 | `A1ACB34959F5B45DDD776F4F0462487205F6F8B562BE26CBB756EB31A1FFE230` | 不适用 |

直接读取 fresh `app.asar`，共列出 2,786 个归档条目；确认包含 `package.json`、`dist-electron/main.js`、`dist-electron/index.js`、`dist/assets/index-JJux1YlX.js` 和 `dist/assets/index-hjbSckMG.css`。压缩后的 renderer 中实际找到 `报价联动`、`不同渠道对应卖价`、`关键盈亏与趋势`、`逐档盈亏`、USD、JPY、KRW；CSS 中实际找到 `.pricing-channel-row`、`.profit-metrics`、`.profit-trend-item`、`.tier-result-panel`、`.currency-chip.is-usd`、`.currency-chip.is-jpy`、`.currency-chip.is-krw`。`dist/index.html` 同时包含不使用 `unsafe-eval` 的 Content-Security-Policy。因而本轮包校验不以 EXE 存在作为完成证据。

### fresh Portable 普通启动与 Code Integrity

- 可复现入口保留在 `tests/e2e/packaged-v2-smoke.spec.ts`。默认 `npx.cmd playwright test` 将它标为 skipped，不启动普通程序；设置 `RUN_PACKAGED_V2_SMOKE=1` 才会运行。
- 精确复验命令为 `$env:RUN_PACKAGED_V2_SMOKE='1'; npx.cmd playwright test packaged-v2-smoke.spec.ts`。测试代码和输出均审计实际 `spawnargs`，本次只有 `--user-data-dir=...` 与 `--remote-debugging-port=63577`，明确没有 `--no-sandbox`。
- fresh Portable 普通启动验收没有关闭或修改 Smart App Control、App Control、Code Integrity 或其他 Windows 安全策略。CSP 更新后的受限沙箱外复验结果为 `1 passed (6.7s)`，`consoleProblems=[]`。
- 实际页面 URL 为 Portable 解包目录中的 `file:///.../resources/app.asar/dist/index.html`；实测 `workbench-stage=2`，且 `.pricing-workspace`、`.pricing-control-panel`、`.channel-quotes`、`.profit-overview`、`.tier-result-panel` 均为 1；页面同时看到 `报价联动中心`、`定价方式`、`不同渠道对应卖价`、`关键盈亏与趋势`、`1～20人逐档盈亏`。
- 2026-07-29 19:21:13 至 19:31:14（Asia/Shanghai）查询 `Microsoft-Windows-CodeIntegrity/Operational` 的 3033/3077 事件为 0；因此新包本轮**没有被 Code Integrity 拦截**。这不会覆盖或改写 2026-07-26 已记录的历史 3077/3033 证据。
- 新产物仍为未签名文件。当前本机启动通过不等于其他企业设备一定允许未签名载荷；对外或跨组织分发仍应使用组织信任的 Windows 代码签名，并在目标策略设备补做安装/启动/卸载验收。
- 本轮结束后已确认无 `旅游商品核价工具` 或 `electron` 验收残留进程，失败探测遗留的临时用户数据目录也已清理。

## 2026-07-29 车辆费用只读字段视觉优化

- 将成本项目首行的“车辆费用”由普通文本改为与其他成本名称输入框同尺寸、同字号、同圆角和同内边距的只读字段；采用浅灰底色区分不可编辑状态，不增加锁图标。
- 1280px 视觉实测：只读字段与下一行可编辑字段均为 `133.398 × 44px`，字号 `15px`、圆角 `8px`、左右内边距 `10px`；只读底色为 `rgb(244, 246, 249)`，可编辑底色为 `rgb(255, 255, 255)`。
- 新增组件回归测试，验证字段的只读语义、键盘顺序、样式类名及不会触发成本项目修改；同步更新工作台车辆行唯一性测试。
- 完整门槛：`npm.cmd run check` 为 `30 passed / 310 passed`；`npm.cmd run build` 退出码 0；完整 Playwright 为 `5 passed / 1 skipped`；三视口布局、字体、溢出和控制台检查继续通过。
- 真实软件验收：重新生成 x64 Setup、Portable 与 `win-unpacked`；`scripts/verify-package.ps1` 通过；fresh Portable 普通启动为 `1 passed (6.9s)`，`consoleProblems=[]`。
- fresh `app.asar` 已直接读取并确认包含 `.cost-name-readonly`、`车辆费用名称（只读）` 和只读底色 `#f4f6f9`，不是仅依据 EXE 存在判断交付完成。
- 聚焦视觉证据：`artifacts/design-qa/workbench-v2-vehicle-cost-readonly.png`。

| 产物 | 生成时间（Asia/Shanghai） | 字节数 | SHA-256 | Authenticode |
|---|---|---:|---|---|
| `旅游商品核价工具-Setup-0.1.0.exe` | 2026-07-29 20:20:16 +08:00 | 105,811,235 | `C6E945695E200612DB143BF3282D90ABEFBAAB5C25E56B6E522EFAA62D658A6F` | `NotSigned` |
| `旅游商品核价工具-Portable-0.1.0.exe` | 2026-07-29 20:20:19 +08:00 | 105,581,412 | `4B453A11B382E61DE615144B64AF004CC246E2154671BD741302A28E6DDC196C` | `NotSigned` |
| `release/win-unpacked/resources/app.asar` | 2026-07-29 20:19:55 +08:00 | 43,475,528 | `DAC90119E31D4AADF9B5707EE3C6AE6CB9D52B920F464B03269A1C67C0E31343` | 不适用 |
