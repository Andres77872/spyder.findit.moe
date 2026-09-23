import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js'
import * as d3 from 'd3-force'
import type { ResultItem, GraphNode, GraphLink } from './types'
import {
  getNodeSizeTier,
} from './types'
import { computePairwiseLinks, filterLinksByThreshold, filterNodesByThreshold } from './utils/graphData'
import { graphSceneColors, palette } from './theme/palette'
import './Graph3DThreeJS.css'

interface Props {
  dataItems: ResultItem[]
  selectedNodeId: string | null
  preservedIds?: Set<string>
  threshold: number
  loading?: boolean
  statusText?: string
  focusToken?: number
  onNodeSelect: (id: string) => void
  onNodeClick?: (node: ResultItem) => void
}

// Convert ResultItem to GraphNode with position data
function createGraphNode(item: ResultItem, index: number, total: number): GraphNode {
  const angle = (index / total) * Math.PI * 2
  const layer = Math.floor(index / Math.sqrt(total))
  const radius = 100 + layer * 150 + Math.random() * 100

  return {
    ...item,
    x: Math.cos(angle) * radius + (Math.random() - 0.5) * 150,
    y: Math.sin(angle) * radius + (Math.random() - 0.5) * 150,
    z: (layer - Math.floor(Math.sqrt(total)) / 2) * 200 + (Math.random() - 0.5) * 150,
  }
}

const GRAPH_SCENE_VISUALS = {
  ...graphSceneColors,
  fogDensity: 0.00016,
} as const

const GRAPH_THUMBNAIL_VISUALS = {
  minSize: 24,
  mediumSize: 30,
  largeSize: 36,
  renderOrder: 20,
  ringRenderOrder: 30,
} as const

const GRAPH_EDGE_VISUALS = {
  strongOpacity: 0.38,
  mediumOpacity: 0.16,
  weakOpacity: 0.045,
  strongRadius: 1.1,
  mediumRadius: 0.55,
  weakRadius: 0.2,
} as const

const GRAPH_CAMERA = {
  fov: 60,
  near: 0.1,
  far: 15000,
  homeDistance: 800,
  minDistance: 68,
  dampingFactor: 0.1,
  rotateSpeed: 0.8,
  zoomSpeed: 0.75,
  panSpeed: 0.85,
  polarMargin: 0.04,
  nodeFrameFill: 0.34,
  fitMargin: 1.45,
  maxDistanceMultiple: 2.5,
  targetPadding: 48,
  focusMs: 640,
  zoomMs: 240,
  pickMinPx: 24,
  dragSlopPx: 12,
  clearSlopPx: 4,
  zoomLabelIntervalMs: 120,
} as const

const HOME_VIEW = new THREE.Vector3(0.35, 0.5, 1).normalize()
const _projected = new THREE.Vector3()
const _camDir = new THREE.Vector3()
const _toNode = new THREE.Vector3()

type CameraFlight = {
  fromPos: THREE.Vector3
  toPos: THREE.Vector3
  fromTarget: THREE.Vector3
  toTarget: THREE.Vector3
  start: number
  duration: number
}

type NodePick = {
  node: GraphNode
  x: number
  y: number
  radius: number
}

type OrbitSettle = OrbitControls & {
  _sphericalDelta: { set: (radius: number, phi: number, theta: number) => void }
  _panOffset: { set: (x: number, y: number, z: number) => void }
  _scale: number
  _performCursorZoom: boolean
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function easeOutCubic(progress: number): number {
  return 1 - Math.pow(1 - progress, 3)
}

function framedDistance(worldSize: number, fovDeg: number, fill: number): number {
  const fov = THREE.MathUtils.degToRad(fovDeg)
  return worldSize / (2 * Math.tan(fov / 2) * fill)
}

function fitDistanceForRadius(radius: number, fovDeg: number, aspect: number, margin: number): number {
  const vFov = THREE.MathUtils.degToRad(fovDeg)
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(aspect, 0.05))
  const limiting = Math.min(vFov, hFov)
  return (Math.max(radius, 1) * margin) / Math.sin(limiting / 2)
}

function viewOffset(camera: THREE.PerspectiveCamera, target: THREE.Vector3, distance: number): THREE.Vector3 {
  const offset = camera.position.clone().sub(target)
  if (offset.lengthSq() < 1e-6) offset.copy(HOME_VIEW)
  return offset.normalize().multiplyScalar(distance)
}

function settleControls(controls: OrbitControls) {
  const internals = controls as OrbitSettle
  internals._sphericalDelta.set(0, 0, 0)
  internals._panOffset.set(0, 0, 0)
  internals._scale = 1
  internals._performCursorZoom = false
}

function placeTooltip(
  anchorX: number,
  anchorY: number,
  hitRadius: number,
  tipWidth: number,
  tipHeight: number,
  boundsWidth: number,
  boundsHeight: number,
): { left: number; top: number } {
  const gap = 12
  const margin = 8
  let left = anchorX + hitRadius + gap
  if (left + tipWidth > boundsWidth - margin) {
    left = anchorX - hitRadius - gap - tipWidth
  }
  left = Math.max(margin, Math.min(left, Math.max(margin, boundsWidth - tipWidth - margin)))

  let top = anchorY - tipHeight / 2
  const coversNode = left < anchorX + hitRadius && left + tipWidth > anchorX - hitRadius
  if (coversNode) {
    const above = anchorY - hitRadius - gap - tipHeight
    top = above >= margin ? above : anchorY + hitRadius + gap
  }
  top = Math.max(margin, Math.min(top, Math.max(margin, boundsHeight - tipHeight - margin)))
  return { left, top }
}

const GENERATION_COLORS = {
  original: GRAPH_SCENE_VISUALS.generationOriginal,
  expanded: GRAPH_SCENE_VISUALS.generationExpanded,
} as const

function getThumbnailSize(sizeTier: ReturnType<typeof getNodeSizeTier>): number {
  switch (sizeTier) {
    case 'large': return GRAPH_THUMBNAIL_VISUALS.largeSize
    case 'medium': return GRAPH_THUMBNAIL_VISUALS.mediumSize
    case 'small': return GRAPH_THUMBNAIL_VISUALS.minSize
  }
}

export default function Graph3DThreeJS({
  dataItems,
  selectedNodeId,
  preservedIds = new Set<string>(),
  threshold,
  loading,
  statusText,
  focusToken = 0,
  onNodeSelect,
  onNodeClick,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mountRef = useRef<HTMLDivElement>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const composerRef = useRef<EffectComposer | null>(null)
  const outlinePassRef = useRef<OutlinePass | null>(null)
  const orbitControlsRef = useRef<OrbitControls | null>(null)
  const simulationRef = useRef<d3.Simulation<GraphNode, GraphLink> | null>(null)
  const nodeObjectsRef = useRef<Map<string, THREE.Group>>(new Map())
  const lineObjectsRef = useRef<THREE.Mesh[]>([])
  const textureLoaderRef = useRef(new THREE.TextureLoader())
  const textureCacheRef = useRef<Map<string, THREE.Texture>>(new Map())
  const animationIdRef = useRef<number | null>(null)
  const hoveredNodeRef = useRef<GraphNode | null>(null)
  const focusTargetRef = useRef<GraphNode | null>(null)
  const particleSystemRef = useRef<THREE.Points | null>(null)
  const flightRef = useRef<CameraFlight | null>(null)
  const userAdjustedViewRef = useRef(false)
  const layoutKeyRef = useRef('')
  const zoomLabelAtRef = useRef(0)
  const boundsRef = useRef({
    center: new THREE.Vector3(),
    radius: 200,
    fitDistance: GRAPH_CAMERA.homeDistance,
  })
  const publishZoomRef = useRef<(force?: boolean) => void>(() => {})
  const syncBoundsRef = useRef<() => void>(() => {})
  const snapHomeRef = useRef<() => void>(() => {})
  const focusNodeRef = useRef<(node: GraphNode) => void>(() => {})
  const focusTokenRef = useRef(focusToken)
  focusTokenRef.current = focusToken
  const gestureRef = useRef({
    ids: new Set<number>(),
    x: 0,
    y: 0,
    multi: false,
  })

  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null)
  const [hoverAnchor, setHoverAnchor] = useState<{ x: number; y: number; radius: number } | null>(null)
  const [tooltipPos, setTooltipPos] = useState({ left: 8, top: 8 })
  const [showControls, setShowControls] = useState(true)
  const [zoomLevel, setZoomLevel] = useState(100)
  const [graphInitialized, setGraphInitialized] = useState(false)
  const [space, setSpace] = useState<'full' | 'tight' | 'minimal'>('full')

  // Create graph nodes from data items
  const nodes = useMemo<GraphNode[]>(() => {
    return dataItems.map((item, i) => createGraphNode(item, i, dataItems.length))
  }, [dataItems])

  // Compute all pairwise similarities (links)
  const allLinks = useMemo<GraphLink[]>(() => {
    return computePairwiseLinks(nodes)
  }, [nodes])

  // Filter nodes based on threshold (NEW: threshold prunes nodes AND edges)
  // Per spec.md:236-255: "Nodes whose maximum edge similarity falls below the threshold SHALL be removed"
  // Note: We use >= threshold (inclusive) to match App-level semantics
  // Selected node is always preserved per spec.md:249-255
  const filteredNodes = useMemo<GraphNode[]>(() => {
    return filterNodesByThreshold(nodes, threshold, selectedNodeId) as GraphNode[]
  }, [nodes, threshold, selectedNodeId])

  // Filter links to only connect filtered nodes
  // Use >= threshold (inclusive) to match node filtering semantics
  const filteredLinks = useMemo<GraphLink[]>(() => {
    const nodeIds = new Set(filteredNodes.map(n => n.id))
    return filterLinksByThreshold(allLinks, threshold)
      .filter(link => {
        const sourceId = typeof link.source === 'string' ? link.source : link.source.id
        const targetId = typeof link.target === 'string' ? link.target : link.target.id
        return nodeIds.has(sourceId) && nodeIds.has(targetId)
      })
  }, [allLinks, filteredNodes, threshold])

  // Graph data for rendering
  const graphData = useMemo(() => ({
    nodes: filteredNodes,
    links: filteredLinks,
  }), [filteredNodes, filteredLinks])

  const publishZoom = useCallback((force = false) => {
    const controls = orbitControlsRef.current
    if (!controls) return
    const now = performance.now()
    if (!force && now - zoomLabelAtRef.current < GRAPH_CAMERA.zoomLabelIntervalMs) return
    zoomLabelAtRef.current = now
    const baseline = Math.max(boundsRef.current.fitDistance, 1)
    const percent = Math.round((baseline / Math.max(controls.getDistance(), 1)) * 100)
    const next = Math.max(1, Math.min(400, percent))
    setZoomLevel(prev => (prev === next ? prev : next))
  }, [])
  publishZoomRef.current = publishZoom

  const syncBounds = useCallback(() => {
    const box = new THREE.Box3()
    let count = 0
    nodeObjectsRef.current.forEach(group => {
      box.expandByPoint(group.position)
      count += 1
    })

    const sphere = new THREE.Sphere()
    if (count === 0 || box.isEmpty()) {
      sphere.center.set(0, 0, 0)
      sphere.radius = 160
    } else {
      box.getBoundingSphere(sphere)
      sphere.radius = Math.max(sphere.radius, 48)
    }

    const camera = cameraRef.current
    const aspect = camera && Number.isFinite(camera.aspect) && camera.aspect > 0 ? camera.aspect : 1
    const fov = camera?.fov ?? GRAPH_CAMERA.fov
    const fitDistance = fitDistanceForRadius(sphere.radius, fov, aspect, GRAPH_CAMERA.fitMargin)
    boundsRef.current.center.copy(sphere.center)
    boundsRef.current.radius = sphere.radius
    boundsRef.current.fitDistance = fitDistance

    const controls = orbitControlsRef.current
    if (!controls) return
    controls.cursor.copy(sphere.center)
    controls.maxTargetRadius = sphere.radius + GRAPH_CAMERA.targetPadding
    controls.minDistance = GRAPH_CAMERA.minDistance
    controls.maxDistance = Math.max(
      fitDistance * GRAPH_CAMERA.maxDistanceMultiple,
      GRAPH_CAMERA.minDistance + 240,
    )
  }, [])
  syncBoundsRef.current = syncBounds

  const startFlight = useCallback((toPos: THREE.Vector3, toTarget: THREE.Vector3, duration = GRAPH_CAMERA.focusMs) => {
    const camera = cameraRef.current
    const controls = orbitControlsRef.current
    if (!camera || !controls) return

    userAdjustedViewRef.current = true
    const durationMs = prefersReducedMotion() ? 0 : duration
    settleControls(controls)
    if (durationMs <= 0) {
      flightRef.current = null
      camera.position.copy(toPos)
      controls.target.copy(toTarget)
      controls.update()
      publishZoom(true)
      return
    }

    controls.update()
    flightRef.current = {
      fromPos: camera.position.clone(),
      toPos: toPos.clone(),
      fromTarget: controls.target.clone(),
      toTarget: toTarget.clone(),
      start: performance.now(),
      duration: durationMs,
    }
  }, [publishZoom])

  const snapHomeView = useCallback(() => {
    const camera = cameraRef.current
    const controls = orbitControlsRef.current
    if (!camera || !controls) return
    flightRef.current = null
    const center = boundsRef.current.center
    const distance = THREE.MathUtils.clamp(
      boundsRef.current.fitDistance,
      controls.minDistance,
      controls.maxDistance,
    )
    camera.position.copy(center).add(HOME_VIEW.clone().multiplyScalar(distance))
    controls.target.copy(center)
    settleControls(controls)
    controls.update()
    publishZoom(true)
  }, [publishZoom])
  snapHomeRef.current = snapHomeView

  const applyAffordances = useCallback((hoveredId: string | null, selectedId: string | null) => {
    nodeObjectsRef.current.forEach((group, id) => {
      const node = group.userData.node as GraphNode
      const selected = id === selectedId
      const hovered = id === hoveredId
      group.scale.setScalar(hovered ? 1.16 : selected ? 1.08 : 1)

      const ring = group.userData.ring as THREE.Mesh | undefined
      if (ring && ring.material instanceof THREE.MeshBasicMaterial) {
        if (selected) {
          ring.material.color.setHex(GRAPH_SCENE_VISUALS.outlineVisible)
          ring.material.opacity = 0.95
        } else if (hovered) {
          ring.material.color.setHex(GRAPH_SCENE_VISUALS.hoverRing)
          ring.material.opacity = 0.95
        } else {
          const isOriginal = node.generation === 0
          ring.material.color.setHex(isOriginal ? GENERATION_COLORS.original : GENERATION_COLORS.expanded)
          ring.material.opacity = isOriginal ? 0.7 : 0.4
        }
      }
    })

    if (!outlinePassRef.current) return
    const selectedGroup = selectedId ? nodeObjectsRef.current.get(selectedId) : null
    outlinePassRef.current.selectedObjects = selectedGroup ? [selectedGroup.userData.mainMesh] : []
  }, [])

  const pickNode = useCallback((clientX: number, clientY: number): NodePick | null => {
    const camera = cameraRef.current
    const canvas = rendererRef.current?.domElement
    const container = containerRef.current
    if (!camera || !canvas || !container) return null

    const canvasRect = canvas.getBoundingClientRect()
    const containerRect = container.getBoundingClientRect()
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return null

    const pointerX = clientX - canvasRect.left
    const pointerY = clientY - canvasRect.top
    const offsetX = canvasRect.left - containerRect.left
    const offsetY = canvasRect.top - containerRect.top
    camera.getWorldDirection(_camDir)

    let best: NodePick | null = null
    let bestDist = Infinity
    let bestDepth = Infinity

    nodeObjectsRef.current.forEach(group => {
      _toNode.copy(group.position).sub(camera.position)
      const depth = _toNode.dot(_camDir)
      if (depth <= 0) return

      _projected.copy(group.position).project(camera)
      if (_projected.z < -1 || _projected.z > 1) return

      const sx = (_projected.x * 0.5 + 0.5) * canvasRect.width
      const sy = (-_projected.y * 0.5 + 0.5) * canvasRect.height
      const dist = Math.hypot(sx - pointerX, sy - pointerY)
      const thumb = typeof group.userData.thumbnailSize === 'number'
        ? group.userData.thumbnailSize
        : GRAPH_THUMBNAIL_VISUALS.mediumSize
      const visibleHeight = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * depth
      const screenRadius = (thumb / 2) * (canvasRect.height / Math.max(visibleHeight, 1))
      const hitRadius = Math.max(screenRadius + 8, GRAPH_CAMERA.pickMinPx)
      if (dist > hitRadius) return

      const closerPointer = dist < bestDist - 4
      const similarPointerNearer = Math.abs(dist - bestDist) <= 4 && depth < bestDepth
      if (best && !closerPointer && !similarPointerNearer) return

      bestDist = dist
      bestDepth = depth
      best = {
        node: group.userData.node as GraphNode,
        x: sx + offsetX,
        y: sy + offsetY,
        radius: hitRadius,
      }
    })

    return best
  }, [])

  const focusNode = useCallback((node: GraphNode) => {
    const camera = cameraRef.current
    const controls = orbitControlsRef.current
    if (!camera || !controls) return

    const group = nodeObjectsRef.current.get(node.id)
    const target = new THREE.Vector3()
    if (group) target.copy(group.position)
    else target.set(node.x ?? 0, node.y ?? 0, node.z ?? 0)

    const thumb = typeof group?.userData.thumbnailSize === 'number'
      ? group.userData.thumbnailSize
      : GRAPH_THUMBNAIL_VISUALS.mediumSize
    const distance = THREE.MathUtils.clamp(
      framedDistance(thumb + 10, camera.fov, GRAPH_CAMERA.nodeFrameFill),
      controls.minDistance,
      controls.maxDistance,
    )
    const position = target.clone().add(viewOffset(camera, controls.target, distance))
    startFlight(position, target, GRAPH_CAMERA.focusMs)
  }, [startFlight])
  focusNodeRef.current = focusNode

  const resetCamera = useCallback(() => {
    syncBounds()
    const controls = orbitControlsRef.current
    if (!controls) return
    const center = boundsRef.current.center.clone()
    const distance = THREE.MathUtils.clamp(
      boundsRef.current.fitDistance,
      controls.minDistance,
      controls.maxDistance,
    )
    startFlight(center.clone().add(HOME_VIEW.clone().multiplyScalar(distance)), center, GRAPH_CAMERA.focusMs)
  }, [startFlight, syncBounds])

  const handleZoom = useCallback((direction: 'in' | 'out') => {
    const camera = cameraRef.current
    const controls = orbitControlsRef.current
    if (!camera || !controls) return

    const factor = direction === 'in' ? 0.78 : 1.28
    const distance = THREE.MathUtils.clamp(
      controls.getDistance() * factor,
      controls.minDistance,
      controls.maxDistance,
    )
    const target = controls.target.clone()
    startFlight(target.clone().add(viewOffset(camera, target, distance)), target, GRAPH_CAMERA.zoomMs)
  }, [startFlight])

  const createParticleBackground = useCallback((scene: THREE.Scene) => {
    const particleCount = 2000
    const positions = new Float32Array(particleCount * 3)
    const colors = new Float32Array(particleCount * 3)
    const sizes = new Float32Array(particleCount)

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3
      positions[i3] = (Math.random() - 0.5) * 8000
      positions[i3 + 1] = (Math.random() - 0.5) * 8000
      positions[i3 + 2] = (Math.random() - 0.5) * 8000

      const brightness = 0.1 + Math.random() * 0.2
      colors[i3] = brightness
      colors[i3 + 1] = brightness
      colors[i3 + 2] = brightness + 0.05

      sizes[i] = Math.random() * 2.5 + 0.5
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1))

    const material = new THREE.ShaderMaterial({
      vertexShader: `
        attribute float size;
        attribute vec3 color;
        varying vec3 vColor;
        
        void main() {
          vColor = color;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (400.0 / -mvPosition.z);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          vec2 coord = gl_PointCoord - vec2(0.5);
          float distance = length(coord);
          float alpha = 1.0 - smoothstep(0.0, 0.5, distance);
          gl_FragColor = vec4(vColor, alpha * 0.28);
        }
      `,
      transparent: true,
      vertexColors: true,
      blending: THREE.NormalBlending,
      depthTest: false,
      depthWrite: false,
    })

    const particles = new THREE.Points(geometry, material)
    scene.add(particles)
    particleSystemRef.current = particles
  }, [])

  // Initialize Three.js scene
  useEffect(() => {
    if (!mountRef.current || rendererRef.current) return

    const canvas = mountRef.current

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(GRAPH_SCENE_VISUALS.background)
    scene.fog = new THREE.FogExp2(GRAPH_SCENE_VISUALS.background, GRAPH_SCENE_VISUALS.fogDensity)
    sceneRef.current = scene

    const camera = new THREE.PerspectiveCamera(
      GRAPH_CAMERA.fov,
      canvas.clientWidth / Math.max(canvas.clientHeight, 1),
      GRAPH_CAMERA.near,
      GRAPH_CAMERA.far,
    )
    camera.position.set(0, 0, 800)
    cameraRef.current = camera

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: true,
    })
    renderer.setSize(canvas.clientWidth, canvas.clientHeight)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.2
    canvas.appendChild(renderer.domElement)
    renderer.domElement.style.cursor = 'grab'
    rendererRef.current = renderer
    setGraphInitialized(true)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = GRAPH_CAMERA.dampingFactor
    controls.rotateSpeed = GRAPH_CAMERA.rotateSpeed
    controls.zoomSpeed = GRAPH_CAMERA.zoomSpeed
    controls.panSpeed = GRAPH_CAMERA.panSpeed
    controls.minDistance = GRAPH_CAMERA.minDistance
    controls.maxDistance = GRAPH_CAMERA.homeDistance * GRAPH_CAMERA.maxDistanceMultiple
    controls.zoomToCursor = true
    controls.screenSpacePanning = true
    controls.minPolarAngle = GRAPH_CAMERA.polarMargin
    controls.maxPolarAngle = Math.PI - GRAPH_CAMERA.polarMargin
    controls.enablePan = true
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    }
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    }
    const handleControlsStart = () => {
      userAdjustedViewRef.current = true
      flightRef.current = null
      settleControls(controls)
    }
    const handleControlsEnd = () => {
      publishZoomRef.current(true)
    }
    const handleControlsChange = () => {
      publishZoomRef.current(false)
    }
    controls.addEventListener('start', handleControlsStart)
    controls.addEventListener('end', handleControlsEnd)
    controls.addEventListener('change', handleControlsChange)
    orbitControlsRef.current = controls

    createParticleBackground(scene)

    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.18, 0.35, 0.88
    )
    composer.addPass(bloomPass)

    const outlinePass = new OutlinePass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      scene, camera
    )
    outlinePass.edgeStrength = 3
    outlinePass.edgeGlow = 0.7
    outlinePass.edgeThickness = 1.5
    outlinePass.visibleEdgeColor.set(GRAPH_SCENE_VISUALS.outlineVisible)
    outlinePass.hiddenEdgeColor.set(GRAPH_SCENE_VISUALS.outlineHidden)
    composer.addPass(outlinePass)
    outlinePassRef.current = outlinePass
    composerRef.current = composer

    const ambientLight = new THREE.AmbientLight(GRAPH_SCENE_VISUALS.softLight, 0.5)
    scene.add(ambientLight)

    const lights = [
      { color: GRAPH_SCENE_VISUALS.softLight, position: [400, 400, 400], intensity: 0.7 },
      { color: GRAPH_SCENE_VISUALS.coolLight, position: [-400, -400, -400], intensity: 0.3 },
      { color: GRAPH_SCENE_VISUALS.softLight, position: [400, -400, 200], intensity: 0.4 },
    ]

    lights.forEach(({ color, position, intensity }) => {
      const light = new THREE.PointLight(color, intensity, 3000)
      light.position.set(position[0], position[1], position[2])
      scene.add(light)
    })

    const directionalLight = new THREE.DirectionalLight(GRAPH_SCENE_VISUALS.softLight, 0.5)
    directionalLight.position.set(300, 300, 200)
    scene.add(directionalLight)

    const handleResize = () => {
      if (!canvas || !camera || !renderer || !composer) return

      const width = Math.max(canvas.clientWidth, 1)
      const height = Math.max(canvas.clientHeight, 1)
      const pixelRatio = renderer.getPixelRatio()
      const nextWidth = Math.floor(width * pixelRatio)
      const nextHeight = Math.floor(height * pixelRatio)
      if (renderer.domElement.width !== nextWidth || renderer.domElement.height !== nextHeight) {
        camera.aspect = width / height
        camera.updateProjectionMatrix()
        renderer.setSize(width, height)
        composer.setSize(width, height)
      }
      syncBoundsRef.current()
      if (!userAdjustedViewRef.current && focusTokenRef.current === 0) {
        snapHomeRef.current()
      }
    }
    window.addEventListener('resize', handleResize)
    const resizeObserver = new ResizeObserver(() => handleResize())
    resizeObserver.observe(canvas)

    return () => {
      window.removeEventListener('resize', handleResize)
      resizeObserver.disconnect()
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current)
        animationIdRef.current = null
      }
      flightRef.current = null
      controls.removeEventListener('start', handleControlsStart)
      controls.removeEventListener('end', handleControlsEnd)
      controls.removeEventListener('change', handleControlsChange)
      controls.dispose()
      if (renderer && canvas && renderer.domElement.parentNode === canvas) {
        canvas.removeChild(renderer.domElement)
      }
      renderer?.dispose()
      rendererRef.current = null
      sceneRef.current = null
      cameraRef.current = null
      composerRef.current = null
      outlinePassRef.current = null
      orbitControlsRef.current = null
      particleSystemRef.current = null
    }
  }, [createParticleBackground])

  // Run force simulation
  useEffect(() => {
    const simulation = d3.forceSimulation(graphData.nodes)
      .force('link', d3.forceLink(graphData.links)
        .id((d: unknown) => (d as GraphNode).id)
        .distance((d: d3.SimulationLinkDatum<GraphNode>) => Math.max(100, (1 - (d as GraphLink).value) * 250 + 80))
        .strength((d: d3.SimulationLinkDatum<GraphNode>) => Math.min(0.08, (d as GraphLink).value * 0.15)))
      .force('charge', d3.forceManyBody()
        .strength(-1500)
        .distanceMin(40)
        .distanceMax(800))
      .force('center', d3.forceCenter(0, 0).strength(0.03))
      .force('collision', d3.forceCollide().radius(70).strength(0.9))
      .alphaDecay(0.015)
      .velocityDecay(0.08)

    // Pre-simulation for stable initial positions
    for (let i = 0; i < 300; ++i) {
      simulation.tick()
    }

    simulation.stop()
    simulationRef.current = simulation

    return () => {
      simulation.stop()
    }
  }, [graphData])

  // Render nodes with sizing and generation markers
  useEffect(() => {
    if (!sceneRef.current) return

    // Clear existing nodes
    nodeObjectsRef.current.forEach(obj => {
      sceneRef.current!.remove(obj)
      obj.children.forEach(child => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose()
          if (child.material instanceof THREE.Material) {
            child.material.dispose()
          }
        }
      })
    })
    nodeObjectsRef.current.clear()

    graphData.nodes.forEach(node => {
      const nodeGroup = new THREE.Group()
      
      // Node sizing based on query similarity (NEW feature)
      const sizeTier = getNodeSizeTier(node.querySimilarity)
      const thumbnailSize = getThumbnailSize(sizeTier)
      const geometry = new THREE.PlaneGeometry(thumbnailSize, thumbnailSize)

      let texture = textureCacheRef.current.get(node.img)
      if (!texture) {
        texture = textureLoaderRef.current.load(node.img)
        texture.colorSpace = THREE.SRGBColorSpace
        texture.minFilter = THREE.LinearFilter
        texture.magFilter = THREE.LinearFilter
        textureCacheRef.current.set(node.img, texture)
      }

      const material = new THREE.MeshBasicMaterial({
        map: texture,
        side: THREE.DoubleSide,
        color: palette.textureWhite,
        fog: false,
        transparent: true,
        depthWrite: false,
        opacity: 1.0,
      })
      material.toneMapped = false

      const mesh = new THREE.Mesh(geometry, material)
      mesh.renderOrder = GRAPH_THUMBNAIL_VISUALS.renderOrder

      // Ring geometry for generation marker (NEW feature)
      // Generation 0: gold ring, Generation > 0: gray ring
      const ringSize = thumbnailSize + 3
      const ringGeometry = new THREE.RingGeometry(ringSize, ringSize + 1.5, 48)
      const isOriginal = node.generation === 0
      const ringColor = isOriginal ? GENERATION_COLORS.original : GENERATION_COLORS.expanded
      const ringMaterial = new THREE.MeshBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: isOriginal ? 0.7 : 0.4,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
      const ring = new THREE.Mesh(ringGeometry, ringMaterial)
      ring.renderOrder = GRAPH_THUMBNAIL_VISUALS.ringRenderOrder

      nodeGroup.add(mesh)
      nodeGroup.add(ring)

      let preservedRing: THREE.Mesh | null = null
      if (preservedIds.has(node.id)) {
        const preservedRingGeometry = new THREE.RingGeometry(ringSize + 4, ringSize + 6, 48)
        const preservedRingMaterial = new THREE.MeshBasicMaterial({
          color: GRAPH_SCENE_VISUALS.preservedRing,
          transparent: true,
          opacity: 0.95,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
        preservedRing = new THREE.Mesh(preservedRingGeometry, preservedRingMaterial)
        preservedRing.renderOrder = GRAPH_THUMBNAIL_VISUALS.ringRenderOrder
        nodeGroup.add(preservedRing)
      }

      nodeGroup.position.set(node.x || 0, node.y || 0, node.z || 0)
      nodeGroup.userData = { node, mainMesh: mesh, ring, preservedRing, thumbnailSize }

      sceneRef.current!.add(nodeGroup)
      nodeObjectsRef.current.set(node.id, nodeGroup)
    })

    syncBounds()
    const layoutKey = graphData.nodes.map(node => node.id).join('\n')
    if (layoutKeyRef.current !== layoutKey) {
      layoutKeyRef.current = layoutKey
      if (!userAdjustedViewRef.current && focusTokenRef.current === 0) {
        snapHomeView()
      }
    }

    if (hoveredNodeRef.current && !nodeObjectsRef.current.has(hoveredNodeRef.current.id)) {
      hoveredNodeRef.current = null
      setHoveredNode(null)
      setHoverAnchor(null)
    }
  }, [graphData.nodes, preservedIds, snapHomeView, syncBounds])

  // Render edges with opacity/thickness based on similarity
  useEffect(() => {
    if (!sceneRef.current) return

    // Clear existing lines
    lineObjectsRef.current.forEach(line => {
      sceneRef.current!.remove(line)
      line.geometry.dispose()
      if (line.material instanceof THREE.Material) {
        line.material.dispose()
      }
    })
    lineObjectsRef.current = []

    graphData.links.forEach(link => {
      const sourceNode = graphData.nodes.find(n => n.id === (typeof link.source === 'string' ? link.source : link.source.id))
      const targetNode = graphData.nodes.find(n => n.id === (typeof link.target === 'string' ? link.target : link.target.id))

      if (!sourceNode || !targetNode) return

      const curve = new THREE.LineCurve3(
        new THREE.Vector3(sourceNode.x || 0, sourceNode.y || 0, sourceNode.z || 0),
        new THREE.Vector3(targetNode.x || 0, targetNode.y || 0, targetNode.z || 0)
      )

      // Edge thickness based on similarity. Kept subordinate to thumbnail planes so
      // dense graphs do not visually bury image nodes.
      const tubeRadius = link.value > 0.85
        ? GRAPH_EDGE_VISUALS.strongRadius
        : link.value > 0.70
          ? GRAPH_EDGE_VISUALS.mediumRadius
          : GRAPH_EDGE_VISUALS.weakRadius
      const tubeGeometry = new THREE.TubeGeometry(curve, 4, tubeRadius, 6, false)
      
      // Edge opacity based on similarity. Dense 100+ node graphs can produce thousands
      // of links, so opacity must stay restrained or the web overpowers thumbnails.
      const opacity = link.value > 0.85
        ? GRAPH_EDGE_VISUALS.strongOpacity
        : link.value > 0.70
          ? GRAPH_EDGE_VISUALS.mediumOpacity
          : GRAPH_EDGE_VISUALS.weakOpacity
      
      // Intentional data-driven exception: edge color is computed from similarity strength,
      // not mapped to a single DOM token, so graph encoding remains unchanged.
      const brightness = 0.32 + link.value * 0.36
      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(brightness * 0.92, brightness * 0.96, brightness),
        transparent: true,
        opacity,
        depthWrite: false,
      })

      const tube = new THREE.Mesh(tubeGeometry, material)
      tube.renderOrder = 0
      tube.userData = { link, value: link.value, sourceNode, targetNode }

      sceneRef.current!.add(tube)
      lineObjectsRef.current.push(tube)
    })
  }, [graphData.links, graphData.nodes])

  useEffect(() => {
    applyAffordances(hoveredNodeRef.current?.id ?? null, selectedNodeId)
  }, [applyAffordances, graphData.nodes, selectedNodeId])

  useEffect(() => {
    const canvas = rendererRef.current?.domElement ?? mountRef.current
    if (!canvas) return

    const paintCursor = (cursor: string) => {
      canvas.style.cursor = cursor
      if (mountRef.current) mountRef.current.style.cursor = cursor
    }

    const clearHover = () => {
      if (!hoveredNodeRef.current) return
      hoveredNodeRef.current = null
      setHoveredNode(null)
      setHoverAnchor(null)
      applyAffordances(null, selectedNodeId)
    }

    const onPointerDown = (event: PointerEvent) => {
      const gesture = gestureRef.current
      gesture.ids.add(event.pointerId)
      if (gesture.ids.size > 1) gesture.multi = true
      if (gesture.ids.size === 1) {
        gesture.x = event.clientX
        gesture.y = event.clientY
        gesture.multi = false
      }
      clearHover()
      paintCursor('grabbing')
      containerRef.current?.focus({ preventScroll: true })
    }

    const onPointerMove = (event: PointerEvent) => {
      const gesture = gestureRef.current
      if (gesture.ids.size > 0) {
        paintCursor('grabbing')
        return
      }

      if (loading) {
        clearHover()
        paintCursor('progress')
        return
      }

      const hit = pickNode(event.clientX, event.clientY)
      if (!hit) {
        clearHover()
        paintCursor('grab')
        return
      }

      paintCursor('pointer')
      if (hoveredNodeRef.current?.id === hit.node.id) return
      hoveredNodeRef.current = hit.node
      setHoveredNode(hit.node)
      setHoverAnchor({ x: hit.x, y: hit.y, radius: hit.radius })
      applyAffordances(hit.node.id, selectedNodeId)
    }

    const endGesture = (event: PointerEvent, allowSelect: boolean) => {
      const gesture = gestureRef.current
      gesture.ids.delete(event.pointerId)
      if (gesture.ids.size > 0) return

      const travel = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y)
      const tap = allowSelect
        && !gesture.multi
        && event.button === 0
        && travel <= GRAPH_CAMERA.dragSlopPx
      paintCursor(loading ? 'progress' : 'grab')
      if (!tap || loading) return

      const hit = pickNode(event.clientX, event.clientY)
      if (hit) {
        onNodeSelect(hit.node.id)
        onNodeClick?.(hit.node)
        return
      }
      if (selectedNodeId && travel <= GRAPH_CAMERA.clearSlopPx) onNodeSelect('')
    }

    const onPointerUp = (event: PointerEvent) => endGesture(event, true)
    const onPointerCancel = (event: PointerEvent) => endGesture(event, false)

    const onPointerLeave = () => {
      if (gestureRef.current.ids.size > 0) return
      clearHover()
      paintCursor(loading ? 'progress' : 'grab')
    }

    paintCursor(loading ? 'progress' : 'grab')
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerCancel)
    canvas.addEventListener('pointerleave', onPointerLeave)

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerCancel)
      canvas.removeEventListener('pointerleave', onPointerLeave)
    }
  }, [applyAffordances, graphInitialized, loading, onNodeClick, onNodeSelect, pickNode, selectedNodeId])

  useEffect(() => {
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return

    const animate = () => {
      if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return

      animationIdRef.current = requestAnimationFrame(animate)

      const controls = orbitControlsRef.current
      const flight = flightRef.current
      if (flight && controls) {
        const progress = Math.min((performance.now() - flight.start) / flight.duration, 1)
        const eased = easeOutCubic(progress)
        cameraRef.current.position.lerpVectors(flight.fromPos, flight.toPos, eased)
        controls.target.lerpVectors(flight.fromTarget, flight.toTarget, eased)
        settleControls(controls)
        controls.update()
        if (progress >= 1) {
          flightRef.current = null
          publishZoomRef.current(true)
        }
      } else {
        controls?.update()
      }

      nodeObjectsRef.current.forEach(obj => {
        if (!cameraRef.current) return
        obj.userData.mainMesh.lookAt(cameraRef.current.position)
        obj.userData.ring.lookAt(cameraRef.current.position)
        obj.userData.preservedRing?.lookAt(cameraRef.current.position)
      })

      composerRef.current?.render()
    }

    animate()
    return () => {
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current)
        animationIdRef.current = null
      }
    }
  }, [])

  const spreadOutNodes = useCallback(() => {
    graphData.nodes.forEach((node, index) => {
      const phi = Math.acos(-1 + (2 * index) / graphData.nodes.length)
      const theta = Math.sqrt(graphData.nodes.length * Math.PI) * phi
      const radius = 350 + Math.random() * 450

      const randomFactor = 0.35
      node.x = radius * Math.cos(theta) * Math.sin(phi) + (Math.random() - 0.5) * radius * randomFactor
      node.y = radius * Math.sin(theta) * Math.sin(phi) + (Math.random() - 0.5) * radius * randomFactor
      node.z = radius * Math.cos(phi) + (Math.random() - 0.5) * radius * randomFactor

      const obj = nodeObjectsRef.current.get(node.id)
      if (obj) {
        obj.position.set(node.x, node.y, node.z)
      }
    })

    lineObjectsRef.current.forEach(line => {
      const { sourceNode, targetNode } = line.userData

      if (sourceNode && targetNode) {
        const curve = new THREE.LineCurve3(
          new THREE.Vector3(sourceNode.x || 0, sourceNode.y || 0, sourceNode.z || 0),
          new THREE.Vector3(targetNode.x || 0, targetNode.y || 0, targetNode.z || 0)
        )

        const tubeRadius = line.geometry instanceof THREE.TubeGeometry
          ? line.geometry.parameters.radius
          : GRAPH_EDGE_VISUALS.mediumRadius
        line.geometry.dispose()
        line.geometry = new THREE.TubeGeometry(curve, 4, tubeRadius, 6, false)
      }
    })

    syncBounds()
    const controls = orbitControlsRef.current
    if (!controls || graphData.nodes.length === 0) return
    const center = boundsRef.current.center.clone()
    const distance = THREE.MathUtils.clamp(
      boundsRef.current.fitDistance,
      controls.minDistance,
      controls.maxDistance,
    )
    startFlight(center.clone().add(HOME_VIEW.clone().multiplyScalar(distance)), center, GRAPH_CAMERA.focusMs)
  }, [graphData.nodes, startFlight, syncBounds])

  const selectedNode = useMemo(() => {
    if (!selectedNodeId) return null
    return nodes.find(n => n.id === selectedNodeId) ?? null
  }, [selectedNodeId, nodes])

  const preservedSelected = selectedNodeId ? preservedIds.has(selectedNodeId) : false
  focusTargetRef.current = selectedNode

  useLayoutEffect(() => {
    const element = containerRef.current
    if (!element) return

    const applySpace = () => {
      const width = element.clientWidth
      const height = element.clientHeight
      const next = height <= 420 ? 'minimal' : (width <= 480 || height <= 640) ? 'tight' : 'full'
      setSpace(prev => (prev === next ? prev : next))
    }

    applySpace()
    const observer = new ResizeObserver(applySpace)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const container = containerRef.current
    const tip = tooltipRef.current
    if (!hoveredNode || !hoverAnchor || !container || !tip) return
    const next = placeTooltip(
      hoverAnchor.x,
      hoverAnchor.y,
      hoverAnchor.radius,
      tip.offsetWidth,
      tip.offsetHeight,
      container.clientWidth,
      container.clientHeight,
    )
    setTooltipPos(prev => (prev.left === next.left && prev.top === next.top ? prev : next))
  }, [hoverAnchor, hoveredNode, space])

  useEffect(() => {
    if (!focusToken || !graphInitialized) return
    const node = focusTargetRef.current
    if (node) focusNodeRef.current(node)
  }, [focusToken, graphInitialized])
  const graphAccessibleStatus = statusText
    ?? (loading
      ? 'Graph is updating while similar images load'
      : graphInitialized
        ? `${graphData.nodes.length} graph nodes and ${graphData.links.length} graph edges ready.`
        : 'Graph visualization is initializing.')

  return (
    <div
      ref={containerRef}
      className={`graph3d-container ${loading ? 'loading' : ''}`}
      data-space={space}
      role="region"
      tabIndex={-1}
      aria-label="3D similarity graph"
      aria-busy={loading}
      aria-describedby="graph3d-status"
      aria-keyshortcuts="Escape"
      onKeyDown={event => {
        if (event.key !== 'Escape' || !selectedNodeId) return
        const target = event.target
        if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return
        event.preventDefault()
        onNodeSelect('')
      }}
    >
      <div id="graph3d-status" className="sr-only" role="status" aria-live="polite">
        {graphAccessibleStatus}
        {preservedSelected ? ' Selected node is shown because selected despite the current threshold.' : ''}
      </div>
      <div className="sr-only">
        Drag to rotate. Shift+drag, right-drag, or a two-finger drag pans. Scroll or pinch zooms toward the pointer.
        {selectedNode ? ' Escape or a click on empty space clears the selection.' : ''}
      </div>

      <div ref={mountRef} className="graph3d-canvas" />

      <button
        type="button"
        className="toggle-controls-btn"
        onClick={() => setShowControls(!showControls)}
        aria-expanded={showControls}
        aria-label={showControls ? 'Hide graph controls' : 'Show graph controls'}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          {showControls ? (
            <path d="M18 6L6 18M6 6l12 12" />
          ) : (
            <path d="M4 6h16M4 12h16M4 18h16" />
          )}
        </svg>
      </button>

      {showControls && (
        <div className="graph3d-controls graph-dock">
          <div className="graph3d-stats">
            <div className="stat-item">
              <span className="stat-value">{graphData.nodes.length}</span>
              <span className="stat-label">Nodes</span>
            </div>
            <div className="stat-divider" />
            <div className="stat-item">
              <span className="stat-value">{graphData.links.length}</span>
              <span className="stat-label">Edges</span>
            </div>
          </div>

          <div className="graph3d-actions">
            <button className="btn-3d" type="button" onClick={resetCamera} disabled={!graphInitialized || loading} aria-label="Reset view">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
            </button>
            <button className="btn-3d" type="button" onClick={spreadOutNodes} disabled={!graphInitialized || loading || graphData.nodes.length === 0} aria-label="Spread nodes">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
              </svg>
            </button>
          </div>

          <div className="zoom-controls">
            <button className="zoom-btn" type="button" onClick={() => handleZoom('out')} disabled={!graphInitialized || loading} aria-label="Zoom out">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <path d="M21 21l-4.35-4.35M8 11h6" />
              </svg>
            </button>
            <div className="zoom-indicator">
              <div className="zoom-bar">
                <div
                  className="zoom-fill"
                  style={{ width: `${Math.min(100, Math.max(0, zoomLevel))}%` }}
                />
              </div>
              <span className="zoom-value">{zoomLevel}%</span>
            </div>
            <button className="zoom-btn" type="button" onClick={() => handleZoom('in')} disabled={!graphInitialized || loading} aria-label="Zoom in">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <path d="M21 21l-4.35-4.35M11 8v6M8 11h6" />
              </svg>
            </button>
          </div>

          {selectedNode && (
            <button
              className="fly-to-btn"
              type="button"
              onClick={() => focusNode(selectedNode)}
              disabled={!graphInitialized || loading}
            >
              Focus selected
            </button>
          )}
          {preservedSelected && (
            <span className="dock-preserved">Shown because selected</span>
          )}
        </div>
      )}

      <div className="graph-hud">
        <div className="graph-legend" aria-label="Node colors">
          <span title="Original results">
            <i className="legend-swatch original" aria-hidden="true" />
            <span className="legend-label">Original</span>
          </span>
          <span title="Expanded results">
            <i className="legend-swatch expanded" aria-hidden="true" />
            <span className="legend-label">Expanded</span>
          </span>
          <span title="Shown because selected">
            <i className="legend-swatch preserved" aria-hidden="true" />
            <span className="legend-label">Kept</span>
          </span>
        </div>
        <div className="navigation-help">
          <div className="help-row">
            <kbd>Drag</kbd>
            <span>Rotate</span>
          </div>
          <div className="help-row" title="Shift+drag, right-drag, or two-finger drag">
            <kbd>Shift</kbd>
            <kbd>RMB</kbd>
            <span>Pan</span>
          </div>
          <div className="help-row">
            <kbd>Scroll</kbd>
            <span>Zoom</span>
          </div>
          {selectedNode && (
            <div className="help-row" title="Click empty space or press Escape">
              <kbd>Esc</kbd>
              <span>Clear</span>
            </div>
          )}
        </div>
      </div>

      {hoveredNode && (
        <div
          ref={tooltipRef}
          className="node-tooltip"
          style={{
            top: tooltipPos.top,
            left: tooltipPos.left,
          }}
        >
          <div className="tooltip-image-container">
            <img
              src={hoveredNode.img}
              alt={hoveredNode.query}
              onLoad={() => {
                setHoverAnchor(prev => (prev ? { ...prev } : prev))
              }}
            />
          </div>
          <div className="tooltip-body">
            <p className="tooltip-query">{hoveredNode.query}</p>
            <div className="tooltip-score">
              Query similarity: {hoveredNode.querySimilarity.toFixed(2)}
            </div>
            {preservedIds.has(hoveredNode.id) && (
              <div className="tooltip-preserved">⊙ Shown because selected</div>
            )}
            {!loading && <p className="tooltip-hint">Click to search similar</p>}
          </div>
        </div>
      )}
    </div>
  )
}
