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
    const nodeObjectsRef = useRef<Map<string, THREE.Mesh>>(new Map())
    const lineObjectsRef = useRef<THREE.LineSegments[]>([])
    const textureLoaderRef = useRef(new THREE.TextureLoader())
    const textureCacheRef = useRef<Map<string, THREE.Texture>>(new Map())
    const animationIdRef = useRef<number | null>(null)
    const raycasterRef = useRef(new THREE.Raycaster())
    const mouseRef = useRef(new THREE.Vector2())
    const hoveredNodeRef = useRef<Node | null>(null)

    const [threshold, setThreshold] = useState(() => loadThresholdFromStorage())
    const [autoRotate, setAutoRotate] = useState(false)
    const [hoveredNode, setHoveredNode] = useState<Node | null>(null)
    const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 })
    const [selectedNode, setSelectedNode] = useState<Node | null>(null)
    const [showLabels, setShowLabels] = useState(true)

    const nodes = useMemo<Node[]>(
        () => dataItems.map((d, i) => ({ 
            id: String(i), 
            img: d.img, 
            vector: d.vector, 
            query: d.query,
            x: (Math.random() - 0.5) * 100,
            y: (Math.random() - 0.5) * 100,
            z: (Math.random() - 0.5) * 100
        })),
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

        // Scene setup
        const scene = new THREE.Scene()
        scene.background = new THREE.Color(0x0a0a0a)
        scene.fog = new THREE.Fog(0x0a0a0a, 100, 1000)
        sceneRef.current = scene

        // Camera setup
        const camera = new THREE.PerspectiveCamera(
            75,
            mountRef.current.clientWidth / mountRef.current.clientHeight,
            0.1,
            2000
        )
        camera.position.set(0, 0, 300)
        cameraRef.current = camera

        // Renderer setup
        const renderer = new THREE.WebGLRenderer({ 
            antialias: true, 
            alpha: true,
            powerPreference: "high-performance"
        })
        renderer.setSize(mountRef.current.clientWidth, mountRef.current.clientHeight)
        renderer.setPixelRatio(window.devicePixelRatio)
        renderer.toneMapping = THREE.ACESFilmicToneMapping
        renderer.toneMappingExposure = 1.5
        mountRef.current.appendChild(renderer.domElement)
        rendererRef.current = renderer

        // Post-processing setup
        const composer = new EffectComposer(renderer)
        composer.addPass(new RenderPass(scene, camera))
        
        const bloomPass = new UnrealBloomPass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            0.5, // bloom strength
            0.4, // radius
            0.85 // threshold
        )
        composer.addPass(bloomPass)

        const outlinePass = new OutlinePass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            scene,
            camera
        )
        outlinePass.edgeStrength = 3
        outlinePass.edgeGlow = 1
        outlinePass.edgeThickness = 2
        outlinePass.pulsePeriod = 2
        outlinePass.visibleEdgeColor.set(0x00ffff)
        outlinePass.hiddenEdgeColor.set(0x190a3a)
        composer.addPass(outlinePass)
        outlinePassRef.current = outlinePass
        composerRef.current = composer

        // Controls setup
        const controls = new OrbitControls(camera, renderer.domElement)
        controls.enableDamping = true
        controls.dampingFactor = 0.05
        controls.rotateSpeed = 0.5
        controls.zoomSpeed = 1.2
        controls.minDistance = 50
        controls.maxDistance = 800
        controlsRef.current = controls

        // Lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6)
        scene.add(ambientLight)

        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.4)
        directionalLight.position.set(50, 50, 50)
        scene.add(directionalLight)

        const pointLight = new THREE.PointLight(0x00ffff, 0.5)
        pointLight.position.set(-50, -50, -50)
        scene.add(pointLight)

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
        }
    }, [])

    // Setup force simulation
    useEffect(() => {
        const simulation = d3.forceSimulation(graphData.nodes)
            .force('link', d3.forceLink(graphData.links)
                .id((d: any) => d.id)
                .distance((d: any) => (1 - d.value) * 100 + 20)
                .strength((d: any) => d.value * 0.5))
            .force('charge', d3.forceManyBody().strength(-300))
            .force('center', d3.forceCenter(0, 0))
            .force('collision', d3.forceCollide().radius(30))
            .alphaDecay(0.02)
            .velocityDecay(0.2)

        // Add 3D force
        simulation.force('z', () => {
            graphData.nodes.forEach(node => {
                node.vz = (node.vz || 0) * 0.8
                if (node.z !== undefined) {
                    node.z += node.vz
                }
            })
        })

        simulationRef.current = simulation

        return () => {
            simulation.stop()
        }
    }, [graphData])

    // Create/update node objects
    useEffect(() => {
        if (!sceneRef.current) return

        // Clear existing nodes
        nodeObjectsRef.current.forEach(obj => {
            sceneRef.current!.remove(obj)
            obj.geometry.dispose()
            if (obj.material instanceof THREE.Material) {
                obj.material.dispose()
            }
        })
        nodeObjectsRef.current.clear()

        // Create new nodes
        graphData.nodes.forEach(node => {
            const geometry = new THREE.PlaneGeometry(12, 12)
            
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
                emissive: 0x000000,
                emissiveIntensity: 0.1,
                metalness: 0.1,
                roughness: 0.5
            })

            const mesh = new THREE.Mesh(geometry, material)
            mesh.position.set(node.x || 0, node.y || 0, node.z || 0)
            mesh.userData = { node }

            sceneRef.current!.add(mesh)
            nodeObjectsRef.current.set(node.id, mesh)
        })
    }, [graphData.nodes])

    // Create/update links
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

        // Create new links
        const lineMaterial = new THREE.LineBasicMaterial({
            color: 0x444444,
            opacity: 0.3,
            transparent: true,
            linewidth: 1
        })

        graphData.links.forEach(link => {
            const sourceNode = graphData.nodes.find(n => n.id === (typeof link.source === 'string' ? link.source : link.source.id))
            const targetNode = graphData.nodes.find(n => n.id === (typeof link.target === 'string' ? link.target : link.target.id))
            
            if (!sourceNode || !targetNode) return

            const geometry = new THREE.BufferGeometry()
            const positions = new Float32Array(6)
            geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
            
            const line = new THREE.LineSegments(geometry, lineMaterial.clone())
            line.userData = { link, value: link.value }
            
            sceneRef.current!.add(line)
            lineObjectsRef.current.push(line)
        })
    }, [graphData.links])

    // Animation loop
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

            if (simulationRef.current) {
                simulationRef.current.tick()

                // Update node positions
                graphData.nodes.forEach(node => {
                    const obj = nodeObjectsRef.current.get(node.id)
                    if (obj && node.x !== undefined && node.y !== undefined) {
                        obj.position.x = node.x
                        obj.position.y = node.y
                        obj.position.z = node.z || 0

                        // Make nodes face camera
                        if (cameraRef.current) {
                            obj.lookAt(cameraRef.current.position)
                        }
                    }
                })

                // Update link positions
                lineObjectsRef.current.forEach(line => {
                    const linkData = line.userData.link
                    const sourceNode = graphData.nodes.find(n => 
                        n.id === (typeof linkData.source === 'string' ? linkData.source : linkData.source.id)
                    )
                    const targetNode = graphData.nodes.find(n => 
                        n.id === (typeof linkData.target === 'string' ? linkData.target : linkData.target.id)
                    )
                    
                    if (sourceNode && targetNode) {
                        const positions = line.geometry.attributes.position.array as Float32Array
                        positions[0] = sourceNode.x || 0
                        positions[1] = sourceNode.y || 0
                        positions[2] = sourceNode.z || 0
                        positions[3] = targetNode.x || 0
                        positions[4] = targetNode.y || 0
                        positions[5] = targetNode.z || 0
                        line.geometry.attributes.position.needsUpdate = true

                        // Update line opacity based on similarity
                        if (line.material instanceof THREE.LineBasicMaterial) {
                            line.material.opacity = line.userData.value * 0.5
                        }
                    }
                })
            }

            // Auto-rotate
            if (autoRotate && controlsRef.current) {
                controlsRef.current.autoRotate = true
                controlsRef.current.autoRotateSpeed = 1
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

    // Mouse interaction
    useEffect(() => {
        if (!mountRef.current || !cameraRef.current) return

        const handleMouseMove = (event: MouseEvent) => {
            if (!mountRef.current) return
            
            const rect = mountRef.current.getBoundingClientRect()
            mouseRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
            mouseRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1

            // Update hover position for tooltip
            setHoverPos({ x: event.clientX - rect.left, y: event.clientY - rect.top })

            // Raycast for hover
            raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current!)
            const intersects = raycasterRef.current.intersectObjects(Array.from(nodeObjectsRef.current.values()))
            
            if (intersects.length > 0) {
                const hoveredObject = intersects[0].object
                const node = hoveredObject.userData.node
                hoveredNodeRef.current = node
                setHoveredNode(node)

                // Update outline
                if (outlinePassRef.current) {
                    outlinePassRef.current.selectedObjects = [hoveredObject]
                }

                mountRef.current.style.cursor = 'pointer'
            } else {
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

        mountRef.current.addEventListener('mousemove', handleMouseMove)
        mountRef.current.addEventListener('click', handleClick)

        return () => {
            mountRef.current?.removeEventListener('mousemove', handleMouseMove)
            mountRef.current?.removeEventListener('click', handleClick)
        }
    }, [loading, onNodeClick])

    const resetCamera = useCallback(() => {
        if (cameraRef.current && controlsRef.current) {
            cameraRef.current.position.set(0, 0, 300)
            controlsRef.current.target.set(0, 0, 0)
            controlsRef.current.update()
        }
    }, [])

    const focusNode = useCallback((node: Node) => {
        if (cameraRef.current && controlsRef.current && node.x !== undefined && node.y !== undefined) {
            const targetPosition = new THREE.Vector3(node.x, node.y, node.z || 0)
            const cameraOffset = new THREE.Vector3(50, 50, 100)
            const newCameraPosition = targetPosition.clone().add(cameraOffset)
            
            // Smooth camera transition
            const startPosition = cameraRef.current.position.clone()
            const startTarget = controlsRef.current.target.clone()
            const duration = 1000
            const startTime = Date.now()

            const animateCamera = () => {
                const elapsed = Date.now() - startTime
                const progress = Math.min(elapsed / duration, 1)
                const eased = 1 - Math.pow(1 - progress, 3) // ease-out cubic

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

    return (
        <div className="graph3d-container">
            <div ref={mountRef} className="graph3d-canvas" />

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