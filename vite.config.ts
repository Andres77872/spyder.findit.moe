import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Use an origin already allowed by the local FindIt API. A silent port change breaks CORS.
const localServer = { host: 'localhost', port: 3000, strictPort: true }

export default defineConfig({
  plugins: [react()],
  server: localServer,
  preview: localServer,
  // The layout worker first runs after upload. Prebundle its dependency at
  // startup so dependency discovery cannot reload the page mid-search.
  optimizeDeps: { include: ['d3-force-3d'] },
  build: {
    rolldownOptions: {
      output: {
        // Keep the WebGL engine cacheable independently of Spyder's lazy graph module.
        codeSplitting: { groups: [{ name: 'three', test: /node_modules\/three\/build\// }] },
      },
    },
  },
})
