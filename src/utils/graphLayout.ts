import * as d3 from 'd3-force-3d'
import type { GraphLink } from '../types'
import { arrangeCloud } from '../graph/cloud'
import { seedCloud, type Position } from '../graph/positions'

// Only the worker runs the simulation. Links, charge and collision all act in XYZ.
export function layoutGraph(items: { id: string }[], links: GraphLink[]): Position[] {
  const nodes = seedCloud(items)
  if (nodes.length < 2) return nodes

  // D3 replaces endpoints with object references. Keep that mutation local.
  const layoutLinks = links.map(link => ({ ...link }))
  d3.forceSimulation<Position>(nodes, 3)
    .force('link', d3.forceLink<Position, GraphLink>(layoutLinks)
      .id(node => node.id)
      .distance(link => 210 + (1 - link.value) * 780)
      .strength(link => 0.6 * link.value ** 4))
    .force('charge', d3.forceManyBody().strength(-820).distanceMin(56).distanceMax(820))
    .force('gravity', d3.forceRadial(0).strength(0.04))
    .force('center', d3.forceCenter(0, 0))
    .force('collision', d3.forceCollide().radius(116).strength(0.95))
    .alphaDecay(0.08)
    .velocityDecay(0.38)
    .stop()
    .tick(64)

  return arrangeCloud(nodes)
}
