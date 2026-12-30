import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "tools"))
import library_design as design


class SameDesign(unittest.TestCase):
    def test_nobody_edits_the_files_of_the_library_here(self):
        self.assertEqual(design.edited(), [], "Change these files in the library, then run: tools/library_design.py --take")

    def test_a_changed_word_is_replaced_and_a_lost_one_is_reported(self):
        name = "src/ui/parts.tsx"
        self.assertEqual(design.with_changes(name, b"const SITE = 'The Library of Babel'\r\n"), b"const SITE = 'Swarmholler Museum'\n")
        with self.assertRaises(design.Moved):
            design.with_changes(name, b"const SITE = 'Another name'\n")


if __name__ == "__main__":
    unittest.main()
