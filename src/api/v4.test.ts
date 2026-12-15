import { describe, expect, it } from 'vitest'
import { parseEncoding, parseSearchPage, parseSourceCatalog } from './v4'
import { catalog, encoding, group, page, pools, post, vector } from '../test/fixtures'

describe('V4 encodings and source catalog', () => {
  it('reads the revision returned by the encoder and orders sources by their corpus IDs', () => {
    expect(parseEncoding(encoding)).toEqual({ vector: encoding.vector, revision: 'test-embedding-revision' })
    expect(parseSourceCatalog(catalog)).toEqual(pools)
  })

  it.each([null, {}, [], [{ id_booru: 1 }]])('rejects missing source metadata (%#)', data => {
    expect(() => parseSourceCatalog(data)).toThrow()
  })

  it.each([
    { name: 'other' }, { dimension: 1024 }, { embedding_revision: '' },
  ])('rejects incompatible encoding spaces (%#)', change => {
    expect(() => parseEncoding({ ...encoding, space: { ...encoding.space, ...change } })).toThrow(/encoding/)
  })

  it.each([undefined, null, [0.8], vector(0, 0), vector(Infinity), vector(NaN), vector(4e38),
    ['1', ...vector().slice(1)]].map(value => [value]))('rejects invalid vectors on both routes (%#)', bad => {
    expect(() => parseEncoding({ ...encoding, vector: bad })).toThrow(/vector/)
    expect(() => parseSearchPage(page([{ ...group(1), vector: bad }]))).toThrow(/vector/)
  })
})

describe('SearchPage protocol 2', () => {
  it('prefers the requested pool without losing posts from other sources on the same image', () => {
    const first = post(45, 'zerochan')
    const second = post(90, 'gelbooru')
    const result = parseSearchPage(page([group(4, vector(), [first, second])]))
    expect(result.items[0]).toMatchObject({
      id: 'findit:4', img: second.img, preview: second.preview,
      sources: [{ pool: 'gelbooru', id: 90, query: second.query }, { pool: 'zerochan', source: first.source }],
    })
  })

  it('reads canonical metadata from the requested post and deduplicates posts by source and ID', () => {
    const extra = post(12, 'zerochan')
    const selected = { ...post(12), color: '#ab0CD1', size: [1920, [1080]] }
    const { items } = parseSearchPage(page([group(45, vector(), [extra, selected, extra, selected])]))
    expect(items[0]).toMatchObject({
      imageId: 45, color: '#AB0CD1', dimensions: { width: 1920, height: 1080 },
      sources: [{ id: 12, pool: 'danbooru' }, { id: 12, pool: 'zerochan' }],
    })
  })

  it('accepts a flat size pair and six hex digits without the color prefix', () => {
    const { items } = parseSearchPage(page([group(5, vector(), [{ ...post(5), size: [23, 45] }])]))
    expect(items[0]).toMatchObject({ dimensions: { width: 23, height: 45 }, color: '#AABBCC' })
  })

  it.each([
    [null, null], [[1, [2, 3]], 'inherit'], [[50, 0], '#gggggg'], [[-13, [5]], 'fff'],
    [[1.25, 4], '12aa00ff'], [['32', '56'], 'url(file)'], [[0, [0]], 0], [[4], undefined],
  ])('keeps the image when optional display metadata is invalid (%#)', (size, color) => {
    const { items } = parseSearchPage(page([{ ...group(1), content: [{ ...post(1), size, color }] }]))
    expect(items[0].dimensions).toBeUndefined()
    expect(items[0].color).toBeUndefined()
    expect(items[0].imageId).toBe(1)
  })

  it('falls back to the full image only if the preview is missing', () => {
    const hit = group(5)
    hit.content[0].preview = ''
    expect(parseSearchPage(page([hit])).items[0].preview).toBe(hit.content[0].img)
  })

  it.each([null, { results: { data: [] } }, { ...page([]), protocol_version: 3 },
    { ...page([]), items: {} }, { ...page([]), paging: {} }, { ...page([]), next_cursor: 123 },
    { ...page([]), effective_filters: { pool: pools, rating: ['e'] } },
    page([{ ...group(5), corpus_namespace: 'core' }]), page([{ ...group(5), canonical_image_id: null }]),
    page([{ ...group(5), content: [] }]), page([group(5, vector(), [{ ...post(5), query: '' }])]),
  ])('rejects incompatible or incomplete results (%#)', data => {
    expect(() => parseSearchPage(data)).toThrow()
  })

  it.each(['javascript:alert(1)', 'data:image/png;base64,AAAA', 'bad/url', 'https://user:pass@example.org/'])(
    'rejects unsafe URLs in posts and media (%#)', value => {
      for (const key of ['source', 'img', 'preview']) {
        const content = [{ ...post(3), [key]: value }]
        expect(() => parseSearchPage(page([group(3, vector(), content)]))).toThrow(/link/)
      }
    },
  )

  it('distinguishes missing lookup references from a valid empty page', () => {
    expect(parseSearchPage(page([])).items).toEqual([])
    expect(() => parseSearchPage({ ...page([]), lookup_status: 'unavailable' })).toThrow(/another result/)
  })
})
