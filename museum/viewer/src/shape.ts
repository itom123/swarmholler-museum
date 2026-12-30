import { Box3, Vector3, type Mesh, type Object3D } from 'three'

export type Front = { centre: Vector3; normal: Vector3; share: number; isOneSided: boolean }

const BACK = 0.5

const meshesOf = (object: Object3D) => {
  const found: Mesh[] = []
  object.traverse((one) => { if ((one as Mesh).isMesh) found.push(one as Mesh) })
  return found
}

export function frontOf(object: Object3D): Front {
  const sides = new Map<string, { normal: Vector3; area: number }>()
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  let total = 0
  for (const mesh of meshesOf(object)) {
    const { position } = mesh.geometry.attributes
    const index = mesh.geometry.index
    const count = index ? index.count : position.count
    for (let at = 0; at + 2 < count; at += 3) {
      const [i, j, k] = [at, at + 1, at + 2].map((n) => (index ? index.getX(n) : n))
      a.fromBufferAttribute(position, i!).applyMatrix4(mesh.matrixWorld)
      b.fromBufferAttribute(position, j!).applyMatrix4(mesh.matrixWorld).sub(a)
      c.fromBufferAttribute(position, k!).applyMatrix4(mesh.matrixWorld).sub(a)
      const normal = b.clone().cross(c)
      const area = normal.length() / 2
      if (!area) continue
      normal.normalize()
      const key = normal.toArray().map((one) => Math.round(one * 8)).join()
      const side = sides.get(key) ?? { normal: new Vector3(), area: 0 }
      side.normal.addScaledVector(normal, area)
      side.area += area
      sides.set(key, side)
      total += area
    }
  }
  const main = [...sides.values()].reduce((most, one) => (one.area > most.area ? one : most), { normal: new Vector3(0, 0, 1), area: 0 })
  const normal = main.normal.normalize()
  const behind = [...sides.values()].reduce((sum, one) => (one.normal.dot(normal) < -0.9 * one.normal.length() ? sum + one.area : sum), 0)
  return {
    centre: new Box3().setFromObject(object).getCenter(new Vector3()),
    normal,
    share: total ? (main.area + behind) / total : 0,
    isOneSided: behind < main.area * BACK,
  }
}
