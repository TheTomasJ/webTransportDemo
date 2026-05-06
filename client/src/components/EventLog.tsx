import { useEffect, useRef } from 'react'
import type { LogEntry } from '../hooks/useWebTransport'
import type { TransportEvent } from '../api/transport'

function toHex(u8: Uint8Array) {
  return Array.from(u8, b => b.toString(16).padStart(2, '0')).join(' ')
}

function Entry({ entry, myId }: { entry: LogEntry; myId: number | null }) {
  const { timestamp: ts, event } = entry

  switch (event.kind) {
    case 'connected':
      return <div className="entry evt"><Pill type="event" /><Meta ts={ts} />Connected as <strong>Client {event.id}</strong> — {event.clientCount} clients</div>
    case 'peer_joined':
      return <div className="entry evt"><Pill type="event" /><Meta ts={ts} />Client <strong>{event.peerId}</strong> joined — {event.clientCount} total</div>
    case 'peer_left':
      return <div className="entry evt"><Pill type="event" /><Meta ts={ts} />Client <strong>{event.peerId}</strong> left — {event.clientCount} total</div>
    case 'closed':
      return <div className="entry evt"><Pill type="event" /><Meta ts={ts} />Connection closed</div>
    case 'error':
      return <div className="entry evt"><Pill type="error" /><Meta ts={ts} />{event.message}</div>

    case 'message': {
      const own = event.from === myId
      return (
        <div className={`entry ${own ? 'own-msg' : 'msg'}`}>
          <Pill type="stream" />
          <Meta ts={ts} label={own ? 'You → echo' : `Client ${event.from}`} />
          <span className="body">{event.text}</span>
        </div>
      )
    }

    case 'datagram': {
      const own = event.from === myId
      return (
        <div className={`entry ${own ? 'own-dgram' : 'dgram'}`}>
          <Pill type="dgram" />
          <Meta ts={ts} label={`${own ? 'You → echo' : `Client ${event.from}`} · ${event.data.length}B`} />
          <span className="hex">{toHex(event.data)}</span>
        </div>
      )
    }
  }
}

function Pill({ type }: { type: 'stream' | 'dgram' | 'event' | 'error' }) {
  return <span className={`pill pill-${type}`}>{type === 'event' ? 'evt' : type}</span>
}

function Meta({ ts, label }: { ts: string; label?: string }) {
  return <span className="meta">{ts}{label ? ` · ${label}` : ''}</span>
}

interface Props {
  entries: LogEntry[]
  myId: number | null
}

export function EventLog({ entries, myId }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [entries.length])

  return (
    <div className="log">
      {entries.map(e => <Entry key={e.id} entry={e} myId={myId} />)}
      <div ref={bottomRef} />
    </div>
  )
}
