import { readStreamBytes, encodeDataDatagram, decodeServerDatagram, FrameAssembler } from './wire'

// ─── Types ────────────────────────────────────────────────────────────────────

export type ServerMessage =
  | { type: 'welcome'; id: number; count: number }
  | { type: 'join';    id: number; count: number }
  | { type: 'leave';   id: number; count: number }
  | { type: 'message'; from: number; text: string }

export type TransportEvent =
  | { kind: 'connected';   id: number; clientCount: number }
  | { kind: 'peer_joined'; peerId: number; clientCount: number }
  | { kind: 'peer_left';   peerId: number; clientCount: number }
  | { kind: 'message';     from: number; text: string }
  | { kind: 'datagram';    from: number; data: Uint8Array }
  | { kind: 'video_frame'; from: number; jpeg: Uint8Array }
  | { kind: 'error';       message: string }
  | { kind: 'closed' }

// ─── Client ───────────────────────────────────────────────────────────────────

export class WTClient {
  myId: number | null = null

  private wt: WebTransport | null = null
  private dgWriter: WritableStreamDefaultWriter<Uint8Array> | null = null
  private closed = false

  constructor(private readonly onEvent: (e: TransportEvent) => void) {}

  async connect(): Promise<void> {
    const { fingerprint, port } = await fetch('/config').then(r => r.json())
    if (this.closed) return

    this.wt = new WebTransport(`https://127.0.0.1:${port}/wt`, {
      serverCertificateHashes: [{ algorithm: 'sha-256', value: new Uint8Array(fingerprint as number[]).buffer }],
    })

    await this.wt.ready
    if (this.closed) { this.wt.close(); return }

    this.dgWriter = this.wt.datagrams.writable.getWriter()
    this.readStreams()
    this.readDatagrams()
    this.wt.closed.then(() => this.onEvent({ kind: 'closed' })).catch(() => {})
  }

  async sendStream(text: string): Promise<void> {
    const stream = await this.wt!.createUnidirectionalStream()
    const writer = stream.getWriter()
    await writer.write(new TextEncoder().encode(text))
    await writer.close()
  }

  async sendDatagram(data: Uint8Array): Promise<void> {
    await this.dgWriter!.write(encodeDataDatagram(data))
  }

  async sendVideoFragment(frag: Uint8Array): Promise<void> {
    await this.dgWriter!.write(frag)
  }

  close(): void {
    this.closed = true
    this.wt?.close()
  }

  // ── Private ────────────────────────────────────────────────────────────────

  private async readStreams(): Promise<void> {
    const reader = this.wt!.incomingUnidirectionalStreams.getReader()
    try {
      while (true) {
        const { done, value: stream } = await reader.read()
        if (done) break
        this.consumeStream(stream)
      }
    } catch {}
  }

  private async consumeStream(stream: ReadableStream<Uint8Array>): Promise<void> {
    const bytes = await readStreamBytes(stream)
    const msg = JSON.parse(new TextDecoder().decode(bytes)) as ServerMessage
    this.handleServerMessage(msg)
  }

  private handleServerMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'welcome': this.myId = msg.id; this.onEvent({ kind: 'connected',   id: msg.id,       clientCount: msg.count }); break
      case 'join':                         this.onEvent({ kind: 'peer_joined', peerId: msg.id,   clientCount: msg.count }); break
      case 'leave':                        this.onEvent({ kind: 'peer_left',   peerId: msg.id,   clientCount: msg.count }); break
      case 'message':                      this.onEvent({ kind: 'message',     from: msg.from,   text: msg.text         }); break
    }
  }

  private async readDatagrams(): Promise<void> {
    const assembler = new FrameAssembler()
    const reader = this.wt!.datagrams.readable.getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const { fromId, isVideo, payload } = decodeServerDatagram(value)
        if (isVideo) {
          const jpeg = assembler.add(fromId, payload)
          if (jpeg) this.onEvent({ kind: 'video_frame', from: fromId, jpeg })
        } else {
          this.onEvent({ kind: 'datagram', from: fromId, data: payload })
        }
      }
    } catch {}
  }
}
