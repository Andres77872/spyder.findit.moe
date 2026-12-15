import type { Matrix4 } from 'three'

export const angles = [
  { key: 'x', view: 'side', label: 'Side' },
  { key: 'y', view: 'top', label: 'Top' },
  { key: 'z', view: 'front', label: 'Front' },
] as const

// Project the world axes through the same camera as the thumbnails. Only the
// compass labels slide apart when two axes align; the image positions stay fixed.
export function createCompass(container: HTMLDivElement) {
  const axes = angles.map(({ key }, index) => ({
    button: container.querySelector<HTMLButtonElement>(`[data-axis="${key}"]`)!,
    arm: container.querySelector<SVGLineElement>(`.arm-${key}`)!,
    column: index * 4, x: 0, y: 0,
  }))
  return (matrix: Matrix4) => {
    for (const axis of axes) {
      axis.x = matrix.elements[axis.column] * 34
      axis.y = -matrix.elements[axis.column + 1] * 34
    }
    for (let i = 0; i < axes.length; i++) {
      const a = axes[i]
      for (let j = i + 1; j < axes.length; j++) {
        const b = axes[j]
        const dx = a.x - b.x
        const dy = a.y - b.y
        const length = Math.hypot(dx, dy)
        if (length >= 28) continue
        const offset = (28 - length) / 2
        const x = length ? offset * dx / length : offset
        const y = length ? offset * dy / length : 0
        a.x += x
        a.y += y
        b.x -= x
        b.y -= y
      }
    }
    for (const { button, arm, x, y } of axes) {
      arm.setAttribute('x2', x.toFixed(1))
      arm.setAttribute('y2', y.toFixed(1))
      button.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    }
  }
}
