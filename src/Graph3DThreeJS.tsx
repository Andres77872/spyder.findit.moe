import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import * as THREE from 'three'
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js'
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js'
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import {OutlinePass} from 'three/examples/jsm/postprocessing/OutlinePass.js'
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

export default function Graph3DThreeJS({dataItems, onNodeClick, loading}: Props) {
    const mountRef = useRef<HTMLDivElement>(null)
    const sceneRef = useRef<THREE.Scene | null>(null)
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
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

    // First-person camera controls
    const cameraRotationRef = useRef({x: 0, y: 0})
    const movementRef = useRef({forward: false, backward: false, left: false, right: false, up: false, down: false})
    const mouseLockedRef = useRef(false)

    const [threshold, setThreshold] = useState(() => loadThresholdFromStorage())
    const [hoveredNode, setHoveredNode] = useState<Node | null>(null)
    const [hoverPos, setHoverPos] = useState({x: 0, y: 0})
    const [selectedNode, setSelectedNode] = useState<Node | null>(null)
    const [showLabels, setShowLabels] = useState(true)
    const [isPointerLocked, setIsPointerLocked] = useState(false)

    // Create optimized node distribution
    const nodes = useMemo<Node[]>(
        () => dataItems.map((d, i) => {
            const angle = (i / dataItems.length) * Math.PI * 2
            const layer = Math.floor(i / Math.sqrt(dataItems.length))
            const radius = 100 + layer * 150 + Math.random() * 100

            return {
                id: String(i),
                img: d.img,
                vector: d.vector,
                query: d.query,
                x: Math.cos(angle) * radius + (Math.random() - 0.5) * 150,
                y: Math.sin(angle) * radius + (Math.random() - 0.5) * 150,
                z: (layer - Math.floor(Math.sqrt(dataItems.length)) / 2) * 200 + (Math.random() - 0.5) * 150
            }
        }),
        [dataItems]
    )

    // Calculate similarity links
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
        () => ({nodes, links: allLinks.filter(link => link.value > threshold)}),
        [nodes, allLinks, threshold]
    )

    const handleThresholdChange = useCallback((newThreshold: number) => {
        setThreshold(newThreshold)
        saveThresholdToStorage(newThreshold)
    }, [])

    // Create particle background
    const createParticleBackground = useCallback((scene: THREE.Scene) => {
        const particleCount = 3000
        const positions = new Float32Array(particleCount * 3)
        const colors = new Float32Array(particleCount * 3)
        const sizes = new Float32Array(particleCount)

        for (let i = 0; i < particleCount; i++) {
            const i3 = i * 3
            positions[i3] = (Math.random() - 0.5) * 6000
            positions[i3 + 1] = (Math.random() - 0.5) * 6000
            positions[i3 + 2] = (Math.random() - 0.5) * 6000

            const colorType = Math.random()
            if (colorType < 0.4) {
                colors[i3] = 1;
                colors[i3 + 1] = 1;
                colors[i3 + 2] = 1 // White
            } else if (colorType < 0.7) {
                colors[i3] = 0.6;
                colors[i3 + 1] = 0.8;
                colors[i3 + 2] = 1 // Blue
            } else {
                colors[i3] = 0.2;
                colors[i3 + 1] = 1;
                colors[i3 + 2] = 1 // Cyan
            }

            sizes[i] = Math.random() * 4 + 1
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
                    gl_FragColor = vec4(vColor, alpha * 0.8);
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
    }, [])

    // Initialize Three.js scene with first-person controls
    useEffect(() => {
        if (!mountRef.current || rendererRef.current) return

        const canvas = mountRef.current

        // Scene setup
        const scene = new THREE.Scene()
        scene.background = new THREE.Color(0x000008)
        scene.fog = new THREE.FogExp2(0x000008, 0.00008)
        sceneRef.current = scene

        // Camera setup for first-person navigation
        const camera = new THREE.PerspectiveCamera(
            75,
            canvas.clientWidth / canvas.clientHeight,
            0.1,
            10000
        )
        camera.position.set(0, 0, 800)
        cameraRef.current = camera

        // Renderer setup
        const renderer = new THREE.WebGLRenderer({
            antialias: true,
            powerPreference: "high-performance"
        })
        renderer.setSize(canvas.clientWidth, canvas.clientHeight)
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
        renderer.toneMapping = THREE.ACESFilmicToneMapping
        renderer.toneMappingExposure = 1.1
        canvas.appendChild(renderer.domElement)
        rendererRef.current = renderer

        // Create particle background
        createParticleBackground(scene)

        // Post-processing
        const composer = new EffectComposer(renderer)
        composer.addPass(new RenderPass(scene, camera))

        const bloomPass = new UnrealBloomPass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            0.5, 0.4, 0.6
        )
        composer.addPass(bloomPass)

        const outlinePass = new OutlinePass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            scene, camera
        )
        outlinePass.edgeStrength = 4
        outlinePass.edgeGlow = 1.5
        outlinePass.edgeThickness = 2
        outlinePass.visibleEdgeColor.set(0x00ffff)
        outlinePass.hiddenEdgeColor.set(0x004466)
        composer.addPass(outlinePass)
        outlinePassRef.current = outlinePass
        composerRef.current = composer

        // Lighting
        const ambientLight = new THREE.AmbientLight(0x404080, 0.5)
        scene.add(ambientLight)

        const lights = [
            {color: 0x4080ff, position: [200, 200, 200], intensity: 1.0},
            {color: 0xff4080, position: [-200, -200, -200], intensity: 0.7},
            {color: 0x80ff40, position: [200, -200, 100], intensity: 0.5},
            {color: 0xff8040, position: [-200, 200, -100], intensity: 0.5}
        ]

        lights.forEach(({color, position, intensity}) => {
            const light = new THREE.PointLight(color, intensity, 2000)
            light.position.set(position[0], position[1], position[2])
            scene.add(light)
        })

        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.6)
        directionalLight.position.set(300, 300, 200)
        scene.add(directionalLight)

        // Resize handler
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
            if (renderer && canvas && renderer.domElement.parentNode === canvas) {
                canvas.removeChild(renderer.domElement)
            }
            renderer?.dispose()
            rendererRef.current = null
            sceneRef.current = null
            cameraRef.current = null
            composerRef.current = null
            outlinePassRef.current = null
            particleSystemRef.current = null
        }
    }, [createParticleBackground])

    // Physics simulation - Run once to establish positions, then stop
    useEffect(() => {
        const simulation = d3.forceSimulation(graphData.nodes)
            .force('link', d3.forceLink(graphData.links)
                .id((d: any) => d.id)
                .distance((d: any) => Math.max(100, (1 - d.value) * 250 + 80))
                .strength((d: any) => Math.min(0.08, d.value * 0.15)))
            .force('charge', d3.forceManyBody()
                .strength(-1500)
                .distanceMin(40)
                .distanceMax(800))
            .force('center', d3.forceCenter(0, 0).strength(0.03))
            .force('collision', d3.forceCollide().radius(70).strength(0.9))
            .alphaDecay(0.015)
            .velocityDecay(0.08)

        // Run simulation for a fixed number of iterations to settle positions
        for (let i = 0; i < 300; ++i) {
            simulation.tick()
        }

        // Stop the simulation to keep positions static
        simulation.stop()
        simulationRef.current = simulation

        return () => {
            simulation.stop()
        }
    }, [graphData])

    // Create nodes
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

        // Create nodes
        graphData.nodes.forEach(node => {
            const nodeGroup = new THREE.Group()
            const geometry = new THREE.PlaneGeometry(20, 20)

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
                emissive: 0x112244,
                emissiveIntensity: 0.25,
                metalness: 0.1,
                roughness: 0.3,
                transparent: true,
                opacity: 1.0
            })

            const mesh = new THREE.Mesh(geometry, material)

            const ringGeometry = new THREE.RingGeometry(22, 24, 16)
            const ringMaterial = new THREE.MeshBasicMaterial({
                color: 0x00aaff,
                transparent: true,
                opacity: 0.2,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending
            })
            const ring = new THREE.Mesh(ringGeometry, ringMaterial)

            nodeGroup.add(mesh)
            nodeGroup.add(ring)
            nodeGroup.position.set(node.x || 0, node.y || 0, node.z || 0)
            nodeGroup.userData = {node, mainMesh: mesh, ring}

            sceneRef.current!.add(nodeGroup)
            nodeObjectsRef.current.set(node.id, nodeGroup)
        })
    }, [graphData.nodes])

    // Create links
    useEffect(() => {
        if (!sceneRef.current) return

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

            const tubeGeometry = new THREE.TubeGeometry(curve, 6, 0.8, 4, false)
            const material = new THREE.MeshBasicMaterial({
                color: new THREE.Color().setHSL(0.5 + link.value * 0.3, 0.7, 0.5),
                transparent: true,
                opacity: Math.max(0.15, link.value * 0.5),
                blending: THREE.AdditiveBlending
            })

            const tube = new THREE.Mesh(tubeGeometry, material)
            tube.userData = {link, value: link.value, sourceNode, targetNode}

            sceneRef.current!.add(tube)
            lineObjectsRef.current.push(tube)
        })
    }, [graphData.links])

    // First-person controls setup
    useEffect(() => {
        if (!mountRef.current) return

        const canvas = mountRef.current

        // Pointer lock for first-person controls
        const requestPointerLock = () => {
            canvas.requestPointerLock()
        }

        const onPointerLockChange = () => {
            const isLocked = document.pointerLockElement === canvas
            setIsPointerLocked(isLocked)
            mouseLockedRef.current = isLocked
        }

        const onMouseMove = (event: MouseEvent) => {
            if (!mouseLockedRef.current || !cameraRef.current) return

            const sensitivity = 0.002
            cameraRotationRef.current.y -= event.movementX * sensitivity
            cameraRotationRef.current.x -= event.movementY * sensitivity

            // Limit vertical rotation
            cameraRotationRef.current.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, cameraRotationRef.current.x))

            // Apply rotation to camera
            cameraRef.current.rotation.order = 'YXZ'
            cameraRef.current.rotation.y = cameraRotationRef.current.y
            cameraRef.current.rotation.x = cameraRotationRef.current.x
        }

        const onKeyDown = (event: KeyboardEvent) => {
            switch (event.code) {
                case 'KeyW':
                    movementRef.current.forward = true;
                    break
                case 'KeyS':
                    movementRef.current.backward = true;
                    break
                case 'KeyA':
                    movementRef.current.left = true;
                    break
                case 'KeyD':
                    movementRef.current.right = true;
                    break
                case 'Space':
                    movementRef.current.up = true;
                    event.preventDefault();
                    break
                case 'ShiftLeft':
                    movementRef.current.down = true;
                    break
            }
        }

        const onKeyUp = (event: KeyboardEvent) => {
            switch (event.code) {
                case 'KeyW':
                    movementRef.current.forward = false;
                    break
                case 'KeyS':
                    movementRef.current.backward = false;
                    break
                case 'KeyA':
                    movementRef.current.left = false;
                    break
                case 'KeyD':
                    movementRef.current.right = false;
                    break
                case 'Space':
                    movementRef.current.up = false;
                    break
                case 'ShiftLeft':
                    movementRef.current.down = false;
                    break
            }
        }

        // Mouse interaction for node selection
        const onMouseClick = (event: MouseEvent) => {
            if (mouseLockedRef.current || !cameraRef.current) return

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
                    setSelectedNode(nodeGroup.userData.node)
                    onNodeClick?.(nodeGroup.userData.node)
                }
            }
        }

        const onMouseMoveHover = (event: MouseEvent) => {
            if (mouseLockedRef.current || !cameraRef.current) return

            const rect = canvas.getBoundingClientRect()
            mouseRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
            mouseRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1

            setHoverPos({x: event.clientX - rect.left, y: event.clientY - rect.top})

            raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current)
            const intersects = raycasterRef.current.intersectObjects(
                Array.from(nodeObjectsRef.current.values()).map(group => group.userData.mainMesh)
            )

            nodeObjectsRef.current.forEach(group => group.scale.setScalar(1.0))

            if (intersects.length > 0) {
                const nodeGroup = Array.from(nodeObjectsRef.current.values()).find(
                    group => group.userData.mainMesh === intersects[0].object
                )

                if (nodeGroup) {
                    hoveredNodeRef.current = nodeGroup.userData.node
                    setHoveredNode(nodeGroup.userData.node)
                    nodeGroup.scale.setScalar(1.3)
                    if (outlinePassRef.current) {
                        outlinePassRef.current.selectedObjects = [intersects[0].object]
                    }
                    canvas.style.cursor = 'pointer'
                } else {
                    hoveredNodeRef.current = null
                    setHoveredNode(null)
                    if (outlinePassRef.current) {
                        outlinePassRef.current.selectedObjects = []
                    }
                    canvas.style.cursor = 'grab'
                }
            } else {
                hoveredNodeRef.current = null
                setHoveredNode(null)
                if (outlinePassRef.current) {
                    outlinePassRef.current.selectedObjects = []
                }
                canvas.style.cursor = 'grab'
            }
        }

        canvas.addEventListener('click', requestPointerLock)
        canvas.addEventListener('click', onMouseClick)
        canvas.addEventListener('mousemove', onMouseMoveHover)
        document.addEventListener('pointerlockchange', onPointerLockChange)
        document.addEventListener('mousemove', onMouseMove)
        document.addEventListener('keydown', onKeyDown)
        document.addEventListener('keyup', onKeyUp)

        return () => {
            canvas.removeEventListener('click', requestPointerLock)
            canvas.removeEventListener('click', onMouseClick)
            canvas.removeEventListener('mousemove', onMouseMoveHover)
            document.removeEventListener('pointerlockchange', onPointerLockChange)
            document.removeEventListener('mousemove', onMouseMove)
            document.removeEventListener('keydown', onKeyDown)
            document.removeEventListener('keyup', onKeyUp)
        }
    }, [loading, onNodeClick])

    // Static rendering loop - only handles camera movement and rendering
    useEffect(() => {
        if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return

        const animate = () => {
            if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return

            animationIdRef.current = requestAnimationFrame(animate)

            // Camera movement
            if (mouseLockedRef.current) {
                const camera = cameraRef.current
                const direction = new THREE.Vector3()
                const right = new THREE.Vector3()
                const up = new THREE.Vector3(0, 1, 0)

                camera.getWorldDirection(direction)
                right.crossVectors(direction, up)

                const speed = 15
                const movement = movementRef.current

                if (movement.forward) camera.position.add(direction.multiplyScalar(speed))
                if (movement.backward) camera.position.add(direction.multiplyScalar(-speed))
                if (movement.left) camera.position.add(right.multiplyScalar(-speed))
                if (movement.right) camera.position.add(right.multiplyScalar(speed))
                if (movement.up) camera.position.add(up.multiplyScalar(speed))
                if (movement.down) camera.position.add(up.multiplyScalar(-speed))
            }

            // Keep nodes facing camera (static billboard effect)
            nodeObjectsRef.current.forEach(obj => {
                if (cameraRef.current) {
                    obj.userData.mainMesh.lookAt(cameraRef.current.position)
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
    }, [graphData])

    // Helper functions
    const resetCamera = useCallback(() => {
        if (cameraRef.current) {
            cameraRef.current.position.set(0, 0, 800)
            cameraRotationRef.current = {x: 0, y: 0}
            cameraRef.current.rotation.set(0, 0, 0)
        }
    }, [])

    const focusNode = useCallback((node: Node) => {
        if (cameraRef.current && node.x !== undefined && node.y !== undefined) {
            const targetPosition = new THREE.Vector3(node.x, node.y, node.z || 0)
            const offset = new THREE.Vector3(100, 100, 150)
            const newPosition = targetPosition.clone().add(offset)

            const startPosition = cameraRef.current.position.clone()
            const duration = 2000
            const startTime = Date.now()

            const animateCamera = () => {
                const elapsed = Date.now() - startTime
                const progress = Math.min(elapsed / duration, 1)
                const eased = 1 - Math.pow(1 - progress, 3)

                cameraRef.current!.position.lerpVectors(startPosition, newPosition, eased)

                if (progress < 1) {
                    requestAnimationFrame(animateCamera)
                }
            }
            animateCamera()
        }
    }, [])

    const spreadOutNodes = useCallback(() => {
        // Directly update node positions for static layout
        graphData.nodes.forEach((node, index) => {
            const phi = Math.acos(-1 + (2 * index) / graphData.nodes.length)
            const theta = Math.sqrt(graphData.nodes.length * Math.PI) * phi
            const radius = 300 + Math.random() * 400

            const randomFactor = 0.4
            node.x = radius * Math.cos(theta) * Math.sin(phi) + (Math.random() - 0.5) * radius * randomFactor
            node.y = radius * Math.sin(theta) * Math.sin(phi) + (Math.random() - 0.5) * radius * randomFactor
            node.z = radius * Math.cos(phi) + (Math.random() - 0.5) * radius * randomFactor

            // Update the visual node object immediately
            const obj = nodeObjectsRef.current.get(node.id)
            if (obj) {
                obj.position.set(node.x, node.y, node.z)
            }
        })

        // Update links to reflect new positions
        lineObjectsRef.current.forEach(line => {
            const {sourceNode, targetNode} = line.userData

            if (sourceNode && targetNode) {
                const curve = new THREE.LineCurve3(
                    new THREE.Vector3(sourceNode.x || 0, sourceNode.y || 0, sourceNode.z || 0),
                    new THREE.Vector3(targetNode.x || 0, targetNode.y || 0, targetNode.z || 0)
                )

                line.geometry.dispose()
                line.geometry = new THREE.TubeGeometry(curve, 6, 0.8, 4, false)
            }
        })
    }, [graphData.nodes])

    return (
        <div className="graph3d-container">
            <div ref={mountRef} className="graph3d-canvas"/>

            {/* Navigation Help */}
            <div className="navigation-help">
                <div className="help-item">
                    <span>🖱️ Click:</span> Enter First-Person
                </div>
                {isPointerLocked && (
                    <>
                        <div className="help-item">
                            <span>🖱️ Mouse:</span> Look Around
                        </div>
                        <div className="help-item">
                            <span>⌨️ WASD:</span> Move
                        </div>
                        <div className="help-item">
                            <span>⌨️ Space/Shift:</span> Up/Down
                        </div>
                        <div className="help-item">
                            <span>⌨️ ESC:</span> Exit First-Person
                        </div>
                    </>
                )}
                {!isPointerLocked && (
                    <div className="help-item">
                        <span>🎯 Hover:</span> Preview Node
                    </div>
                )}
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
                                style={{'--value': `${threshold * 100}%`} as React.CSSProperties}
                            />
                            <span className="threshold-value">{threshold.toFixed(2)}</span>
                        </div>
                    </label>
                </div>

                <div className="graph3d-actions">
                    <button className="btn-3d" onClick={resetCamera} title="Reset camera position">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                        </svg>
                        Home
                    </button>
                    <button
                        className="btn-3d"
                        onClick={spreadOutNodes}
                        title="Redistribute nodes"
                    >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path
                                d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/>
                        </svg>
                        Spread
                    </button>
                    <button
                        className={`btn-3d ${showLabels ? 'active' : ''}`}
                        onClick={() => setShowLabels(!showLabels)}
                        title="Toggle node labels"
                    >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M7 7h10M7 12h10M7 17h10"/>
                        </svg>
                        Labels
                    </button>
                </div>

                {selectedNode && (
                    <div className="selected-node-info">
                        <h4>Selected Node</h4>
                        <img src={selectedNode.img} alt={selectedNode.query}/>
                        <p>{selectedNode.query}</p>
                        <button
                            className="btn-3d"
                            onClick={() => focusNode(selectedNode)}
                        >
                            Fly To
                        </button>
                    </div>
                )}
            </div>

            {hoveredNode && !isPointerLocked && (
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

            {isPointerLocked && (
                <div className="crosshair">
                    <div className="crosshair-dot"></div>
                </div>
            )}
        </div>
    )
} 