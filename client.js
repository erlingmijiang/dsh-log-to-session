/**
 * dsh-log-to-session —— 浏览器半区。
 * 左侧栏全局面板入口 + 主页面上传/配置页：拖拽上传或输入本机路径 → 摘要 → 简要配置 → 导入并打开。
 */
(function () {
  if (typeof window === 'undefined') return

  window.__ModuleLoader__.load({
    id: 'dsh-log-to-session',
    factory(require) {
      const React = require('react')
      const h = React.createElement

      const PLUGIN_ID = 'dsh-log-to-session'
      const API = '/__dsh-log-to-session/api'
      const UPLOAD = '/__dsh-log-to-session/upload'
      const NS = 'logToSession'
      const PANEL_ID = 'log-to-session'

      const DICT = {
        zh: {
          panelLabel: '导入会话日志',
          title: '从日志恢复会话',
          subtitle: '把 DSH 导出的 .zip 或 session.v4.jsonl 变成可继续对话的新会话',
          dropHint: '拖入日志文件（.zip / .jsonl）到此处，或',
          chooseFile: '选择文件',
          pathPlaceholder: '或粘贴本机日志文件的绝对路径，例如 D:\\桌面\\dsh-session-xxx.zip',
          readPath: '读取日志',
          uploading: '正在上传文件…',
          reading: '正在读取日志…',
          summaryTitle: '日志摘要',
          fieldSourceId: '源会话 ID',
          fieldTitle: '日志标题',
          fieldCwd: '源工作目录',
          fieldCreated: '源创建时间',
          fieldLast: '最后事件时间',
          fieldEvents: '事件 / 回合',
          fieldMessages: '用户 / 助手消息',
          fieldTools: '工具调用 / 压缩',
          fieldModel: '源模型',
          fieldPreset: '源预设',
          fieldArchive: '导出包',
          fieldNewSessionId: '新会话 ID',
          fieldWorkspace: '工作区',
          cwdMissing: '本机不存在',
          unset: '未记录',
          configTitle: '导入配置',
          targetLabel: '目标工作区',
          chooseWorkspace: '请选择目标工作区…',
          newWorkspaceOption: '新建或使用其它目录…',
          targetPathPlaceholder: '目标目录绝对路径（不存在会自动创建）',
          targetHint: '导入后，新会话的工作目录就是这里；历史记录保留，后续回合在新目录下执行。',
          titleLabel: '会话标题',
          titlePlaceholder: '留空则沿用日志标题',
          presetLabel: 'Agent 预设',
          presetHint: '源日志的预设在本机不可用时，导入会用这里选择的预设继续后续回合。',
          presetBroken: '不可用',
          modelLabel: '下一步使用的模型',
          modelKeep: '沿用日志中的模型（{model}）',
          modelLocal: '改用本机默认模型（{model}）',
          modelHint: '若源模型在本机不可用，可改用本机默认模型。',
          openLabel: '导入完成后立即打开会话',
          importButton: '转换并继续对话',
          importing: '正在写入会话并校验…',
          back: '换一份日志',
          again: '再导入一份',
          warningsTitle: '注意',
          doneTitle: '导入完成',
          doneBody: '已创建可继续对话的会话「{title}」。',
          doneWorkspace: '{title}（{path}）',
          doneEvents: '事件 {n} 条（其中新增收尾事件 {m} 条）',
          doneAttachments: '附件恢复：图片 {mi}/{mt}，文件 {fi}/{ft}',
          openButton: '打开会话',
          openFailed: '会话已导入，但自动打开失败：{error}',
          openNotAvailable: '会话已导入。请在左侧栏打开它。',
          sourceErrorPrefix: '读取失败：',
          uploadErrorPrefix: '上传失败：',
          importErrorPrefix: '导入失败：',
          pathRequired: '请先输入日志文件路径',
          workspaceRequired: '请选择目标工作区，或填写目标目录路径',
          archiveSummary: '图片 {media} · 文件 {files} · 子代理日志 {subagents}',
          archiveMissing: '（源包声明缺失 {missing} 个附件）',
        },
        en: {
          panelLabel: 'Import session log',
          title: 'Restore session from log',
          subtitle: 'Turn a DSH-exported .zip or session.v4.jsonl into a continuable session',
          dropHint: 'Drop a session log (.zip / .jsonl) here, or',
          chooseFile: 'Choose file',
          pathPlaceholder: 'Or paste the absolute path to a local log, e.g. D:\\Desktop\\dsh-session-xxx.zip',
          readPath: 'Read log',
          uploading: 'Uploading…',
          reading: 'Reading log…',
          summaryTitle: 'Log summary',
          fieldSourceId: 'Source session ID',
          fieldTitle: 'Title',
          fieldCwd: 'Source working directory',
          fieldCreated: 'Created at',
          fieldLast: 'Last event',
          fieldEvents: 'Events / turns',
          fieldMessages: 'User / assistant messages',
          fieldTools: 'Tool calls / compactions',
          fieldModel: 'Source model',
          fieldPreset: 'Source preset',
          fieldArchive: 'Archive',
          fieldNewSessionId: 'New session ID',
          fieldWorkspace: 'Workspace',
          cwdMissing: 'missing on this machine',
          unset: 'not recorded',
          configTitle: 'Import options',
          targetLabel: 'Target workspace',
          chooseWorkspace: 'Choose a target workspace…',
          newWorkspaceOption: 'Create or use another directory…',
          targetPathPlaceholder: 'Absolute target directory (created if missing)',
          targetHint: 'The new session continues in this directory; history is preserved.',
          titleLabel: 'Session title',
          titlePlaceholder: 'Leave empty to keep the logged title',
          presetLabel: 'Agent preset',
          presetHint: 'If the source preset is unavailable here, the selected preset runs future turns.',
          presetBroken: 'unavailable',
          modelLabel: 'Model for the next turn',
          modelKeep: 'Keep the logged model ({model})',
          modelLocal: 'Use this machine\'s default model ({model})',
          modelHint: 'If the source model is unavailable here, switch to the local default.',
          openLabel: 'Open the session after import',
          importButton: 'Convert and continue',
          importing: 'Writing and verifying the session…',
          back: 'Choose another log',
          again: 'Import another',
          warningsTitle: 'Notes',
          doneTitle: 'Import complete',
          doneBody: 'Created continuable session "{title}".',
          doneWorkspace: '{title} ({path})',
          doneEvents: '{n} events ({m} added lifecycle/config events)',
          doneAttachments: 'Attachments: images {mi}/{mt}, files {fi}/{ft}',
          openButton: 'Open session',
          openFailed: 'Session imported, but opening it failed: {error}',
          openNotAvailable: 'Session imported. Open it from the sidebar.',
          sourceErrorPrefix: 'Read failed: ',
          uploadErrorPrefix: 'Upload failed: ',
          importErrorPrefix: 'Import failed: ',
          pathRequired: 'Enter the log file path first',
          workspaceRequired: 'Choose a target workspace or enter a directory path',
          archiveSummary: 'images {media} · files {files} · subagent logs {subagents}',
          archiveMissing: ' ({missing} attachments declared missing)',
        },
      }

      const CSS = [
        '.dsi-page{height:100%;min-height:0;overflow:auto;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#111);}',
        '.dsi-page-inner{width:min(780px,100%);margin:0 auto;padding:28px 24px 44px;box-sizing:border-box;display:flex;flex-direction:column;gap:16px;}',
        '.dsi-panel-head{display:flex;align-items:flex-start;gap:12px;}',
        '.dsi-panel-icon{width:42px;height:42px;border-radius:11px;background:rgba(47,111,237,.1);color:#2f6fed;display:flex;align-items:center;justify-content:center;flex:none;}',
        '.dsi-title{font-size:17px;font-weight:600;line-height:1.4;}',
        '.dsi-sub{font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-tertiary,#888);margin-top:2px;}',
        '.dsi-card{width:100%;display:flex;flex-direction:column;gap:14px;padding:18px 20px;box-sizing:border-box;background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-base,#fff));border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));border-radius:14px;}',
        '.dsi-foot{padding-top:2px;display:flex;justify-content:flex-end;gap:8px;align-items:center;flex:none;flex-wrap:wrap;}',
        '.dsi-drop{border:1.5px dashed var(--dsw-alias-border-l3,rgba(0,0,0,.18));border-radius:10px;padding:20px 18px;display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;background:var(--dsw-alias-bg-subtle,rgba(0,0,0,.02));transition:border-color .15s,background .15s;}',
        '.dsi-drop[data-over="true"]{border-color:var(--dsw-alias-state-business-primary,#3d7bfd);background:rgba(61,123,253,.06);}',
        '.dsi-drop-hint{font-size:13px;color:var(--dsw-alias-label-secondary,#555);line-height:1.5;}',
        '.dsi-path-row{display:flex;gap:8px;width:100%;}',
        '.dsi-input{flex:1;min-width:0;height:34px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.15));background:var(--dsw-alias-bg-base,#fff);color:inherit;font:inherit;font-size:13px;box-sizing:border-box;}',
        '.dsi-input:focus{outline:2px solid var(--dsw-alias-state-business-primary,#3d7bfd);outline-offset:-1px;}',
        '.dsi-btn{font-size:13px;padding:6px 14px;border-radius:8px;cursor:pointer;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));background:transparent;color:inherit;white-space:nowrap;line-height:1.4;}',
        '.dsi-btn:hover:not([disabled]){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));}',
        '.dsi-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#3d7bfd);outline-offset:1px;}',
        '.dsi-btn[data-primary="true"]{border-color:transparent;color:#fff;background:var(--dsw-alias-state-business-primary,#3d7bfd);}',
        '.dsi-btn[data-primary="true"]:hover:not([disabled]){background:var(--dsw-alias-state-business-primary,#3d7bfd);filter:brightness(.95);}',
        '.dsi-btn[disabled]{opacity:.5;cursor:not-allowed;}',
        '.dsi-section{display:flex;flex-direction:column;gap:8px;}',
        '.dsi-section-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,#666);letter-spacing:.02em;}',
        '.dsi-grid{display:grid;grid-template-columns:minmax(96px,140px) minmax(0,1fr);gap:5px 12px;font-size:12.5px;line-height:1.5;}',
        '.dsi-grid-label{color:var(--dsw-alias-label-tertiary,#888);}',
        '.dsi-grid-value{word-break:break-word;min-width:0;}',
        '.dsi-form-row{display:flex;flex-direction:column;gap:4px;}',
        '.dsi-label{font-size:12.5px;color:var(--dsw-alias-label-secondary,#555);}',
        '.dsi-select{height:34px;border-radius:8px;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.15));background:var(--dsw-alias-bg-base,#fff);color:inherit;font:inherit;font-size:13px;padding:0 8px;box-sizing:border-box;max-width:100%;}',
        '.dsi-hint{font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#888);}',
        '.dsi-warn{border:1px solid rgba(200,146,20,.38);background:rgba(200,146,20,.08);border-radius:8px;padding:8px 10px;font-size:12px;line-height:1.55;}',
        '.dsi-warn-list{margin:0;padding-left:18px;}',
        '.dsi-error{color:var(--dsw-alias-state-error-primary,#d33);font-size:12.5px;line-height:1.55;white-space:pre-wrap;word-break:break-word;}',
        '.dsi-ok{color:var(--dsw-alias-state-business-primary,#3d7bfd);font-size:14px;font-weight:600;}',
        '.dsi-check{display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;user-select:none;}',
        '.dsi-check input{margin:0;}',
        '.dsi-spinner{width:14px;height:14px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;display:inline-block;animation:dsi-spin .8s linear infinite;vertical-align:-2px;margin-right:6px;}',
        '@keyframes dsi-spin{to{transform:rotate(360deg)}}',
        '.dsi-file-hidden{display:none;}',
        '.dsi-busy{display:flex;align-items:center;justify-content:center;gap:4px;padding:30px 0;font-size:13px;color:var(--dsw-alias-label-secondary,#666);}',
        '.dsi-warning-box{display:flex;flex-direction:column;gap:4px;}',
      ].join('')

      async function callApi(body) {
        const response = await fetch(API, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
        let payload = null
        try {
          payload = await response.json()
        } catch {
          payload = null
        }
        if (!response.ok) throw new Error(payload?.error ?? `请求失败（HTTP ${response.status}）`)
        return payload
      }

      function discardUpload(uploadId) {
        if (typeof uploadId !== 'string' || uploadId === '') return
        void callApi({ action: 'discard', source: { uploadId } }).catch(() => {})
      }

      async function uploadFile(file) {
        const response = await fetch(`${UPLOAD}?name=${encodeURIComponent(file.name || 'source.bin')}`, {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream' },
          body: file,
        })
        let payload = null
        try {
          payload = await response.json()
        } catch {
          payload = null
        }
        if (!response.ok) throw new Error(payload?.error ?? `上传失败（HTTP ${response.status}）`)
        return payload
      }

      function fmtTime(iso) {
        if (typeof iso !== 'string' || iso === '') return ''
        try {
          return new Date(iso).toLocaleString()
        } catch {
          return iso
        }
      }

      function modelText(model) {
        if (model === null || model === undefined) return ''
        if (typeof model.provider !== 'string' || typeof model.model !== 'string') return ''
        return model.reasoningEffort
          ? `${model.provider}/${model.model}（${model.reasoningEffort}）`
          : `${model.provider}/${model.model}`
      }

      function Icon(props) {
        const size = typeof props?.size === 'number' ? props.size : 18
        return h('svg', {
          viewBox: '0 0 24 24',
          width: size,
          height: size,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { flex: 'none' },
        },
        h('path', { d: 'M12 16V4' }),
        h('path', { d: 'M7.5 8.5 12 4l4.5 4.5' }),
        h('path', { d: 'M5 14v4.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V14' }))
      }

      function PanelIcon(props) {
        const size = typeof props?.size === 'number' ? props.size : 18
        return h(Icon, { size })
      }

      function Warnings(props) {
        if (!props.items || props.items.length === 0) return null
        return h('div', { className: 'dsi-warn' },
          h('div', { style: { fontWeight: 600, marginBottom: '2px' } }, props.title),
          h('ul', { className: 'dsi-warn-list' }, props.items.map((item, index) => h('li', { key: index }, item))),
        )
      }

      function ImportPanel(props) {
        const t = props.t
        const ctx = props.pluginCtx
        const [phase, setPhase] = React.useState('choose')
        const [busyLabel, setBusyLabel] = React.useState('')
        const [error, setError] = React.useState(null)
        const [pathInput, setPathInput] = React.useState('')
        const [dragOver, setDragOver] = React.useState(false)
        const [preview, setPreview] = React.useState(null)
        const [source, setSource] = React.useState(null)
        const [workspaceId, setWorkspaceId] = React.useState('')
        const [newPath, setNewPath] = React.useState('')
        const [title, setTitle] = React.useState('')
        const [presetId, setPresetId] = React.useState('')
        const [modelMode, setModelMode] = React.useState('keep')
        const [openAfter, setOpenAfter] = React.useState(true)
        const [result, setResult] = React.useState(null)
        const [openError, setOpenError] = React.useState(null)
        const fileInputRef = React.useRef(null)
        const uploadIdRef = React.useRef(null)

        function clearUpload() {
          discardUpload(uploadIdRef.current)
          uploadIdRef.current = null
        }

        React.useEffect(() => () => {
          discardUpload(uploadIdRef.current)
          uploadIdRef.current = null
        }, [])

        function applyPreview(next, sourceSpec) {
          const nextUploadId = typeof sourceSpec?.uploadId === 'string' ? sourceSpec.uploadId : null
          if (uploadIdRef.current !== null && uploadIdRef.current !== nextUploadId) {
            discardUpload(uploadIdRef.current)
          }
          uploadIdRef.current = nextUploadId
          setPreview(next)
          setSource(sourceSpec)
          setError(null)
          setOpenError(null)
          setResult(null)
          const target = next.defaults?.target ?? null
          if (target !== null && typeof target.workspaceId === 'string') {
            setWorkspaceId(target.workspaceId)
            setNewPath('')
          } else if (target !== null && typeof target.newPath === 'string') {
            setWorkspaceId('__new__')
            setNewPath(target.newPath)
          } else {
            setWorkspaceId('')
            setNewPath('')
          }
          setTitle(next.defaults?.title ?? '')
          setPresetId(next.defaults?.presetId ?? '')
          setModelMode(next.defaults?.modelMode === 'local' ? 'local' : 'keep')
          setOpenAfter(next.defaults?.open !== false)
          setPhase('config')
        }

        async function inspectByPath() {
          const value = pathInput.trim()
          if (value === '') {
            setError(t('pathRequired'))
            return
          }
          setError(null)
          setPhase('busy')
          setBusyLabel(t('reading'))
          try {
            const next = await callApi({ action: 'inspect', source: { path: value } })
            applyPreview(next, { path: value })
          } catch (reason) {
            setError(t('sourceErrorPrefix') + (reason instanceof Error ? reason.message : String(reason)))
            setPhase('choose')
          }
        }

        async function inspectUploadedFile(file) {
          setError(null)
          setPhase('busy')
          setBusyLabel(t('uploading'))
          try {
            const uploaded = await uploadFile(file)
            uploadIdRef.current = uploaded.uploadId
            setBusyLabel(t('reading'))
            const next = await callApi({ action: 'inspect', source: { uploadId: uploaded.uploadId } })
            applyPreview(next, { uploadId: uploaded.uploadId })
          } catch (reason) {
            clearUpload()
            setError(t('uploadErrorPrefix') + (reason instanceof Error ? reason.message : String(reason)))
            setPhase('choose')
          }
        }

        async function tryOpen(sessionId) {
          try {
            const sessions = ctx?.get?.('sessions')
            if (typeof sessions?.refresh === 'function') await sessions.refresh()
            const uiWorkspace = ctx?.get?.('uiWorkspace')
            if (typeof uiWorkspace?.openSession === 'function') {
              uiWorkspace.openSession(sessionId)
              return { ok: true }
            }
            return { ok: false, reason: t('openNotAvailable') }
          } catch (reason) {
            return { ok: false, reason: reason instanceof Error ? reason.message : String(reason) }
          }
        }

        async function submitImport() {
          if (preview === null || source === null) return
          if (workspaceId === '') {
            setError(t('workspaceRequired'))
            return
          }
          if (workspaceId === '__new__' && newPath.trim() === '') {
            setError(t('workspaceRequired'))
            return
          }
          setError(null)
          setOpenError(null)
          setPhase('importing')
          setBusyLabel(t('importing'))
          try {
            const payload = {
              action: 'import',
              source,
              title: title.trim(),
              modelMode,
              ...(presetId === '' ? {} : { presetId }),
              ...(workspaceId === '__new__' ? { workspacePath: newPath.trim() } : { workspaceId }),
            }
            const imported = await callApi(payload)
            // 服务端在导入成功时已清理上传临时文件，这里只清掉前端引用。
            uploadIdRef.current = null
            setResult(imported)
            setPhase('done')
            if (openAfter) {
              const opened = await tryOpen(imported.sessionId)
              if (opened.ok) return
              setOpenError(t('openFailed', { error: opened.reason }))
            }
          } catch (reason) {
            setError(t('importErrorPrefix') + (reason instanceof Error ? reason.message : String(reason)))
            setPhase('config')
          }
        }

        function backToChoose() {
          clearUpload()
          setPreview(null)
          setSource(null)
          setResult(null)
          setError(null)
          setOpenError(null)
          setPhase('choose')
        }

        const onDrop = (event) => {
          event.preventDefault()
          setDragOver(false)
          const file = event.dataTransfer?.files?.[0]
          if (file) void inspectUploadedFile(file)
        }

        const warnings = preview?.warnings ?? []
        const log = preview?.log ?? null
        const host = preview?.host ?? null
        const localModel = host?.localModel ?? null
        const sourceModel = log?.model ?? null
        const presetValue = presetId
        const selectValue = workspaceId

        let body = null
        if (phase === 'choose') {
          body = h('div', { className: 'dsi-section' },
            h('div', {
              className: 'dsi-drop',
              'data-over': dragOver ? 'true' : 'false',
              onDragOver: (event) => { event.preventDefault(); setDragOver(true) },
              onDragLeave: () => setDragOver(false),
              onDrop,
            },
            h('div', { className: 'dsi-drop-hint' }, t('dropHint')),
            h('button', {
              type: 'button',
              className: 'dsi-btn',
              onClick: () => fileInputRef.current?.click(),
            }, t('chooseFile')),
            h('input', {
              ref: fileInputRef,
              className: 'dsi-file-hidden',
              type: 'file',
              accept: '.zip,.jsonl,application/zip,application/jsonl,application/octet-stream',
              onChange: (event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void inspectUploadedFile(file)
              },
            }),
            h('div', { className: 'dsi-path-row' },
              h('input', {
                className: 'dsi-input',
                type: 'text',
                value: pathInput,
                placeholder: t('pathPlaceholder'),
                spellCheck: false,
                onChange: (event) => setPathInput(event.target.value),
                onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); void inspectByPath() } },
              }),
              h('button', { type: 'button', className: 'dsi-btn', onClick: () => { void inspectByPath() } }, t('readPath')),
            ),
            ),
            error === null ? null : h('div', { className: 'dsi-error', role: 'alert' }, error),
          )
        } else if (phase === 'busy' || phase === 'importing') {
          body = h('div', { className: 'dsi-busy' },
            h('span', { className: 'dsi-spinner', 'aria-hidden': true }),
            h('span', null, busyLabel),
          )
        } else if (phase === 'config' && preview !== null && log !== null) {
          const targetWarnings = warnings
          body = h(React.Fragment, null,
            h('div', { className: 'dsi-section' },
              h('div', { className: 'dsi-section-title' }, t('summaryTitle')),
              h('div', { className: 'dsi-grid' },
                h('div', { className: 'dsi-grid-label' }, t('fieldSourceId')),
                h('div', { className: 'dsi-grid-value' }, log.sessionId),
                h('div', { className: 'dsi-grid-label' }, t('fieldTitle')),
                h('div', { className: 'dsi-grid-value' }, log.title ?? log.fallbackTitle ?? t('unset')),
                h('div', { className: 'dsi-grid-label' }, t('fieldCwd')),
                h('div', { className: 'dsi-grid-value' },
                  log.cwd === null || log.cwd === ''
                    ? t('unset')
                    : `${log.cwd}${log.cwdExists ? '' : `（${t('cwdMissing')}）`}`),
                h('div', { className: 'dsi-grid-label' }, t('fieldCreated')),
                h('div', { className: 'dsi-grid-value' }, fmtTime(log.createdAtIso)),
                h('div', { className: 'dsi-grid-label' }, t('fieldLast')),
                h('div', { className: 'dsi-grid-value' }, fmtTime(log.lastEventIso)),
                h('div', { className: 'dsi-grid-label' }, t('fieldEvents')),
                h('div', { className: 'dsi-grid-value' }, `${log.eventCount} / ${log.turns}`),
                h('div', { className: 'dsi-grid-label' }, t('fieldMessages')),
                h('div', { className: 'dsi-grid-value' }, `${log.humanMessages} / ${log.assistantMessages}`),
                h('div', { className: 'dsi-grid-label' }, t('fieldTools')),
                h('div', { className: 'dsi-grid-value' }, `${log.toolCalls} / ${log.compactions}`),
                h('div', { className: 'dsi-grid-label' }, t('fieldModel')),
                h('div', { className: 'dsi-grid-value' }, modelText(log.model) || t('unset')),
                h('div', { className: 'dsi-grid-label' }, t('fieldPreset')),
                h('div', { className: 'dsi-grid-value' }, log.preset ?? t('unset')),
                preview.archive.attachments > 0 || preview.archive.subagents > 0
                  ? h(React.Fragment, null,
                    h('div', { className: 'dsi-grid-label' }, t('fieldArchive')),
                    h('div', { className: 'dsi-grid-value' },
                      t('archiveSummary', {
                        media: preview.archive.media,
                        files: preview.archive.files,
                        subagents: preview.archive.subagents,
                      }) + (preview.archive.missingAttachments > 0
                        ? t('archiveMissing', { missing: preview.archive.missingAttachments })
                        : '')))
                  : null,
              ),
            ),
            targetWarnings.length > 0
              ? h(Warnings, { items: targetWarnings, title: t('warningsTitle') })
              : null,
            h('div', { className: 'dsi-section' },
              h('div', { className: 'dsi-section-title' }, t('configTitle')),
              h('div', { className: 'dsi-form-row' },
                h('label', { className: 'dsi-label' }, t('targetLabel')),
                h('select', {
                  className: 'dsi-select',
                  value: selectValue,
                  onChange: (event) => setWorkspaceId(event.target.value),
                },
                h('option', { value: '' }, t('chooseWorkspace')),
                (host?.workspaces ?? []).map(workspace =>
                  h('option', { key: workspace.id, value: workspace.id }, `${workspace.title} — ${workspace.path}`)),
                h('option', { value: '__new__' }, t('newWorkspaceOption')),
                ),
                selectValue === '__new__'
                  ? h('input', {
                    className: 'dsi-input',
                    type: 'text',
                    value: newPath,
                    placeholder: t('targetPathPlaceholder'),
                    spellCheck: false,
                    onChange: (event) => setNewPath(event.target.value),
                  })
                  : null,
                h('div', { className: 'dsi-hint' }, t('targetHint')),
              ),
              h('div', { className: 'dsi-form-row' },
                h('label', { className: 'dsi-label' }, t('titleLabel')),
                h('input', {
                  className: 'dsi-input',
                  type: 'text',
                  value: title,
                  placeholder: t('titlePlaceholder'),
                  onChange: (event) => setTitle(event.target.value),
                }),
              ),
              (host?.presets?.length ?? 0) > 0
                ? h('div', { className: 'dsi-form-row' },
                  h('label', { className: 'dsi-label' }, t('presetLabel')),
                  h('select', {
                    className: 'dsi-select',
                    value: presetValue,
                    onChange: (event) => setPresetId(event.target.value),
                  },
                  presetValue === '' ? h('option', { value: '' }, t('unset')) : null,
                  host.presets.map(preset =>
                    h('option', {
                      key: preset.id,
                      value: preset.id,
                      disabled: preset.broken !== null && preset.broken !== undefined,
                    }, `${preset.name ?? preset.id}（${preset.id}）${preset.broken ? ` — ${t('presetBroken')}` : ''}`)),
                  ),
                  h('div', { className: 'dsi-hint' }, t('presetHint')),
                )
                : null,
              (sourceModel !== null || localModel !== null)
                ? h('div', { className: 'dsi-form-row' },
                  h('label', { className: 'dsi-label' }, t('modelLabel')),
                  h('select', {
                    className: 'dsi-select',
                    value: modelMode,
                    onChange: (event) => setModelMode(event.target.value),
                  },
                  sourceModel !== null
                    ? h('option', { value: 'keep' }, t('modelKeep', { model: modelText(sourceModel) }))
                    : null,
                  localModel !== null
                    ? h('option', { value: 'local' }, t('modelLocal', { model: modelText(localModel) }))
                    : null,
                  ),
                  h('div', { className: 'dsi-hint' }, t('modelHint')),
                )
                : null,
              h('label', { className: 'dsi-check' },
                h('input', {
                  type: 'checkbox',
                  checked: openAfter,
                  onChange: (event) => setOpenAfter(event.target.checked),
                }),
                h('span', null, t('openLabel')),
              ),
            ),
            error === null ? null : h('div', { className: 'dsi-error', role: 'alert' }, error),
          )
        } else if (phase === 'done' && result !== null) {
          const att = result.attachments ?? { media: { restored: 0, total: 0 }, files: { restored: 0, total: 0 } }
          body = h('div', { className: 'dsi-section' },
            h('div', { className: 'dsi-ok' }, t('doneTitle')),
            h('div', null, t('doneBody', { title: result.title })),
            h('div', { className: 'dsi-grid' },
              h('div', { className: 'dsi-grid-label' }, t('fieldNewSessionId')),
              h('div', { className: 'dsi-grid-value' }, result.sessionId),
              h('div', { className: 'dsi-grid-label' }, t('fieldWorkspace')),
              h('div', { className: 'dsi-grid-value' }, result.workspace ? t('doneWorkspace', { title: result.workspace.title, path: result.workspace.path }) : ''),
              h('div', { className: 'dsi-grid-label' }, t('fieldEvents')),
              h('div', { className: 'dsi-grid-value' }, t('doneEvents', { n: result.eventCount, m: result.appendedEvents })),
              (att.media.total + att.files.total) > 0
                ? h(React.Fragment, null,
                  h('div', { className: 'dsi-grid-label' }, t('fieldArchive')),
                  h('div', { className: 'dsi-grid-value' }, t('doneAttachments', {
                    mi: att.media.restored, mt: att.media.total, fi: att.files.restored, ft: att.files.total,
                  })))
                : null,
            ),
            (result.warnings?.length ?? 0) > 0
              ? h(Warnings, { items: result.warnings, title: t('warningsTitle') })
              : null,
            openError === null ? null : h('div', { className: 'dsi-error', role: 'alert' }, openError),
          )
        }

        const footer = []
        if (phase === 'config') {
          footer.push(h('button', { key: 'back', type: 'button', className: 'dsi-btn', onClick: backToChoose }, t('back')))
          footer.push(h('button', {
            key: 'import',
            type: 'button',
            className: 'dsi-btn',
            'data-primary': 'true',
            onClick: () => { void submitImport() },
          }, t('importButton')))
        } else if (phase === 'done') {
          footer.push(h('button', { key: 'again', type: 'button', className: 'dsi-btn', onClick: backToChoose }, t('again')))
          footer.push(h('button', {
            key: 'open',
            type: 'button',
            className: 'dsi-btn',
            'data-primary': 'true',
            onClick: async () => {
              if (result === null) return
              const opened = await tryOpen(result.sessionId)
              if (opened.ok) return
              setOpenError(t('openFailed', { error: opened.reason }))
            },
          }, t('openButton')))
        }

        return h('div', { className: 'dsi-page' },
        h('div', { className: 'dsi-page-inner' },
        h('div', { className: 'dsi-panel-head' },
          h('div', { className: 'dsi-panel-icon' }, h(Icon, { size: 22 })),
          h('div', null,
            h('div', { className: 'dsi-title' }, t('title')),
            h('div', { className: 'dsi-sub' }, t('subtitle')),
          ),
        ),
        h('div', { className: 'dsi-card' }, body),
        footer.length > 0 ? h('div', { className: 'dsi-foot' }, footer) : null,
        ))
      }

      return {
        name: PLUGIN_ID,
        inject: ['slots', 'locale'],
        apply(ctx) {
          const t = ctx.locale.bind(NS)
          ctx.effect(() => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }), 'dsh-log-to-session: dictionaries')
          ctx.effect(() => {
            const style = document.createElement('style')
            style.setAttribute('data-plugin', PLUGIN_ID)
            style.textContent = CSS
            document.head.appendChild(style)
            return () => { style.remove() }
          }, 'dsh-log-to-session: styles')

          ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist',
            id: PANEL_ID,
            order: 50,
            label: () => t('panelLabel'),
          }, PanelIcon))

          ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main',
            key: PANEL_ID,
            label: t('panelLabel'),
            order: 20,
          }, (props) => h(ImportPanel, { ...props, t, pluginCtx: ctx })))
        },
      }
    },
  })
})()
