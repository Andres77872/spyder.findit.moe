import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js'
import * as d3 from 'd3-force'
import type { ResultItem, GraphNode, GraphLink } from './types'
import {
  cosineSimilarity,
  getNodeSizeTier,
  getNodeSize,
  computeMaxEdgeSimilarity,
} from './types'
import './Graph3DThreeJS.css'

interface Props {
  dataItems: ResultItem[]
  selectedNodeId: string | null
  threshold: number
  loading?: boolean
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

// Color for generation markers
const GENERATION_COLORS = {
  original: 0xfbbf24, // Gold for generation 0
  expanded: 0x71717a, // Gray for generation > 0
}

export default function Graph3DThreeJS({
  dataItems,
  selectedNodeId,
  threshold,
  loading,
  onNodeSelect,
  onNodeClick,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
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
  const raycasterRef = useRef(new THREE.Raycaster())
  const mouseRef = useRef(new THREE.Vector2())
  const hoveredNodeRef = useRef<GraphNode | null>(null)
  const particleSystemRef = useRef<THREE.Points | null>(null)

  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null)
  const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 })
  const [showControls, setShowControls] = useState(true)
  const [zoomLevel, setZoomLevel] = useState(100)

  // Create graph nodes from data items
  const nodes = useMemo<GraphNode[]>(() => {
    return dataItems.map((item, i) => createGraphNode(item, i, dataItems.length))
  }, [dataItems])

  // Compute all pairwise similarities (links)
  const allLinks = useMemo<GraphLink[]>(() => {
    const links: GraphLink[] = []
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const similarity = cosineSimilarity(nodes[i].vector, nodes[j].vector)
        links.push({
          source: nodes[i].id,
          target: nodes[j].id,
          value: similarity,
        })
      }
    }
    return links
  }, [nodes])

  // Filter nodes based on threshold (NEW: threshold prunes nodes AND edges)
  // Per spec.md:236-255: "Nodes whose maximum edge similarity falls below the threshold SHALL be removed"
  // Note: We use >= threshold (inclusive) to match App-level semantics
  // Selected node is always preserved per spec.md:249-255
  const filteredNodes = useMemo<GraphNode[]>(() => {
    // Filter links first by threshold (edges with similarity >= threshold)
    const thresholdedLinks = allLinks.filter(link => link.value >= threshold)
    
    // Compute max edge similarity for each node
    const nodeMaxSimilarity = new Map<string, number>()
    for (const node of nodes) {
      const maxSim = computeMaxEdgeSimilarity(node.id, thresholdedLinks)
      nodeMaxSimilarity.set(node.id, maxSim)
    }
    
    // Filter nodes: keep if max-edge similarity >= threshold OR is selected
    return nodes.filter(node => {
      const maxSim = nodeMaxSimilarity.get(node.id) || 0
      // Always preserve selected node (spec.md:249-255)
      if (node.id === selectedNodeId) return true
      return maxSim >= threshold
    })
  }, [nodes, allLinks, threshold, selectedNodeId])

  // Filter links to only connect filtered nodes
  // Use >= threshold (inclusive) to match node filtering semantics
  const filteredLinks = useMemo<GraphLink[]>(() => {
    const nodeIds = new Set(filteredNodes.map(n => n.id))
    return allLinks
      .filter(link => {
        const sourceId = typeof link.source === 'string' ? link.source : link.source.id
        const targetId = typeof link.target === 'string' ? link.target : link.target.id
        return nodeIds.has(sourceId) && nodeIds.has(targetId) && link.value >= threshold
      })
  }, [allLinks, filteredNodes, threshold])

  // Graph data for rendering
  const graphData = useMemo(() => ({
    nodes: filteredNodes,
    links: filteredLinks,
  }), [filteredNodes, filteredLinks])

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
          gl_FragColor = vec4(vColor, alpha * 0.35);
        }
      `,
      transparent: true,
      vertexColors: true,
      blending: THREE.NormalBlending,
      depthTest: false,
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
    scene.background = new THREE.Color(0x0a0a0f)
    scene.fog = new THREE.FogExp2(0x0a0a0f, 0.0001)
    sceneRef.current = scene

    const camera = new THREE.PerspectiveCamera(
      60,
      canvas.clientWidth / canvas.clientHeight,
      0.1,
      15000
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
    rendererRef.current = renderer

    // Orbit controls only (FPS navigation removed)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.05
    controls.rotateSpeed = 0.8
    controls.zoomSpeed = 1.2
    controls.panSpeed = 0.8
    controls.minDistance = 50
    controls.maxDistance = 5000
    controls.enablePan = true
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    }
    orbitControlsRef.current = controls

    createParticleBackground(scene)

    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.2, 0.4, 0.85
    )
    composer.addPass(bloomPass)

    const outlinePass = new OutlinePass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      scene, camera
    )
    outlinePass.edgeStrength = 3
    outlinePass.edgeGlow = 0.7
    outlinePass.edgeThickness = 1.5
    outlinePass.visibleEdgeColor.set(0xffffff)
    outlinePass.hiddenEdgeColor.set(0x444444)
    composer.addPass(outlinePass)
    outlinePassRef.current = outlinePass
    composerRef.current = composer

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5)
    scene.add(ambientLight)

    const lights = [
      { color: 0xffffff, position: [400, 400, 400], intensity: 0.7 },
      { color: 0x8888ff, position: [-400, -400, -400], intensity: 0.3 },
      { color: 0xffffff, position: [400, -400, 200], intensity: 0.4 },
    ]

    lights.forEach(({ color, position, intensity }) => {
      const light = new THREE.PointLight(color, intensity, 3000)
      light.position.set(position[0], position[1], position[2])
      scene.add(light)
    })

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.5)
    directionalLight.position.set(300, 300, 200)
    scene.add(directionalLight)

    const handleResize = () => {
      if (!canvas || !camera || !renderer || !composer) return

      const width = canvas.clientWidth
      const height = canvas.clientHeight

      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height)
      composer.setSize(width, height)
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current)
        animationIdRef.current = null
      }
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
      const nodeSize = getNodeSize(sizeTier)
      const geometry = new THREE.PlaneGeometry(nodeSize, nodeSize)

      let texture = textureCacheRef.current.get(node.img)
      if (!texture) {
        texture = textureLoaderRef.current.load(node.img)
        texture.minFilter = THREE.LinearFilter
        texture.magFilter = THREE.LinearFilter
        textureCacheRef.current.set(node.img, texture)
      }

      const material = new THREE.MeshStandardMaterial({
        map: texture,
        side: THREE.DoubleSide,
        emissive: 0x111122,
        emissiveIntensity: 0.15,
        metalness: 0.1,
        roughness: 0.4,
        transparent: true,
        opacity: 1.0,
      })

      const mesh = new THREE.Mesh(geometry, material)

      // Ring geometry for generation marker (NEW feature)
      // Generation 0: gold ring, Generation > 0: gray ring
      const ringSize = nodeSize + 4
      const ringGeometry = new THREE.RingGeometry(ringSize, ringSize + 1.5, 48)
      const isOriginal = node.generation === 0
      const ringColor = isOriginal ? GENERATION_COLORS.original : GENERATION_COLORS.expanded
      const ringMaterial = new THREE.MeshBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: isOriginal ? 0.7 : 0.4,
        side: THREE.DoubleSide,
      })
      const ring = new THREE.Mesh(ringGeometry, ringMaterial)

      nodeGroup.add(mesh)
      nodeGroup.add(ring)
      nodeGroup.position.set(node.x || 0, node.y || 0, node.z || 0)
      nodeGroup.userData = { node, mainMesh: mesh, ring }

      sceneRef.current!.add(nodeGroup)
      nodeObjectsRef.current.set(node.id, nodeGroup)
    })
  }, [graphData.nodes])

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

      // Edge thickness based on similarity (NEW: proportional encoding)
      // Strong > 0.85: 2-3px, Medium 0.70-0.85: 1-1.5px, Weak < 0.70: 0.5px
      const tubeRadius = link.value > 0.85 ? 1.5 : link.value > 0.70 ? 0.75 : 0.25
      const tubeGeometry = new THREE.TubeGeometry(curve, 4, tubeRadius, 6, false)
      
      // Edge opacity based on similarity (NEW: proportional encoding)
      // Strong: 0.6-0.8, Medium: 0.3-0.5, Weak: 0.1-0.25
      const opacity = link.value > 0.85 ? 0.6 : link.value > 0.70 ? 0.3 : 0.1
      
      const brightness = 0.25 + link.value * 0.45
      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(brightness * 0.9, brightness * 0.9, brightness),
        transparent: true,
        opacity,
      })

      const tube = new THREE.Mesh(tubeGeometry, material)
      tube.userData = { link, value: link.value, sourceNode, targetNode }

      sceneRef.current!.add(tube)
      lineObjectsRef.current.push(tube)
    })
  }, [graphData.links, graphData.nodes])

  // Update selection highlight
  useEffect(() => {
    if (!outlinePassRef.current) return

    const selectedGroup = selectedNodeId ? nodeObjectsRef.current.get(selectedNodeId) : null
    if (selectedGroup) {
      outlinePassRef.current.selectedObjects = [selectedGroup.userData.mainMesh]
      
      // Highlight ring for selected node
      const ring = selectedGroup.userData.ring as THREE.Mesh
      if (ring && ring.material instanceof THREE.MeshBasicMaterial) {
        ring.material.color.setHex(0xffffff)
        ring.material.opacity = 0.9
      }
    } else {
      outlinePassRef.current.selectedObjects = []
    }
  }, [selectedNodeId])

  // Mouse interaction handlers (FPS navigation removed)
  useEffect(() => {
    if (!mountRef.current) return

    const canvas = mountRef.current

    const onMouseClick = (event: MouseEvent) => {
      if (!cameraRef.current) return

      const rect = canvas.getBoundingClientRect()
      mouseRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      mouseRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1

      raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current)
      const intersects = raycasterRef.current.intersectObjects(
        Array.from(nodeObjectsRef.current.values()).map(group => group.userData.mainMesh)
      )

      if (intersects.length > 0) {
        const nodeGroup = Array.from(nodeObjectsRef.current.values()).find(
          group => group.userData.mainMesh === intersects[0].object
        )
        if (nodeGroup && !loading) {
          onNodeSelect(nodeGroup.userData.node.id)
          onNodeClick?.(nodeGroup.userData.node)
        }
      }
    }

    const onMouseMoveHover = (event: MouseEvent) => {
      if (!cameraRef.current) return

      const rect = canvas.getBoundingClientRect()
      mouseRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      mouseRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1

      setHoverPos({ x: event.clientX - rect.left, y: event.clientY - rect.top })

      raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current)
      const intersects = raycasterRef.current.intersectObjects(
        Array.from(nodeObjectsRef.current.values()).map(group => group.userData.mainMesh)
      )

      // Reset all node styles
      nodeObjectsRef.current.forEach(group => {
        group.scale.setScalar(1.0)
        const node = group.userData.node as GraphNode
        const ring = group.userData.ring as THREE.Mesh
        if (ring && ring.material instanceof THREE.MeshBasicMaterial) {
          const isOriginal = node.generation === 0
          ring.material.color.setHex(isOriginal ? GENERATION_COLORS.original : GENERATION_COLORS.expanded)
          ring.material.opacity = isOriginal ? 0.7 : 0.4
        }
      })

      if (intersects.length > 0) {
        const nodeGroup = Array.from(nodeObjectsRef.current.values()).find(
          group => group.userData.mainMesh === intersects[0].object
        )

        if (nodeGroup) {
          hoveredNodeRef.current = nodeGroup.userData.node
          setHoveredNode(nodeGroup.userData.node)
          nodeGroup.scale.setScalar(1.2)
          
          const ring = nodeGroup.userData.ring as THREE.Mesh
          if (ring && ring.material instanceof THREE.MeshBasicMaterial) {
            ring.material.color.setHex(0xffffff)
            ring.material.opacity = 0.9
          }
          
          canvas.style.cursor = 'pointer'
        } else {
          clearHover()
        }
      } else {
        clearHover()
      }
    }

    const clearHover = () => {
      hoveredNodeRef.current = null
      setHoveredNode(null)
      canvas.style.cursor = 'grab'
    }

    const onWheel = () => {
      if (cameraRef.current) {
        const distance = cameraRef.current.position.length()
        const newZoom = Math.round(Math.max(10, Math.min(200, (800 / distance) * 100)))
        setZoomLevel(newZoom)
      }
    }

    canvas.addEventListener('click', onMouseClick)
    canvas.addEventListener('mousemove', onMouseMoveHover)
    canvas.addEventListener('wheel', onWheel)

    return () => {
      canvas.removeEventListener('click', onMouseClick)
      canvas.removeEventListener('mousemove', onMouseMoveHover)
      canvas.removeEventListener('wheel', onWheel)
    }
  }, [loading, onNodeSelect, onNodeClick])

  // Animation loop (FPS navigation removed)
  useEffect(() => {
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return

    const animate = () => {
      if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return

      animationIdRef.current = requestAnimationFrame(animate)

      if (orbitControlsRef.current) {
        orbitControlsRef.current.update()
      }

      // Billboard effect for nodes
      nodeObjectsRef.current.forEach(obj => {
        if (cameraRef.current) {
          obj.userData.mainMesh.lookAt(cameraRef.current.position)
          obj.userData.ring.lookAt(cameraRef.current.position)
        }
      })

      if (composerRef.current) {
        composerRef.current.render()
      }
    }

    animate()
    return () => {
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current)
        animationIdRef.current = null
      }
    }
  }, [])

  const resetCamera = useCallback(() => {
    if (cameraRef.current && orbitControlsRef.current) {
      const startPos = cameraRef.current.position.clone()
      const endPos = new THREE.Vector3(0, 0, 800)
      const duration = 800
      const startTime = Date.now()

      const animateReset = () => {
        const elapsed = Date.now() - startTime
        const progress = Math.min(elapsed / duration, 1)
        const eased = 1 - Math.pow(1 - progress, 3)

        cameraRef.current!.position.lerpVectors(startPos, endPos, eased)
        orbitControlsRef.current!.target.set(0, 0, 0)

        if (progress < 1) {
          requestAnimationFrame(animateReset)
        } else {
          setZoomLevel(100)
        }
      }
      animateReset()
    }
  }, [])

  const focusNode = useCallback((node: GraphNode) => {
    if (cameraRef.current && orbitControlsRef.current && node.x !== undefined && node.y !== undefined) {
      const targetPosition = new THREE.Vector3(node.x, node.y, node.z || 0)
      const offset = new THREE.Vector3(80, 80, 120)
      const newPosition = targetPosition.clone().add(offset)

      const startPosition = cameraRef.current.position.clone()
      const startTarget = orbitControlsRef.current.target.clone()
      const duration = 1200
      const startTime = Date.now()

      const animateCamera = () => {
        const elapsed = Date.now() - startTime
        const progress = Math.min(elapsed / duration, 1)
        const eased = 1 - Math.pow(1 - progress, 4)

        cameraRef.current!.position.lerpVectors(startPosition, newPosition, eased)
        orbitControlsRef.current!.target.lerpVectors(startTarget, targetPosition, eased)

        if (progress < 1) {
          requestAnimationFrame(animateCamera)
        }
      }
      animateCamera()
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

        line.geometry.dispose()
        line.geometry = new THREE.TubeGeometry(curve, 4, 0.5, 6, false)
      }
    })
  }, [graphData.nodes])

  const handleZoom = useCallback((direction: 'in' | 'out') => {
    if (!cameraRef.current || !orbitControlsRef.current) return

    const factor = direction === 'in' ? 0.8 : 1.25
    const currentDistance = cameraRef.current.position.distanceTo(orbitControlsRef.current.target)
    const newDistance = Math.max(50, Math.min(5000, currentDistance * factor))

    const direction3D = cameraRef.current.position.clone().sub(orbitControlsRef.current.target).normalize()
    const newPosition = orbitControlsRef.current.target.clone().add(direction3D.multiplyScalar(newDistance))

    const startPos = cameraRef.current.position.clone()
    const duration = 300
    const startTime = Date.now()

    const animateZoom = () => {
      const elapsed = Date.now() - startTime
      const progress = Math.min(elapsed / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 2)

      cameraRef.current!.position.lerpVectors(startPos, newPosition, eased)

      if (progress < 1) {
        requestAnimationFrame(animateZoom)
      } else {
        setZoomLevel(Math.round((800 / newDistance) * 100))
      }
    }
    animateZoom()
  }, [])

  // Get selected node for display in controls panel
  const selectedNode = useMemo(() => {
    return selectedNodeId ? nodes.find(n => n.id === selectedNodeId) : null
  }, [selectedNodeId, nodes])

  return (
    <div className={`graph3d-container ${loading ? 'loading' : ''}`}>
      <div ref={mountRef} className="graph3d-canvas" />

      <button
        className="toggle-controls-btn"
        onClick={() => setShowControls(!showControls)}
        title={showControls ? 'Hide controls' : 'Show controls'}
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
        <div className="graph3d-controls">
          <div className="controls-header">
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
          </div>

          {/* FPS navigation toggle removed */}

          <div className="controls-section">
            <div className="section-label">View Controls</div>
            <div className="graph3d-actions">
              <button className="btn-3d" onClick={resetCamera} title="Reset view">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                </svg>
              </button>
              <button className="btn-3d" onClick={spreadOutNodes} title="Spread nodes">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                </svg>
              </button>
            </div>
          </div>

          <div className="controls-section">
            <div className="section-label">Zoom</div>
            <div className="zoom-controls">
              <button className="zoom-btn" onClick={() => handleZoom('out')} title="Zoom out">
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
              <button className="zoom-btn" onClick={() => handleZoom('in')} title="Zoom in">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <path d="M21 21l-4.35-4.35M11 8v6M8 11h6" />
                </svg>
              </button>
            </div>
          </div>

          {/* Selected node panel */}
          {selectedNode && (
            <div className="selected-node-panel">
              <div className="section-label">Selected</div>
              <div className="selected-node-content">
                <img src={selectedNode.img} alt={selectedNode.query} />
                <div className="selected-node-info">
                  <p className="selected-node-query">{selectedNode.query}</p>
                  <div className="selected-node-score">
                    Similarity: {selectedNode.querySimilarity.toFixed(2)}
                  </div>
                  <button className="fly-to-btn" onClick={() => focusNode(selectedNode)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M5 12h14M12 5l7 7-7 7" />
                    </svg>
                    Focus
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Navigation help - simplified (FPS removed) */}
      <div className="navigation-help">
        <div className="help-row">
          <kbd>LMB</kbd>
          <span>Rotate</span>
        </div>
        <div className="help-row">
          <kbd>RMB</kbd>
          <span>Pan</span>
        </div>
        <div className="help-row">
          <kbd>Scroll</kbd>
          <span>Zoom</span>
        </div>
      </div>

      {/* Node tooltip on hover */}
      {hoveredNode && (
        <div
          className="node-tooltip"
          style={{
            top: Math.min(hoverPos.y + 15, window.innerHeight - 280),
            left: Math.min(hoverPos.x + 15, window.innerWidth - 260),
          }}
        >
          <div className="tooltip-image-container">
            <img src={hoveredNode.img} alt={hoveredNode.query} />
          </div>
          <div className="tooltip-body">
            <p className="tooltip-query">{hoveredNode.query}</p>
            <div className="tooltip-score">
              Query similarity: {hoveredNode.querySimilarity.toFixed(2)}
            </div>
            {!loading && <p className="tooltip-hint">Click to search similar</p>}
          </div>
        </div>
      )}
    </div>
  )
}