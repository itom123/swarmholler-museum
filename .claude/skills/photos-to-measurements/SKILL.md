---
name: photos-to-measurements
description: Measure where each work hung in an exhibition from ordinary installation photographs, and compare it with the hanging plan. Use when the user has installation photos and asks for positions, heights, gaps, wall sizes, "how was it really hung", or before building an installed 3D room.
---

# Photos to measurements

Result: `data/rooms/<room>/measured.json`. [docs/ROOMS.md](../../../docs/ROOMS.md) has the record format and the rules for marks.

Run all commands from the root of the repository with `.venv\Scripts\python.exe`.

1. **Get the tools.** `python -m rooms install` is quick if they are there. It uses the Blender that is on the PC. If Blender is missing, ask the owner. Do not install a second copy.
2. **Write the record** `data/rooms/<room>/room.json`. Take titles, sizes and the plan from the work list or the hanging plan. Do not invent a size or a plan: leave `planned` out if there is none. Each work needs its image file and its true size.
3. **Place the photographs:** `python -m rooms place <room>`. This takes about 1 second for each photograph. Tell the user which photographs have no position.
4. **Measure once:** `python -m rooms measure <room>`. It tells you which marks are missing.
5. **Add marks.**
   - Make the picture: `python -m rooms grid <room> <photo>`, and look at it.
   - Enlarge each point before you read it: `python -m rooms grid <room> <photo> --area 340 1060 480 1150`. In the full picture you can be wrong by 10 pixels, which is some centimetres.
   - Read the lower edge of the skirting for `floor`, not its upper edge.
   - Use two photographs for the floor and for the ends of the main wall. Then the program can show how much they differ.
6. **Measure again** and read the result:
   - `CHECK <work>` means that the size in the record is probably wrong, or that the image is cropped. Find the cause. Do not change the size to make the message go away.
   - Floor marks that differ by more than 2 cm: read them again.
   - `Not recognised`: look at the photographs. The work can be too small, too dark, or behind a reflection.
7. **Do the [check-room](../check-room/SKILL.md) skill** before you report numbers.

In the report, say which numbers come from works (some millimetres) and which come from marks (about 1 cm). A work that moved is a fact about the hang, not an error in the plan.
