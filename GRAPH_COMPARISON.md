# Graph Visualization Comparison

This project now includes two different 3D graph visualization implementations for displaying image search results based on embedding similarity.

## 1. React Force Graph 3D (Original)

**Library:** `react-force-graph-3d`  
**File:** `src/ForceGraph3DTemplate.tsx`

### Features:
- Pre-built force-directed graph with automatic physics simulation
- Simple API with less manual control
- Good performance out of the box
- Built-in camera controls and interactions

### Pros:
- Quick to implement
- Handles force simulation automatically
- Well-documented API
- Stable and battle-tested

### Cons:
- Less customization options
- Limited control over rendering pipeline
- Harder to add custom visual effects

## 2. Three.js Implementation (New)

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

### Pros:
- Complete control over visuals
- Better performance optimization possibilities
- Modern, polished appearance
- Custom post-processing effects
- More engaging user experience

### Cons:
- More complex implementation
- Requires manual physics setup
- More code to maintain

## Visual Differences

### Three.js Implementation Enhancements:
1. **Bloom Effect**: Adds a subtle glow to nodes and UI elements
2. **Outline Effect**: Highlights hovered nodes with a cyan glow
3. **Better Lighting**: Multiple light sources for depth
4. **Fog Effect**: Adds depth perception with distance fog
5. **Smooth Animations**: Camera transitions and node focusing
6. **Modern UI**: Cyberpunk-inspired design with better visual feedback

## Usage

Toggle between implementations using the buttons in the top-right corner:
- **Force Graph 3D**: Uses the react-force-graph-3d library
- **Three.js**: Uses the custom Three.js implementation

Both implementations share:
- The same similarity threshold control
- Node hover tooltips showing image previews
- Click-to-search functionality
- Auto-rotation feature
- Camera reset capability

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