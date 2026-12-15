import { Fog, MathUtils, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { GraphNode } from '../types'
import { getNodeSizeTier } from '../types'
import { cameraFlight, DIRECTIONS, travelPose, type ViewAngle } from './camera'
import { cloudDistance, cloudRadius, CLOUD_FOV, HALF_FOV } from './cloud'
import { nextInDirection } from './navigation'
import { createCompass } from './compass'

const ORIGIN = new Vector3()
const SIZES = { small: 68, medium: 80, large: 92 }
const MIN_DISTANCE = 82
const FOCAL_SCALE = 1 / (2 * Math.tan(HALF_FOV))

export function createViewport(
  surface: HTMLDivElement,
  canvas: HTMLCanvasElement,
  zoomLabel: HTMLSpanElement,
  compass: HTMLDivElement,
  onResize: (shortSide: number) => void,
  onOrbit: (active: boolean) => void,
) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true })
  if (!context) return null
  const renderer = new WebGLRenderer({ canvas, context, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  const scene = new Scene()
  const fog = new Fog(0x102137, 0, 3000)
  scene.fog = fog
  const camera = new PerspectiveCamera(CLOUD_FOV, 1, 1, 30000)
  camera.position.set(0, 0, 800)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const controls = new OrbitControls(camera, surface)
  controls.enableDamping = !reduced.matches
  controls.dampingFactor = 0.18
  controls.autoRotateSpeed = 1.45
  controls.zoomToCursor = true
  controls.minDistance = MIN_DISTANCE
  controls.rotateSpeed = 0.74
  controls.zoomSpeed = 0.9
  controls.panSpeed = 0.85
  controls.minPolarAngle = 0.001
  controls.maxPolarAngle = Math.PI - 0.001

  const orientCompass = createCompass(compass)
  const projected = new Vector3()
  let width = 1
  let height = 1
  let shortSide = 1
  let radius = 1
  let homeDistance = 800
  let frame: number | null = null
  let lastDraw = 0
  let flight: ReturnType<typeof cameraFlight> | null = null
  let visible = true
  let suspended = false
  let nodes: GraphNode[] = []
  let targets: {
    node: GraphNode; element: HTMLButtonElement; size: number; x: number; y: number; inFrame: boolean
  }[] = []

  function requestRender() {
    if (visible && !suspended && frame === null) frame = requestAnimationFrame(draw)
  }

  function draw(now: number) {
    frame = null
    if (!visible || suspended) return
    if (flight && flight(now)) flight = null
    const elapsed = MathUtils.clamp((now - lastDraw) / 1000, 0, 0.05)
    lastDraw = now
    controls.update(elapsed)
    if (flight || controls.autoRotate) requestRender()
    camera.updateMatrixWorld()
    orientCompass(camera.matrixWorldInverse)
    const centerDepth = -camera.matrixWorldInverse.elements[14]
    fog.near = Math.max(0, centerDepth - radius * 0.45)
    fog.far = Math.max(fog.near + 1, centerDepth + radius * 1.15)
    renderer.render(scene, camera)
    const focalLength = shortSide * FOCAL_SCALE
    const minPixels = nodes.length <= 6 ? MathUtils.clamp(shortSide * 0.16, 26, 36) : 14
    for (const target of targets) {
      const { node, element, size } = target
      projected.copy(node).applyMatrix4(camera.matrixWorldInverse)
      const depth = -projected.z
      projected.applyMatrix4(camera.projectionMatrix)
      const x = (1 + projected.x) * width / 2
      const y = (1 - projected.y) * height / 2
      const pixels = MathUtils.clamp(size * focalLength / depth, minPixels, shortSide * 0.55)
      // Fade out cards as the eye passes through them instead of covering the entire view.
      const hidden = depth < 32 || depth > camera.far ||
        x < -pixels || x > width + pixels || y < -pixels || y > height + pixels
      target.x = x
      target.y = y
      target.inFrame = !hidden && x >= pixels / 2 && x <= width - pixels / 2 &&
        y >= pixels / 2 && y <= height - pixels / 2
      if (hidden && document.activeElement === element) surface.focus({ preventScroll: true })
      if (element.hidden !== hidden) element.hidden = hidden
      if (hidden) continue
      const haze = MathUtils.clamp(0.82 - (depth - centerDepth) / radius * 0.54, 0.35, 1)
      const near = Math.min(1, (depth - 32) / (MIN_DISTANCE - 32))
      element.style.setProperty('--depth-opacity', haze.toFixed(2))
      if (near < 1 || element.style.opacity) element.style.opacity = near < 1 ? near.toFixed(2) : ''
      element.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) translate(-50%,-50%) scale(${(pixels / 64).toFixed(4)})`
      if (element.childElementCount > 1) {
        element.style.setProperty('--badge-scale', Math.min(2.5, 40 / pixels).toFixed(3))
      }
      element.style.zIndex = String(Math.max(1, Math.round(camera.far - depth)))
    }
    const zoom = `${Math.max(1, Math.round(100 * homeDistance / controls.getDistance()))}%`
    if (zoomLabel.textContent !== zoom) zoomLabel.textContent = zoom
  }

  function setOrbit(active: boolean) {
    if (controls.autoRotate === active) return
    controls.autoRotate = active
    controls.enableDamping = !active && !reduced.matches
    if (active) {
      flight = null
      lastDraw = performance.now()
      requestRender()
    }
    onOrbit(active)
  }

  function stopMotion() {
    setOrbit(false)
    flight = null
  }

  function suspend(paused: boolean) {
    if (paused === suspended) return
    suspended = paused
    if (paused) stopMotion()
    else requestRender()
  }

  function move(target: Vector3, direction: Vector3, distance: number, duration = 0) {
    stopMotion()
    const bounded = MathUtils.clamp(distance, controls.minDistance, controls.maxDistance)
    const start = performance.now()
    const animate = duration > 0 && !reduced.matches
    flight = cameraFlight(camera.position, controls.target, target, direction, bounded, start, animate ? duration : 0)
    if (!animate) {
      flight(start)
      flight = null
      controls.update()
    }
    requestRender()
  }

  function fit(angle: ViewAngle = 'front') {
    move(ORIGIN, DIRECTIONS[angle], homeDistance, 410)
  }

  function resize() {
    visible = surface.clientWidth > 0 && surface.clientHeight > 0
    if (!visible) {
      setOrbit(false)
      return
    }
    width = surface.clientWidth
    height = surface.clientHeight
    shortSide = Math.min(width, height)
    onResize(shortSide)
    camera.aspect = width / height
    // Keep the aperture on the shorter dimension, including on portrait screens.
    camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(HALF_FOV) * height / shortSide))
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
    requestRender()
  }

  function setLayout(layout: GraphNode[]) {
    const arriving = !nodes.length && layout.length > 3 && !reduced.matches
    const direction = nodes.length ? camera.position.clone().sub(controls.target) : DIRECTIONS.front
    nodes = layout
    radius = Math.max(1, cloudRadius(nodes))
    homeDistance = cloudDistance(radius)
    controls.maxDistance = homeDistance * 3
    controls.maxTargetRadius = Math.max(160, radius * 1.55)
    // A single short change of angle reveals the volume. Idle rendering stops afterwards.
    if (arriving) {
      controls.target.copy(ORIGIN)
      camera.position.setFromSphericalCoords(homeDistance, 1.43, -0.36)
    }
    move(ORIGIN, direction, homeDistance, arriving ? 780 : 0)
  }

  function bindThumbnails(elements: Map<string, HTMLButtonElement>) {
    targets = nodes.flatMap(node => {
      const element = elements.get(node.id)
      return element
        ? [{ node, element, size: SIZES[getNodeSizeTier(node.querySimilarity)], x: 0, y: 0, inFrame: false }]
        : []
    })
    requestRender()
  }

  function reveal(id: string) {
    const target = targets.find(point => point.node.id === id)
    if (target && !target.inFrame) focus(id)
  }

  function moveFocus(id: string, dx = 0, dy = 0) {
    const next = nextInDirection(targets, id, dx, dy)
    const target = targets.find(point => point.node.id === next)
    if (!target) return
    stopMotion()
    if (!target.inFrame) focus(next)
    requestAnimationFrame(() => target.element.focus({ preventScroll: true }))
  }

  function zoom(factor: number) {
    move(controls.target, camera.position.clone().sub(controls.target), controls.getDistance() * factor, 170)
  }

  function travel(steps: number, duration = 160) {
    const pose = travelPose(camera.position, controls.target, homeDistance, steps)
    move(pose.center, pose.direction, pose.distance, duration)
  }

  function flyWheel(event: WheelEvent) {
    if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || suspended) return
    // Some browsers remap Shift + wheel to horizontal scrolling.
    const delta = event.deltaY || event.deltaX
    if (!delta) return
    event.preventDefault()
    event.stopImmediatePropagation()
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? shortSide : 1
    travel(MathUtils.clamp(-delta * unit / 100, -2, 2), 0)
  }

  function focus(id: string, peers?: GraphNode[]) {
    const node = nodes.find(candidate => candidate.id === id)
    if (!node) return
    const direction = camera.position.clone().sub(controls.target)
    const point = new Vector3().copy(node)
    if (!peers) {
      move(point, direction, controls.getDistance())
      return
    }
    // Orbit around the selected image. Include the visible neighbors in the initial framing.
    let distance = SIZES[getNodeSizeTier(node.querySimilarity)] * FOCAL_SCALE * 2
    const inverse = camera.quaternion.clone().invert()
    const delta = new Vector3()
    for (const peer of peers) {
      delta.copy(peer).sub(point).applyQuaternion(inverse)
      const extent = Math.max((Math.abs(delta.x) + 64) * shortSide / width, (Math.abs(delta.y) + 64) * shortSide / height)
      distance = Math.max(distance, delta.z + extent * FOCAL_SCALE * 2.12)
    }
    move(point, direction, distance, 360)
  }

  function nudge(x: number, y: number, rotate = false) {
    const distance = controls.getDistance()
    const offset = new Vector3(x, y, 0).applyQuaternion(camera.quaternion).multiplyScalar(distance * (rotate ? 0.27 : 0.13))
    const direction = camera.position.clone().sub(controls.target)
    if (rotate) move(controls.target, direction.add(offset), distance, 140)
    else move(controls.target.clone().add(offset), direction, distance, 140)
  }

  function motionPreferenceChanged() {
    controls.enableDamping = !reduced.matches
    if (reduced.matches) stopMotion()
  }

  controls.addEventListener('change', requestRender)
  controls.addEventListener('start', stopMotion)
  surface.addEventListener('wheel', flyWheel, { capture: true, passive: false })
  reduced.addEventListener('change', motionPreferenceChanged)
  document.addEventListener('visibilitychange', stopMotion)
  const observer = new ResizeObserver(resize)
  observer.observe(surface)
  resize()

  function dispose() {
    observer.disconnect()
    controls.removeEventListener('change', requestRender)
    controls.removeEventListener('start', stopMotion)
    surface.removeEventListener('wheel', flyWheel, true)
    reduced.removeEventListener('change', motionPreferenceChanged)
    document.removeEventListener('visibilitychange', stopMotion)
    controls.dispose()
    renderer.dispose()
    if (frame !== null) cancelAnimationFrame(frame)
  }
  return {
    scene, requestRender, setLayout, bindThumbnails, suspend, reveal, moveFocus,
    zoom, travel, setOrbit, fit, focus, nudge, dispose,
  }
}
