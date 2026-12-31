import {
  Box2, Box3, DirectionalLight, FrontSide, HemisphereLight, MeshBasicMaterial, PerspectiveCamera, PMREMGenerator, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
  type Material, type Mesh, type MeshPhysicalMaterial, type MeshStandardMaterial, type Object3D, type Texture,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { frontOf } from './shape'
import type { Sorter } from './splats'

export type Watch = { onPick: (title: string | null) => void; onMove: (isWhole: boolean) => void }
export type Version = { address: string; touch?: string }
export type Room = {
  show: (version: Version, onProgress: (share: number) => void) => Promise<void>
  whole: () => void
  look: (title: string) => void
  step: (by: number) => void
  setFull: (isFull: boolean) => void
  close: () => void
}

type Loaded = { object: Object3D; works: Map<string, Object3D>; ceiling: Object3D[]; inside: Box3 | null }
type View = { from: Vector3; to: Vector3 }

const FLIGHT_MS = 700
const CLICK_PX = 6
const FILL = 0.76
const TURN = 0.42
const LEVEL = 0.06
const ABOVE = 0.7
const FLAT = 0.75
const TRUE_COLOURS = new Set(['work', 'projection'])
const SAME_PLACE = 0.01
const SORT_MS = 5000
const LOOK_AGAIN_MS = 30
const EYE = 1.6
const OFF_THE_WALL = 0.3
const ENDS = [0.14, 0.86]
const SIDES = [0.2, 0.8]

const isMesh = (one: Object3D): one is Mesh => (one as Mesh).isMesh
const eased = (part: number) => (part < 0.5 ? 4 * part ** 3 : 1 - (2 - 2 * part) ** 3 / 2)
const isSplat = (address: string) => address.endsWith('.ply')

async function fetched(address: string, onProgress: (share: number) => void): Promise<ArrayBuffer> {
  const answer = await fetch(address)
  if (!answer.ok || !answer.body) throw new Error(`${answer.status}`)
  const size = Number(answer.headers.get('Content-Length')) || 0
  const parts: Uint8Array[] = []
  let have = 0
  for (const reader = answer.body.getReader(); ;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    have += value.length
    if (size) onProgress(have / size)
  }
  const whole = new Uint8Array(have)
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole.buffer
}

const cornersOf = ({ min, max }: Box3) =>
  [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))))

function inTrueColours(work: Object3D) {
  work.traverse((one) => {
    if (!isMesh(one)) return
    const flat = (material: Material) => {
      const { map, color, side, transparent, alphaTest } = material as MeshStandardMaterial
      if (!map) return material
      const plain = new MeshBasicMaterial({ map, color, side, transparent, alphaTest })
      material.dispose()
      return plain
    }
    one.material = Array.isArray(one.material) ? one.material.map(flat) : flat(one.material)
  })
}

function fromTheFront(object: Object3D) {
  object.traverse((one) => { if (isMesh(one)) for (const material of [one.material].flat()) material.side = FrontSide })
}

function insideOf(floor: Object3D | undefined, ceiling: Object3D[]): Box3 | null {
  if (!floor || !ceiling.length) return null
  const box = new Box3().setFromObject(floor)
  const under = Math.min(...ceiling.map((one) => new Box3().setFromObject(one).min.y))
  box.min.add(new Vector3(OFF_THE_WALL, OFF_THE_WALL, OFF_THE_WALL))
  box.max.sub(new Vector3(OFF_THE_WALL, 0, OFF_THE_WALL)).setY(under - OFF_THE_WALL)
  return box.isEmpty() ? null : box
}

function isDrawn(object: Object3D | null): boolean {
  return !object || (object.visible && isDrawn(object.parent))
}

function forget(object: Object3D) {
  object.traverse((one) => {
    if (!isMesh(one)) return
    one.geometry.dispose()
    for (const material of [one.material].flat()) {
      for (const value of Object.values(material)) if ((value as Texture | null)?.isTexture) (value as Texture).dispose()
      material.dispose()
    }
  })
}

export function open(host: HTMLElement, watch: Watch): Room {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
  const canvas = renderer.domElement
  const scene = new Scene()
  const camera = new PerspectiveCamera(42, 1, 0.02, 400)
  const controls = new OrbitControls(camera, canvas)
  const light = new DirectionalLight(0xffffff, 0.9)
  const ray = new Raycaster()
  const isStill = matchMedia('(prefers-reduced-motion: reduce)')
  const loaded = new Map<string, Promise<Loaded>>()
  const listening = new AbortController()
  const { signal } = listening
  let reflections: Texture | null = null
  let shown: { address: string; object: Object3D; touch: Loaded | null } | null = null
  let start: View | null = null
  let flight: { began: number; a: View; b: View } | null = null
  let frame = 0
  let asked = 0
  let last = performance.now()
  let isWhole = true
  let isByHand = false
  let isEngaged = false
  let isFull = false
  let isClosed = false
  let picked: string | null = null
  let press: { x: number; y: number } | null = null
  let sorting: Promise<typeof import('./splats')> | null = null
  let sorter: Sorter | null = null
  const placed = new Set<Object3D>()

  light.position.set(-0.5, 1.2, 0.9)
  scene.add(new HemisphereLight(0xffffff, 0xd8d6d2, 2.7), light)
  Object.assign(controls, { enabled: false, enableDamping: true, dampingFactor: 0.12, zoomToCursor: true, minDistance: 0.15, maxPolarAngle: Math.PI * 0.56, rotateSpeed: 0.7 })
  canvas.tabIndex = -1
  canvas.style.touchAction = 'pan-y'
  host.append(canvas)

  const request = () => { if (!frame && !isClosed) frame = requestAnimationFrame(draw) }

  function moved(whole: boolean) {
    if (isWhole === whole) return
    isWhole = whole
    watch.onMove(whole)
  }

  function isSeen(title: string) {
    const work = shown?.touch?.works.get(title)
    if (!work) return false
    const at = new Box3().setFromObject(work).getCenter(new Vector3()).project(camera)
    return Math.abs(at.x) < 1 && Math.abs(at.y) < 1 && at.z < 1
  }

  function stayInside() {
    const inside = shown?.touch?.inside
    if (!shown || !inside) return
    if (isSplat(shown.address)) {
      camera.position.clamp(inside.min, inside.max)
      camera.lookAt(controls.target)
    }
    const isBelow = camera.position.y <= inside.max.y
    for (const one of shown.touch!.ceiling) one.visible = isBelow
  }

  function draw(now: number) {
    frame = 0
    const seconds = Math.min(0.1, (now - last) / 1000)
    last = now
    if (flight) {
      const part = Math.min(1, (now - flight.began) / FLIGHT_MS)
      camera.position.lerpVectors(flight.a.from, flight.b.from, eased(part))
      controls.target.lerpVectors(flight.a.to, flight.b.to, eased(part))
      if (part === 1) flight = null
      request()
    }
    if (controls.update(seconds)) request()
    stayInside()
    if (isByHand && picked !== null && !isSeen(picked)) {
      picked = null
      watch.onPick(null)
    }
    renderer.render(scene, camera)
  }

  function fly(view: View) {
    isByHand = false
    const b = { from: view.from.clone(), to: view.to.clone() }
    if (isStill.matches || !shown) {
      camera.position.copy(b.from)
      controls.target.copy(b.to)
      flight = null
    } else flight = { began: performance.now(), a: { from: camera.position.clone(), to: controls.target.clone() }, b }
    request()
  }

  const distanceFor = (width: number, height: number) => Math.max(height, width / camera.aspect) / 2 / Math.tan((camera.fov * Math.PI) / 360)

  function facing(work: Object3D, room: Vector3) {
    const front = frontOf(work)
    if (!front.isOneSided && front.normal.dot(room.clone().sub(front.centre)) < 0) front.normal.negate()
    return front
  }

  function fitted(points: Vector3[], way: Vector3): View {
    const box = new Box3().setFromPoints(points)
    const to = box.getCenter(new Vector3())
    const eye = new PerspectiveCamera(camera.fov, camera.aspect)
    const across = new Vector3()
    const upward = new Vector3()
    let far = 1
    const look = (distance: number) => {
      eye.position.copy(to).addScaledVector(way, distance)
      eye.lookAt(to)
      eye.updateMatrixWorld()
      const seen = points.map((point) => point.clone().applyMatrix4(eye.matrixWorldInverse))
      if (seen.some(({ z }) => z >= 0)) return null
      const high = Math.tan((eye.fov * Math.PI) / 360)
      return new Box2().setFromPoints(seen.map(({ x, y, z }) => new Vector2(x / -z / high / eye.aspect, y / -z / high)))
    }
    const fits = (distance: number) => {
      const seen = look(distance)
      return Boolean(seen && Math.max(-seen.min.x, seen.max.x, -seen.min.y, seen.max.y) < FILL)
    }
    for (let turn = 0; turn < 4; turn++) {
      let near = 0
      far = Math.max(1, box.getSize(new Vector3()).length())
      while (!fits(far)) far *= 2
      for (let n = 0; n < 20; n++) {
        const middle = (near + far) / 2
        if (fits(middle)) far = middle
        else near = middle
      }
      const off = look(far)!.getCenter(new Vector2()).multiplyScalar(far * Math.tan((eye.fov * Math.PI) / 360))
      eye.matrixWorld.extractBasis(across, upward, new Vector3())
      to.addScaledVector(across, off.x * eye.aspect).addScaledVector(upward, off.y)
    }
    return { from: to.clone().addScaledVector(way, far), to }
  }

  function insideView(inside: Box3, works: Map<string, Object3D>): View {
    const size = inside.getSize(new Vector3())
    const isLong = size.x >= size.z
    const to = inside.getCenter(new Vector3()).setY(Math.min(inside.min.y + EYE, inside.max.y) - OFF_THE_WALL)
    const eye = new PerspectiveCamera(camera.fov, camera.aspect)
    const middles = [...works.values()].map((work) => new Box3().setFromObject(work).getCenter(new Vector3()))
    const seenFrom = (from: Vector3) => {
      eye.position.copy(from)
      eye.lookAt(to)
      eye.updateMatrixWorld()
      return middles.filter((middle) => {
        const at = middle.clone().project(eye)
        return Math.abs(at.x) < 1 && Math.abs(at.y) < 1 && at.z < 1
      }).length
    }
    const places = ENDS.flatMap((end) => SIDES.map((side) => {
      const [x, z] = isLong ? [end, side] : [side, end]
      return new Vector3(inside.min.x + size.x * x, Math.min(inside.min.y + EYE, inside.max.y), inside.min.z + size.z * z)
    }))
    return { from: places.reduce((most, one) => (seenFrom(one) > seenFrom(most) ? one : most)), to }
  }

  const startOf = (one: Loaded, address: string) => (one.inside && isSplat(address) ? insideView(one.inside, one.works) : wholeView(one))

  function wholeView({ object, works, inside }: Loaded): View {
    const all = new Box3().setFromObject(object)
    if (inside) all.max.y = Math.min(all.max.y, inside.max.y)
    const room = all.getCenter(new Vector3())
    const points: Vector3[] = []
    const sides = new Map<string, { normal: Vector3; area: number }>()
    for (const work of works.values()) {
      const own = new Box3().setFromObject(work)
      const { normal } = facing(work, room)
      points.push(...cornersOf(own))
      if (Math.abs(normal.y) > 0.7) continue
      const key = `${Math.round(normal.x)},${Math.round(normal.z)}`
      const side = sides.get(key) ?? { normal, area: 0 }
      side.area += own.getSize(new Vector3()).length()
      sides.set(key, side)
    }
    const main = [...sides.values()].reduce((most, one) => (one.area > most.area ? one : most), { normal: new Vector3(0, 0, 1), area: 0 }).normal.clone().setY(0).normalize()
    const isAround = [...sides.values()].some(({ normal }) => normal.dot(main) < -0.7)
    if (isAround || !points.length) points.splice(0, points.length, ...cornersOf(all))
    const inward = room.clone().sub(new Box3().setFromPoints(points).getCenter(new Vector3())).setY(0)
    const turn = main.clone().cross(new Vector3(0, 1, 0)).dot(inward) < 0 ? TURN : -TURN
    const way = main.applyAxisAngle(new Vector3(0, 1, 0), turn).setY(isAround ? ABOVE : LEVEL).normalize()
    return fitted(points, way)
  }

  function workView(work: Object3D): View {
    const { centre, normal } = facing(work, start?.to ?? camera.position)
    const size = new Box3().setFromObject(work).getSize(new Vector3())
    if (Math.abs(normal.y) > 0.7) {
      const side = camera.position.clone().sub(centre).setY(0).normalize()
      normal.set(0, 0.9, 0).add(side).normalize()
    }
    const wide = Math.hypot(size.x * (1 - Math.abs(normal.x)), size.z * (1 - Math.abs(normal.z)))
    const far = Math.max(0.35, distanceFor(wide, Math.max(size.y, 0.05)) * 1.35)
    return { from: centre.clone().addScaledVector(normal, far), to: centre }
  }

  function reflecting(glass: MeshPhysicalMaterial) {
    if (!reflections) {
      const maker = new PMREMGenerator(renderer)
      reflections = maker.fromScene(new RoomEnvironment(), 0.04).texture
      maker.dispose()
    }
    glass.envMap = reflections
  }

  function model(address: string, onProgress: (share: number) => void): Promise<Loaded> {
    const known = loaded.get(address)
    if (known) return known
    const coming = (async () => {
      const file = await fetched(address, onProgress)
      if (isSplat(address)) {
        sorting ??= import('./splats').then((parts) => {
          sorter = parts.sorter(renderer, request)
          scene.add(sorter)
          return parts
        })
        return { object: await (await sorting).splats(file), works: new Map<string, Object3D>(), ceiling: [], inside: null }
      }
      const { scene: object } = await new GLTFLoader().parseAsync(file, '')
      object.updateMatrixWorld(true)
      const works = new Map<string, Object3D>()
      const ceiling: Object3D[] = []
      let floor: Object3D | undefined
      object.traverse((one) => {
        const { title, kind } = one.userData as { title?: string; kind?: string }
        if (title && !works.has(title)) works.set(title, one)
        if (isMesh(one)) for (const material of [one.material].flat()) if ((material as MeshPhysicalMaterial).transmission > 0) reflecting(material as MeshPhysicalMaterial)
        if (!kind) return
        if (kind === 'ceiling') ceiling.push(one)
        if (kind === 'floor') floor ??= one
        const { share, isOneSided } = frontOf(one)
        if (isOneSided) fromTheFront(one)
        if (TRUE_COLOURS.has(kind) && share > FLAT) inTrueColours(one)
      })
      return { object, works, ceiling, inside: insideOf(floor, ceiling) }
    })()
    loaded.set(address, coming)
    coming.catch(() => loaded.delete(address))
    return coming
  }

  function sorted() {
    const until = performance.now() + SORT_MS
    return new Promise<void>((done) => {
      const look = () => {
        if (isClosed || !sorter || sorter.activeSplats > 0 || performance.now() > until) return done()
        request()
        setTimeout(look, LOOK_AGAIN_MS)
      }
      look()
    })
  }

  async function show({ address, touch }: Version, onProgress: (share: number) => void) {
    const turn = ++asked
    const [next, other] = await Promise.all([model(address, onProgress), touch ? model(touch, () => {}).catch(() => null) : null])
    if (isClosed || turn !== asked) return
    const held = other ?? (next.works.size ? next : null)
    const before = start
    if (!before || held?.inside) {
      start = startOf(held ?? next, address)
      controls.maxDistance = start.from.distanceTo(start.to) * 2.5
      if (!before || (isWhole && before.from.distanceTo(start.from) > SAME_PLACE)) {
        flight = null
        camera.position.copy(start.from)
        controls.target.copy(start.to)
      }
    }
    scene.add(next.object)
    placed.add(next.object)
    if (isSplat(address)) await sorted()
    if (isClosed || turn !== asked) return
    for (const other of placed) if (other !== next.object) scene.remove(other)
    placed.clear()
    placed.add(next.object)
    shown = { address, object: next.object, touch: held }
    controls.enabled = true
    request()
  }

  function under(event: PointerEvent): string | null {
    if (!shown?.touch) return null
    const place = canvas.getBoundingClientRect()
    ray.setFromCamera(new Vector2(((event.clientX - place.left) / place.width) * 2 - 1, 1 - ((event.clientY - place.top) / place.height) * 2), camera)
    let hit: Object3D | null = ray.intersectObject(shown.touch.object, true).find(({ object }) => isDrawn(object))?.object ?? null
    while (hit && !hit.userData.title) hit = hit.parent
    return hit ? (hit.userData.title as string) : null
  }

  function look(title: string) {
    const work = shown?.touch?.works.get(title)
    if (!work) return
    picked = title
    fly(workView(work))
    moved(false)
    watch.onPick(title)
  }

  function whole() {
    if (!start) return
    picked = null
    fly(start)
    moved(true)
  }

  function step(by: number) {
    const titles = [...(shown?.touch?.works.keys() ?? [])]
    if (!titles.length) return
    const at = picked === null ? (by > 0 ? 0 : titles.length - 1) : (titles.indexOf(picked) + by + titles.length) % titles.length
    look(titles[at]!)
  }

  const size = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = host
    if (!width || !height) return
    renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    renderer.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    if (isWhole && shown?.touch && !flight) {
      start = startOf(shown.touch, shown.address)
      camera.position.copy(start.from)
      controls.target.copy(start.to)
    }
    draw(performance.now())
  })
  size.observe(host)

  host.addEventListener('wheel', (event) => { if (!isEngaged && !isFull && !event.ctrlKey) event.stopPropagation() }, { capture: true, passive: true, signal })
  canvas.addEventListener('pointerdown', (event) => {
    isEngaged = true
    flight = null
    press = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null
  }, { signal })
  canvas.addEventListener('pointerleave', () => { isEngaged = false }, { signal })
  canvas.addEventListener('pointermove', (event) => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > CLICK_PX) press = null
    if (!event.buttons) canvas.style.cursor = under(event) ? 'pointer' : 'grab'
  }, { signal })
  canvas.addEventListener('pointerup', (event) => {
    const title = press && under(event)
    press = null
    if (title) look(title)
  }, { signal })
  controls.addEventListener('start', () => { isByHand = true })
  controls.addEventListener('change', () => {
    if (isByHand && start) moved(camera.position.distanceTo(start.from) < SAME_PLACE && controls.target.distanceTo(start.to) < SAME_PLACE)
    request()
  })

  return {
    show, whole, look, step,
    setFull(next) {
      isFull = next
      canvas.style.touchAction = next ? 'none' : 'pan-y'
    },
    close() {
      isClosed = true
      listening.abort()
      size.disconnect()
      cancelAnimationFrame(frame)
      controls.dispose()
      sorter?.dispose()
      reflections?.dispose()
      for (const coming of loaded.values()) void coming.then(({ object }) => { forget(object); (object as Object3D & { dispose?: () => void }).dispose?.() }, () => {})
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
