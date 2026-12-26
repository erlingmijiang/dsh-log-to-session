/**
 * 解析并分析一份逻辑会话日志（header 行 + 事件行）。
 *
 * 这里只做结构层校验和摘要；真正的 Session 语义校验交给 DSH 自己的
 * sessionQuery 在写入后回读完成，避免在插件里复制一份容易过期的规则。
 */

export const MAX_EVENTS = 200000
const HEADER_KEYS = new Set([
  'type', 'version', 'id', 'createdAt', 'cwd', 'parentSession',
  'isSeeded', 'origin', 'delegationDepth', 'agentPreset',
])

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function selectionOf(value) {
  if (!isObject(value)) return null
  if (typeof value.provider !== 'string' || typeof value.model !== 'string') return null
  return {
    provider: value.provider,
    model: value.model,
    ...(typeof value.reasoningEffort === 'string' && value.reasoningEffort !== ''
      ? { reasoningEffort: value.reasoningEffort }
      : {}),
  }
}

function sameSelection(left, right) {
  if (left === right) return true
  if (left === null || right === null) return false
  return left.provider === right.provider
    && left.model === right.model
    && left.reasoningEffort === right.reasoningEffort
}

function selectionOfRequestHeader(data) {
  const header = data?.header
  const config = header?.config
  if (!isObject(config)) return null
  const selection = selectionOf(config)
  if (selection === null) return null
  if (header?.adapterDefaults?.reasoningEffort === true) delete selection.reasoningEffort
  return selection
}

function textOfContent(content) {
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (isObject(block) && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join(' ')
}

function truncate(text, max) {
  const oneLine = text.replace(/\s+/g, ' ').trim()
  if (oneLine.length <= max) return oneLine
  return `${oneLine.slice(0, max - 1)}…`
}

function headerError(message) {
  return new Error(`会话日志头部无效：${message}`)
}

/**
 * 解析一份逻辑 JSONL 会话日志。
 * @param {string} text
 * @returns {{header: object, events: object[]}}
 */
export function parseSessionLogText(text) {
  const normalized = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const lines = normalized.split('\n')
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop()
  if (lines.length === 0) throw new Error('会话日志为空')

  let header
  try {
    header = JSON.parse(lines[0])
  } catch {
    throw new Error('会话日志第一行不是合法 JSON')
  }
  if (!isObject(header)) throw headerError('第一行不是 JSON 对象')
  if (header.type !== 'session') throw headerError('第一行 type 不是 "session"')
  for (const key of Object.keys(header)) {
    if (!HEADER_KEYS.has(key)) throw headerError(`包含未知字段 "${key}"`)
  }
  if (typeof header.version !== 'number') throw headerError('缺少 version')
  if (header.version !== 4) {
    throw new Error(`不支持的会话格式版本 v${String(header.version)}（当前仅支持 v4，请先由当前 DSH 重新导出）`)
  }
  if (typeof header.id !== 'string' || header.id === '') throw headerError('缺少 id')
  if (typeof header.createdAt !== 'number' || !Number.isSafeInteger(header.createdAt) || header.createdAt < 0) {
    throw headerError('createdAt 必须是非负整数')
  }
  if (header.cwd !== undefined && typeof header.cwd !== 'string') throw headerError('cwd 必须是字符串')
  if (header.isSeeded !== undefined && typeof header.isSeeded !== 'boolean') throw headerError('isSeeded 必须是布尔值')
  if (header.delegationDepth !== undefined
    && (typeof header.delegationDepth !== 'number' || !Number.isSafeInteger(header.delegationDepth) || header.delegationDepth < 0)) {
    throw headerError('delegationDepth 必须是非负整数')
  }
  if (header.agentPreset !== undefined && typeof header.agentPreset !== 'string') {
    throw headerError('agentPreset 必须是字符串')
  }

  const events = []
  for (let lineIndex = 1; lineIndex < lines.length; lineIndex += 1) {
    const raw = lines[lineIndex]
    if (raw.trim() === '') continue
    let event
    try {
      event = JSON.parse(raw)
    } catch {
      throw new Error(`会话日志第 ${lineIndex + 1} 行不是合法 JSON`)
    }
    if (!isObject(event)) throw new Error(`会话日志第 ${lineIndex + 1} 行不是 JSON 对象`)
    if (typeof event.type !== 'string' || event.type === '') {
      throw new Error(`会话日志第 ${lineIndex + 1} 行缺少事件 type`)
    }
    if (typeof event.time !== 'number' || !Number.isFinite(event.time)) {
      throw new Error(`会话日志第 ${lineIndex + 1} 行缺少合法的 time`)
    }
    if (!isObject(event.data)) throw new Error(`会话日志第 ${lineIndex + 1} 行缺少事件 data 对象`)
    const expectedSeq = events.length
    if (event.seq !== expectedSeq) {
      throw new Error(`会话日志第 ${lineIndex + 1} 行 seq 不连续：期望 ${expectedSeq}，实际 ${String(event.seq)}`)
    }
    events.push(event)
    if (events.length > MAX_EVENTS) throw new Error(`会话事件数超过上限 ${MAX_EVENTS}`)
  }
  return { header, events }
}

/**
 * 从已解析的日志中提取预览与默认导入配置需要的事实。
 * @param {object} header
 * @param {object[]} events
 */
export function analyzeSessionLog(header, events) {
  let title = null
  let preset = typeof header.agentPreset === 'string' ? header.agentPreset : null
  let presetFromHeader = preset
  let lastUsedModel = null
  let pendingModel = null
  let openTurn = null
  let openStep = null
  let turns = 0
  let completedTurns = 0
  let humanMessages = 0
  let assistantMessages = 0
  let toolCalls = 0
  let compactions = 0
  let firstHumanText = ''
  let lastTitleEventSeq = null
  let lastTitleSourceKind = null

  for (const event of events) {
    switch (event.type) {
      case 'session/title': {
        if (typeof event.data.title === 'string') {
          title = event.data.title
          lastTitleEventSeq = event.seq
          lastTitleSourceKind = typeof event.data.source?.kind === 'string' ? event.data.source.kind : null
        }
        break
      }
      case 'agent-preset/selected': {
        if (typeof event.data.agentPreset === 'string') preset = event.data.agentPreset
        break
      }
      case 'model/selection': {
        const selection = selectionOf(event.data)
        if (selection !== null) pendingModel = selection
        break
      }
      case 'request/header': {
        const used = selectionOfRequestHeader(event.data)
        if (used !== null) {
          lastUsedModel = used
          if (sameSelection(pendingModel, used)) pendingModel = null
        }
        break
      }
      case 'turn/start': {
        turns += 1
        openTurn = typeof event.data.turn === 'number' ? event.data.turn : -1
        openStep = null
        break
      }
      case 'turn/end': {
        if (openTurn !== null) {
          if (event.data.reason?.kind === 'completed') completedTurns += 1
        }
        openTurn = null
        openStep = null
        break
      }
      case 'step/start': {
        openStep = typeof event.data.step === 'number' ? event.data.step : -1
        break
      }
      case 'step/end': {
        openStep = null
        break
      }
      case 'user/message': {
        if (event.data.source?.kind === 'user') {
          humanMessages += 1
          if (firstHumanText === '') firstHumanText = textOfContent(event.data.content)
        }
        break
      }
      case 'assistant/message': {
        assistantMessages += 1
        break
      }
      case 'tool/call': {
        toolCalls += 1
        break
      }
      case 'compaction/start': {
        compactions += 1
        break
      }
      default:
        break
    }
  }

  const lastEvent = events.at(-1)
  const fallbackTitle = firstHumanText !== ''
    ? truncate(firstHumanText, 48)
    : `导入会话 ${header.id.replace(/^session-/, '').slice(0, 8)}`
  return {
    sourceId: header.id,
    sourceCwd: typeof header.cwd === 'string' ? header.cwd : null,
    createdAt: header.createdAt,
    createdAtIso: new Date(header.createdAt).toISOString(),
    lastEventTime: lastEvent?.time ?? header.createdAt,
    lastEventIso: new Date(lastEvent?.time ?? header.createdAt).toISOString(),
    eventCount: events.length,
    turns,
    completedTurns,
    humanMessages,
    assistantMessages,
    toolCalls,
    compactions,
    sourceTitle: title,
    titleSourceKind: lastTitleSourceKind,
    lastTitleEventSeq,
    fallbackTitle,
    sourceModel: pendingModel ?? lastUsedModel,
    sourcePreset: preset,
    headerPreset: presetFromHeader,
    isSeeded: header.isSeeded === true,
    parentSession: typeof header.parentSession === 'string' ? header.parentSession : null,
    origin: typeof header.origin === 'string' ? header.origin : null,
    openTurn,
    openStep,
  }
}
