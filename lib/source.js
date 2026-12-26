/**
 * 读取一条导入来源：DSH 原生导出 ZIP，或单独的 session.v4.jsonl。
 */
import { promises as fs } from 'node:fs'
import { basename, extname } from 'node:path'
import { openZip } from './zip.js'
import { MAX_EVENTS, analyzeSessionLog, parseSessionLogText } from './log.js'

export const MAX_LOG_BYTES = 256 * 1024 * 1024
export const MAX_ZIP_BYTES = 512 * 1024 * 1024

const LOG_NAME_PATTERN = /^session(?:\.v(\d+))?\.jsonl$/
const IMAGE_EXTENSIONS = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
}

async function isZipFile(filePath, fileName) {
  const ext = extname(fileName).toLowerCase()
  if (ext === '.zip') return true
  if (ext === '.jsonl' || ext === '.json') return false
  const handle = await fs.open(filePath, 'r')
  try {
    const head = Buffer.alloc(4)
    const { bytesRead } = await handle.read(head, 0, 4, 0)
    return bytesRead === 4 && head[0] === 0x50 && head[1] === 0x4b
  } finally {
    await handle.close()
  }
}

function parseMediaEntry(name) {
  if (!name.startsWith('media/')) return null
  const base = name.slice('media/'.length)
  if (base.includes('/')) return null
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return null
  const extension = base.slice(dot + 1).toLowerCase()
  const mediaType = IMAGE_EXTENSIONS[extension]
  if (mediaType === undefined) return null
  return { path: name, attachmentId: base.slice(0, dot), extension, mediaType }
}

function parseFileEntry(name) {
  const parts = name.split('/')
  if (parts.length < 4 || parts[0] !== 'files') return null
  const digest = parts[2]
  if (!/^[0-9a-f]{64}$/.test(digest)) return null
  const fileName = parts.slice(3).join('/')
  if (fileName === '') return null
  return { path: name, digest, name: fileName, attachmentId: `sha256:${digest}` }
}

function pickRootLogName(names) {
  if (names.includes('session.v4.jsonl')) return 'session.v4.jsonl'
  const topLevel = names.filter(name => !name.includes('/') && LOG_NAME_PATTERN.test(name))
  if (topLevel.length === 1) return topLevel[0]
  const nested = names.filter((name) => {
    if (name.startsWith('subagents/')) return false
    if (name.startsWith('media/') || name.startsWith('files/')) return false
    return LOG_NAME_PATTERN.test(basename(name))
  })
  if (nested.length === 1) return nested[0]
  if (topLevel.length > 1 || nested.length > 1) {
    throw new Error(`ZIP 中包含多份候选会话日志，无法确定根会话：${[...topLevel, ...nested].slice(0, 5).join('、')}`)
  }
  const preview = names.slice(0, 10).join('、') || '（空）'
  throw new Error(`ZIP 中找不到 session.v4.jsonl（顶层内容：${preview}）`)
}

async function loadZip(filePath, label, sizeBytes) {
  const zip = await openZip(filePath, { maxBytes: MAX_ZIP_BYTES, maxEntryBytes: MAX_ZIP_BYTES })
  const names = zip.names
  const rootName = pickRootLogName(names)
  const rootBytes = await zip.read(rootName)
  if (rootBytes === undefined) throw new Error('ZIP 中无法读取根会话日志')
  if (rootBytes.length > MAX_LOG_BYTES) {
    throw new Error(`根会话日志过大（${rootBytes.length} 字节），当前上限为 ${MAX_LOG_BYTES} 字节`)
  }
  const { header, events } = parseSessionLogText(rootBytes.toString('utf8'))

  const subagents = names
    .filter(name => /^subagents\/[^/]+\/session(?:\.v\d+)?\.jsonl$/.test(name))
    .map(name => ({ path: name, id: name.split('/')[1] }))
  const mediaEntries = []
  const fileEntries = []
  for (const name of names) {
    const media = parseMediaEntry(name)
    if (media !== null) {
      mediaEntries.push({ ...media, bytes: zip.entries.get(name).uncompressedSize })
      continue
    }
    const file = parseFileEntry(name)
    if (file !== null) fileEntries.push({ ...file, bytes: zip.entries.get(name).uncompressedSize })
  }
  let missingAttachments = []
  if (names.includes('attachments-missing.txt')) {
    const raw = await zip.read('attachments-missing.txt')
    missingAttachments = raw.toString('utf8').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  }
  return {
    kind: 'zip',
    label,
    filePath,
    sizeBytes,
    rootName,
    header,
    events,
    zip,
    archive: {
      subagents,
      media: mediaEntries,
      files: fileEntries,
      missingAttachments,
    },
    info: analyzeSessionLog(header, events),
  }
}

async function loadJsonl(filePath, label, sizeBytes) {
  if (sizeBytes > MAX_LOG_BYTES) {
    throw new Error(`会话日志过大（${sizeBytes} 字节），当前上限为 ${MAX_LOG_BYTES} 字节`)
  }
  const text = await fs.readFile(filePath, 'utf8')
  const { header, events } = parseSessionLogText(text)
  return {
    kind: 'jsonl',
    label,
    filePath,
    sizeBytes,
    header,
    events,
    zip: null,
    archive: { subagents: [], media: [], files: [], missingAttachments: [] },
    info: analyzeSessionLog(header, events),
  }
}

/**
 * @param {string} filePath
 * @param {string} [displayName]
 */
export async function loadBundle(filePath, displayName) {
  const stat = await fs.stat(filePath)
  if (!stat.isFile()) throw new Error(`输入路径不是文件：${filePath}`)
  const name = displayName ?? basename(filePath)
  if (await isZipFile(filePath, name)) return await loadZip(filePath, name, stat.size)
  return await loadJsonl(filePath, name, stat.size)
}
