import type { ConnectionState } from '../hooks/useWebTransport'

interface Props {
  conn: ConnectionState
  onClear: () => void
}

export function Header({ conn, onClear }: Props) {
  return (
    <header className="header">
      <h1>WebTransport Demo</h1>
      <div className="badge">
        <span className={`dot ${conn.connected ? 'on' : ''}`} />
        <span>{conn.connected ? 'Connected' : 'Connecting…'}</span>
      </div>
      <div className="badge">ID: <strong>{conn.myId ?? '—'}</strong></div>
      <div className="badge">Clients: <strong>{conn.clientCount || '—'}</strong></div>
      <div className="spacer" />
      <button className="btn-clear" onClick={onClear}>Clear log</button>
    </header>
  )
}
