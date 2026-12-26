/**
 * 把一份已解析的会话日志恢复为 DSH 中可继续的会话。
 *
 * 写入走 DSH 自己的 sessionData 服务（而不是手工拼 zstd 帧），这样物理格式、
 * 锁、校验和与后续格式升级都交给 DSH 负责；写入后用 sessionQuery 回读一次，
 * 确认 Surface/事件关系能被当前版本接受，再挂到目标工作区。
 */
import { promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, isAbsolute } from 'node:path'
import { loadBundle } from './source.js'

const MAX_TITLE_LENGTH = 200

function normalizePath(path) {
  return String(path).replace(/[\\/]+$/u, '').toLowerCase()
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function createWarningBag() {
  const seen = new Set()
  const list = []
  return {
    add(text) {
      const value = String(text)
      if (seen.has(value)) return
      seen.add(value)
      list.push(value)
    },
    list,
  }
}

function describeWorkspace(workspace) {
  return { id: workspace.id, title: workspace.title, path: workspace.path }
}

async function directoryExists(path) {
  try {
    const stat = await fs.stat(path)
    return stat.isDirectory()
  } catch {
    return false
  }
}

async function canonicalPath(path) {
  try {
    return await fs.realpath(path)
  } catch {
    return null
  }
}

/** 读取宿主当前可用的预设与默认模型，全部尽力而为（缺失时返回空信息）。 */
export async function hostCapabilities(ctx) {
  const presets = []
  let defaultPresetId = null
  const presetService = ctx.get('agentPresets')
  if (presetService !== undefined) {
    try {
      for (const row of await presetService.list()) {
        presets.push({
          id: row.id,
          name: row.name ?? null,
          description: row.description ?? null,
          broken: row.broken ?? null,
          isDefault: false,
        })
      }
      try {
        defaultPresetId = (await presetService.resolve(undefined)).id
      } catch {
        defaultPresetId = null
      }
      for (const preset of presets) preset.isDefault = preset.id === defaultPresetId
    } catch {
      // 预设服务不可读时按无预设名单处理
    }
  }
  let localModel = null
  try {
    const defaultModel = ctx.get('agentDefaultModel')
    const selection = defaultModel?.currentSelection?.()
    if (selection !== null && selection !== undefined
      && typeof selection.provider === 'string' && typeof selection.model === 'string') {
      localModel = {
        provider: selection.provider,
        model: selection.model,
        ...(typeof selection.reasoningEffort === 'string' && selection.reasoningEffort !== ''
          ? { reasoningEffort: selection.reasoningEffort }
          : {}),
      }
    }
  } catch {
    localModel = null
  }
  return { presets, defaultPresetId, localModel }
}

function sameSelection(left, right) {
  if (left === null || right === null) return left === right
  return left.provider === right.provider
    && left.model === right.model
    && (left.reasoningEffort ?? null) === (right.reasoningEffort ?? null)
}

function pickDefaultTarget(workspaces, info, sourceCwdExists, sourceCwdCanonical) {
  const sourceCwd = info.sourceCwd
  if (sourceCwd === null || sourceCwd === '') return null
  const normalized = normalizePath(sourceCwd)
  const matched = workspaces.find(workspace =>
    normalizePath(workspace.path) === normalized
    || (sourceCwdCanonical !== null && normalizePath(workspace.path) === normalizePath(sourceCwdCanonical)))
  if (matched !== undefined) return { workspaceId: matched.id }
  if (sourceCwdExists) return { newPath: sourceCwd }
  return null
}

function pickPresetDefaults(capabilities, sourcePreset, presetServiceMounted) {
  const usable = capabilities.presets.filter(preset => preset.broken === null || preset.broken === undefined)
  const has = id => id !== null && usable.some(preset => preset.id === id)
  const pickDefault = () => {
    if (has(capabilities.defaultPresetId)) return capabilities.defaultPresetId
    return usable.length > 0 ? usable[0].id : null
  }
  if (!presetServiceMounted) {
    return { presetId: sourcePreset, warning: null }
  }
  if (sourcePreset === null) {
    return { presetId: pickDefault(), warning: null }
  }
  if (has(sourcePreset)) return { presetId: sourcePreset, warning: null }
  const fallback = pickDefault()
  if (fallback !== null) {
    return {
      presetId: fallback,
      warning: `源日志使用的预设「${sourcePreset}」在本机不可用，默认改用「${fallback}」；可在下方选择其它可用预设。`,
    }
  }
  return {
    presetId: null,
    warning: `源日志使用的预设「${sourcePreset}」在本机不可用，且本机没有可用预设。`,
  }
}

/**
 * 只读检查一份来源，返回摘要与导入默认值。
 * @param {object} ctx
 * @param {string} filePath
 * @param {string} [displayName]
 */
export async function inspectFile(ctx, filePath, displayName) {
  const bundle = await loadBundle(filePath, displayName)
  return await buildPreview(ctx, bundle)
}

async function buildPreview(ctx, bundle) {
  const registry = ctx.workspaceRegistry
  const workspaces = registry.list().map(describeWorkspace)
  const capabilities = await hostCapabilities(ctx)
  const info = bundle.info
  const warnings = createWarningBag()

  const sourceCwd = info.sourceCwd
  const sourceCwdExists = sourceCwd !== null && sourceCwd !== '' ? await directoryExists(sourceCwd) : false
  const sourceCwdCanonical = sourceCwd !== null && sourceCwdExists ? await canonicalPath(sourceCwd) : null
  const defaultTarget = pickDefaultTarget(workspaces, info, sourceCwdExists, sourceCwdCanonical)

  const presetServiceMounted = ctx.get('agentPresets') !== undefined
  const presetDefaults = pickPresetDefaults(capabilities, info.sourcePreset, presetServiceMounted)
  if (presetDefaults.warning !== null) warnings.add(presetDefaults.warning)
  if (info.openTurn !== null) {
    warnings.add(`源日志结束于一个未完成的回合（turn ${String(info.openTurn)}）；首次打开恢复时 DSH 会自动补全中断收尾。`)
  }
  if (info.isSeeded || info.parentSession !== null || (info.origin !== null && info.origin !== undefined)) {
    warnings.add('源日志是分支/子代理会话；导入后将作为独立根会话，不保留与源父会话的血缘关系。')
  }
  if (sourceCwd === null || sourceCwd === '') {
    warnings.add('源日志没有记录工作目录，请选择目标工作区。')
  } else if (!sourceCwdExists) {
    warnings.add(`源工作目录在本机不存在：${sourceCwd}；请选择已有工作区或填写目标目录。`)
  }
  const archive = bundle.archive
  const attachmentCount = archive.media.length + archive.files.length
  if (archive.subagents.length > 0) {
    warnings.add(`导出包内含 ${archive.subagents.length} 份子代理日志；本次只导入主会话，子代理历史不会随新会话恢复。`)
  }
  if (archive.missingAttachments.length > 0) {
    const sample = archive.missingAttachments.slice(0, 2).join('；')
    warnings.add(`源导出包声明有 ${archive.missingAttachments.length} 个附件未能导出${sample === '' ? '' : `（${sample}）`}，对应引用无法恢复。`)
  }
  if (attachmentCount > 0 && ctx.get('attachments') === undefined) {
    warnings.add(`当前 DSH 未挂载附件存储；导出包中的 ${attachmentCount} 个附件将不会恢复。`)
  }

  return {
    source: {
      kind: bundle.kind,
      label: bundle.label,
      sizeBytes: bundle.sizeBytes,
      rootLog: bundle.kind === 'zip' ? bundle.rootName : bundle.label,
    },
    log: {
      sessionId: info.sourceId,
      title: info.sourceTitle,
      fallbackTitle: info.fallbackTitle,
      cwd: info.sourceCwd,
      cwdExists: sourceCwdExists,
      createdAt: info.createdAt,
      createdAtIso: info.createdAtIso,
      lastEventIso: info.lastEventIso,
      eventCount: info.eventCount,
      turns: info.turns,
      completedTurns: info.completedTurns,
      humanMessages: info.humanMessages,
      assistantMessages: info.assistantMessages,
      toolCalls: info.toolCalls,
      compactions: info.compactions,
      model: info.sourceModel,
      preset: info.sourcePreset,
      isSeeded: info.isSeeded,
      parentSession: info.parentSession,
      origin: info.origin,
      openTurn: info.openTurn,
    },
    archive: {
      subagents: archive.subagents.length,
      media: archive.media.length,
      files: archive.files.length,
      attachments: attachmentCount,
      mediaBytes: archive.media.reduce((sum, item) => sum + item.bytes, 0),
      fileBytes: archive.files.reduce((sum, item) => sum + item.bytes, 0),
      missingAttachments: archive.missingAttachments.length,
    },
    warnings: warnings.list,
    defaults: {
      target: defaultTarget,
      title: info.sourceTitle ?? info.fallbackTitle,
      presetId: presetDefaults.presetId,
      modelMode: info.sourceModel === null ? 'local' : 'keep',
      open: true,
    },
    host: {
      workspaces,
      presets: capabilities.presets,
      defaultPresetId: capabilities.defaultPresetId,
      localModel: capabilities.localModel,
    },
  }
}

async function refreshRegistryHeaderIndex(registry) {
  const listHeaders = registry.listStoredHeaders
  const replace = registry.replaceHeaderIndex
  if (typeof replace === 'function' && typeof listHeaders === 'function') {
    await replace.call(registry, await listHeaders.call(registry))
    return
  }
  throw new Error('当前 DSH 版本没有可用的工作区 header 索引重建接口，请重启 DSH 后重试导入')
}

async function rollbackSession(ctx, sessionId, workspace) {
  const registry = ctx.workspaceRegistry
  const persistence = ctx.sessionPersistence
  for (const item of registry.list()) {
    try {
      await item.detachSession(sessionId)
    } catch {
      // detach 是尽力而为
    }
  }
  if (workspace !== undefined) {
    try {
      await workspace.detachSession(sessionId)
    } catch {
      // 同上
    }
  }
  let location
  try {
    const snapshot = await persistence.stat(sessionId)
    location = snapshot?.location?.path
  } catch {
    location = undefined
  }
  if (typeof location === 'string' && location !== '' && location.includes(sessionId)) {
    try {
      await fs.rm(dirname(location), { recursive: true, force: true })
    } catch {
      // 回滚删除失败时不覆盖原始错误
    }
  }
  try {
    await refreshRegistryHeaderIndex(registry)
  } catch {
    // 同上
  }
}

async function restoreAttachments(ctx, bundle, warnings) {
  const archive = bundle.archive
  const media = archive.media
  const files = archive.files
  const result = {
    media: { total: media.length, restored: 0, skipped: [] },
    files: { total: files.length, restored: 0, skipped: [] },
  }
  if (media.length === 0 && files.length === 0) return result
  const attachments = ctx.get('attachments')
  if (attachments === undefined) {
    if (media.length > 0) result.media.skipped.push({ path: '*', reason: '未挂载附件存储' })
    if (files.length > 0) result.files.skipped.push({ path: '*', reason: '未挂载附件存储' })
    return result
  }
  for (const item of media) {
    try {
      const data = await bundle.zip.read(item.path)
      if (data === undefined) throw new Error('导出包中读不到该条目')
      const ref = await attachments.saveImage({ data, mediaType: item.mediaType })
      if (String(ref?.attachmentId) !== String(item.attachmentId)) {
        throw new Error(`恢复后的附件 ID 不一致（期望 ${item.attachmentId}，实际 ${String(ref?.attachmentId)}）`)
      }
      result.media.restored += 1
    } catch (error) {
      result.media.skipped.push({ path: item.path, reason: messageOf(error) })
    }
  }
  for (const item of files) {
    try {
      const data = await bundle.zip.read(item.path)
      if (data === undefined) throw new Error('导出包中读不到该条目')
      const ref = await attachments.saveFile({ data, name: item.name })
      if (String(ref?.attachmentId) !== item.attachmentId) {
        throw new Error(`恢复后的附件 ID 不一致（期望 ${item.attachmentId}，实际 ${String(ref?.attachmentId)}）`)
      }
      result.files.restored += 1
    } catch (error) {
      result.files.skipped.push({ path: item.path, reason: messageOf(error) })
    }
  }
  const skipped = result.media.skipped.length + result.files.skipped.length
  if (skipped > 0) {
    const first = [...result.media.skipped, ...result.files.skipped][0]
    warnings.add(`有 ${skipped} 个附件未能恢复，首个原因：${first?.reason ?? '未知错误'}。会话仍已导入，但相关图片/文件引用可能无法显示。`)
  }
  return result
}

/**
 * 将一份来源转换成新的、可继续的 DSH 会话。
 * @param {object} ctx
 * @param {string} filePath
 * @param {string} [displayName]
 * @param {{workspaceId?: string, workspacePath?: string, title?: string, presetId?: string, modelMode?: 'keep'|'local'}} [options]
 */
export async function importFile(ctx, filePath, displayName, options = {}) {
  const bundle = await loadBundle(filePath, displayName)
  const registry = ctx.workspaceRegistry
  const sessionData = ctx.sessionData
  const persistence = ctx.sessionPersistence
  const warnings = createWarningBag()
  const info = bundle.info
  if (info.openTurn !== null) {
    warnings.add(`源日志结束于一个未完成的回合（turn ${String(info.openTurn)}）；首次打开恢复时 DSH 会自动补全中断收尾。`)
  }
  if (info.isSeeded || info.parentSession !== null || (info.origin !== null && info.origin !== undefined)) {
    warnings.add('源日志是分支/子代理会话；导入后将作为独立根会话，不保留与源父会话的血缘关系。')
  }
  if (bundle.archive.subagents.length > 0) {
    warnings.add(`导出包内含 ${bundle.archive.subagents.length} 份子代理日志；本次只导入主会话，子代理历史不会随新会话恢复。`)
  }

  // 1) 目标工作区（已注册工作区或按目录路径创建/复用）
  let workspace
  if (typeof options.workspaceId === 'string' && options.workspaceId !== '') {
    workspace = registry.get(options.workspaceId)
    if (workspace === undefined) throw new Error(`目标工作区不存在：${options.workspaceId}`)
    if (!await directoryExists(workspace.path)) {
      throw new Error(`目标工作区目录不存在：${workspace.path}`)
    }
  } else {
    const rawPath = typeof options.workspacePath === 'string' ? options.workspacePath.trim() : ''
    if (rawPath === '') throw new Error('请选择目标工作区，或填写目标目录路径')
    if (!isAbsolute(rawPath)) throw new Error(`目标目录必须是绝对路径：${rawPath}`)
    workspace = await registry.resolveByPath(rawPath).catch(() => undefined)
    if (workspace === undefined) {
      await fs.mkdir(rawPath, { recursive: true })
      if (!await directoryExists(rawPath)) throw new Error(`无法创建目标目录：${rawPath}`)
      workspace = await registry.create(rawPath)
    }
  }

  // 2) 标题
  const requestedTitle = typeof options.title === 'string' ? options.title.trim() : ''
  if (requestedTitle.length > MAX_TITLE_LENGTH) {
    throw new Error(`标题过长（最多 ${MAX_TITLE_LENGTH} 个字符）`)
  }
  const sourceTitle = info.sourceTitle
  const finalTitle = requestedTitle !== '' ? requestedTitle : (sourceTitle ?? info.fallbackTitle)
  const needsTitleEvent = finalTitle !== (sourceTitle ?? null)

  // 3) Agent 预设
  const capabilities = await hostCapabilities(ctx)
  const presetService = ctx.get('agentPresets')
  const sourcePreset = info.sourcePreset
  let chosenPreset = typeof options.presetId === 'string' && options.presetId !== ''
    ? options.presetId
    : null
  if (presetService !== undefined) {
    const presetDefaults = pickPresetDefaults(capabilities, sourcePreset, true)
    if (chosenPreset === null) chosenPreset = presetDefaults.presetId
    if (chosenPreset === null) {
      if (sourcePreset !== null) chosenPreset = sourcePreset
      else {
        const usable = capabilities.presets.filter(preset => preset.broken === null || preset.broken === undefined)
        if (usable.length > 0) throw new Error('请选择一个 Agent 预设')
      }
    }
    if (chosenPreset !== null) {
      let resolved
      try {
        resolved = await presetService.resolve(chosenPreset)
      } catch (error) {
        throw new Error(`预设「${chosenPreset}」不可用：${messageOf(error)}`)
      }
      if (resolved?.broken !== undefined) {
        throw new Error(`预设「${chosenPreset}」当前不可用：${String(resolved.broken)}`)
      }
    }
  } else {
    chosenPreset = sourcePreset
  }
  const presetChanged = chosenPreset !== null && sourcePreset !== null && chosenPreset !== sourcePreset

  // 4) 模型：默认沿用日志，也可显式改用本机默认模型
  const modelMode = options.modelMode === 'local' ? 'local' : 'keep'
  let modelToRecord = null
  if (modelMode === 'local' && capabilities.localModel !== null
    && !sameSelection(capabilities.localModel, info.sourceModel)) {
    modelToRecord = capabilities.localModel
  }

  // 5) 收尾事件（都追加在原日志末尾，seq 连续）
  const appended = []
  let nextSeq = bundle.events.length
  const now = Date.now()
  const push = (type, data) => {
    appended.push({ type, seq: nextSeq, time: now, data })
    nextSeq += 1
  }
  if (presetChanged && chosenPreset !== null) push('agent-preset/selected', { agentPreset: chosenPreset })
  if (modelToRecord !== null) push('model/selection', modelToRecord)
  if (needsTitleEvent) push('session/title', { title: finalTitle, messageSeqs: [], source: { kind: 'user' } })
  const events = appended.length > 0 ? [...bundle.events, ...appended] : bundle.events

  // 6) 附件（尽力而为：失败只记警告，不阻断会话恢复）
  const attachmentResult = await restoreAttachments(ctx, bundle, warnings)
  if (bundle.archive.missingAttachments.length > 0) {
    warnings.add(`源导出包声明有 ${bundle.archive.missingAttachments.length} 个附件未能导出，对应引用无法恢复。`)
  }

  // 7) 写入新会话
  const newId = `session-${randomUUID()}`
  const header = {
    version: 4,
    id: newId,
    // 新会话在本机是此刻创建的；日志内的事件时间仍保留源时间戳。
    createdAt: Date.now(),
    cwd: workspace.path,
    isSeeded: false,
    delegationDepth: 0,
    ...(chosenPreset !== null ? { agentPreset: chosenPreset } : {}),
  }
  let created = false
  try {
    const data = await sessionData.create(header, { seed: events })
    created = true
    try {
      await data.flush()
    } finally {
      await data.close().catch(() => {})
    }
  } catch (error) {
    if (created) await rollbackSession(ctx, newId, workspace)
    throw new Error(`写入新会话失败：${messageOf(error)}`)
  }

  // 8) 用当前 DSH 的读取路径回读校验（含 Surface/事件关系校验）
  try {
    const sessionQuery = ctx.get('sessionQuery')
    if (typeof sessionQuery?.readSession === 'function') {
      const snapshot = await sessionQuery.readSession(newId)
      if (snapshot?.session?.id !== newId) throw new Error('回读的会话 ID 不一致')
    } else {
      const handle = await persistence.open(newId, 'read')
      try {
        await handle.read(0, undefined)
      } finally {
        await handle.close()
      }
    }
  } catch (error) {
    await rollbackSession(ctx, newId, workspace)
    throw new Error(`写入后校验失败，已回滚该会话：${messageOf(error)}`)
  }

  // 9) 刷新注册表 header 索引并挂到目标工作区
  try {
    await refreshRegistryHeaderIndex(registry)
    await workspace.attachSession(newId)
  } catch (error) {
    await rollbackSession(ctx, newId, workspace)
    throw new Error(`把会话挂到目标工作区失败，已回滚该会话：${messageOf(error)}`)
  }

  return {
    ok: true,
    sessionId: newId,
    title: finalTitle,
    workspace: describeWorkspace(workspace),
    sourceEventCount: bundle.events.length,
    eventCount: events.length,
    appendedEvents: appended.length,
    preset: chosenPreset,
    modelMode,
    model: modelToRecord ?? info.sourceModel,
    attachments: attachmentResult,
    warnings: warnings.list,
    source: {
      kind: bundle.kind,
      label: bundle.label,
      sessionId: info.sourceId,
      cwd: info.sourceCwd,
    },
  }
}
