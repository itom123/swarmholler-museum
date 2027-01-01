import { Box3, PerspectiveCamera, Raycaster, Vector3, type Mesh, type Object3D } from 'three'
import { frontOf } from './shape.ts'

type Target = { centre: Vector3; normal?: Vector3; size: number; object: Object3D }
type Surface = { box: Box3; mesh: Mesh }
export type Shape = { bounds: Box3; works: Target[]; surfaces: Surface[]; walls: Box3[] }
export type View = { from: Vector3; to: Vector3 }

const UP = new Vector3(0, 1, 0)
const centreOf = (box: Box3) => box.getCenter(new Vector3())
const sizeOf = (box: Box3) => box.getSize(new Vector3())

export function kindOf(one: Object3D): string {
  if (one.userData.kind) return one.userData.kind
  const name = one.name.toLowerCase()
  if (/^(floor|ceiling)(?:[_.-]?\d+)?$/.test(name)) return name.startsWith('floor') ? 'floor' : 'ceiling'
  return /^(wall|work)(?:[_.-]|$)/.exec(name)?.[1] ?? ''
}

export function upOf(object: Object3D) {
  const floor = new Box3()
  const ceiling = new Box3()
  object.traverse((one) => {
    const kind = kindOf(one)
    if (kind === 'floor') floor.expandByObject(one)
    if (kind === 'ceiling') ceiling.expandByObject(one)
  })
  if (floor.isEmpty()) return UP.clone()
  const size = sizeOf(floor)
  const axis = size.z < Math.min(size.y, size.x) ? 2 : size.x < size.y ? 0 : 1
  const sign = !ceiling.isEmpty() && centreOf(ceiling).getComponent(axis) < centreOf(floor).getComponent(axis) ? -1 : 1
  return new Vector3().setComponent(axis, sign)
}

export function shapeOf(object: Object3D): Shape {
  const floor = new Box3()
  const walls: Box3[] = []
  const surfaces: Surface[] = []
  const works: Target[] = []
  let under = Infinity
  object.traverse((one) => {
    const kind = kindOf(one)
    if ((one as Mesh).isMesh) {
      const mesh = one as Mesh
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      surfaces.push({ mesh, box: mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld) })
    }
    if (kind === 'floor') floor.expandByObject(one)
    if (kind === 'ceiling') under = Math.min(under, new Box3().setFromObject(one).min.y)
    if (kind === 'wall') walls.push(new Box3().setFromObject(one))
    if (!one.userData.title && kind !== 'work' && kind !== 'projection') return
    const box = new Box3().setFromObject(one)
    if (box.isEmpty()) return
    const front = frontOf(one)
    const normal = front.isOneSided && front.share > 0.75 ? front.normal : undefined
    works.push({ object: one, centre: front.centre, normal, size: sizeOf(box).length() })
  })
  const bounds = new Box3().setFromObject(object)
  if (!floor.isEmpty()) {
    const top = under < Infinity ? under : walls.length ? Math.max(...walls.map((wall) => wall.max.y)) : bounds.max.y
    bounds.copy(floor)
    bounds.min.y = floor.max.y
    bounds.max.y = top
  }
  const size = sizeOf(bounds)
  const span = Math.max(size.x, size.y, size.z) || 1
  if (size.y <= 0) bounds.max.y = bounds.min.y + span * 0.6
  for (const axis of ['x', 'z'] as const) {
    if (size[axis] > 0 && (!floor.isEmpty() || size[axis] > span * 0.01)) continue
    bounds.min[axis] -= span
    bounds.max[axis] += span
  }
  return { bounds, surfaces, works, walls }
}

export function cameraRange(bounds: Box3, aspect: number) {
  const size = sizeOf(bounds)
  const span = size.length() || 1
  const near = Math.min(...size.toArray().filter((n) => n > 0), span) / 500
  return { near, far: span * 20, fov: Math.min(78, Math.max(50, 54 / Math.sqrt(aspect))) }
}

function canSee(from: Vector3, surfaces: Surface[], near: number) {
  const ray = new Raycaster()
  const hit = new Vector3()
  ray.near = near
  ray.ray.origin.copy(from)
  return (point: Vector3, target?: Object3D, distance = from.distanceTo(point) - near) => {
    ray.ray.direction.subVectors(point, from).normalize()
    ray.far = distance
    for (const { box, mesh } of surfaces) {
      if (!box.containsPoint(from) && (!ray.ray.intersectBox(box, hit) || hit.distanceTo(from) > ray.far)) continue
      if (target) {
        let parent: Object3D | null = mesh
        while (parent && parent !== target) parent = parent.parent
        if (parent) continue
      }
      if (ray.intersectObject(mesh, false).length) return false
    }
    return true
  }
}

const samples = [0.1, 0.3, 0.5, 0.7, 0.9]

export function firstView({ bounds, works, walls, surfaces }: Shape, aspect: number): View {
  const { near, far, fov } = cameraRange(bounds, aspect)
  const camera = new PerspectiveCamera(fov, aspect, near, far)
  const size = sizeOf(bounds)
  const middle = centreOf(bounds)
  const eye = bounds.min.y + Math.min(1.6, size.y * 0.58)
  const at = (x: number, y: number, z: number) => new Vector3(bounds.min.x + x * size.x, y, bounds.min.z + z * size.z)
  const floor = samples.flatMap((x) => samples.map((z) => at(x, bounds.min.y, z)))
  const sides = walls.map((wall) => {
    const width = sizeOf(wall)
    const across = width.x > width.z
    const side = across ? 'z' : 'x'
    const inner = centreOf(wall)[side] < middle[side] ? 1 : 0
    return samples.map((t) => new Vector3(across ? t : inner, 0.45, across ? inner : t).multiply(width).add(wall.min))
  })
  const projected = new Vector3()
  const extent = (point: Vector3) => {
    const { x, y, z } = projected.copy(point).project(camera)
    return z > -1 && z < 1 ? Math.max(Math.abs(x), Math.abs(y)) : Infinity
  }
  let best = -Infinity
  let view = { from: at(0.07, eye, 0.07), to: middle }
  const places = [0.07, 0.5, 0.93]
  for (const x of places) for (const z of places) {
    const from = at(x, eye, z)
    const clear = canSee(from, surfaces, near)
    const seen = works.filter(({ centre, normal, object }) => (!normal || normal.dot(from.clone().sub(centre)) > 0) && clear(centre, object))
    const ground = floor.filter((point) => clear(point))
    const faces = sides.map((side) => side.filter((point) => clear(point)))
    const level = eye - Math.min((eye - bounds.min.y) * 0.28, Math.hypot(size.x, size.z) * 0.1)
    const aims = [at(0.5, level, 0.5), at(0.43, level, 0.5), at(0.57, level, 0.5)]
    if (seen.length) {
      aims.push(new Box3().setFromPoints(seen.map((one) => one.centre)).getCenter(new Vector3()))
      for (const work of seen) aims.push(work.centre)
    }
    for (const to of aims) {
      if (Math.hypot(from.x - to.x, from.z - to.z) < near) continue
      camera.position.copy(from)
      camera.lookAt(to)
      camera.updateMatrixWorld()
      const covers = (point: Vector3) => extent(point) < 0.98
      const floorShare = ground.filter(covers).length / floor.length
      const wallsSeen = faces.filter((face) => face.some(covers)).length
      let score = floorShare + Math.min(wallsSeen, 2) * 0.35
      for (const work of seen) {
        const offset = extent(work.centre)
        if (offset > 0.94) continue
        const toward = from.clone().sub(work.centre)
        const scale = work.size / toward.length()
        const face = work.normal?.dot(toward.normalize()) ?? 1
        score += 10 + (face - offset - Math.max(0, scale - 0.8)) / seen.length
      }
      if (score <= best) continue
      if (surfaces.length && clear(to, undefined, far)) score -= 2
      if (score > best) {
        best = score
        view = { from, to: to.clone() }
      }
    }
  }
  return view
}
