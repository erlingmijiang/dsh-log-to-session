[以下内容由deepseek harness编写]

# dsh-log-to-session（会话日志导入）

## 安装

<!-- dsh-plugin-upload:install:start -->

从 npm 下载：

```bash
npm install dsh-log-to-session
```

在 DSH 中安装并启用（DSH 会通过 npm registry / pnpm 把包装进当前 profile）：

```bash
plugin_manager install_bundle target="dsh-log-to-session"
plugin_manager set_plugin target="include:dsh-log-to-session" enabled=true
```

要求 DSH `>=0.2.0`（`engines.dsh`）。

安装后如界面未刷新，重开 DSH 窗口或刷新页面。

npm 页面：<https://www.npmjs.com/package/dsh-log-to-session>

<!-- dsh-plugin-upload:install:end -->


把 DeepSeek Harness 原生导出的会话日志重新变成**当前 Profile 中可继续对话的会话**。

DSH 的导出命令会生成一个 ZIP（内含 `session.v4.jsonl`，以及可选的 `subagents/`、`media/`、`files/`）；本插件把这份日志校验后，通过 DSH 自己的 `sessionData` 写入一个全新会话，挂到目标工作区，再用 `sessionQuery` 完整回读校验。打开即可继续聊，后续回合在当前工作区目录下执行。

## 入口与使用

1. 点击左侧栏主面板列表中的 **「导入会话日志」**（与 插件 / 插件市场 / 自动化任务 / LLM Wiki 同列），主区域会打开导入面板。
2. 在面板中提供日志来源（二选一）：
   - 把 `dsh-session-*.zip` 或 `session.v4.jsonl` 拖进虚线区域，或点「选择文件」；
   - 直接在输入框粘贴本机绝对路径，点「读取日志」。
3. 查看日志摘要（源会话 ID、标题、源工作目录、事件/回合/消息/工具调用统计、源模型、源预设、附件与子代理日志数量）和注意事项。
4. 简要配置后点「转换并继续对话」：
   - **目标工作区**：匹配源工作目录的已注册工作区；源目录不存在时可改选已有工作区，或填写绝对目录路径（不存在会自动创建并注册为工作区）。
   - **会话标题**：留空沿用日志标题；没有标题时使用首条用户消息摘要。
   - **Agent 预设**：源预设在本机不存在时默认改用本机默认预设，也可手动选择其它可用预设。
   - **下一步模型**：沿用日志中的模型，或改用本机当前默认模型（跨机器交接时推荐检查这一项）。
   - **导入后立即打开**：默认勾选，转换成功后自动刷新会话列表并打开新会话。
5. 完成后可看到新会话 ID、工作区、事件数、附件恢复统计与警告；也可手动点「打开会话」。

## 做了哪些保真处理

- 保留源日志的全部事件序列、时间戳、标题、压缩摘要与历史内容；仅追加少量收尾事件（改标题、改预设、显式固定本机模型时）。
- 源会话 ID 会替换为新生成的 `session-<uuid>`，避免和本机已有会话冲突；源日志中的 `parentSession` / `origin` / `isSeeded` 被清掉，导入结果作为独立根会话。历史分支/子代理来源会在导入前提示。
- 源工作目录 `cwd` 改写为目标工作区路径，后续回合在该目录下执行；历史事件中的旧路径文本原样保留。
- 源日志结束于未完成回合时，首次恢复由 DSH 自动补上中断收尾（插件会提示）。
- 导出包里的图片（`media/`）通过 `ctx.attachments.saveImage` 恢复，文件（`files/`）通过 `saveFile` 恢复，并核对内容寻址 ID；恢复失败只记警告，不阻断会话导入。
- 新会话的 `createdAt` 取导入时刻，使其在当前侧栏按最近活动可见；日志内事件时间保持源时间。

## 限制

- 仅支持当前会话格式 **v4**（`session.v4.jsonl`）；其它版本请先用当前 DSH 重新导出。
- 只导入主会话；导出包里的 `subagents/` 日志会被列出数量但**不会**导入，新会话不保留子代理血缘。
- 不同机器上的附件规范化策略不一致时，图片恢复可能因 ID 不一致被跳过（会在结果里提示）。
- ZIP 读取器只支持 stored / deflate，不支持 ZIP64；单来源上限：ZIP 512 MiB、日志 256 MiB、事件 20 万条。
- 不校验源日志里模型/Provider 在本机是否可用；若源模型不可用，导入时把「下一步模型」切到本机默认模型即可。

## 安全与文件落点

- 两个具名路由（`/__dsh-log-to-session/api`、`/__dsh-log-to-session/upload`）沿用 DSH Web 的默认登录认证，仅同源页面可调用；不是匿名公开接口。
- ZIP 不整体解压到磁盘，按精确条目名读取字节并校验大小与 CRC；导出包内文件名不会拼成落盘路径，不会路径穿越。
- 拖拽/选择文件会暂存到 `$DSH_HOME/tmp/dsh-log-to-session/<uuid>/`，导入成功、换一份日志或离开导入面板时清理；启动后也会清理 24 小时前的残留上传。
- 导入失败时插件会尽力回滚已写入的新会话目录、工作区成员关系与 header 索引，原日志文件不会被修改。

## 目录结构

- `index.js`：宿主入口，注册同源 JSON API 与上传路由。
- `lib/source.js`：读取 ZIP / JSONL 并解析成 header + events。
- `lib/log.js`：结构校验与摘要分析。
- `lib/zip.js`：最小 ZIP 读取器（stored/deflate）。
- `lib/importer.js`：会话写入、校验、工作区挂载、附件恢复与回滚。
- `client.js`：侧栏面板入口与主页面导入流程（浏览器半区）。
- `locale/`、`docs/DETAIL.md`：插件详情与多语言描述。
