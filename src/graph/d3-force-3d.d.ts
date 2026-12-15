// The 3D fork shares the D3 force API but takes a dimension count at creation.
// Keep that extra argument explicit so a missing "3" cannot silently select 2D.
declare module 'd3-force-3d' {
  import type { Simulation, SimulationNodeDatum } from 'd3-force'
  export { forceCenter, forceCollide, forceLink, forceManyBody, forceRadial } from 'd3-force'

  export function forceSimulation<Node extends SimulationNodeDatum & { z: number }>(
    nodes: Node[], dimensions: 3,
  ): Simulation<Node, undefined>
}
