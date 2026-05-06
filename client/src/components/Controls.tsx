import { useRef, useState } from 'react'
import type { Stats } from '../hooks/useWebTransport'

interface Props {
  onSendStream: (text: string) => Promise<void>
  onSendDatagram: (data: Uint8Array) => Promise<void>
  onStartSharing: () => Promise<void>
  onStopSharing: () => void
  isSharing: boolean
  stats: Stats
  disabled: boolean
}

export function Controls({ onSendStream, onSendDatagram, onStartSharing, onStopSharing, isSharing, stats, disabled }: Props) {
  const textRef = useRef<HTMLTextAreaElement>(null)
  const [dgSize, setDgSize] = useState(16)

  function handleSend() {
    const text = textRef.current?.value.trim()
    if (!text) return
    onSendStream(text)
    textRef.current!.value = ''
  }

  function handleDatagram() {
    onSendDatagram(crypto.getRandomValues(new Uint8Array(dgSize)))
  }

  return (
    <aside className="sidebar">

      <section className="panel">
        <h3 className="panel-title">Stream — Text Message</h3>
        <textarea
          ref={textRef}
          className="input"
          rows={3}
          placeholder={"Type a message…\nEnter = send, Shift+Enter = newline"}
          disabled={disabled}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
        />
        <button className="btn btn-stream" disabled={disabled} onClick={handleSend}>
          ▶ Send via Stream
        </button>
      </section>

      <section className="panel">
        <h3 className="panel-title">Datagram — Binary</h3>
        <div className="row">
          <label>Bytes:</label>
          <input
            type="number" className="input-num"
            value={dgSize} min={1} max={1024}
            onChange={e => setDgSize(Number(e.target.value))}
          />
        </div>
        <button className="btn btn-dgram" disabled={disabled} onClick={handleDatagram}>
          ◆ Send Random Datagram
        </button>
      </section>

      <section className="panel">
        <h3 className="panel-title">Screen Share</h3>
        <button
          className={`btn ${isSharing ? 'btn-stop' : 'btn-share'}`}
          disabled={disabled}
          onClick={isSharing ? onStopSharing : onStartSharing}
        >
          {isSharing ? '■ Stop Sharing' : '⬡ Share Screen'}
        </button>
      </section>

      <section className="panel panel-grow">
        <h3 className="panel-title">Stats</h3>
        <div className="stat-grid">
          <Stat label="Streams Sent"  value={stats.streamsSent} color="stream" />
          <Stat label="Streams Recv"  value={stats.streamsRecv} color="stream" />
          <Stat label="Dgrams Sent"   value={stats.dgSent}      color="dgram"  />
          <Stat label="Dgrams Recv"   value={stats.dgRecv}      color="dgram"  />
        </div>
      </section>

    </aside>
  )
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="stat">
      <span className={`sv ${color}`}>{value}</span>
      <span className="sk">{label}</span>
    </div>
  )
}
