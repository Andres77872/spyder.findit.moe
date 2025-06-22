# Graph Visualization Implementation

This project uses a custom 3D graph visualization implementation for displaying image search results based on embedding similarity.

## Three.js Implementation

**Library:** `three.js` + `d3-force`  
**File:** `src/Graph3DThreeJS.tsx`

### Features:
- Full control over the rendering pipeline
- Custom post-processing effects (bloom, outline)
- Enhanced visual effects with modern shaders
- Manual force simulation using d3-force
- Custom lighting and materials
- Smooth camera animations
- Node selection with visual feedback
- First-person navigation controls
- Particle background effects

### Key Visual Features:
1. **Bloom Effect**: Adds a subtle glow to nodes and UI elements
2. **Outline Effect**: Highlights hovered nodes with a cyan glow
3. **Advanced Lighting**: Multiple colored light sources for depth and atmosphere
4. **Fog Effect**: Adds depth perception with distance fog
5. **Smooth Animations**: Camera transitions and node focusing
6. **Modern UI**: Cyberpunk-inspired design with better visual feedback
7. **Particle System**: Animated starfield background
8. **First-Person Controls**: WASD movement and mouse look navigation

### Interactive Features:
- Similarity threshold control with persistent storage
- Node hover tooltips showing image previews
- Click-to-search functionality
- First-person navigation mode (click to lock mouse cursor)
- Camera reset capability
- Visual node selection feedback

## Performance Considerations

- **Force Graph 3D**: Generally good performance, optimized by the library
- **Three.js**: Can be optimized further with:
  - Level of detail (LOD) for large graphs
  - Instanced rendering for nodes
  - Texture atlasing for images
  - GPU-based physics simulation

## Future Enhancements

Possible improvements for the Three.js version:
1. Particle effects for node connections
2. GPU-accelerated force simulation
3. VR/AR support
4. Advanced camera modes (first-person, orbit paths)
5. Node clustering visualization
6. Heat map overlays for similarity scores 