import { useLayoutEffect, useRef, useState } from 'react'
import type { GraphLink, GraphNode } from '../types'
import { createEdgeLayer } from '../utils/graphEdges'
import { createViewport } from './viewport'

interface ViewportProps {
  layout: GraphNode[]
  visible: GraphNode[]
  links: GraphLink[]
  count: number
  highlighted: GraphLink[]
  suspended: boolean
  comparing?: GraphLink
  selectedId: string | null
  focusToken: number
  onResize: (size: number) => void
}

export function useGraphViewport({
  layout, visible, links, count, highlighted, comparing, selectedId, focusToken, onResize, suspended,
}: ViewportProps) {
  const surface = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const compass = useRef<HTMLDivElement>(null)
  const [orbiting, setOrbiting] = useState(false)
  const zoomLabel = useRef<HTMLSpanElement>(null)
  const thumbnails = useRef(new Map<string, HTMLButtonElement>())
  const viewport = useRef<ReturnType<typeof createViewport>>(null)
  const base = useRef<ReturnType<typeof createEdgeLayer> | null>(null)
  const accent = useRef<ReturnType<typeof createEdgeLayer> | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const lastFocus = useRef(0)
  const lastSelection = useRef<string | null>(null)

  useLayoutEffect(() => {
    if (!surface.current || !canvas.current || !zoomLabel.current || !compass.current) return
    const view = createViewport(surface.current, canvas.current, zoomLabel.current, compass.current, onResize, setOrbiting)
    if (!view) {
      setUnavailable(true)
      return
    }
    viewport.current = view
    return () => {
      view.dispose()
      viewport.current = null
      lastFocus.current = 0
    }
  }, [onResize])

  useLayoutEffect(() => {
    viewport.current?.suspend(suspended)
  }, [suspended])

  useLayoutEffect(() => {
    const view = viewport.current
    if (!view || !layout.length) return
    view.setLayout(layout)
    const active = createEdgeLayer(layout, [], true)
    view.scene.add(active.mesh)
    accent.current = active
    return () => {
      active.dispose()
      accent.current = null
    }
  }, [layout])

  useLayoutEffect(() => {
    const view = viewport.current
    if (!view || !layout.length) return
    const layer = createEdgeLayer(layout, links)
    view.scene.add(layer.mesh)
    base.current = layer
    return () => {
      layer.dispose()
      base.current = null
    }
  }, [layout, links])

  useLayoutEffect(() => {
    viewport.current?.bindThumbnails(thumbnails.current)
  }, [layout, visible])

  useLayoutEffect(() => {
    if (!layout.length) return
    base.current?.setCount(count, highlighted.length > 0)
    accent.current?.update(highlighted, comparing)
    viewport.current?.requestRender()
  }, [count, layout, links, highlighted, comparing])

  useLayoutEffect(() => {
    if (!layout.length) return
    if (selectedId !== lastSelection.current) viewport.current?.setOrbit(false)
    if (selectedId && focusToken && focusToken !== lastFocus.current) {
      const nearby = new Set(highlighted.flatMap(link => [link.source, link.target]))
      viewport.current?.focus(selectedId, layout.filter(node => node.id !== selectedId && nearby.has(node.id)))
      surface.current?.focus({ preventScroll: true })
    } else if (selectedId && selectedId !== lastSelection.current) {
      viewport.current?.reveal(selectedId)
    }
    lastSelection.current = selectedId
    lastFocus.current = focusToken
  }, [focusToken, selectedId, highlighted, layout])

  return { surface, canvas, compass, orbiting, zoomLabel, thumbnails, viewport, unavailable }
}
