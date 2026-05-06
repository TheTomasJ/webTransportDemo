// ─── Wire format ──────────────────────────────────────────────────────────────
//
//  Client → server (data):   [0x00][...data]
//  Client → server (video):  [0x01][2B frameId][1B fragIdx][1B totalFrags][...jpeg]
//  Server → client:          [4B senderId][same as above]

export async function readStreamBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = []
  const reader = stream.getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
    }
  } catch {}
  const buf = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  let off = 0
  for (const c of chunks) { buf.set(c, off); off += c.length }
  return buf
}

export function encodeDataDatagram(data: Uint8Array): Uint8Array {
  const buf = new Uint8Array(1 + data.length)
  buf[0] = 0x00
  buf.set(data, 1)
  return buf
}

// Returns payload with the type byte already stripped.
export function decodeServerDatagram(dg: Uint8Array): { fromId: number; isVideo: boolean; payload: Uint8Array } {
  const fromId = new DataView(dg.buffer, dg.byteOffset).getUint32(0, false)
  const raw = dg.slice(4)
  return { fromId, isVideo: raw[0] === 0x01, payload: raw.slice(1) }
}

export function encodeVideoFragment(frameId: number, fragIdx: number, total: number, chunk: Uint8Array): Uint8Array {
  const buf = new Uint8Array(5 + chunk.length)
  buf[0] = 0x01
  new DataView(buf.buffer).setUint16(1, frameId, false)
  buf[3] = fragIdx
  buf[4] = total
  buf.set(chunk, 5)
  return buf
}

// Reassembles fragmented video frames. Payload must NOT include the type byte.
export class FrameAssembler {
  private pending = new Map<string, { frags: (Uint8Array | undefined)[]; received: number }>()

  add(senderId: number, payload: Uint8Array): Uint8Array | null {
    const view = new DataView(payload.buffer, payload.byteOffset)
    const frameId = view.getUint16(0, false)
    const fragIdx = payload[2]
    const total   = payload[3]
    const data    = payload.subarray(4)

    const key = `${senderId}-${frameId}`
    if (!this.pending.has(key)) {
      for (const k of this.pending.keys()) {
        if (k.startsWith(`${senderId}-`)) this.pending.delete(k)
      }
      this.pending.set(key, { frags: new Array(total), received: 0 })
    }

    const entry = this.pending.get(key)!
    if (!entry.frags[fragIdx]) { entry.frags[fragIdx] = data; entry.received++ }

    if (entry.received < total) return null

    this.pending.delete(key)
    const jpeg = new Uint8Array(entry.frags.reduce((n, f) => n + (f?.length ?? 0), 0))
    let off = 0
    for (const f of entry.frags) { if (f) { jpeg.set(f, off); off += f.length } }
    return jpeg
  }
}
