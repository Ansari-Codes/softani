export interface ZipEntryInput {
    path: string
    data: Uint8Array | string
}

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

const CRC32_TABLE = (() => {
    const table = new Uint32Array(256)
    for (let i = 0; i < 256; i += 1) {
        let c = i
        for (let k = 0; k < 8; k += 1) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
        }
        table[i] = c >>> 0
    }
    return table
})()

export function computeCrc32(bytes: Uint8Array): number {
    let crc = 0xffffffff
    for (let i = 0; i < bytes.length; i += 1) {
        crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
    }
    return (crc ^ 0xffffffff) >>> 0
}

export function isZipBuffer(bytes: Uint8Array): boolean {
    return (
        bytes.length >= 4 &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        (bytes[2] === 0x03 || bytes[2] === 0x05) &&
        (bytes[3] === 0x04 || bytes[3] === 0x06)
    )
}

function getDosDateTime(date: Date): { dosTime: number; dosDate: number } {
    const year = Math.max(1980, date.getFullYear())
    const month = date.getMonth() + 1
    const day = date.getDate()
    const hours = date.getHours()
    const minutes = date.getMinutes()
    const seconds = Math.floor(date.getSeconds() / 2)

    const dosTime = (hours << 11) | (minutes << 5) | seconds
    const dosDate = ((year - 1980) << 9) | (month << 5) | day
    return { dosTime, dosDate }
}

/**
 * Creates a standard PKZIP 2.0 archive (STORE method) with UTF-8 filenames and CRC-32 checksums.
 */
export function createZipArchive(entries: ZipEntryInput[]): Uint8Array {
    const now = getDosDateTime(new Date())
    const localParts: Uint8Array[] = []
    const centralParts: Uint8Array[] = []

    let offset = 0

    for (const entry of entries) {
        const cleanPath = entry.path.replace(/^\/+/, '')
        const nameBytes = textEncoder.encode(cleanPath)
        const dataBytes = typeof entry.data === 'string'
            ? textEncoder.encode(entry.data)
            : entry.data
        const crc = computeCrc32(dataBytes)

        // Local File Header (30 bytes + filename)
        const localHeader = new Uint8Array(30 + nameBytes.length)
        const lv = new DataView(localHeader.buffer)
        lv.setUint32(0, 0x04034b50, true) // Local file header signature
        lv.setUint16(4, 20, true) // Version needed (2.0)
        lv.setUint16(6, 0x0800, true) // General purpose bit flag (UTF-8)
        lv.setUint16(8, 0, true) // Compression method: 0 (STORE)
        lv.setUint16(10, now.dosTime, true)
        lv.setUint16(12, now.dosDate, true)
        lv.setUint32(14, crc, true)
        lv.setUint32(18, dataBytes.length, true) // Compressed size
        lv.setUint32(22, dataBytes.length, true) // Uncompressed size
        lv.setUint16(26, nameBytes.length, true)
        lv.setUint16(28, 0, true) // Extra field length
        localHeader.set(nameBytes, 30)

        localParts.push(localHeader, dataBytes)

        // Central Directory Header (46 bytes + filename)
        const centralHeader = new Uint8Array(46 + nameBytes.length)
        const cv = new DataView(centralHeader.buffer)
        cv.setUint32(0, 0x02014b50, true) // Central file header signature
        cv.setUint16(4, 20, true) // Version made by
        cv.setUint16(6, 20, true) // Version needed
        cv.setUint16(8, 0x0800, true) // UTF-8 flag
        cv.setUint16(10, 0, true) // Method: STORE
        cv.setUint16(12, now.dosTime, true)
        cv.setUint16(14, now.dosDate, true)
        cv.setUint32(16, crc, true)
        cv.setUint32(20, dataBytes.length, true)
        cv.setUint32(24, dataBytes.length, true)
        cv.setUint16(28, nameBytes.length, true)
        cv.setUint16(30, 0, true) // Extra length
        cv.setUint16(32, 0, true) // Comment length
        cv.setUint16(34, 0, true) // Disk number start
        cv.setUint16(36, 0, true) // Internal file attributes
        cv.setUint32(38, 0, true) // External file attributes
        cv.setUint32(42, offset, true) // Relative offset of local header
        centralHeader.set(nameBytes, 46)

        centralParts.push(centralHeader)

        offset += localHeader.length + dataBytes.length
    }

    const centralOffset = offset
    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0)

    // End of Central Directory Record (22 bytes)
    const eocd = new Uint8Array(22)
    const ev = new DataView(eocd.buffer)
    ev.setUint32(0, 0x06054b50, true)
    ev.setUint16(4, 0, true) // Disk number
    ev.setUint16(6, 0, true) // CD start disk
    ev.setUint16(8, entries.length, true)
    ev.setUint16(10, entries.length, true)
    ev.setUint32(12, centralSize, true)
    ev.setUint32(16, centralOffset, true)
    ev.setUint16(20, 0, true) // Comment length

    const totalLength = offset + centralSize + eocd.length
    const output = new Uint8Array(totalLength)
    let cursor = 0

    for (const part of localParts) {
        output.set(part, cursor)
        cursor += part.length
    }
    for (const part of centralParts) {
        output.set(part, cursor)
        cursor += part.length
    }
    output.set(eocd, cursor)

    return output
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
    if (typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw')
        const copy = new Uint8Array(compressed.byteLength)
        copy.set(compressed)
        const stream = new Blob([copy]).stream().pipeThrough(ds)
        const buf = await new Response(stream).arrayBuffer()
        return new Uint8Array(buf)
    }
    throw new Error('Deflate decompression is not supported in this runtime.')
}

/**
 * Extracts entries from a ZIP archive supporting STORE (0) and DEFLATE (8).
 */
export async function extractZipArchive(
    input: ArrayBuffer | Uint8Array
): Promise<Map<string, Uint8Array>> {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

    // Locate End of Central Directory (0x06054b50)
    const minOffset = Math.max(0, bytes.length - 65557)
    let eocdOffset = -1
    for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
        if (view.getUint32(i, true) === 0x06054b50) {
            eocdOffset = i
            break
        }
    }

    if (eocdOffset === -1) {
        throw new Error('Invalid ZIP archive: End of Central Directory not found.')
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true)
    const centralDirOffset = view.getUint32(eocdOffset + 16, true)

    const result = new Map<string, Uint8Array>()
    let cursor = centralDirOffset

    for (let i = 0; i < totalEntries; i += 1) {
        if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
            throw new Error('Invalid ZIP archive: corrupted Central Directory.')
        }

        const method = view.getUint16(cursor + 10, true)
        const compressedSize = view.getUint32(cursor + 20, true)
        const nameLength = view.getUint16(cursor + 28, true)
        const extraLength = view.getUint16(cursor + 30, true)
        const commentLength = view.getUint16(cursor + 32, true)
        const localHeaderOffset = view.getUint32(cursor + 42, true)

        const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength)
        const filePath = textDecoder.decode(nameBytes)
        cursor += 46 + nameLength + extraLength + commentLength

        // Skip directory entries
        if (filePath.endsWith('/')) continue

        if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
            throw new Error(`Invalid ZIP archive: corrupted Local File Header for "${filePath}".`)
        }

        const localNameLen = view.getUint16(localHeaderOffset + 26, true)
        const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
        const compressedData = bytes.subarray(dataStart, dataStart + compressedSize)

        let fileData: Uint8Array
        if (method === 0) {
            fileData = new Uint8Array(compressedData)
        } else if (method === 8) {
            fileData = await inflateRaw(compressedData)
        } else {
            throw new Error(`Unsupported ZIP compression method (${method}) for "${filePath}".`)
        }

        result.set(filePath, fileData)
    }

    return result
}

export function decodeUtf8(bytes: Uint8Array): string {
    return textDecoder.decode(bytes)
}

export function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; mimeType: string } | null {
    const match = /^data:([^;,]+)?(?:;base64)?,(.*)$/i.exec(dataUrl)
    if (!match) return null
    const mimeType = match[1] || 'application/octet-stream'
    const isBase64 = dataUrl.slice(0, dataUrl.indexOf(',')).toLowerCase().includes(';base64')
    const raw = match[2]

    if (isBase64) {
        const binary = atob(raw)
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i += 1) {
            bytes[i] = binary.charCodeAt(i)
        }
        return { bytes, mimeType }
    }

    return {
        bytes: textEncoder.encode(decodeURIComponent(raw)),
        mimeType
    }
}

export function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
    let binary = ''
    const chunkSize = 0x8000
    for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.subarray(i, i + chunkSize)
        binary += String.fromCharCode(...chunk)
    }
    return `data:${mimeType};base64,${btoa(binary)}`
}

export function extensionFromMimeType(mimeType: string): string {
    const clean = mimeType.toLowerCase().split(';')[0].trim()
    switch (clean) {
        case 'image/png': return 'png'
        case 'image/jpeg':
        case 'image/jpg': return 'jpg'
        case 'image/webp': return 'webp'
        case 'image/gif': return 'gif'
        case 'image/svg+xml': return 'svg'
        case 'audio/mpeg':
        case 'audio/mp3': return 'mp3'
        case 'audio/wav':
        case 'audio/x-wav': return 'wav'
        case 'audio/ogg': return 'ogg'
        case 'audio/mp4':
        case 'audio/aac': return 'm4a'
        default: return 'bin'
    }
}

export function guessMimeTypeFromPath(filePath: string): string {
    const ext = filePath.split('.').pop()?.toLowerCase() ?? ''
    switch (ext) {
        case 'png': return 'image/png'
        case 'jpg':
        case 'jpeg': return 'image/jpeg'
        case 'webp': return 'image/webp'
        case 'gif': return 'image/gif'
        case 'svg': return 'image/svg+xml'
        case 'mp3': return 'audio/mpeg'
        case 'wav': return 'audio/wav'
        case 'ogg': return 'audio/ogg'
        case 'm4a': return 'audio/mp4'
        default: return 'application/octet-stream'
    }
}
