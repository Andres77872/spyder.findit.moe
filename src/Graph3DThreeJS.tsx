import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js'
import * as d3 from 'd3-force'
import './Graph3DThreeJS.css'

type DataItem = { vector: number[]; img: string; query: string }
type Node = DataItem & { 
    id: string
    x?: number
    y?: number
    z?: number
    vx?: number
    vy?: number
    vz?: number
    fx?: number | null
    fy?: number | null
    fz?: number | null
}
type Link = { source: string | Node; target: string | Node; value: number }

interface GraphData {
    nodes: Node[]
    links: Link[]
}

interface Props {
    dataItems: DataItem[]
    onNodeClick?: (node: Node) => void
    loading?: boolean
}

const THRESHOLD_STORAGE_KEY = 'findit-similarity-threshold'
const DEFAULT_THRESHOLD = 0.75

// Helper functions for localStorage
const loadThresholdFromStorage = (): number => {
    try {
        const stored = localStorage.getItem(THRESHOLD_STORAGE_KEY)
        if (stored !== null) {
            const parsed = parseFloat(stored)
            if (!isNaN(parsed) && parsed >= 0 && parsed <= 1) {
                return parsed
            }
        }
    } catch (error) {
        console.warn('Failed to load threshold from localStorage:', error)
    }
    return DEFAULT_THRESHOLD
}

const saveThresholdToStorage = (threshold: number): void => {
    try {
        localStorage.setItem(THRESHOLD_STORAGE_KEY, threshold.toString())
    } catch (error) {
        console.warn('Failed to save threshold to localStorage:', error)
    }
}

export default function Graph3DThreeJS({ dataItems, onNodeClick, loading }: Props) {
    const mountRef = useRef<HTMLDivElement>(null)
    const sceneRef = useRef<THREE.Scene | null>(null)
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
    const controlsRef = useRef<OrbitControls | null>(null)
    const composerRef = useRef<EffectComposer | null>(null)
    const outlinePassRef = useRef<OutlinePass | null>(null)
    const simulationRef = useRef<d3.Simulation<Node, Link> | null>(null)
    const nodeObjectsRef = useRef<Map<string, THREE.Group>>(new Map())
    const lineObjectsRef = useRef<THREE.Mesh[]>([])
    const textureLoaderRef = useRef(new THREE.TextureLoader())
    const textureCacheRef = useRef<Map<string, THREE.Texture>>(new Map())
    const animationIdRef = useRef<number | null>(null)
    const raycasterRef = useRef(new THREE.Raycaster())
    const mouseRef = useRef(new THREE.Vector2())
    const hoveredNodeRef = useRef<Node | null>(null)
    const particleSystemRef = useRef<THREE.Points | null>(null)
    const timeRef = useRef(0)

    const [threshold, setThreshold] = useState(() => loadThresholdFromStorage())
    const [autoRotate, setAutoRotate] = useState(false)
    const [hoveredNode, setHoveredNode] = useState<Node | null>(null)
    const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 })
    const [selectedNode, setSelectedNode] = useState<Node | null>(null)
    const [showLabels, setShowLabels] = useState(true)

    const nodes = useMemo<Node[]>(
        () => dataItems.map((d, i) => {
            // Create better initial distribution in 3D space
            const angle = (i / dataItems.length) * Math.PI * 2
            const layer = Math.floor(i / Math.sqrt(dataItems.length))
            const radius = 50 + layer * 100 + Math.random() * 50
            
            return {
                id: String(i), 
                img: d.img, 
                vector: d.vector, 
                query: d.query,
                x: Math.cos(angle) * radius + (Math.random() - 0.5) * 100,
                y: Math.sin(angle) * radius + (Math.random() - 0.5) * 100,
                z: (layer - Math.floor(Math.sqrt(dataItems.length)) / 2) * 150 + (Math.random() - 0.5) * 100
            }
        }),
        [dataItems]
    )

    const allLinks = useMemo<Link[]>(() => {
        const links: Link[] = []
        const cosine = (a: number[], b: number[]) => {
            const dot = a.reduce((sum, ai, idx) => sum + ai * b[idx], 0)
            const magA = Math.hypot(...a)
            const magB = Math.hypot(...b)
            return magA && magB ? dot / (magA * magB) : 0
        }
        for (let i = 0; i < nodes.length; i++) {
            for (let j = i + 1; j < nodes.length; j++) {
                links.push({
                    source: nodes[i].id,
                    target: nodes[j].id,
                    value: cosine(nodes[i].vector, nodes[j].vector),
                })
            }
        }
        return links
    }, [nodes])

    const graphData = useMemo<GraphData>(
        () => ({ nodes, links: allLinks.filter(link => link.value > threshold) }),
        [nodes, allLinks, threshold]
    )

    const handleThresholdChange = useCallback((newThreshold: number) => {
        setThreshold(newThreshold)
        saveThresholdToStorage(newThreshold)
    }, [])

    // Create particle background for cosmic effect
    const createParticleBackground = useCallback((scene: THREE.Scene) => {
        const particleCount = 2000
        const positions = new Float32Array(particleCount * 3)
        const colors = new Float32Array(particleCount * 3)
        const sizes = new Float32Array(particleCount)

        for (let i = 0; i < particleCount; i++) {
            const i3 = i * 3
            // Create particles in a large sphere around the scene
            positions[i3] = (Math.random() - 0.5) * 4000
            positions[i3 + 1] = (Math.random() - 0.5) * 4000
            positions[i3 + 2] = (Math.random() - 0.5) * 4000

            // Varied star colors (white, blue, purple, cyan)
            const colorType = Math.random()
            if (colorType < 0.3) {
                colors[i3] = 1; colors[i3 + 1] = 1; colors[i3 + 2] = 1 // White
            } else if (colorType < 0.6) {
                colors[i3] = 0.5; colors[i3 + 1] = 0.8; colors[i3 + 2] = 1 // Blue
            } else if (colorType < 0.8) {
                colors[i3] = 0.8; colors[i3 + 1] = 0.2; colors[i3 + 2] = 1 // Purple
            } else {
                colors[i3] = 0.2; colors[i3 + 1] = 1; colors[i3 + 2] = 1 // Cyan
            }

            sizes[i] = Math.random() * 3 + 1
        }

        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1))

        const material = new THREE.ShaderMaterial({
            uniforms: {
                time: { value: 0 }
            },
            vertexShader: `
                attribute float size;
                attribute vec3 color;
                varying vec3 vColor;
                uniform float time;
                
                void main() {
                    vColor = color;
                    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                    
                    // Add subtle twinkling effect
                    float twinkle = sin(time * 0.001 + position.x * 0.01) * 0.5 + 0.5;
                    gl_PointSize = size * (300.0 / -mvPosition.z) * (0.5 + twinkle * 0.5);
                    gl_Position = projectionMatrix * mvPosition;
                }
            `,
            fragmentShader: `
                varying vec3 vColor;
                
                void main() {
                    vec2 coord = gl_PointCoord - vec2(0.5);
                    float distance = length(coord);
                    float alpha = 1.0 - smoothstep(0.0, 0.5, distance);
                    
                    gl_FragColor = vec4(vColor, alpha);
                }
            `,
            transparent: true,
            vertexColors: true,
            blending: THREE.AdditiveBlending,
            depthTest: false
        })

        const particles = new THREE.Points(geometry, material)
        scene.add(particles)
        particleSystemRef.current = particles

        return material
    }, [])

    // Initialize Three.js scene
    useEffect(() => {
        if (!mountRef.current) return
        
        // Prevent multiple renderers
        if (rendererRef.current) {
            return
        }

        // Clear any existing canvases first
        const existingCanvases = mountRef.current.querySelectorAll('canvas')
        existingCanvases.forEach(canvas => canvas.remove())

        // Scene setup with deep space background
        const scene = new THREE.Scene()
        scene.background = new THREE.Color(0x000006) // Deep space blue-black
        scene.fog = new THREE.FogExp2(0x000006, 0.0001) // Exponential fog for depth
        sceneRef.current = scene

        // Camera setup for infinite navigation
        const camera = new THREE.PerspectiveCamera(
            60, // Slightly wider field of view
            mountRef.current.clientWidth / mountRef.current.clientHeight,
            0.1,
            50000 // Much larger far plane for infinite feel
        )
        camera.position.set(0, 0, 500)
        cameraRef.current = camera

        // Renderer setup with enhanced settings
        const renderer = new THREE.WebGLRenderer({ 
            antialias: true, 
            alpha: false,
            powerPreference: "high-performance"
        })
        renderer.setSize(mountRef.current.clientWidth, mountRef.current.clientHeight)
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
        renderer.toneMapping = THREE.ACESFilmicToneMapping
        renderer.toneMappingExposure = 1.2
        renderer.shadowMap.enabled = true
        renderer.shadowMap.type = THREE.PCFSoftShadowMap
        mountRef.current.appendChild(renderer.domElement)
        rendererRef.current = renderer

        // Create particle background
        const particleMaterial = createParticleBackground(scene)

        // Post-processing setup with enhanced bloom
        const composer = new EffectComposer(renderer)
        composer.addPass(new RenderPass(scene, camera))
        
        const bloomPass = new UnrealBloomPass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            0.6, // Moderate bloom strength for nice glow
            0.4, // Balanced radius
            0.5  // Lower threshold so nodes get a gentle glow
        )
        composer.addPass(bloomPass)

        const outlinePass = new OutlinePass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            scene,
            camera
        )
        outlinePass.edgeStrength = 5
        outlinePass.edgeGlow = 2
        outlinePass.edgeThickness = 3
        outlinePass.pulsePeriod = 1.5
        outlinePass.visibleEdgeColor.set(0x00ffff)
        outlinePass.hiddenEdgeColor.set(0x004455)
        composer.addPass(outlinePass)
        outlinePassRef.current = outlinePass
        composerRef.current = composer

        // Enhanced controls for infinite navigation
        const controls = new OrbitControls(camera, renderer.domElement)
        controls.enableDamping = true
        controls.dampingFactor = 0.03 // Smoother damping
        controls.rotateSpeed = 0.3
        controls.zoomSpeed = 1.5
        controls.panSpeed = 1.0
        controls.minDistance = 1 // Allow very close inspection
        controls.maxDistance = 10000 // Much larger max distance for infinite feel
        controls.enablePan = true
        controls.keyPanSpeed = 50 // Keyboard navigation
        controls.keys = {
            LEFT: 'ArrowLeft',
            UP: 'ArrowUp', 
            RIGHT: 'ArrowRight',
            BOTTOM: 'ArrowDown'
        }
        controlsRef.current = controls

        // Enhanced lighting for better node visibility
        const ambientLight = new THREE.AmbientLight(0x404080, 0.6) // Brighter ambient light
        scene.add(ambientLight)

        // Multiple colored lights for depth and better illumination
        const lights = [
            { color: 0x4080ff, position: [100, 100, 100], intensity: 1.2 },
            { color: 0xff4080, position: [-100, -100, -100], intensity: 0.8 },
            { color: 0x80ff40, position: [100, -100, 0], intensity: 0.6 },
            { color: 0xff8040, position: [-100, 100, 0], intensity: 0.6 }
        ]

        lights.forEach(({ color, position, intensity }) => {
            const light = new THREE.PointLight(color, intensity, 1500) // Increased range
            light.position.set(position[0], position[1], position[2])
            scene.add(light)
        })

        // Add directional light for overall illumination
        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.6) // Doubled intensity
        directionalLight.position.set(200, 200, 100)
        scene.add(directionalLight)

        // Additional fill light to brighten nodes from below
        const fillLight = new THREE.DirectionalLight(0x8888ff, 0.4)
        fillLight.position.set(-100, -100, -200)
        scene.add(fillLight)

        // Handle resize
        const handleResize = () => {
            if (!mountRef.current || !cameraRef.current || !rendererRef.current || !composerRef.current) return
            
            const width = mountRef.current.clientWidth
            const height = mountRef.current.clientHeight
            
            cameraRef.current.aspect = width / height
            cameraRef.current.updateProjectionMatrix()
            
            rendererRef.current.setSize(width, height)
            composerRef.current.setSize(width, height)
        }
        window.addEventListener('resize', handleResize)

        return () => {
            window.removeEventListener('resize', handleResize)
            
            // Stop animation loop
            if (animationIdRef.current) {
                cancelAnimationFrame(animationIdRef.current)
                animationIdRef.current = null
            }

            // Clean up Three.js resources
            if (rendererRef.current) {
                // Remove canvas from DOM
                if (mountRef.current && rendererRef.current.domElement.parentNode === mountRef.current) {
                    mountRef.current.removeChild(rendererRef.current.domElement)
                }
                
                // Dispose renderer
                rendererRef.current.dispose()
                rendererRef.current = null
            }

            // Clean up other references
            if (composerRef.current) {
                composerRef.current = null
            }
            
            if (controlsRef.current) {
                controlsRef.current.dispose()
                controlsRef.current = null
            }
            
            sceneRef.current = null
            cameraRef.current = null
            outlinePassRef.current = null
            particleSystemRef.current = null
        }
    }, [createParticleBackground])

    // Setup enhanced force simulation with better 3D distribution
    useEffect(() => {
        const simulation = d3.forceSimulation(graphData.nodes)
            .force('link', d3.forceLink(graphData.links)
                .id((d: any) => d.id)
                .distance((d: any) => Math.max(80, (1 - d.value) * 200 + 60)) // Minimum distance of 80
                .strength((d: any) => Math.min(0.1, d.value * 0.2))) // Weaker link strength
            .force('charge', d3.forceManyBody()
                .strength(-1200) // Much stronger repulsion
                .distanceMin(30) // Minimum distance before repulsion kicks in
                .distanceMax(600)) // Larger influence range
            .force('center', d3.forceCenter(0, 0).strength(0.05)) // Weaker center force
            .force('collision', d3.forceCollide()
                .radius(60) // Larger collision radius
                .strength(0.8)) // Strong collision avoidance
            .alphaDecay(0.01) // Slower cooling for better settling
            .velocityDecay(0.1) // Less velocity decay for more movement

        // Optimized anti-clustering force - prevents nodes from getting too close
        let frameCount = 0
        simulation.force('antiCluster', () => {
            frameCount++
            // Only run every 3 frames for performance
            if (frameCount % 3 !== 0) return
            
            const nodes = graphData.nodes
            const maxChecks = Math.min(nodes.length, 50) // Limit for performance
            
            for (let i = 0; i < maxChecks; i++) {
                const nodeA = nodes[i]
                
                // Only check nearby nodes for better performance
                for (let j = i + 1; j < Math.min(i + 20, nodes.length); j++) {
                    const nodeB = nodes[j]
                    
                    const dx = (nodeA.x || 0) - (nodeB.x || 0)
                    const dy = (nodeA.y || 0) - (nodeB.y || 0)
                    const dz = (nodeA.z || 0) - (nodeB.z || 0)
                    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
                    
                    // If nodes are too close, push them apart
                    if (distance < 100 && distance > 0) {
                        const force = (100 - distance) * 0.008
                        const fx = (dx / distance) * force
                        const fy = (dy / distance) * force
                        const fz = (dz / distance) * force
                        
                        nodeA.vx = (nodeA.vx || 0) + fx
                        nodeA.vy = (nodeA.vy || 0) + fy
                        nodeA.vz = (nodeA.vz || 0) + fz
                        
                        nodeB.vx = (nodeB.vx || 0) - fx
                        nodeB.vy = (nodeB.vy || 0) - fy
                        nodeB.vz = (nodeB.vz || 0) - fz
                    }
                }
            }
        })

        // Enhanced 3D force with better distribution
        simulation.force('z3d', () => {
            graphData.nodes.forEach(node => {
                if (!node.vz) node.vz = 0
                
                // Gentle orbital motion to prevent static positioning
                const centerDistance = Math.sqrt((node.x || 0) ** 2 + (node.y || 0) ** 2)
                if (centerDistance > 10) {
                    const orbitalForce = 0.005 // Much gentler orbital force
                    node.vx = (node.vx || 0) + orbitalForce * (-(node.y || 0)) / centerDistance
                    node.vy = (node.vy || 0) + orbitalForce * (node.x || 0) / centerDistance
                }
                
                // 3D layering force - encourage distribution across Z layers
                const totalDistance3D = Math.sqrt(
                    (node.x || 0) ** 2 + (node.y || 0) ** 2 + (node.z || 0) ** 2
                )
                
                // Push nodes away from origin in 3D space
                if (totalDistance3D < 100) {
                    const pushForce = (100 - totalDistance3D) * 0.002
                    node.vx = (node.vx || 0) + ((node.x || 0) / totalDistance3D) * pushForce
                    node.vy = (node.vy || 0) + ((node.y || 0) / totalDistance3D) * pushForce
                    node.vz = (node.vz || 0) + ((node.z || 0) / totalDistance3D) * pushForce
                }
                
                // Z-axis distribution - encourage nodes to spread in different Z layers
                const targetZ = (parseInt(node.id) % 5 - 2) * 150 // 5 different Z layers
                const zDiff = targetZ - (node.z || 0)
                node.vz += zDiff * 0.001 // Gentle force toward target Z layer
                
                node.vz *= 0.9 // Z-axis damping
                if (node.z !== undefined) {
                    node.z += node.vz
                }
            })
        })

        // Boundary force to keep nodes in a reasonable area
        simulation.force('boundary', () => {
            graphData.nodes.forEach(node => {
                const maxDistance = 800
                const distance3D = Math.sqrt(
                    (node.x || 0) ** 2 + (node.y || 0) ** 2 + (node.z || 0) ** 2
                )
                
                if (distance3D > maxDistance) {
                    const factor = 0.02
                    node.vx = (node.vx || 0) - ((node.x || 0) / distance3D) * factor
                    node.vy = (node.vy || 0) - ((node.y || 0) / distance3D) * factor
                    node.vz = (node.vz || 0) - ((node.z || 0) / distance3D) * factor
                }
            })
        })

        simulationRef.current = simulation

        return () => {
            simulation.stop()
        }
    }, [graphData])

    // Create/update node objects with enhanced materials
    useEffect(() => {
        if (!sceneRef.current) return

        // Clear existing nodes
        nodeObjectsRef.current.forEach(obj => {
            sceneRef.current!.remove(obj)
            // Dispose of all children in the group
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

        // Create new nodes with enhanced visuals
        graphData.nodes.forEach(node => {
            // Create node group for complex geometry
            const nodeGroup = new THREE.Group()
            
            // Main image plane
            const geometry = new THREE.PlaneGeometry(16, 16)
            
            let texture = textureCacheRef.current.get(node.img)
            if (!texture) {
                texture = textureLoaderRef.current.load(node.img)
                texture.minFilter = THREE.LinearFilter
                texture.magFilter = THREE.LinearFilter
                texture.wrapS = THREE.ClampToEdgeWrapping
                texture.wrapT = THREE.ClampToEdgeWrapping
                textureCacheRef.current.set(node.img, texture)
            }

            // Brighter, more visible material
            const material = new THREE.MeshStandardMaterial({
                map: texture,
                side: THREE.DoubleSide,
                emissive: 0x112244, // Brighter emissive color
                emissiveIntensity: 0.3, // Increased for better visibility
                metalness: 0.1, // Reduced metalness for better color visibility
                roughness: 0.2, // Smoother surface for better light reflection
                transparent: true,
                opacity: 1.0 // Full opacity for maximum visibility
            })

            const mesh = new THREE.Mesh(geometry, material)
            
            // Visible glow ring around node
            const ringGeometry = new THREE.RingGeometry(18, 20, 16) // Thinner ring, fewer segments
            const ringMaterial = new THREE.MeshBasicMaterial({
                color: 0x00aaff, // Brighter, more visible cyan color
                transparent: true,
                opacity: 0.25, // More visible
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending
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

    // Create/update links with animated flow effects
    useEffect(() => {
        if (!sceneRef.current) return

        // Clear existing links
        lineObjectsRef.current.forEach(line => {
            sceneRef.current!.remove(line)
            line.geometry.dispose()
            if (line.material instanceof THREE.Material) {
                line.material.dispose()
            }
        })
        lineObjectsRef.current = []

        // Create animated flowing links
        graphData.links.forEach(link => {
            const sourceNode = graphData.nodes.find(n => n.id === (typeof link.source === 'string' ? link.source : link.source.id))
            const targetNode = graphData.nodes.find(n => n.id === (typeof link.target === 'string' ? link.target : link.target.id))
            
            if (!sourceNode || !targetNode) return

            // Create tube geometry for thicker, more visible links
            const curve = new THREE.LineCurve3(
                new THREE.Vector3(sourceNode.x || 0, sourceNode.y || 0, sourceNode.z || 0),
                new THREE.Vector3(targetNode.x || 0, targetNode.y || 0, targetNode.z || 0)
            )
            
            const tubeGeometry = new THREE.TubeGeometry(curve, 8, 0.5, 4, false)
            
            // Subtle animated material
            const material = new THREE.MeshBasicMaterial({
                color: new THREE.Color().setHSL(0.5 + link.value * 0.3, 0.6, 0.4), // Less saturated and darker
                transparent: true,
                opacity: Math.max(0.1, link.value * 0.4), // Much more subtle opacity
                blending: THREE.AdditiveBlending
            })

            const tube = new THREE.Mesh(tubeGeometry, material)
            tube.userData = { link, value: link.value, sourceNode, targetNode }
            
            sceneRef.current!.add(tube)
            lineObjectsRef.current.push(tube)
        })
    }, [graphData.links])

    // Enhanced animation loop with time-based effects
    useEffect(() => {
        if (!rendererRef.current || !sceneRef.current || !cameraRef.current) {
            return
        }

        const animate = () => {
            // Check if components are still mounted and valid
            if (!rendererRef.current || !sceneRef.current || !cameraRef.current) {
                return
            }

            animationIdRef.current = requestAnimationFrame(animate)
            timeRef.current += 16 // Approximate 60fps delta

            // Update particle system
            if (particleSystemRef.current && particleSystemRef.current.material instanceof THREE.ShaderMaterial) {
                particleSystemRef.current.material.uniforms.time.value = timeRef.current
            }

            if (simulationRef.current) {
                simulationRef.current.tick()

                // Update node positions with enhanced animations
                graphData.nodes.forEach(node => {
                    const obj = nodeObjectsRef.current.get(node.id)
                    if (obj && node.x !== undefined && node.y !== undefined) {
                        obj.position.x = node.x
                        obj.position.y = node.y
                        obj.position.z = node.z || 0

                        // Subtle animated rotation for nodes
                        const ring = obj.userData.ring
                        if (ring) {
                            ring.rotation.z += 0.002 // Slower rotation
                            // Gentle pulse effect
                            const pulse = Math.sin(timeRef.current * 0.002) * 0.3 + 0.7
                            ring.material.opacity = 0.25 * pulse // More visible pulsing
                        }

                        // Make nodes face camera
                        if (cameraRef.current) {
                            obj.userData.mainMesh.lookAt(cameraRef.current.position)
                        }
                    }
                })

                // Update link positions and animations
                lineObjectsRef.current.forEach(line => {
                    const { sourceNode, targetNode, value } = line.userData
                    
                    if (sourceNode && targetNode) {
                        // Update tube geometry
                        const curve = new THREE.LineCurve3(
                            new THREE.Vector3(sourceNode.x || 0, sourceNode.y || 0, sourceNode.z || 0),
                            new THREE.Vector3(targetNode.x || 0, targetNode.y || 0, targetNode.z || 0)
                        )
                        
                        line.geometry.dispose()
                        line.geometry = new THREE.TubeGeometry(curve, 8, 0.5, 4, false)

                        // Subtle link color and opacity animation
                        if (line.material instanceof THREE.MeshBasicMaterial) {
                            const hue = 0.5 + value * 0.3 + Math.sin(timeRef.current * 0.0008) * 0.05
                            line.material.color.setHSL(hue, 0.6, 0.4) // Less saturated
                            line.material.opacity = Math.max(0.1, value * 0.4 * (0.8 + Math.sin(timeRef.current * 0.001) * 0.1))
                        }
                    }
                })
            }

            // Auto-rotate with smoother motion
            if (autoRotate && controlsRef.current) {
                controlsRef.current.autoRotate = true
                controlsRef.current.autoRotateSpeed = 0.5
            } else if (controlsRef.current) {
                controlsRef.current.autoRotate = false
            }

            if (controlsRef.current) {
                controlsRef.current.update()
            }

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
    }, [graphData, autoRotate])

    // Enhanced mouse interaction
    useEffect(() => {
        if (!mountRef.current || !cameraRef.current) return

        const handleMouseMove = (event: MouseEvent) => {
            if (!mountRef.current) return
            
            const rect = mountRef.current.getBoundingClientRect()
            mouseRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
            mouseRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1

            // Update hover position for tooltip
            setHoverPos({ x: event.clientX - rect.left, y: event.clientY - rect.top })

            // Raycast for hover with enhanced feedback
            raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current!)
            const intersects = raycasterRef.current.intersectObjects(
                Array.from(nodeObjectsRef.current.values()).map(group => group.userData.mainMesh)
            )
            
            if (intersects.length > 0) {
                const hoveredObject = intersects[0].object
                const nodeGroup = Array.from(nodeObjectsRef.current.values()).find(
                    group => group.userData.mainMesh === hoveredObject
                )
                
                if (nodeGroup) {
                    const node = nodeGroup.userData.node
                    hoveredNodeRef.current = node
                    setHoveredNode(node)

                    // Enhanced hover effects
                    if (outlinePassRef.current) {
                        outlinePassRef.current.selectedObjects = [hoveredObject]
                    }
                    
                    // Scale up hovered node more noticeably
                    nodeGroup.scale.setScalar(1.4)
                    
                    mountRef.current.style.cursor = 'pointer'
                } else {
                    // Reset scale for all nodes
                    nodeObjectsRef.current.forEach(group => {
                        group.scale.setScalar(1.0)
                    })
                }
            } else {
                // Reset all hover effects
                nodeObjectsRef.current.forEach(group => {
                    group.scale.setScalar(1.0)
                })
                
                hoveredNodeRef.current = null
                setHoveredNode(null)
                if (outlinePassRef.current) {
                    outlinePassRef.current.selectedObjects = []
                }
                mountRef.current.style.cursor = 'grab'
            }
        }

        const handleClick = (event: MouseEvent) => {
            if (hoveredNodeRef.current && !loading) {
                setSelectedNode(hoveredNodeRef.current)
                onNodeClick?.(hoveredNodeRef.current)
            }
        }

        // Keyboard navigation
        const handleKeyDown = (event: KeyboardEvent) => {
            if (!controlsRef.current || !cameraRef.current) return
            
            const speed = 50
            const camera = cameraRef.current
            const controls = controlsRef.current
            
            switch (event.key) {
                case 'w':
                case 'W':
                    camera.position.add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(speed))
                    controls.target.add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(speed))
                    break
                case 's':
                case 'S':
                    camera.position.add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(-speed))
                    controls.target.add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(-speed))
                    break
                case 'a':
                case 'A':
                    camera.position.add(new THREE.Vector3().crossVectors(camera.up, camera.getWorldDirection(new THREE.Vector3())).multiplyScalar(speed))
                    controls.target.add(new THREE.Vector3().crossVectors(camera.up, camera.getWorldDirection(new THREE.Vector3())).multiplyScalar(speed))
                    break
                case 'd':
                case 'D':
                    camera.position.add(new THREE.Vector3().crossVectors(camera.up, camera.getWorldDirection(new THREE.Vector3())).multiplyScalar(-speed))
                    controls.target.add(new THREE.Vector3().crossVectors(camera.up, camera.getWorldDirection(new THREE.Vector3())).multiplyScalar(-speed))
                    break
            }
        }

        mountRef.current.addEventListener('mousemove', handleMouseMove)
        mountRef.current.addEventListener('click', handleClick)
        window.addEventListener('keydown', handleKeyDown)

        return () => {
            mountRef.current?.removeEventListener('mousemove', handleMouseMove)
            mountRef.current?.removeEventListener('click', handleClick)
            window.removeEventListener('keydown', handleKeyDown)
        }
    }, [loading, onNodeClick])

    const resetCamera = useCallback(() => {
        if (cameraRef.current && controlsRef.current) {
            cameraRef.current.position.set(0, 0, 500)
            controlsRef.current.target.set(0, 0, 0)
            controlsRef.current.update()
        }
    }, [])

    const focusNode = useCallback((node: Node) => {
        if (cameraRef.current && controlsRef.current && node.x !== undefined && node.y !== undefined) {
            const targetPosition = new THREE.Vector3(node.x, node.y, node.z || 0)
            const cameraOffset = new THREE.Vector3(80, 80, 120)
            const newCameraPosition = targetPosition.clone().add(cameraOffset)
            
            // Smooth camera transition
            const startPosition = cameraRef.current.position.clone()
            const startTarget = controlsRef.current.target.clone()
            const duration = 1500
            const startTime = Date.now()

            const animateCamera = () => {
                const elapsed = Date.now() - startTime
                const progress = Math.min(elapsed / duration, 1)
                const eased = 1 - Math.pow(1 - progress, 4) // ease-out quartic

                cameraRef.current!.position.lerpVectors(startPosition, newCameraPosition, eased)
                controlsRef.current!.target.lerpVectors(startTarget, targetPosition, eased)
                controlsRef.current!.update()

                if (progress < 1) {
                    requestAnimationFrame(animateCamera)
                }
            }
            animateCamera()
        }
    }, [])

    const spreadOutNodes = useCallback(() => {
        if (!simulationRef.current) return

        // Forcefully redistribute nodes to prevent clustering
        graphData.nodes.forEach((node, index) => {
            // Create spherical distribution
            const phi = Math.acos(-1 + (2 * index) / graphData.nodes.length)
            const theta = Math.sqrt(graphData.nodes.length * Math.PI) * phi
            const radius = 200 + Math.random() * 300

            // Apply some randomness to make it more natural
            const randomFactor = 0.3
            const newX = radius * Math.cos(theta) * Math.sin(phi) + (Math.random() - 0.5) * radius * randomFactor
            const newY = radius * Math.sin(theta) * Math.sin(phi) + (Math.random() - 0.5) * radius * randomFactor
            const newZ = radius * Math.cos(phi) + (Math.random() - 0.5) * radius * randomFactor

            // Gradually move nodes to new positions
            const currentX = node.x || 0
            const currentY = node.y || 0
            const currentZ = node.z || 0

            node.vx = (node.vx || 0) + (newX - currentX) * 0.1
            node.vy = (node.vy || 0) + (newY - currentY) * 0.1
            node.vz = (node.vz || 0) + (newZ - currentZ) * 0.1
        })

        // Restart the simulation with more energy
        simulationRef.current.alpha(0.8).restart()
    }, [graphData.nodes])

    return (
        <div className="graph3d-container">
            <div ref={mountRef} className="graph3d-canvas" />

            {/* Navigation Help */}
            <div className="navigation-help">
                <div className="help-item">
                    <span>🖱️ Mouse:</span> Orbit & Zoom
                </div>
                <div className="help-item">
                    <span>⌨️ WASD:</span> Fly Navigation
                </div>
                <div className="help-item">
                    <span>🎯 Click:</span> Select Node
                </div>
            </div>

            <div className="graph3d-controls">
                <div className="graph3d-stats">
                    <div className="stat-item">
                        <span className="stat-label">Nodes</span>
                        <span className="stat-value">{graphData.nodes.length}</span>
                    </div>
                    <div className="stat-item">
                        <span className="stat-label">Edges</span>
                        <span className="stat-value">{graphData.links.length}</span>
                    </div>
                </div>

                <div className="graph3d-threshold">
                    <label htmlFor="threshold-slider-threejs">
                        <span className="control-label">Similarity Threshold</span>
                        <div className="slider-container">
                            <input
                                id="threshold-slider-threejs"
                                type="range"
                                min={0}
                                max={1}
                                step={0.01}
                                value={threshold}
                                onChange={e => handleThresholdChange(parseFloat(e.target.value))}
                                className="threshold-slider"
                                style={{ '--value': `${threshold * 100}%` } as React.CSSProperties}
                            />
                            <span className="threshold-value">{threshold.toFixed(2)}</span>
                        </div>
                    </label>
                </div>

                <div className="graph3d-actions">
                    <button className="btn-3d" onClick={resetCamera} title="Reset camera view">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M1 1l6 6m0 0V3m0 4H3" />
                            <path d="M3 11V9a6 6 0 0 1 12 0v2M21 21l-6-6m0 0v4m0-4h4" />
                            <path d="M21 13v2a6 6 0 0 1-12 0v-2" />
                        </svg>
                        Reset
                    </button>
                    <button
                        className="btn-3d"
                        onClick={spreadOutNodes}
                        title="Spread out clustered nodes"
                    >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                        </svg>
                        Spread
                    </button>
                    <button
                        className={`btn-3d ${autoRotate ? 'active' : ''}`}
                        onClick={() => setAutoRotate(!autoRotate)}
                        title={autoRotate ? "Stop rotation" : "Start rotation"}
                    >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            {autoRotate ? (
                                <rect x="6" y="6" width="12" height="12" rx="1" />
                            ) : (
                                <path d="M23 12a11 11 0 1 1-22 0 11 11 0 0 1 22 0zm-5 0a6 6 0 1 1-12 0 6 6 0 0 1 12 0z" />
                            )}
                        </svg>
                        {autoRotate ? 'Stop' : 'Rotate'}
                    </button>
                    <button
                        className={`btn-3d ${showLabels ? 'active' : ''}`}
                        onClick={() => setShowLabels(!showLabels)}
                        title={showLabels ? "Hide labels" : "Show labels"}
                    >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M7 7h10M7 12h10M7 17h10" />
                        </svg>
                        Labels
                    </button>
                </div>

                {selectedNode && (
                    <div className="selected-node-info">
                        <h4>Selected Node</h4>
                        <img src={selectedNode.img} alt={selectedNode.query} />
                        <p>{selectedNode.query}</p>
                        <button 
                            className="btn-3d" 
                            onClick={() => focusNode(selectedNode)}
                        >
                            Focus
                        </button>
                    </div>
                )}
            </div>

            {hoveredNode && (
                <div
                    className="node-tooltip-3d"
                    style={{
                        top: Math.min(hoverPos.y + 10, window.innerHeight - 300),
                        left: Math.min(hoverPos.x + 10, window.innerWidth - 320),
                    }}
                >
                    <div className="tooltip-image-wrapper">
                        <img
                            src={hoveredNode.img}
                            alt={hoveredNode.query}
                            className="tooltip-image"
                        />
                    </div>
                    <div className="tooltip-content">
                        <p className="tooltip-query">{hoveredNode.query}</p>
                        {!loading && (
                            <p className="tooltip-hint">Click to search similar</p>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
} 