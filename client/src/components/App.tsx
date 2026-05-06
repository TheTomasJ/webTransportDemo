import { useWebTransport } from '../hooks/useWebTransport'
import { Header } from './Header'
import { EventLog } from './EventLog'
import { Controls } from './Controls'
import { VideoScreens } from './VideoScreens'

export function App() {
  const { log, conn, stats, sendStream, sendDatagram, clearLog, isSharing, screens, startSharing, stopSharing } = useWebTransport()

  return (
    <div className="layout">
      <Header conn={conn} onClear={clearLog} />
      <div className="main">
        <div className="content">
          <VideoScreens screens={screens} />
          <EventLog entries={log} myId={conn.myId} />
        </div>
        <Controls
          onSendStream={sendStream}
          onSendDatagram={sendDatagram}
          onStartSharing={startSharing}
          onStopSharing={stopSharing}
          isSharing={isSharing}
          stats={stats}
          disabled={!conn.connected}
        />
      </div>
    </div>
  )
}
