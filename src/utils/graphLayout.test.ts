import { Scene, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { result } from '../test/fixtures'
import { computePairwiseLinks } from './graphData'
import { createEdgeLayer } from './graphEdges'
import { layoutGraph } from './graphLayout'

describe('3D layout of a V4 result set', () => {
  it('is repeatable and leaves shared items and links immutable', () => {
    const items = [result(1), result(2), result(3)]
    const links = computePairwiseLinks(items)
    const first = layoutGraph(items, links)
    expect(layoutGraph(items, links)).toEqual(first)
    expect(items.every(item => !('x' in item))).toBe(true)
    expect(links.every(link => typeof link.source === 'string' && typeof link.target === 'string')).toBe(true)
    expect(first.every(node => [node.x, node.y, node.z].every(Number.isFinite))).toBe(true)
  })

  it('draws 8,128 edges in one layer and reduces the count without reallocating buffers', () => {
    const items = Array.from({ length: 128 }, (_, i) => result(i))
    const nodes = items.map((item, x) => ({ ...item, x, y: 0, z: -x }))
    const { mesh, setCount, dispose } = createEdgeLayer(nodes, computePairwiseLinks(items))
    const positions = mesh.geometry.attributes.instanceStart
    expect(mesh.geometry.instanceCount).toBe(8128)
    setCount(11)
    expect(mesh.geometry.instanceCount).toBe(11)
    expect(mesh.geometry.attributes.instanceStart).toBe(positions)
    setCount(0)
    expect(mesh.visible).toBe(false)
    const scene = new Scene()
    scene.add(mesh)
    const geometry = vi.spyOn(mesh.geometry, 'dispose')
    const material = vi.spyOn(mesh.material, 'dispose')
    dispose()
    expect(geometry).toHaveBeenCalledOnce()
    expect(material).toHaveBeenCalledOnce()
    expect(scene.children).toHaveLength(0)
  })

  it('keeps both ends attached as the highlighted connection changes', () => {
    const a = { ...result(1), x: 1, y: 2, z: 3 }
    const b = { ...result(2), x: 0, y: 6, z: -7 }
    const links = [{ source: a.id, target: b.id, value: 0.9 }]
    const layer = createEdgeLayer([a, b], [], true)
    const { instanceStart, instanceEnd } = layer.mesh.geometry.attributes
    function check() {
      layer.update(links)
      expect(layer.mesh.geometry.instanceCount).toBe(1)
      expect(new Vector3().fromBufferAttribute(instanceStart, 0).distanceTo(a)).toBeLessThan(0.00001)
      expect(new Vector3().fromBufferAttribute(instanceEnd, 0).distanceTo(b)).toBeLessThan(0.00001)
    }
    check()
    b.x = 44
    b.y = -12
    check()
    layer.update([])
    expect(layer.mesh.visible).toBe(false)
    layer.dispose()
  })

  it('skips missing endpoints and isolated nodes', () => {
    const layer = createEdgeLayer([], [{ source: 'a', target: 'b', value: 1 }])
    expect(layer.mesh.geometry.instanceCount).toBe(0)
    expect(layer.mesh.visible).toBe(false)
    layer.dispose()
  })
})
