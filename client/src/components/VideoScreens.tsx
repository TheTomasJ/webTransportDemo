interface Props {
  screens: Record<number, string>
}

export function VideoScreens({ screens }: Props) {
  const entries = Object.entries(screens)
  if (!entries.length) return null

  return (
    <div className="video-grid">
      {entries.map(([id, url]) => (
        <div key={id} className="video-tile">
          <img src={url} className="video-img" alt="" />
          <span className="video-label">Client {id}</span>
        </div>
      ))}
    </div>
  )
}
