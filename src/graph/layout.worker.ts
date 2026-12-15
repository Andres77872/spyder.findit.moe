import type { LayoutRequest } from './positions'
import { layoutGraph } from '../utils/graphLayout'

self.onmessage = ({ data }: MessageEvent<LayoutRequest>) => {
  const points = layoutGraph(data.ids.map(id => ({ id })), data.links)
  self.postMessage(points.map(({ id, x, y, z }) => ({ id, x, y, z })))
}
