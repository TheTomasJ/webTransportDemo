import { encodeVideoFragment } from './wire'

const FRAG_SIZE    = 1100
const CAPTURE_W    = 1280
const CAPTURE_H    = 720
const JPEG_QUALITY = 0.5
const FPS          = 5

export class ScreenCapture {
  private stream: MediaStream | null = null
  private intervalId: ReturnType<typeof setInterval> | null = null
  private frameId = 0
  private onStopped?: () => void

  get active() { return this.stream !== null }

  async start(onFragments: (frags: Uint8Array[]) => Promise<void>, onStopped?: () => void): Promise<void> {
    this.onStopped = onStopped
    this.stream = await navigator.mediaDevices.getDisplayMedia({
      video: { width: CAPTURE_W, height: CAPTURE_H, frameRate: FPS },
      audio: false,
    })

    const video = Object.assign(document.createElement('video'), { muted: true })
    video.srcObject = this.stream
    await video.play()

    const canvas = Object.assign(document.createElement('canvas'), { width: CAPTURE_W, height: CAPTURE_H })
    const ctx = canvas.getContext('2d')!

    this.intervalId = setInterval(async () => {
      if (video.readyState < video.HAVE_CURRENT_DATA) return
      ctx.drawImage(video, 0, 0, CAPTURE_W, CAPTURE_H)

      const blob = await new Promise<Blob>(res => canvas.toBlob(b => res(b!), 'image/jpeg', JPEG_QUALITY))
      const jpeg = new Uint8Array(await blob.arrayBuffer())
      const frameId = this.frameId++ & 0xFFFF
      const total = Math.ceil(jpeg.length / FRAG_SIZE)
      const frags = Array.from({ length: total }, (_, i) =>
        encodeVideoFragment(frameId, i, total, jpeg.subarray(i * FRAG_SIZE, (i + 1) * FRAG_SIZE))
      )
      await onFragments(frags)
    }, 1000 / FPS)

    this.stream.getVideoTracks()[0].addEventListener('ended', () => this.stop())
  }

  stop(): void {
    if (this.intervalId) { clearInterval(this.intervalId); this.intervalId = null }
    this.stream?.getTracks().forEach(t => t.stop())
    this.stream = null
    const cb = this.onStopped
    this.onStopped = undefined
    cb?.()
  }
}
