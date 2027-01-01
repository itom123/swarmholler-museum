import shutil
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parent / "museum"
NODE = shutil.which("node")
HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0)


class RoomUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not NODE or subprocess.run([NODE, "--experimental-strip-types", "-e", ""], capture_output=True, creationflags=HIDDEN).returncode:
            raise unittest.SkipTest("Node with TypeScript support is not installed")

    def run_script(self, package, source):
        folder = ROOT / package
        if not (folder / "node_modules").is_dir():
            self.skipTest(f"{package} packages are not installed")
        result = subprocess.run(
            [NODE, "--experimental-strip-types", "--input-type=module"], cwd=folder, input="import assert from 'node:assert/strict'\n" + source,
            capture_output=True, encoding="utf-8", creationflags=HIDDEN, timeout=30,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_room_navigation_preserves_the_hang_and_catalogue_numbers(self):
        self.run_script("frontend", """
import { pickedWork, roomOf, roomOptions, visitOf, versions, workGroups } from './src/museum/rooms.ts'
const rooms = ['East', 'Annex Gallery 1 · estimated', 'Annex Gallery 2 · estimated'].map((label, n) => ({id: 'hall-' + n, label}))
const works = ['one', 'two', 'three', 'four'].map((id, n) => ({entry: { id }, number: String(n + 1)}))
assert.deepEqual(workGroups(rooms, works), {groups: [], rest: works})
rooms[0].works = ['three', 'missing', 'one']
rooms[2].works = ['two']
const { groups, rest } = workGroups(rooms, works)
assert.deepEqual(groups.map(({room}) => room.id), ['hall-0', 'hall-1', 'hall-2'])
assert.deepEqual(groups.map(({items}) => items.map(({number}) => number)), [['3', '1'], [], ['2']])
assert.deepEqual(rest, [works[3]])
const link = roomOf('two', [{entry: { rooms }}])
assert.equal(link.query.toString(), 'room=hall-2&work=two')
assert.deepEqual(visitOf(rooms, link.query), {room: 'hall-2', work: 'two', scroll: true})
assert.equal(visitOf(rooms, new URLSearchParams('room=hall-0&work=two')).work, undefined)
assert.equal(visitOf(rooms, new URLSearchParams('room=missing')), undefined)
assert.equal(roomOf('four', [{entry: { rooms }}]), undefined)
const copies = works.map(({entry}) => ({entry: {...entry, title: 'Blue', details: {other: 'Sea; Sky'}}}))
assert.equal(pickedWork(copies, rooms[2], 'Blue').entry.id, 'two')
assert.equal(pickedWork(copies, rooms[0], 'Sky', 'three').entry.id, 'three')
assert.deepEqual(roomOptions(rooms).map((one) => one.compact), ['East', 'Gallery 1', 'Gallery 2'])
const planned = {name: 'planned.glb'}, installed = {name: 'installed.glb'}, photo = {name: 'photoreal.ply'}
assert.deepEqual(versions([planned, installed, photo]), [installed, photo])
assert.deepEqual(versions([planned, installed]), [installed])
assert.deepEqual(versions([planned]), [planned])
""")

    def test_room_data_does_not_enter_the_page_facts(self):
        self.run_script("frontend", """
import { entryNow, load } from './src/museum/catalogue.ts'
const rooms = [{ id: 'attic', label: 'Attic', folder: 'loft', works: ['print'] }]
const details = { curator: 'A', rooms }
const records = [{ id: 'show', kind: 'exhibition', details, rooms }, { id: 'print', kind: 'work', details: {}, rooms: [] }]
globalThis.fetch = async () => ({ ok: true, json: async () => ({ records, links: [], citations: [] }) })
await load()
assert.deepEqual(entryNow('show').details, { curator: 'A' })
assert.deepEqual(entryNow('show').roomList, rooms)
""")

    def camera(self, checks):
        self.run_script("viewer", """
import { BoxGeometry, Group, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, Vector2, Vector3 } from 'three'
import { cameraRange, firstView, shapeOf, upOf } from './src/firstView.ts'
function box(root, name, size, position) {
  const part = new Mesh(new BoxGeometry(...size))
  part.name = name
  part.position.set(...position)
  root.add(part)
  return part
}
function room(w, h, d) {
  const root = new Group()
  const t = Math.min(w, h, d) * 0.02
  box(root, 'floor', [w, t, d], [0, -t/2, 0])
  box(root, 'ceiling', [w, t, d], [0, h+t/2, 0])
  for (const end of [-1, 1]) {
    box(root, 'wall_x' + end, [t, h, d], [end*(w+t)/2, h/2, 0])
    box(root, 'wall-z' + end, [w, h, t], [0, h/2, end*(d+t)/2])
  }
  return root
}
function work(root, x, y, z, turn = 0) {
  const print = new Mesh(new PlaneGeometry(0.6, 0.7))
  print.userData.kind = 'work'
  print.position.set(x, y, z)
  print.rotation.y = turn
  root.add(print)
  return print
}
function open(root, aspect) {
  root.updateMatrixWorld(true)
  root.applyQuaternion(new Quaternion().setFromUnitVectors(upOf(root), new Vector3(0, 1, 0)))
  root.updateMatrixWorld(true)
  const shape = shapeOf(root)
  const { from, to } = firstView(shape, aspect)
  assert.ok(shape.bounds.containsPoint(from), 'The eye must be inside')
  const { fov, near, far } = cameraRange(shape.bounds, aspect)
  const eye = new PerspectiveCamera(fov, aspect, near, far)
  eye.position.copy(from)
  eye.lookAt(to)
  eye.updateMatrixWorld()
  const cast = (x, y) => {
    const ray = new Raycaster()
    ray.setFromCamera(new Vector2(x, y), eye)
    return ray.intersectObject(root)[0]?.object
  }
  const visible = shape.works.filter(({ centre, object }) => {
    const { x, y, z } = centre.clone().project(eye)
    return Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1 && cast(x,y) === object
  })
  const surfaces = new Set()
  for (let x = -9; x < 10; x++) for (let y = -9; y < 10; y++) surfaces.add(cast(x/10, y/10)?.name)
  assert.ok(!['ceiling', 'floor', undefined].includes(cast(0,0)?.name), 'The centre must face into the room')
  return { visible, surfaces, from }
}
""" + checks)

    def test_long_room_with_a_row_of_works(self):
        self.camera("""
const root = room(4, 3, 32)
for (const x of [-1.3, -0.45, 0.45, 1.3]) work(root, x, 1.5, -15.95)
work(root, 0, 1.5, 15.95, Math.PI)
for (const aspect of [0.58, 1.9]) assert.equal(open(root, aspect).visible.length, 4)
const corridor = room(2, 3, 300)
work(corridor, 0, 1.5, -149.9)
const { from, visible } = open(corridor, 1.6)
assert.ok(Math.abs(from.x) < 1)
assert.equal(visible.length, 1)
""")

    def test_small_closed_room_with_a_different_up_axis(self):
        self.camera("""
const root = room(0.42, 0.28, 0.36)
root.rotation.x = Math.PI / 2
root.position.set(50, -20, 13)
root.updateMatrixWorld(true)
assert.equal(upOf(root).z, 1)
const { surfaces } = open(root, 1.8)
assert.ok(surfaces.has('floor'))
assert.ok([...surfaces].filter((name) => name?.startsWith('wall')).length >= 2)
""")

    def test_one_wall_work_is_seen_from_the_front_past_a_partition(self):
        self.camera("""
const root = room(6, 3, 6)
const print = work(root, 0, 1.3, 0)
box(root, 'wall-divider', [2.2, 3, 0.12], [0, 1.5, 1.5])
for (const aspect of [0.6, 2]) {
  const { visible, from } = open(root, aspect)
  assert.equal(visible[0]?.object, print)
  assert.ok(from.z > 0)
}
""")

    def test_room_without_work_metadata_shows_the_floor_and_two_walls(self):
        self.camera("""
for (const aspect of [0.6, 1.2, 2.2]) {
  const { surfaces } = open(room(8, 3, 7), aspect)
  assert.ok(surfaces.has('floor'))
  assert.ok([...surfaces].filter((name) => name?.startsWith('wall')).length >= 2)
}
""")


if __name__ == "__main__":
    unittest.main()
