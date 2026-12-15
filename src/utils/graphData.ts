import type { GraphLink, ResultItem, SearchHit } from '../types'
import { cosineSimilarity, postLabel } from '../types'

export const MAX_VISIBLE_NODES = 128

export function toResults(hits: SearchHit[], queryVector: number[], generation: number): ResultItem[] {
  const results = new Map<string, ResultItem>()
  for (const hit of hits) {
    const item = results.get(hit.id)
    if (item) {
      for (const post of hit.sources) {
        if (!item.sources.some(p => p.id === post.id && p.pool === post.pool)) item.sources.push(post)
      }
      continue
    }
    results.set(hit.id, {
      ...hit,
      sources: [...hit.sources],
      generation,
      querySimilarity: cosineSimilarity(queryVector, hit.vector),
    })
  }
  return [...results.values()]
}

export function mergeExpansion(existing: ResultItem[], hits: SearchHit[], queryVector: number[], anchor: string) {
  const known = new Set(existing.map(item => item.id))
  const generation = Math.max(0, ...existing.map(item => item.generation)) + 1
  const added = toResults(hits, queryVector, generation)
    .filter(item => !known.has(item.id))
    .slice(0, MAX_VISIBLE_NODES - 1)
  if (!added.length) return { items: existing, added: 0, replaced: 0 }
  const parent = existing.find(item => item.id === anchor)
  if (parent) {
    const foundFrom = { id: anchor, label: postLabel(parent.sources[0]) }
    for (const item of added) item.foundFrom = foundFrom
  }

  // A full initial map must still admit new neighbors. Keep the anchor and the
  // strongest remaining matches to the original upload. Reset owns a separate snapshot.
  const slots = MAX_VISIBLE_NODES - added.length
  const retained = existing.length <= slots ? existing : [...existing].sort((a, b) => {
    if (a.id === anchor) return -1
    if (b.id === anchor) return 1
    return b.querySimilarity - a.querySimilarity
  }).slice(0, slots)
  return {
    items: [...retained, ...added],
    added: added.length,
    replaced: existing.length - retained.length,
  }
}

export function computePairwiseLinks(items: ResultItem[]): GraphLink[] {
  const links: GraphLink[] = []
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      links.push({
        source: items[i].id,
        target: items[j].id,
        value: cosineSimilarity(items[i].vector, items[j].vector),
      })
    }
  }
  return links
}

export interface GraphData {
  items: ResultItem[]
  links: GraphLink[]
}

export interface GraphView extends GraphData {
  all: GraphData
  preservedIds: ReadonlySet<string>
}

const NONE_PRESERVED: ReadonlySet<string> = new Set()

export function applyThreshold(items: ResultItem[], allLinks: GraphLink[], threshold: number): GraphView {
  const passing = allLinks.filter(link => link.value >= threshold)
  const links = passing.length === allLinks.length ? allLinks : passing
  const visible = new Set<string>()
  for (const { source, target } of links) {
    visible.add(source)
    visible.add(target)
  }
  // A singleton has no pair to compare and must remain inspectable.
  return {
    all: { items, links: allLinks },
    items: threshold === 0 || items.length < 2 || visible.size === items.length
      ? items : items.filter(item => visible.has(item.id)),
    links,
    preservedIds: NONE_PRESERVED,
  }
}

export function preserveSelection(view: GraphView, items: ResultItem[], selectedId: string | null): GraphView {
  if (!selectedId || view.items.some(item => item.id === selectedId)) return view
  const selected = items.find(item => item.id === selectedId)
  if (!selected) return view
  return { ...view, items: [...view.items, selected], preservedIds: new Set([selectedId]) }
}
