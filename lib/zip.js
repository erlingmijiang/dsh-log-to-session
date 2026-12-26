/**
 * 最小 ZIP 读取器：只支持 DSH 导出包实际会用到的 stored / deflate 条目。
 *
 * 不落盘解压，也不信任条目路径——调用方按精确的条目名读取字节即可，
 * 这样导出包里的任意文件名都无法触发路径穿越。
 */
import { promises as fs } from 'node:fs'
import { promisify } from 'node:util'
import { inflateRaw } from 'node:zlib'

const inflateRawAsync = promisify(inflateRaw)
const EOCD_SIG = 0x06054b50
const CD_SIG = 0x02014b50
const LOCAL_SIG = 0x04034b50

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function findEndOfCentralDirectory(buffer) {
  if (buffer.length < 22) throw new Error('不是有效的 ZIP 文件（文件过短）')
  const min = Math.max(0, buffer.length - 22 - 0xffff)
  for (let i = buffer.length - 22; i >= min; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIG) return i
  }
  throw new Error('不是有效的 ZIP 文件（找不到中央目录结束标记）')
}

/**
 * 打开一个 ZIP 文件并建立条目索引。
 * @param {string} filePath
 * @param {{maxBytes?: number, maxEntryBytes?: number}} [options]
 */
export async function openZip(filePath, options = {}) {
  const maxBytes = options.maxBytes ?? 512 * 1024 * 1024
  const maxEntryBytes = options.maxEntryBytes ?? 512 * 1024 * 1024
  const stat = await fs.stat(filePath)
  if (!stat.isFile()) throw new Error('输入路径不是文件')
  if (stat.size > maxBytes) {
    throw new Error(`ZIP 文件过大（${stat.size} 字节），当前上限为 ${maxBytes} 字节`)
  }
  const buffer = await fs.readFile(filePath)
  const eocd = findEndOfCentralDirectory(buffer)
  const total = buffer.readUInt16LE(eocd + 10)
  const cdSize = buffer.readUInt32LE(eocd + 12)
  const cdOffset = buffer.readUInt32LE(eocd + 16)
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error('暂不支持 ZIP64 归档')
  }
  if (cdOffset + cdSize > buffer.length) throw new Error('ZIP 文件已损坏（中央目录越界）')

  const entries = new Map()
  let cursor = cdOffset
  for (let index = 0; index < total; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== CD_SIG) {
      throw new Error('ZIP 文件已损坏（中央目录条目异常）')
    }
    const flags = buffer.readUInt16LE(cursor + 8)
    const method = buffer.readUInt16LE(cursor + 10)
    const expectedCrc = buffer.readUInt32LE(cursor + 16)
    const compressedSize = buffer.readUInt32LE(cursor + 20)
    const uncompressedSize = buffer.readUInt32LE(cursor + 24)
    const nameLength = buffer.readUInt16LE(cursor + 28)
    const extraLength = buffer.readUInt16LE(cursor + 30)
    const commentLength = buffer.readUInt16LE(cursor + 32)
    const localOffset = buffer.readUInt32LE(cursor + 42)
    const nameEnd = cursor + 46 + nameLength
    if (nameEnd > buffer.length) throw new Error('ZIP 文件已损坏（条目名越界）')
    let name = buffer.subarray(cursor + 46, nameEnd).toString('utf8')
    name = name.replace(/\\/g, '/')
    if (!name.endsWith('/')) {
      entries.set(name, {
        name, flags, method, expectedCrc, compressedSize, uncompressedSize, localOffset,
      })
    }
    cursor = nameEnd + extraLength + commentLength
  }

  async function read(name) {
    const entry = entries.get(name)
    if (entry === undefined) return undefined
    if (entry.method !== 0 && entry.method !== 8) {
      throw new Error(`ZIP 条目 ${name} 使用了不支持的压缩方式 ${entry.method}`)
    }
    if (entry.uncompressedSize > maxEntryBytes) {
      throw new Error(`ZIP 条目 ${name} 解压后过大（${entry.uncompressedSize} 字节）`)
    }
    const offset = entry.localOffset
    if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== LOCAL_SIG) {
      throw new Error(`ZIP 条目 ${name} 的本地文件头异常`)
    }
    const localNameLength = buffer.readUInt16LE(offset + 26)
    const localExtraLength = buffer.readUInt16LE(offset + 28)
    const dataStart = offset + 30 + localNameLength + localExtraLength
    const dataEnd = dataStart + entry.compressedSize
    if (dataEnd > buffer.length) throw new Error(`ZIP 条目 ${name} 的数据越界`)
    const compressed = buffer.subarray(dataStart, dataEnd)
    let data
    if (entry.method === 0) data = Buffer.from(compressed)
    else data = await inflateRawAsync(compressed)
    if (data.length !== entry.uncompressedSize) {
      throw new Error(`ZIP 条目 ${name} 解压后大小不符（期望 ${entry.uncompressedSize}，实际 ${data.length}）`)
    }
    if (crc32(data) !== entry.expectedCrc) throw new Error(`ZIP 条目 ${name} 校验和不符`)
    return data
  }

  return {
    entries,
    names: [...entries.keys()],
    read,
    close() {},
  }
}
