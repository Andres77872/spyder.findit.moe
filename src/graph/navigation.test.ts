import { describe, expect, it } from 'vitest'
import { nextInDirection } from './navigation'

const points = [
  { node: { id: 'center' }, x: 100, y: 100, inFrame: true },
  { node: { id: 'above' }, x: 100, y: 10, inFrame: true },
  { node: { id: 'next' }, x: 160, y: 112, inFrame: true },
  { node: { id: 'diagonal' }, x: 108, y: 190, inFrame: true },
  { node: { id: 'behind' }, x: 101, y: 100, inFrame: false },
]

describe('Projected arrow navigation', () => {
  it('prefers nodes ahead and ignores hidden or nearly perpendicular points', () => {
    expect(nextInDirection(points, 'center', 1, 0)).toBe('next')
    expect(nextInDirection(points, 'center', 0, -1)).toBe('above')
    expect(nextInDirection(points, 'center', 0, 1)).toBe('diagonal')
    expect(nextInDirection(points, 'next', -1, 0)).toBe('center')
  })

  it('stays put when there is no available target', () => {
    expect(nextInDirection(points, 'center', -1, 0)).toBe('center')
    expect(nextInDirection(points, 'center', 0, 0)).toBe('center')
    expect(nextInDirection([], 'missing', 1, 0)).toBe('missing')
  })
})
