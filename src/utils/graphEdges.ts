import { Color } from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { graphSceneColors } from '../theme/palette'
import type { GraphLink, GraphNode } from '../types'
import { CLOSEST_COUNT } from './connections'

const linked = new Color(graphSceneColors.selectedLink)
const compared = new Color(graphSceneColors.comparison)
const muted = linked.clone().multiplyScalar(0.36)

// Screen-space widths keep a visible connection when the camera zooms out.
// Both layers reuse their geometry on selection, threshold and camera changes.
export function createEdgeLayer(nodes: GraphNode[], links: GraphLink[], active = false) {
  const points = new Map(nodes.map(node => [node.id, node]))
  const geometry = new LineSegmentsGeometry()
  const capacity = active ? CLOSEST_COUNT + 1 : Math.max(links.length, 1)
  geometry.setPositions(new Float32Array(6 * capacity))
  if (active) geometry.setColors(new Float32Array(6 * capacity))
  const material = new LineMaterial({
    color: active ? 0xffffff : graphSceneColors.link,
    vertexColors: active,
    transparent: true,
    fog: !active,
    depthWrite: false,
    depthTest: false,
  })
  material.linewidth = active ? 2.4 : 1.2
  const mesh = new LineSegments2(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = active ? 1 : 0

  function setCount(count: number, subdued = false) {
    geometry.instanceCount = count
    mesh.visible = count > 0
    const density = Math.min(1, (nodes.length * 2) / Math.max(count, 1))
    material.opacity = active ? 1 : (subdued ? 0.19 : 0.68) * density
  }

  function update(edges: GraphLink[], comparison?: GraphLink) {
    const { instanceStart, instanceEnd } = geometry.attributes
    let count = 0
    for (const link of edges) {
      const from = points.get(link.source)
      const to = points.get(link.target)
      if (!from || !to) continue
      instanceStart.setXYZ(count, from.x, from.y, from.z)
      instanceEnd.setXYZ(count, to.x, to.y, to.z)
      if (active) {
        const color = !comparison ? linked : link === comparison ? compared : muted
        geometry.attributes.instanceColorStart.setXYZ(count, color.r, color.g, color.b)
        geometry.attributes.instanceColorEnd.setXYZ(count, color.r, color.g, color.b)
      }
      if (++count === capacity) break
    }
    // Start and end share an interleaved buffer for each attribute.
    instanceStart.needsUpdate = true
    if (active) geometry.attributes.instanceColorStart.needsUpdate = true
    setCount(count)
  }

  function dispose() {
    mesh.removeFromParent()
    material.dispose()
    geometry.dispose()
  }

  update(links)
  return { mesh, update, setCount, dispose }
}
