import contextlib
import io
import os
import unittest
from unittest import mock

from test_guard import Repository
import owner_only


class Approval(Repository):
    def test_changes_to_the_automation_need_an_approval_and_others_do_not(self):
        self.write("docs/a.md")
        self.write("tools/guard.py")
        base = self.commit()
        self.write("docs/a.md", "new\n")
        self.write("rooms/a.py")
        ordinary = self.commit()
        self.assertEqual(owner_only.sensitive(base, ordinary, self.repo), [])
        (self.repo / "tools/guard.py").unlink()
        self.write(".github/workflows/ci.yml")
        self.write("test_guard.py")
        head = self.commit()
        self.assertEqual(owner_only.sensitive(base, head, self.repo), [".github/workflows/ci.yml", "test_guard.py", "tools/guard.py"])

    def test_the_workflow_gets_its_answer(self):
        self.write("docs/a.md")
        base = self.commit()
        self.write("tools/a`b.py")
        head = self.commit()
        report, output = self.root / "report.md", self.root / "output"
        with mock.patch.dict(os.environ, {"GITHUB_OUTPUT": str(output)}), contextlib.redirect_stdout(io.StringIO()), contextlib.chdir(self.repo):
            owner_only.main([base, head, "--report", str(report)])
        self.assertEqual(output.read_text(encoding="utf-8"), "hold=true\n")
        self.assertEqual(report.read_text(encoding="utf-8"), "- `tools/a?b.py`\n")


if __name__ == "__main__":
    unittest.main()
