import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parent


class RoomPanelLayout(unittest.TestCase):
    def setUp(self):
        self.component = (ROOT / "museum" / "frontend" / "src" / "ui" / "Room.tsx").read_text(encoding="utf-8")
        self.styles = (ROOT / "museum" / "frontend" / "src" / "museum.css").read_text(encoding="utf-8")

    def test_room_and_version_options_share_an_edge_safe_tray(self):
        self.assertIn('className="room__controls"', self.component)
        self.assertIn('aria-label="Room controls"', self.component)
        self.assertIn('className="room__control-label">Room</span>', self.component)
        self.assertIn('className="room__control-label">Version</span>', self.component)
        self.assertIn(".room__controls", self.styles)
        self.assertNotIn(".room__rooms {", self.styles)
        self.assertNotIn(".room__versions {", self.styles)

    def test_long_made_up_room_names_can_scroll_without_shifting_the_panel(self):
        room_names = ("North gallery with a long made-up title", "South gallery")
        self.assertGreater(max(map(len, room_names)), 20)
        self.assertIn(".room__strip", self.styles)
        self.assertIn("overflow-x: auto", self.styles)
        self.assertIn("min-width: max-content", self.styles)
        self.assertIn("@media (max-width: 520px)", self.styles)

    def test_room_labels_and_focusable_controls_keep_visible_bounds(self):
        self.assertIn(".room__label > *", self.styles)
        self.assertIn("text-overflow: ellipsis", self.styles)
        self.assertIn(".room:focus-visible", self.styles)


if __name__ == "__main__":
    unittest.main()
