import { memo, useCallback, type RefObject } from 'react'
import { percent, postLabel, type GraphNode } from '../types'

interface Props {
  node: GraphNode
  anchor: boolean
  selected: boolean
  preview: boolean
  rank: number
  thumbnails: RefObject<Map<string, HTMLButtonElement>>
  onHover: (id: string | null) => void
}

// Keep unaffected thumbnail elements and their refs stable during inspection.
export default memo(function MapNode({
  node, anchor, selected, preview, rank, thumbnails, onHover,
}: Props) {
  const register = useCallback((element: HTMLButtonElement | null) => {
    if (element) thumbnails.current.set(node.id, element)
    else thumbnails.current.delete(node.id)
  }, [node.id, thumbnails])
  const classes = [
    'map-node', anchor && 'is-anchor', selected && 'is-selected', preview && 'is-preview',
    rank >= 0 && 'is-neighbor', node.generation > 0 && 'is-added',
  ].filter(Boolean).join(' ')
  return (
    <button type="button" tabIndex={-1} data-node={node.id} data-image-id={node.imageId} className={classes} ref={register}
      aria-label={`Inspect ${postLabel(node.sources[0])}, ${percent(node.querySimilarity)} similar to upload`}
      aria-pressed={selected}
      onPointerMove={event => { if (!event.buttons && event.pointerType !== 'touch') onHover(node.id) }}
      onPointerLeave={() => onHover(null)}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) onHover(node.id) }}
      onBlur={() => onHover(null)}>
      <img key={node.preview} alt="" src={node.preview} draggable={false} decoding="async"
        fetchPriority={selected || anchor ? 'auto' : 'low'} style={{ backgroundColor: node.color }}
        onError={event => { event.currentTarget.hidden = true }} />
      {rank >= 0 && <span className="map-rank">{rank + 1}</span>}
      {node.generation > 0 && <span className="map-added">+</span>}
    </button>
  )
})
