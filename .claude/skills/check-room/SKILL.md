---
name: check-room
description: Prove that an installed 3D room is correct by drawing it from the position of a real photograph and comparing the two. Use after measuring or building an installed room, before reporting its numbers, or when the user asks if a 3D room is accurate.
---

# Check a room

Result: `data/rooms/<room>/check/<photo>.jpg`, the photograph beside the model, and the distances in a JSON file with the same name.

Run all commands from the root of the repository with `.venv\Scripts\python.exe`.

1. **Choose two photographs** that show many works from different places. Without a name, the program takes the one with the most works.
2. **Compare:** `python -m rooms check <room> <photo>`. This takes about 20 seconds. You can run it for two photographs at the same time.
3. **Read the result.** The command finds each work again in the photograph and in the drawing of the model, and measures how far apart they are.
   - `AGREES`: each work is within the limit (0.5% of the width of the picture).
   - `DOES NOT AGREE`: the model is wrong at the works with a large number. Look at the record and measure again. Do not raise the limit.
   - `No work was recognised in both`: the photograph is dark, blurred or too far to the side. Choose another one.
4. **Look at the picture.** The command compares only works. Compare the floor line, the corners and the fittings with your own eyes: a wrong mark shows there.

The red frames show the place of each work in the photograph. In the drawing they must lie on the edges of the works.
