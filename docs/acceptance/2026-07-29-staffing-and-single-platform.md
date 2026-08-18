# 人员配置与单平台多币种报价验收

## 完成范围

- “行程与人数”新增“司机＋导游”和“仅司机”两种随车人员配置。
- “司机＋导游”预留 2 座；“仅司机”预留 1 座，最大可售人数随模式联动。
- 手动调低最大可售人数后，切换人员配置时保留有效的人工设置；切回更低安全上限时自动收紧。
- 人员配置随核价草稿、历史版本、方案包、完整备份和 Excel 核价参数保存。
- 旧数据缺少人员配置时兼容为“司机＋导游”。
- 单平台报价选择框限制在容器内；CNY、USD、JPY、KRW 同屏展示，不再被固定高度隐藏。

## 自动验收

| 检查 | 结果 |
|---|---|
| 人员配置、工作台、历史详情、Excel 聚焦测试 | 通过：4 个文件、41 项测试 |
| 单平台报价聚焦测试 | 通过：2 个文件、28 项测试 |
| `npm.cmd run check` | 通过：30 个测试文件、321 项测试 |
| `npx.cmd playwright test` | 通过：5 项通过、1 项按设计跳过 |
| 三视口 Electron 视觉检查 | 通过：1280×720、1600×900、1920×1080；横向溢出均为 0；最小可见字号均为 12px；控制台问题为空 |
| `scripts/verify-package.ps1` | 通过：Setup、Portable 与 `win-unpacked` 结构有效 |
| fresh `app.asar` 直接检查 | 通过：包含两种人员配置、“多平台对应卖价”、单平台状态样式及 CNY/USD/JPY/KRW |
| fresh Portable 功能与持久化检查 | 通过：`1 passed`，使用测试环境所需的 Chromium sandbox 参数 |
| 安装目录普通启动探针 | 通过：不加 Chromium sandbox 参数即可开放调试端点并保持运行 |
| fresh Portable 普通启动探针 | 当前受控主机未通过：进程出现 `0x80000003`/调试目标提前关闭；未修改或削弱系统安全设置 |

## 视觉验收

- 人员配置双选项位于“行程与人数”标题右侧，没有挤压四个容量字段。
- 单平台平台选择框右侧无溢出；报价卡高度随内容自适应。
- CNY 主报价和 USD、JPY、KRW 三个币种标签均在报价卡可视边界内。
- 字号、圆角、边框、底色和现有工作台保持一致。
- P0/P1/P2 视觉问题：0。
- final result: passed

视觉证据：

- `artifacts/design-qa/staffing-and-single-platform-comparison.png`
- `artifacts/design-qa/workbench-v2-1280x720.png`
- `artifacts/design-qa/workbench-v2-1600.png`
- `artifacts/design-qa/workbench-v2-1920.png`

## Windows 产物

| 产物 | 生成时间（Asia/Shanghai） | 字节数 | SHA-256 | Authenticode |
|---|---|---:|---|---|
| `旅游商品核价工具-Setup-0.1.0.exe` | 2026-07-29 21:45:48 +08:00 | 105,894,710 | `3639E688DAF717B0D7C2DD2EA5ED73FDA94B49E927100F29F8E02CE73D9C4442` | `NotSigned` |
| `旅游商品核价工具-Portable-0.1.0.exe` | 2026-07-29 21:45:52 +08:00 | 105,664,801 | `496DE145960357800BE5713F0D9F4EB79EACEDD8D43E752EEA5B86D61AF2C33D` | `NotSigned` |
| `release/win-unpacked/resources/app.asar` | 2026-07-29 21:45:25 +08:00 | 43,476,984 | `D32A179962159E2BBDF82BB5DEFCF8F4F4099857F25E1DFA14D2945A815AA004` | 不适用 |

## 交付说明

- 本轮使用本机已缓存的官方 Electron 43.1.1 压缩包完成离线打包，未上传 GitHub。
- 两个 EXE 均未签名；Windows 可能显示来源或信誉提醒。
- 本轮不加入 `--no-sandbox` 到正式应用，也不更改 Windows 安全策略。
