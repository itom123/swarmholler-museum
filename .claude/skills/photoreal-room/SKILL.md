---
name: photoreal-room
description: Make a photo-real 3D version (Gaussian splat, PLY) of an exhibition room from installation photographs, in the same coordinates as the clean model. Use when the user wants the atmosphere, light or real look of a room, a walk-through, or a splat.
---

# Photo-real room

Result: `data/rooms/<room>/photoreal.ply`. It uses the graphics card.

Run all commands from the root of the repository with `.venv\Scripts\python.exe`.

1. **Measure first.** Do the [photos-to-measurements](../photos-to-measurements/SKILL.md) skill. Its result puts this model in the coordinates of the room.
2. **Make it:** `python -m rooms photoreal <room>`. This takes some minutes, so run it in the background.
   - Other programs use the same graphics card. The command waits up to 30 minutes for free memory (`--wait`). If it gives up, try later. Do not stop another program.
   - `--steps 2500` is a quick test. The default is 7500.
3. **Read the numbers.**
   - *Distance from the clean model:* 1 cm or less is good. More than 3 cm means that the measurement is wrong.
   - *PSNR:* the program keeps each eighth photograph back and compares it. About 25 dB or more is good. A photograph with a visitor or a changing projection is always low.
4. **Look at the pictures** in `data/rooms/<room>/work/photoreal/made/eval_7500/`. Compare them with the photographs, not only the numbers.

- It is soft where few photographs look. More steps do not repair that. Only more photographs do.
- Visitors and other people usually disappear, but a shadow of them can stay. Look for faces before you show the model to somebody.
- The model knows nothing about the works. Use the clean model for sizes, titles and links.
