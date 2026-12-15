interface Projection {
  node: { id: string }
  x: number
  y: number
  inFrame: boolean
}

// Use screen coordinates after projection. Distance along the arrow matters,
// but a nearly perpendicular candidate should lose to a slightly farther one.
export function nextInDirection(points: Projection[], id: string, dx: number, dy: number) {
  const current = points.find(point => point.node.id === id)
  if (!current) return id
  let best = id
  let score = Infinity
  for (const point of points) {
    if (!point.inFrame) continue
    const x = point.x - current.x
    const y = point.y - current.y
    const along = x * dx + y * dy
    if (along <= 0) continue
    const across = y * dx - x * dy
    const distance = along + 2 * across * across / along
    if (distance < score) {
      score = distance
      best = point.node.id
    }
  }
  return best
}
