---
name: record-to-room
description: Build a clean, exact 3D room (GLB) of an exhibition from its catalogue record or from measurements, with the catalogue number on each work. Use when the user asks for a 3D model of a hang, a room, a wall plan or a virtual exhibition, planned or as installed.
---

# Record to room

Result: `data/rooms/<room>/planned.glb` or `installed.glb`. [docs/ROOMS.md](../../../docs/ROOMS.md) has the record format.

Run all commands from the root of the repository with `.venv\Scripts\python.exe`.

1. **Choose the position.**
   - `planned`: from the plan in `room.json`. Photographs are not necessary.
   - `installed`: from `measured.json`. Do the [photos-to-measurements](../photos-to-measurements/SKILL.md) skill first.
2. **Build:** `python -m rooms build <room> planned` or `python -m rooms build <room> installed`. This takes some seconds and opens no window.
3. **Read the last line.** `Left out` names each work that has no position. Tell the user. Do not guess a position to fill the wall.
4. **For an installed room, do the [check-room](../check-room/SKILL.md) skill.** A planned room has no photograph to compare with.

- The program compares the place of each work in the finished file with the record. A build that ends without an error has all works at the correct place.
- The room is simple on purpose. Light, wear and atmosphere belong to the [photo-real room](../photoreal-room/SKILL.md).
- To change a model, change the record and build again. Do not edit the GLB by hand.
- Sculpture is not possible yet. Say so, and do not put a box in its place without a word.
