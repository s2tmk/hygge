import type { PocRoute } from '../../shared/types'

interface RouteMapProps {
  route: PocRoute
}

function formatWalkingTime(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return hours > 0 ? `${hours}時間${remainingMinutes}分` : `${remainingMinutes}分`
}

export function RouteMap({ route }: RouteMapProps) {
  return (
    <div className="route-map">
      <div className="route-map-frame">
        <iframe
          title={`${route.title}の地図`}
          src={route.embedUrl}
          width="100%"
          height="100%"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      </div>
      <div className="route-map-footer">
        <p><b>約{route.distanceKm} km</b><span>徒歩約{formatWalkingTime(route.walkingMinutes)}</span></p>
        <a className="text-button route-map-link" href={route.mapUrl} target="_blank" rel="noreferrer">Googleマップで開く <span aria-hidden>↗</span></a>
      </div>
    </div>
  )
}
