/**
 * dsh-log-to-session —— 把 DSH 导出的会话日志（ZIP 或 session.v4.jsonl）
 * 恢复成当前 Profile 中可继续对话的新会话。
 *
 * 宿主半区职责：
 *  - 同源 JSON 路由 /__dsh-log-to-session/api：state / inspect / import / discard；
 *  - 原始二进制路由 /__dsh-log-to-session/upload：浏览器拖拽或文件选择上传到临时目录；
 *  - 真正的解析、写入与工作区挂载在 lib/importer.js。
 */
import { promises as fs } from 'node:fs'
import { basename, join } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { hostCapabilities, importFile, inspectFile } from './lib/importer.js'

const API_ROUTE = '/__dsh-log-to-session/api'
const UPLOAD_ROUTE = '/__dsh-log-to-session/upload'
const MAX_JSON_BODY = 1024 * 1024
const MAX_UPLOAD_BYTES = 512 * 1024 * 1024
const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const name = 'dsh-log-to-session'
export const inject = ['sessionData', 'sessionPersistence', 'workspaceRegistry']

function resolveDshHome() {
  const fromEnv = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME !== '' ? process.env.DSH_HOME : undefined
  return fromEnv ?? join(homedir(), '.dsh')
}

function sendJson(res, status, value) {
  const text = JSON.stringify(value)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-length', String(Buffer.byteLength(text)))
  res.end(text)
}

function describeWorkspaces(registry) {
  return registry.list().map(workspace => ({
    id: workspace.id,
    title: workspace.title,
    path: workspace.path,
  }))
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_JSON_BODY) {
        reject(new Error('请求体超过 1 MiB'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (error) {
        reject(new Error(`请求体不是合法 JSON：${error instanceof Error ? error.message : String(error)}`))
      }
    })
    req.on('error', reject)
  })
}

function originAllowed(scope, req) {
  const origin = req.headers?.origin
  if (typeof origin !== 'string' || origin === '') return true
  let expected = ''
  try {
    expected = scope.webServer.getOrigin()
  } catch {
    expected = ''
  }
  return expected === '' || origin.startsWith(expected)
}

function safeUploadName(rawName) {
  const base = basename(String(rawName ?? '').replace(/\\/g, '/')) || 'source.bin'
  const cleaned = base.replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_').slice(-140)
  if (cleaned === '' || cleaned === '.' || cleaned === '..') return 'source.bin'
  return cleaned
}

export function apply(ctx) {
  const dshHome = resolveDshHome()
  const uploadRoot = join(dshHome, 'tmp', 'dsh-log-to-session')

  async function cleanupOldUploads() {
    const entries = await fs.readdir(uploadRoot, { withFileTypes: true }).catch(() => [])
    const cutoff = Date.now() - UPLOAD_TTL_MS
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const path = join(uploadRoot, entry.name)
      const stat = await fs.stat(path).catch(() => null)
      if (stat !== null && stat.mtimeMs < cutoff) {
        await fs.rm(path, { recursive: true, force: true }).catch(() => {})
      }
    }
  }

  async function resolveSource(source) {
    if (typeof source !== 'object' || source === null) throw new Error('缺少导入来源')
    if (typeof source.path === 'string' && source.path.trim() !== '') {
      const filePath = source.path.trim()
      return { filePath, displayName: basename(filePath), isUpload: false, uploadId: null }
    }
    if (typeof source.uploadId === 'string' && source.uploadId !== '') {
      const uploadId = source.uploadId
      if (!UUID_PATTERN.test(uploadId)) throw new Error('上传标识无效，请重新选择文件')
      const dir = join(uploadRoot, uploadId)
      const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
      const files = entries.filter(entry => entry.isFile()).map(entry => entry.name)
      if (files.length !== 1) throw new Error('上传文件不存在或已被清理，请重新选择文件')
      return { filePath: join(dir, files[0]), displayName: files[0], isUpload: true, uploadId }
    }
    throw new Error('请提供日志文件路径，或先拖入/选择一个日志文件')
  }

  async function discardUpload(uploadId) {
    if (typeof uploadId !== 'string' || !UUID_PATTERN.test(uploadId)) return
    await fs.rm(join(uploadRoot, uploadId), { recursive: true, force: true }).catch(() => {})
  }

  async function buildState() {
    const registry = ctx.workspaceRegistry
    const capabilities = await hostCapabilities(ctx)
    return {
      workspaces: describeWorkspaces(registry),
      presets: capabilities.presets,
      defaultPresetId: capabilities.defaultPresetId,
      localModel: capabilities.localModel,
    }
  }

  function createApiHandler(scope) {
    return async function handle(req, res) {
      try {
        if (!originAllowed(scope, req)) {
          sendJson(res, 403, { error: '跨源请求被拒绝' })
          return
        }
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: '仅支持 POST' })
          return
        }
        const contentType = String(req.headers?.['content-type'] ?? '')
        if (!/^application\/json\b/i.test(contentType)) {
          sendJson(res, 415, { error: '请求体必须是 application/json' })
          return
        }
        const body = await readJsonBody(req)
        const action = typeof body?.action === 'string' ? body.action : ''

        if (action === 'state') {
          sendJson(res, 200, await buildState())
          return
        }
        if (action === 'inspect') {
          const resolved = await resolveSource(body.source)
          const preview = await inspectFile(ctx, resolved.filePath, resolved.displayName)
          preview.upload = resolved.isUpload ? { uploadId: resolved.uploadId } : null
          sendJson(res, 200, preview)
          return
        }
        if (action === 'import') {
          const resolved = await resolveSource(body.source)
          const result = await importFile(ctx, resolved.filePath, resolved.displayName, {
            workspaceId: body.workspaceId,
            workspacePath: body.workspacePath,
            title: body.title,
            presetId: body.presetId,
            modelMode: body.modelMode,
          })
          if (resolved.isUpload) await discardUpload(resolved.uploadId)
          sendJson(res, 200, result)
          return
        }
        if (action === 'discard') {
          const source = body.source
          if (typeof source?.uploadId === 'string') await discardUpload(source.uploadId)
          sendJson(res, 200, { ok: true })
          return
        }
        sendJson(res, 400, { error: `不支持的 action「${action}」` })
      } catch (error) {
        sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) })
      }
    }
  }

  function createUploadHandler(scope) {
    return async function handle(req, res) {
      try {
        if (!originAllowed(scope, req)) {
          sendJson(res, 403, { error: '跨源请求被拒绝' })
          return
        }
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: '仅支持 POST' })
          return
        }
        let url
        try {
          url = new URL(req.url ?? '/', 'http://localhost')
        } catch {
          sendJson(res, 400, { error: '请求 URL 无效' })
          return
        }
        const fileName = safeUploadName(url.searchParams.get('name'))
        const uploadId = randomUUID()
        const dir = join(uploadRoot, uploadId)
        await fs.mkdir(dir, { recursive: true })
        const target = join(dir, fileName)
        const handle = await fs.open(target, 'w')
        let total = 0
        try {
          for await (const chunk of req) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
            total += buffer.length
            if (total > MAX_UPLOAD_BYTES) {
              const error = new Error(`文件超过上传上限（${MAX_UPLOAD_BYTES} 字节）`)
              error.statusCode = 413
              throw error
            }
            await handle.write(buffer)
          }
          await handle.sync()
        } catch (error) {
          await handle.close().catch(() => {})
          await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
          sendJson(res, error?.statusCode ?? 500, { error: error instanceof Error ? error.message : String(error) })
          return
        }
        await handle.close().catch(() => {})
        sendJson(res, 200, { uploadId, name: fileName, sizeBytes: total })
      } catch (error) {
        sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) })
      }
    }
  }

  ctx.inject(['webServer'], (scope) => {
    scope.effect(
      () => scope.webServer.register({ kind: 'exact', path: API_ROUTE, handler: createApiHandler(scope) }),
      'dsh-log-to-session: data api',
    )
    scope.effect(
      () => scope.webServer.register({ kind: 'exact', path: UPLOAD_ROUTE, handler: createUploadHandler(scope) }),
      'dsh-log-to-session: upload api',
    )
  })

  ctx.effect(() => {
    const timer = setTimeout(() => {
      cleanupOldUploads().catch((error) => {
        ctx.logger?.warn?.(`dsh-log-to-session: 清理过期上传失败：${error instanceof Error ? error.message : String(error)}`)
      })
    }, 5000)
    timer.unref?.()
    return () => clearTimeout(timer)
  }, 'dsh-log-to-session: upload cleanup')

  ctx.logger?.info?.('dsh-log-to-session: 已挂载，数据面 ' + API_ROUTE)
}
