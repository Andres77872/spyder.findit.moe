import type { GraphNode } from '../types'

type Point = Pick<GraphNode, 'x' | 'y' | 'z'>

// Fit the cloud's bounding sphere so the same framing works all the way around it.
// Keep these constants shared between the layout worker and the camera.
export const CLOUD_FOV = 57
export const HALF_FOV = CLOUD_FOV * Math.PI / 360
export const cloudDistance = (radius: number) => Math.max(260, (radius + 60) / Math.sin(HALF_FOV))

export function cloudRadius(nodes: Point[]) {
  let squared = 0
  for (const { x, y, z } of nodes) squared = Math.max(squared, x * x + y * y + z * z)
  return Math.sqrt(squared)
}

type Axis = 'x' | 'y' | 'z'

// Collision in 3D doesn't prevent a distant image from lining up behind a
// closer one. Relax the three principal projections once, in world space.
// This leaves every camera angle and every link using the exact same points.
function separate(nodes: Point[], distance: number, u: Axis, v: Axis, depth: Axis, gap: number) {
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]
    const ka = distance / (distance - a[depth])
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j]
      const kb = distance / (distance - b[depth])
      const dx = a[u] * ka - b[u] * kb
      const dy = a[v] * ka - b[v] * kb
      const squared = dx * dx + dy * dy
      const limit = gap * (ka + kb) / 2
      if (squared >= limit * limit) continue
      const correction = squared > 0 ? 0.45 * (limit / Math.sqrt(squared) - 1) : 0
      const x = squared ? dx * correction : limit / 2
      const y = dy * correction
      a[u] += x / ka
      a[v] += y / ka
      b[u] -= x / kb
      b[v] -= y / kb
    }
  }
}

export function arrangeCloud<T extends Point>(nodes: T[]) {
  if (nodes.length < 2) return nodes
  for (const axis of ['x', 'y', 'z'] as const) {
    const values = nodes.map(node => node[axis])
    const offset = (Math.min(...values) + Math.max(...values)) / 2
    for (const node of nodes) node[axis] -= offset
  }
  const gap = nodes.length < 24 ? 128 : 120
  // Keep a few displaced outliers from forcing the camera far away. Preserve
  // the wider starting radius when the user explicitly spreads the cloud.
  const limit = Math.max(cloudRadius(nodes), 166 * Math.cbrt(nodes.length))
  for (let i = 0; i < 14; i++) {
    for (const node of nodes) {
      const radius = Math.sqrt(node.x * node.x + node.y * node.y + node.z * node.z)
      if (radius <= limit) continue
      const scale = (limit + 0.15 * (radius - limit)) / radius
      node.x *= scale
      node.y *= scale
      node.z *= scale
    }
    const distance = cloudDistance(cloudRadius(nodes))
    separate(nodes, distance, 'z', 'y', 'x', gap * 0.96)
    separate(nodes, distance, 'x', 'z', 'y', gap * 0.96)
    separate(nodes, distance, 'x', 'y', 'z', gap)
  }
  return nodes
}
