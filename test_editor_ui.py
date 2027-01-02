import json
import shutil
import subprocess
import unittest
from pathlib import Path

from museum.fields import KINDS

ROOT = Path(__file__).resolve().parent / "museum" / "frontend"
NODE = shutil.which("node")
HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
START = """
import assert from 'node:assert/strict'
import * as editor from './src/museum/draft.ts'
import { workGroups } from './src/museum/rooms.ts'
const FIELDS = %s
const entry = (id, kind, more = {}) => ({ id, kind, title: id, details: {}, roomList: [], rooms: [], pictures: [], sound: null, ...more })
const catalogueOf = (records, links = [], cites = []) => {
  const get = (id) => records.find((one) => one.id === id)
  const linked = (id, kind) => links.filter((one) => one.from === id && get(one.to)?.kind === kind).map((one) => ({ entry: get(one.to), number: one.number ?? '' }))
  return { get, linked, cites: () => cites }
}
const open = (record, catalogue) => editor.draftOf(record.kind, record, catalogue, (picture) => '/' + picture.id)
const hang = () => {
  const works = ['dawn', 'noon', 'dusk', 'night'].map((id) => entry(id, 'work'))
  const show = entry('show', 'exhibition', { roomList: [
    { id: 'east', label: 'East', folder: 'east', works: ['dusk', 'dawn'] }, { id: 'west', label: 'West', folder: 'west', works: ['noon'] }] })
  return { works, show, catalogue: catalogueOf([...works, show], works.map(({ id }) => ({ from: 'show', to: id }))) }
}
const seen = (draft) => editor.groupsOf(draft).map(({ room, items }) => [room?.id ?? '', items.map(({ to }) => to)])
"""


class Editor(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not NODE or subprocess.run([NODE, "--experimental-strip-types", "-e", ""], capture_output=True, creationflags=HIDDEN).returncode:
            raise unittest.SkipTest("Node with TypeScript support is not installed")

    def run_script(self, source):
        fields = json.dumps({kind: [field._asdict() for field in known] for kind, known in KINDS.items()})
        done = subprocess.run(
            [NODE, "--experimental-strip-types", "--input-type=module"], cwd=ROOT, input=START % fields + source,
            capture_output=True, encoding="utf-8", creationflags=HIDDEN, timeout=30,
        )
        self.assertEqual(done.returncode, 0, done.stderr)

    def test_each_field_has_one_place_and_a_new_field_comes_last(self):
        self.run_script("""
for (const [kind, fields] of Object.entries(FIELDS)) {
  const placed = editor.rowsOf(kind, fields).flat(2).filter((name) => !name.startsWith('@'))
  const wanted = fields.filter(({ form }) => !['long', 'room', 'rooms'].includes(form)).map(({ name }) => name)
  assert.deepEqual(placed.toSorted(), wanted.toSorted())
  const more = editor.rowsOf(kind, [...fields, { name: 'weight', label: 'Weight', form: 'number', choices: [] }])
  assert.deepEqual(more.at(-1), [['weight']])
}
""")

    def test_a_refused_field_names_the_part_that_shows_it(self):
        self.run_script("""
const at = (field) => editor.partOf(field, FIELDS.exhibition)
assert.deepEqual(['title', 'from', 'text', 'rooms', 'citations'].map(at), ['details', 'details', 'about', 'rooms', 'references'])
for (const [kind, parts] of Object.entries(editor.PARTS)) for (const { name } of FIELDS[kind]) assert.ok(parts.includes(editor.partOf(name, FIELDS[kind])))
""")

    def test_a_record_comes_back_as_it_was(self):
        self.run_script("""
const { show, works, catalogue } = hang()
show.details = { curator: 'A', text: 'Two\\n\\nparts', room: 'east' }
show.pictures = [{ id: 'one', caption: 'First' }, { id: 'two', caption: '' }]
catalogue.cites = () => [{ id: 'c', title: 'Harbour', authors: ['Ines Varga', 'Bo'], year: '1999', code: '', passage: 'p. 3', note: 'Why', hidden: false, item: { id: 'book' } }]
const body = editor.bodyOf('exhibition', open(show, catalogue), 7)
assert.deepEqual(body.details, { ...show.details, rooms: show.roomList })
assert.deepEqual(body.links, works.map(({ id }) => ({ to: id, number: '' })))
assert.deepEqual(body.pictures, show.pictures)
assert.deepEqual(body.citations, [{ id: 'c', itemId: 'book', title: 'Harbour', authors: ['Ines Varga', 'Bo'], year: '1999', code: '', passage: 'p. 3', note: 'Why' }])
assert.equal(body.updatedAt, 7)
""")

    def test_a_file_of_an_archive_is_named_once_and_then_kept(self):
        self.run_script("""
const papers = entry('papers', 'archive', { details: { atlas: 'harbour' } })
const catalogue = catalogueOf([papers], [], [{ id: 'c', title: 'Harbour conference', authors: [], year: '2001', code: '', passage: '', note: '', hidden: false, item: null, file: { archive: 'papers', id: '7-1', atlas: 'harbour', original: '港湾会議' } }])
const draft = open(papers, catalogue)
assert.equal(draft.cites[0].file.original, '港湾会議')
draft.cites.push({ key: 'k', book: null, file: { archive: 'papers', id: '7-2' }, title: 'Lights', authors: '', year: '', code: '', passage: 'p. 4', note: '' })
const [kept, added] = editor.bodyOf('archive', draft, 1).citations
assert.ok(!('archive' in kept) && kept.id === 'c')
assert.deepEqual([added.archive, added.file, added.passage], ['papers', '7-2', 'p. 4'])
""")

    def test_the_editor_shows_the_works_in_the_order_of_the_page(self):
        self.run_script("""
const { show, catalogue } = hang()
const page = workGroups(show.roomList, catalogue.linked('show', 'work'))
assert.deepEqual(seen(open(show, catalogue)), [...page.groups.map(({ room, items }) => [room.id, items.map((one) => one.entry.id)]), ['', page.rest.map((one) => one.entry.id)]])
show.roomList = show.roomList.map(({ works, ...room }) => room)
assert.deepEqual(seen(open(show, catalogue)), [['', ['dawn', 'noon', 'dusk', 'night']]])
""")

    def test_a_removed_work_leaves_its_room_and_undo_brings_it_back(self):
        self.run_script("""
const { show, catalogue } = hang()
const before = open(show, catalogue)
const [after, undo] = editor.withoutWork(before, 'dusk')
const body = editor.bodyOf('exhibition', after)
assert.ok(!JSON.stringify(body).includes('dusk'))
assert.deepEqual(seen(after), [['east', ['dawn']], ['west', ['noon']], ['', ['night']]])
assert.deepEqual(undo(after), before)
assert.equal(undo({ ...after, title: 'Later' }).title, 'Later')
""")

    def test_a_deleted_work_does_not_block_its_exhibition(self):
        self.run_script("""
const { show, works } = hang()
const left = catalogueOf([...works.filter(({ id }) => id !== 'dusk'), show], works.map(({ id }) => ({ from: 'show', to: id })))
assert.deepEqual(editor.bodyOf('exhibition', open(show, left)).details.rooms.map((room) => room.works), [['dawn'], ['noon']])
const hall = entry('hall', 'space', { roomList: [{ id: 'east', label: 'East', folder: 'east', works: ['dusk', 'dawn'] }] })
assert.deepEqual(open(hall, left).rooms[0].works, ['dawn'])
""")

    def test_a_work_moves_in_its_room_and_to_another(self):
        self.run_script("""
const { show, catalogue } = hang()
const draft = open(show, catalogue)
const after = (...move) => seen(editor.placeWork(draft, ...move))
assert.deepEqual(after('dawn', 'east', 'east', 0), [['east', ['dawn', 'dusk']], ['west', ['noon']], ['', ['night']]])
assert.deepEqual(after('dusk', 'east', 'west', 1), [['east', ['dawn']], ['west', ['noon', 'dusk']], ['', ['night']]])
assert.deepEqual(after('night', null, 'west', 0), [['east', ['dusk', 'dawn']], ['west', ['night', 'noon']], ['', []]])
assert.deepEqual(after('dusk', 'east', null, 0), [['east', ['dawn']], ['west', ['noon']], ['', ['dusk', 'night']]])
assert.deepEqual(after('dusk', 'east', null, 1), [['east', ['dawn']], ['west', ['noon']], ['', ['night', 'dusk']]])
const emptied = editor.placeWork(draft, 'noon', 'west', 'east', 0)
assert.equal('works' in editor.bodyOf('exhibition', emptied).details.rooms[1], false)
assert.deepEqual(editor.bodyOf('exhibition', emptied).links, editor.bodyOf('exhibition', draft).links)
""")

    def test_only_a_real_change_counts_as_one(self):
        self.run_script("""
const { show, catalogue } = hang()
show.pictures = [{ id: 'one', caption: '' }, { id: 'two', caption: '' }]
const draft = open(show, catalogue)
const print = editor.printOf(draft)
assert.equal(editor.printOf({ ...draft, details: { ...draft.details, curator: '' } }), print)
for (const change of [{ title: 'New' }, { details: { curator: 'B' } }, { pictures: editor.moved(draft.pictures, 1, 0) }, { sound: { name: 'a.mp3', file: {} } }, { rooms: [] }]) {
  assert.notEqual(editor.printOf({ ...draft, ...change }), print)
}
""")

    def test_lists_keep_their_order(self):
        self.run_script("""
assert.deepEqual(editor.moved(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b'])
assert.deepEqual(editor.moved(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c'])
assert.deepEqual(editor.putBack(['a'], 'b', 9), ['a', 'b'])
const numbers = (...list) => editor.numberAfter(list.map((number) => ({ to: number, number })))
assert.deepEqual([numbers(), numbers('', ''), numbers('1', '2'), numbers('7', '')], ['1', '', '3', '8'])
const draft = { pictures: [{ id: 'new' }, { id: 'old' }] }
assert.equal(editor.isInOrder(draft, [{ id: 'old' }, { id: 'new' }]), false)
assert.equal(editor.isInOrder(draft, [{ id: 'new' }, { id: 'old' }]), true)
""")

    def test_unsaved_changes_hold_the_page_before_the_router_leaves_it(self):
        source = ROOT / "src"
        start = (source / "main.tsx").read_text(encoding="utf-8")
        self.assertLess(start.index("'./app/leave'"), start.index("'./app/Shell'"))
        self.assertNotIn("import ", (source / "app" / "leave.ts").read_text(encoding="utf-8"))
        self.run_script("""
const listeners = []
globalThis.location = { hash: '', pathname: '/edit/a', search: '', origin: '' }
globalThis.history = { state: { entry: 5 }, moves: [], go(by) { this.moves.push(by) } }
globalThis.window = { addEventListener: (name, act) => { if (name === 'popstate') listeners.push(act) }, removeEventListener() {} }
globalThis.document = { addEventListener() {}, removeEventListener() {} }
const { holdPage, mayLeave } = await import('./src/app/leave.ts')
let left = 0
listeners.push(() => { left += 1 })
const pop = (entry) => {
  let isStopped = false
  const event = { state: entry === null ? null : { entry }, stopImmediatePropagation() { isStopped = true } }
  for (const act of listeners) if (!isStopped) act(event)
}
pop(1)
assert.equal(left, 1)
const asked = []
const release = holdPage((go) => asked.push(go), () => {})
pop(null)
pop(5)
assert.deepEqual([left, asked.length, history.moves], [1, 1, [1]])
pop(9)
pop(5)
assert.deepEqual([left, asked.length, history.moves], [1, 2, [1, -1]])
mayLeave(() => {})
assert.equal(asked.length, 3)
release()
asked[0]()
pop(null)
assert.deepEqual([left, history.moves], [2, [1, -1, -1]])
let went = false
mayLeave(() => { went = true })
assert.ok(went)
""")


if __name__ == "__main__":
    unittest.main()
