import { MathUtils, Spherical, Vector3 } from 'three'

export const DIRECTIONS = {
  front: new Vector3(0, 0, 1),
  side: new Vector3(1, 0, 0),
  top: new Vector3(0, 1, 0.001),
}
export type ViewAngle = keyof typeof DIRECTIONS

// Interpolate around the pivot. A straight line from the rear to the front
// would take the camera through the cloud and flip the view at its center.
export function cameraFlight(
  position: Vector3, target: Vector3, destination: Vector3, direction: Vector3,
  distance: number, start: number, duration: number,
) {
  const source = target.clone()
  const center = destination.clone()
  const from = new Spherical().setFromVector3(position.clone().sub(source))
  const to = new Spherical().setFromVector3(direction)
  const delta = to.theta - from.theta
  const arc = Math.atan2(Math.sin(delta), Math.cos(delta))
  return (time: number) => {
    const t = duration ? MathUtils.clamp((time - start) / duration, 0, 1) : 1
    const k = t * (2 - t)
    target.lerpVectors(source, center, k)
    position.setFromSphericalCoords(
      MathUtils.lerp(from.radius, distance, k),
      MathUtils.lerp(from.phi, to.phi, k),
      from.theta + k * arc,
    ).add(target)
    return t === 1
  }
}

// Move the eye along the view ray, passing the original orbit center if
// needed. Keep a point ahead to orbit around once inside the cloud.
export function travelPose(position: Vector3, target: Vector3, homeDistance: number, steps: number) {
  const direction = position.clone().sub(target).normalize()
  const depth = position.dot(direction)
  const end = MathUtils.clamp(depth - steps * homeDistance / 9, -0.27 * homeDistance, 2.8 * homeDistance)
  const distance = Math.max(end, 0.18 * homeDistance)
  const center = position.clone().addScaledVector(direction, end - depth - distance)
  return { center, direction, distance }
}
