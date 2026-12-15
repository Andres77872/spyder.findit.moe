import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { result } from '../test/fixtures'
import { indexConnections } from '../utils/connections'
import { layoutGraph } from '../utils/graphLayout'
import { cameraFlight, DIRECTIONS, travelPose } from './camera'
import { cloudDistance, cloudRadius, HALF_FOV } from './cloud'
import { layoutNeighborhood, spreadCloud, type Position } from './positions'

const items = Array.from({ length: 128 }, (_, i) => ({ id: String(i) }))
const pairs = items.flatMap((item, i) => items.slice(i + 1).map((other, j) => ({
  source: item.id,
  target: other.id,
  value: i % 8 === (i + j + 1) % 8 ? 0.97 - j / 3000 : 0.8 - j / 3000,
})))

function expectVolume(points: Position[]) {
  const extent = (axis: 'x' | 'y' | 'z') => {
    const values = points.map(node => node[axis])
    return Math.max(...values) - Math.min(...values)
  }
  const spans = [extent('x'), extent('y'), extent('z')]
  expect(Math.min(...spans) / Math.max(...spans)).toBeGreaterThan(0.6)
  const r = cloudRadius(points)
  // The whole volume, including a thumbnail margin, fits even when viewed from the side.
  expect(cloudDistance(r) * Math.sin(HALF_FOV)).toBeGreaterThan(r + 46)
}

describe('Image cloud', () => {
  it('spreads clusters across three axes while keeping close matches together', () => {
    const { overview, layoutLinks } = indexConnections(pairs)
    expect(overview.every(link => layoutLinks.includes(link))).toBe(true)
    expect(layoutLinks.length).toBeLessThanOrEqual(9 * items.length - 1)
    const cloud = layoutGraph(items, layoutLinks)
    expectVolume(cloud)
    const points = new Map(cloud.map(node => [node.id, new Vector3().copy(node)]))
    const distances = (match: boolean) => {
      const edges = pairs.filter(link => (link.value > 0.9) === match)
      return edges.reduce((sum, link) =>
        sum + points.get(link.source)!.distanceTo(points.get(link.target)!), 0) / edges.length
    }
    expect(distances(true)).toBeLessThan(distances(false) * 0.75)
  })

  it('keeps the spread and worker fallback volumetric and deterministic', () => {
    const cloud = spreadCloud(items)
    expectVolume(cloud)
    expect(spreadCloud(items)).toEqual(cloud)
    expect(spreadCloud([])).toEqual([])
    expect(cloudRadius(spreadCloud(items.slice(0, 1)))).toBe(0)
    expect(items[0]).toEqual({ id: '0' })
  })

  it('keeps the local anchor central with neighbors on both sides and stable ranks', () => {
    const entries = Array.from({ length: 6 }, (_, i) => result(i))
    const nodes = layoutNeighborhood(entries[0], entries.slice(1))
    expectVolume(nodes)
    expect(nodes[0]).toMatchObject({ x: 0, y: 0, z: 0 })
    expect(nodes.map(node => node.id)).toEqual(entries.map(entry => entry.id))
    expect(nodes.some(node => node.z < 0)).toBe(true)
    expect(nodes.some(node => node.z > 0)).toBe(true)
  })
})

describe('3D navigation', () => {
  it('resets from the rear along an arc without passing through the orbit target', () => {
    const camera = new Vector3(0, 0, -900)
    const target = new Vector3()
    const flight = cameraFlight(camera, target, new Vector3(), DIRECTIONS.front, 900, 0, 400)
    for (const t of [0, 80, 160, 240, 320]) {
      expect(flight(t)).toBe(false)
      expect(camera.distanceTo(target)).toBeCloseTo(900)
    }
    expect(flight(400)).toBe(true)
    expect(camera.z).toBeCloseTo(900)
  })

  it('travels beyond the original pivot and retraces the route from any axis', () => {
    for (const axis of Object.values(DIRECTIONS)) {
      const direction = axis.clone().normalize()
      const camera = direction.clone().multiplyScalar(1000)
      const target = new Vector3()
      function step(sign: number) {
        const pose = travelPose(camera, target, 1000, sign)
        expect(pose.distance).toBeGreaterThan(0)
        target.copy(pose.center)
        camera.copy(pose.center).addScaledVector(pose.direction, pose.distance)
      }
      for (let i = 0; i < 10; i++) step(1)
      expect(camera.dot(direction)).toBeLessThan(0)
      for (let i = 0; i < 10; i++) step(-1)
      expect(camera.dot(direction)).toBeCloseTo(1000)
      expect(target.length()).toBeCloseTo(0)
    }
  })
})
