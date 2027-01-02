import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "museum"
NODE = shutil.which("node")
HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
BROWSER = """
import assert from 'node:assert/strict'
const listeners = new Map()
const entries = [{ entry: 5 }]
const marks = new Set()
const pop = () => { entries.pop(); for (const act of [...listeners.get('popstate') ?? []]) act({}) }
globalThis.window = {
  addEventListener: (name, act) => listeners.set(name, [...listeners.get(name) ?? [], act]),
  removeEventListener: (name, act) => listeners.set(name, (listeners.get(name) ?? []).filter((one) => one !== act)),
}
globalThis.history = { get state() { return entries.at(-1) }, pushState: (state) => entries.push(state), back: () => pop() }
globalThis.document = { documentElement: { toggleAttribute: (name, isOn) => { if (isOn) marks.add(name); else marks.delete(name) } } }
"""
TOUCH = """
import assert from 'node:assert/strict'
import { pinch, zoomAround } from './src/ui/pinch.ts'
const acts = {}
const box = { addEventListener: (name, act) => { acts[name] = act } }
const finger = ([clientX, clientY]) => ({ clientX, clientY })
let stopped = 0
const send = (name, touches, changed = touches, timeStamp = 0, cancelable = true) =>
  acts[name]({ touches: touches.map(finger), changedTouches: changed.map(finger), timeStamp, cancelable, preventDefault: () => { stopped++ } })
let zoom = 1
const seen = []
pinch(box, { least: 1, most: 5, close: 2.5, now: () => zoom, set: (next, at) => { zoom = next; seen.push([next, at.x, at.y]) } })
"""


class Phone(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not NODE or subprocess.run([NODE, "--experimental-strip-types", "-e", ""], capture_output=True, creationflags=HIDDEN).returncode:
            raise unittest.SkipTest("Node with TypeScript support is not installed")

    def run_script(self, source, package="frontend"):
        result = subprocess.run(
            [NODE, "--experimental-strip-types", "--input-type=module"], cwd=ROOT / package, input=source,
            capture_output=True, encoding="utf-8", creationflags=HIDDEN, timeout=30,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_back_closes_what_covers_the_page(self):
        self.run_script(BROWSER + """
const { openOver } = await import('./src/app/over.ts')
let ended = 0
openOver(() => { ended++ })
assert.deepEqual([entries.at(-1), marks.has('data-over')], [{ entry: 5, over: true }, true])
pop()
assert.deepEqual([ended, entries.length, marks.size, listeners.get('popstate').length], [1, 1, 0, 0])
""")

    def test_its_button_leaves_no_dead_step_and_then_goes_on(self):
        self.run_script(BROWSER + """
const { openOver } = await import('./src/app/over.ts')
const order = []
const over = openOver(() => order.push('closed'))
over.close(() => order.push(`went on from ${entries.length}`))
over.close(() => order.push('twice'))
assert.deepEqual(order, ['closed', 'went on from 1'])
const other = openOver(() => order.push('wrong'))
other.drop()
pop()
assert.deepEqual([order.length, marks.size], [2, 0])
""")

    def test_two_fingers_zoom_between_the_limits(self):
        self.run_script(TOUCH + """
send('touchstart', [[100, 200], [200, 200]])
send('touchmove', [[50, 200], [250, 200]])
assert.deepEqual(seen.at(-1), [2, 150, 200])
send('touchmove', [[0, 200], [900, 200]])
assert.equal(zoom, 5)
send('touchmove', [[140, 200], [150, 200]])
assert.equal(zoom, 1)
const before = seen.length
send('touchmove', [[0, 200], [300, 200]], undefined, 0, false)
send('touchend', [[0, 200]], [[300, 200]])
send('touchmove', [[0, 200]])
assert.equal(seen.length, before)
""")

    def test_two_quick_taps_zoom_in_and_out_but_a_swipe_does_not(self):
        self.run_script(TOUCH + """
const tap = (x, y, time) => { send('touchstart', [[x, y]], undefined, time); send('touchend', [], [[x, y]], time) }
tap(50, 60, 1000); tap(52, 61, 1200)
assert.deepEqual(seen, [[2.5, 52, 61]])
tap(50, 60, 3000); tap(52, 61, 3200)
assert.equal(zoom, 1)
tap(50, 60, 5000); tap(50, 60, 5900)
tap(50, 60, 8000); tap(200, 60, 8100)
send('touchstart', [[50, 60]], undefined, 9000); send('touchend', [], [[250, 60]], 9000)
send('touchstart', [[250, 60]], undefined, 9100); send('touchend', [], [[50, 60]], 9100)
assert.equal(seen.length, 2)
""")

    def test_the_point_below_the_fingers_stays(self):
        self.run_script(TOUCH + """
let [size, left] = [100, 20]
const moves = []
const item = { getBoundingClientRect: () => ({ left, top: 0, width: size, height: size }) }
zoomAround({ scrollBy: (by) => moves.push(by) }, item, { x: 70, y: 25 }, () => { size = 300; left = 0 })
assert.deepEqual(moves, [{ left: 80, top: 50, behavior: 'instant' }])
""")

    def test_a_phone_gets_smaller_pictures_in_a_room(self):
        if not (ROOT / "viewer" / "node_modules").is_dir():
            self.skipTest("viewer packages are not installed")
        self.run_script("""
import assert from 'node:assert/strict'
import { sizeWithin } from './src/lighter.ts'
assert.deepEqual(sizeWithin(4000, 1000, 1e6), [2000, 500])
assert.deepEqual(sizeWithin(300, 200, 1e6), [300, 200])
assert.deepEqual(sizeWithin(9000, 1, 100), [948, 1])
""", "viewer")


if __name__ == "__main__":
    unittest.main()
