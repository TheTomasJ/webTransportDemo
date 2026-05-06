import { useCallback, useEffect, useRef, useState } from 'react'
import { WTClient, type TransportEvent } from '../api/transport'
import { ScreenCapture } from '../api/screenCapture'

export interface LogEntry {
  id: number
  timestamp: string
  event: TransportEvent
}

export interface Stats {
  streamsSent: number
  streamsRecv: number
  dgSent: number
  dgRecv: number
}

export interface ConnectionState {
  connected: boolean
  myId: number | null
  clientCount: number
}

let seq = 0

export function useWebTransport() {
  const clientRef = useRef<WTClient | null>(null)
  const captureRef = useRef(new ScreenCapture())
  const screensRef = useRef<Record<number, string>>({})

  const [log, setLog] = useState<LogEntry[]>([])
  const [conn, setConn] = useState<ConnectionState>({ connected: false, myId: null, clientCount: 0 })
  const [stats, setStats] = useState<Stats>({ streamsSent: 0, streamsRecv: 0, dgSent: 0, dgRecv: 0 })
  const [isSharing, setIsSharing] = useState(false)
  const [screens, setScreens] = useState<Record<number, string>>({})

  const addEntry = useCallback((event: TransportEvent) => {
    setLog(prev => [...prev, {
      id: ++seq,
      timestamp: new Date().toLocaleTimeString('sk', { hour12: false }),
      event,
    }])
  }, [])

  useEffect(() => {
    const client = new WTClient((event) => {
      addEntry(event)

      switch (event.kind) {
        case 'connected':
          setConn({ connected: true, myId: event.id, clientCount: event.clientCount })
          break
        case 'peer_joined':
        case 'peer_left':
          setConn(s => ({ ...s, clientCount: event.clientCount }))
          break
        case 'message':
          setStats(s => ({ ...s, streamsRecv: s.streamsRecv + 1 }))
          break
        case 'datagram':
          setStats(s => ({ ...s, dgRecv: s.dgRecv + 1 }))
          break
        case 'video_frame': {
          const url = URL.createObjectURL(new Blob([new Uint8Array(event.jpeg)], { type: 'image/jpeg' }))
          const old = screensRef.current[event.from]
          if (old) URL.revokeObjectURL(old)
          screensRef.current = { ...screensRef.current, [event.from]: url }
          setScreens(screensRef.current)
          break
        }
        case 'closed':
          setConn(s => ({ ...s, connected: false }))
          break
      }
    })

    clientRef.current = client
    client.connect().catch(err => addEntry({ kind: 'error', message: err.message }))

    return () => {
      client.close()
      captureRef.current.stop()
      Object.values(screensRef.current).forEach(u => URL.revokeObjectURL(u))
    }
  }, [addEntry])

  const sendStream = useCallback(async (text: string) => {
    await clientRef.current?.sendStream(text)
    setStats(s => ({ ...s, streamsSent: s.streamsSent + 1 }))
  }, [])

  const sendDatagram = useCallback(async (data: Uint8Array) => {
    await clientRef.current?.sendDatagram(data)
    setStats(s => ({ ...s, dgSent: s.dgSent + 1 }))
  }, [])

  const startSharing = useCallback(async () => {
    const client = clientRef.current
    if (!client) return
    try {
      await captureRef.current.start(
        async (frags) => { for (const f of frags) await client.sendVideoFragment(f) },
        () => setIsSharing(false),
      )
      setIsSharing(true)
    } catch (err: any) {
      addEntry({ kind: 'error', message: `Screen share: ${err.message}` })
    }
  }, [addEntry])

  const stopSharing = useCallback(() => {
    captureRef.current.stop()
  }, [])

  const clearLog = useCallback(() => setLog([]), [])

  return { log, conn, stats, sendStream, sendDatagram, clearLog, isSharing, screens, startSharing, stopSharing }
}
