import {
  Box3, DirectionalLight, FrontSide, HemisphereLight, MeshBasicMaterial, PerspectiveCamera, PMREMGenerator, Quaternion, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
  type Material, type Mesh, type MeshPhysicalMaterial, type MeshStandardMaterial, type Object3D, type Texture,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cameraRange, firstView, kindOf, shapeOf, upOf, type Shape, type View } from './firstView'
import { makeLighter } from './lighter'
import { frontOf } from './shape'
import type { Sorter } from './splats'

export type Watch = { onPick: (title: string | null) => void; onMove: (isWhole: boolean) => void }
export type Version = { place: string; address: string; touch?: string }
export type Room = {
  show: (version: Version, onProgress: (share: number) => void) => Promise<number>
  whole: () => void
  look: (title: string) => boolean
  step: (by: number) => void
  setFull: (isFull: boolean) => void
  close: () => void
}

type Aim = View & { front?: Vector3 }
type Loaded = { object: Object3D; works: Map<string, Object3D>; ceiling: Object3D[]; shape: Shape }

const FLIGHT_MS = 700
const CLICK_PX = 6
const TAP_PX = 12
const FINGER_PX = 16
const AROUND = Array.from({ length: 8 }, (_, at) => [Math.cos(at * Math.PI / 4) * FINGER_PX, Math.sin(at * Math.PI / 4) * FINGER_PX])
const FLAT = 0.75
const TRUE_COLOURS = new Set(['work', 'projection'])
const SAME_PLACE = 0.01
const SORT_MS = 5000
const LOOK_AGAIN_MS = 30
const ASIDE = (Math.PI * 75) / 180
const ABOVE_FLOOR = 0.1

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
  const camera = new PerspectiveCamera(50, host.clientHeight ? host.clientWidth / host.clientHeight : 1)
  const controls = new OrbitControls(camera, canvas)
  const light = new DirectionalLight(0xffffff, 0.9)
  const ray = new Raycaster()
  const isStill = matchMedia('(prefers-reduced-motion: reduce)')
  const isTouch = matchMedia('(pointer: coarse)').matches
  const loaded = new Map<string, Promise<Loaded>>()
  const listening = new AbortController()
  const { signal } = listening
  let reflections: Texture | null = null
  let shown: { place: string; address: string; touch: Loaded } | null = null
  let start: View | null = null
  let flight: { began: number; a: View; b: View } | null = null
  let front: Vector3 | undefined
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
  Object.assign(controls, { enabled: false, enableDamping: true, dampingFactor: 0.12, zoomToCursor: true, maxPolarAngle: Math.PI * 0.92, rotateSpeed: 0.7 })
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
    return Math.abs(at.x) < 1 && Math.abs(at.y) < 1 && Math.abs(at.z) < 1
  }

  function interior(room: Loaded) {
    const { bounds } = room.shape
    const margin = bounds.getSize(new Vector3()).multiplyScalar(0.06).min(new Vector3(0.3, 0.3, 0.3))
    return bounds.clone().expandByVector(margin.negate())
  }

  function stayInside() {
    if (!shown) return
    const { address, touch } = shown
    if (isSplat(address) && touch.ceiling.length) {
      const inside = interior(touch)
      camera.position.clamp(inside.min, inside.max)
      camera.lookAt(controls.target)
    }
    const floor = touch.shape.bounds.min.y + ABOVE_FLOOR
    if (camera.position.y < floor) {
      camera.position.y = floor
      camera.lookAt(controls.target)
    }
    const below = camera.position.y <= touch.shape.bounds.max.y
    for (const one of touch.ceiling) one.visible = below
  }

  function stayInFront() {
    const middle = front ? Math.atan2(front.x, front.z) : 0
    const { x, z } = camera.position.clone().sub(controls.target)
    const aside = Math.abs(((Math.atan2(x, z) - middle + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)
    const isHeld = !!front && aside <= ASIDE
    controls.minAzimuthAngle = isHeld ? middle - ASIDE : -Infinity
    controls.maxAzimuthAngle = isHeld ? middle + ASIDE : Infinity
  }

  function draw(now: number) {
    frame = 0
    const seconds = Math.min(0.1, (now - last) / 1000)
    last = now
    if (flight) {
      const part = Math.min(1, (now - flight.began) / FLIGHT_MS)
      camera.position.lerpVectors(flight.a.from, flight.b.from, eased(part))
      controls.target.lerpVectors(flight.a.to, flight.b.to, eased(part))
      if (part === 1) {
        flight = null
        stayInFront()
      }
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

  function fly(view: Aim) {
    isByHand = false
    front = undefined
    stayInFront()
    front = view.front
    const b = { from: view.from.clone(), to: view.to.clone() }
    if (isStill.matches || !shown) {
      camera.position.copy(b.from)
      controls.target.copy(b.to)
      flight = null
      stayInFront()
    } else flight = { began: performance.now(), a: { from: camera.position.clone(), to: controls.target.clone() }, b }
    request()
  }

  const distanceFor = (width: number, height: number) => Math.max(height, width / camera.aspect) / 2 / Math.tan((camera.fov * Math.PI) / 360)

  function facing(work: Object3D, room: Vector3) {
    const front = frontOf(work)
    if (!front.isOneSided && front.normal.dot(room.clone().sub(front.centre)) < 0) front.normal.negate()
    return front
  }

  function frameRoom(room: Loaded, reset: boolean) {
    const { bounds } = room.shape
    Object.assign(camera, cameraRange(bounds, camera.aspect))
    camera.updateProjectionMatrix()
    controls.minDistance = camera.near * 5
    controls.maxDistance = camera.far / 4
    start = firstView(room.shape, camera.aspect)
    if (!reset) return
    isByHand = false
    flight = null
    front = undefined
    stayInFront()
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true
    camera.position.copy(start.from)
    controls.target.copy(start.to)
    controls.update()
  }

  function workView(work: Object3D): Aim {
    const room = shown!.touch
    const { centre, normal, share } = facing(work, room.shape.bounds.getCenter(new Vector3()))
    const front = share > FLAT && Math.abs(normal.y) <= 0.7 ? normal.clone() : undefined
    const size = new Box3().setFromObject(work).getSize(new Vector3())
    if (Math.abs(normal.y) > 0.7) {
      const side = camera.position.clone().sub(centre).setY(0).normalize()
      normal.set(0, 0.9, 0).add(side).normalize()
    }
    const wide = Math.hypot(size.x * (1 - Math.abs(normal.x)), size.z * (1 - Math.abs(normal.z)))
    const far = Math.max(0.35, distanceFor(wide, Math.max(size.y, 0.05)) * 1.35)
    const from = centre.clone().addScaledVector(normal, far)
    if (room.ceiling.length) interior(room).clampPoint(from, from)
    return { from, to: centre, front }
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
        const object = await (await sorting).splats(file)
        const shape = { bounds: object.getBoundingBox(true), works: [], surfaces: [], walls: [] }
        if (shape.bounds.isEmpty()) throw new Error('Empty room')
        return { object, works: new Map<string, Object3D>(), ceiling: [], shape }
      }
      const loader = new GLTFLoader()
      if (isTouch) makeLighter(loader)
      const { scene: object } = await loader.parseAsync(file, '')
      object.updateMatrixWorld(true)
      const up = upOf(object)
      if (up.y !== 1) {
        object.applyQuaternion(new Quaternion().setFromUnitVectors(up, new Vector3(0, 1, 0)))
        object.updateMatrixWorld(true)
      }
      const works = new Map<string, Object3D>()
      const ceiling: Object3D[] = []
      object.traverse((one) => {
        const { title } = one.userData as { title?: string }
        const kind = kindOf(one)
        if (title && !works.has(title)) works.set(title, one)
        if (isMesh(one)) for (const material of [one.material].flat()) if ((material as MeshPhysicalMaterial).transmission > 0) reflecting(material as MeshPhysicalMaterial)
        if (!kind) return
        if (kind === 'ceiling') ceiling.push(one)
        const { share, isOneSided } = frontOf(one)
        if (isOneSided) fromTheFront(one)
        if (TRUE_COLOURS.has(kind) && share > FLAT) inTrueColours(one)
      })
      const shape = shapeOf(object)
      if (shape.bounds.isEmpty() || !shape.surfaces.length) throw new Error('Empty room')
      return { object, works, ceiling, shape }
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

  async function show({ place, address, touch }: Version, onProgress: (share: number) => void): Promise<number> {
    const turn = ++asked
    const [next, other] = await Promise.all([model(address, onProgress), touch ? model(touch, () => {}).catch(() => null) : null])
    if (isClosed || turn !== asked) return 0
    const held = other ?? next
    if (other) {
      next.object.quaternion.copy(other.object.quaternion)
      next.object.updateMatrixWorld(true)
    }
    if (shown?.place !== place) {
      picked = null
      watch.onPick(null)
      moved(true)
    }
    frameRoom(held, isWhole)
    scene.add(next.object)
    placed.add(next.object)
    if (isSplat(address)) await sorted()
    if (isClosed || turn !== asked) return 0
    for (const other of placed) if (other !== next.object) scene.remove(other)
    placed.clear()
    placed.add(next.object)
    shown = { place, address, touch: held }
    controls.enabled = true
    draw(performance.now())
    return held.works.size
  }

  function under({ clientX, clientY }: { clientX: number; clientY: number }): string | null {
    if (!shown?.touch) return null
    const place = canvas.getBoundingClientRect()
    ray.setFromCamera(new Vector2(((clientX - place.left) / place.width) * 2 - 1, 1 - ((clientY - place.top) / place.height) * 2), camera)
    let hit: Object3D | null = ray.intersectObject(shown.touch.object, true).find(({ object }) => isDrawn(object))?.object ?? null
    while (hit && !hit.userData.title) hit = hit.parent
    return hit ? (hit.userData.title as string) : null
  }

  function pressed(event: PointerEvent): string | null {
    const title = under(event)
    if (title || event.pointerType !== 'touch') return title
    for (const [x, y] of AROUND) {
      const near = under({ clientX: event.clientX + x, clientY: event.clientY + y })
      if (near) return near
    }
    return null
  }

  function look(title: string) {
    const work = shown?.touch?.works.get(title)
    if (!work) return false
    picked = title
    fly(workView(work))
    moved(false)
    watch.onPick(title)
    return true
  }

  function whole() {
    if (!start) return
    picked = null
    watch.onPick(null)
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
    if (shown) frameRoom(shown.touch, isWhole)
    draw(performance.now())
  })
  size.observe(host)

  host.addEventListener('wheel', (event) => { if (!isEngaged && !isFull && !event.ctrlKey) event.stopPropagation() }, { capture: true, passive: true, signal })
  canvas.addEventListener('pointerdown', (event) => {
    isEngaged = true
    controls.zoomToCursor = event.pointerType !== 'touch'
    if (flight) stayInFront()
    flight = null
    press = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null
  }, { signal })
  canvas.addEventListener('pointerleave', () => { isEngaged = false }, { signal })
  canvas.addEventListener('pointercancel', () => { press = null }, { signal })
  canvas.addEventListener('webglcontextrestored', request, { signal })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) request() }, { signal })
  canvas.addEventListener('pointermove', (event) => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > (event.pointerType === 'touch' ? TAP_PX : CLICK_PX)) press = null
    if (!event.buttons) canvas.style.cursor = under(event) ? 'pointer' : 'grab'
  }, { signal })
  canvas.addEventListener('pointerup', (event) => {
    const title = press && pressed(event)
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
