# Rooms

`rooms/` makes 3D rooms of exhibitions from photographs and from records. Four skills in `.claude/skills` use it. [3D_TOOLS.md](3D_TOOLS.md) says why these tools were chosen.

## How the parts work together

```
room.json + photographs
   place      -> work/              position of each photograph (COLMAP)
   grid       -> work/grid/         a photograph with a grid, to read marks
   measure    -> measured.json      where each work hung, and how far that is from the plan
   build      -> planned.glb, installed.glb          clean model (Blender)
   photoreal  -> photoreal.ply      photo-real model (Brush)
   check      -> check/             the clean model beside a real photograph
```

- Everything for one room is in `data/rooms/<room>/`. Git ignores `data/`.
- You can delete `work/`. Only `place` takes long to make it again.
- `python -m rooms <command> -h` shows the options.

## room.json

All sizes are in centimetres.

```json
{
  "id": "example-2026",
  "title": "Example",
  "photos": "C:/folder/with/photographs",
  "mainWall": "A",
  "depthCm": 500,
  "skirtingCm": 8,
  "ceiling": false,
  "walls": [
    {"id": "A", "widthCm": 310, "heightCm": 300},
    {"id": "B", "widthCm": 400, "heightCm": 300, "turnDeg": 90}
  ],
  "works": [
    {"id": "window", "title": "Window", "wall": "A", "image": "C:/folder/window.tif",
     "widthCm": 40, "heightCm": 40, "planned": {"leftCm": 23, "bottomCm": 135}}
  ],
  "fittings": [
    {"id": "film", "title": "Film", "kind": "projection", "wall": "B", "widthCm": 139, "heightCm": 78,
     "image": "C:/folder/still.jpg"}
  ],
  "marks": [
    {"photo": "R0002141", "wall": "A", "kind": "floor", "points": [[397, 1120], [1315, 1011]]}
  ]
}
```

- **Walls** go from left to right as you look at them from inside the room. `turnDeg` is the turn from the wall before it: 90 is a normal inside corner. The default is 90.
- **`mainWall`** is the wall that the room is measured from. It needs works that the photographs show. The default is the first wall.
- **`leftCm`** is the distance from the left end of the wall to the left edge of the work. **`bottomCm`** is the distance from the floor to the lower edge.
- **`widthCm` and `heightCm` of a work** are the size of what `image` shows. If the frame is not in the image, do not include it.
- **`planned`** is the plan. The measured position goes to `measured.json`, never into the plan. A work without `planned` is left out of the planned model and named.
- **`image` and `photos`** can be full paths, or paths from the folder of the room.
- **A projection can have an `image`**, a still of the film. Use a scene that the installation photographs show on the wall. Without it, the projection is a plain area.

### Marks

A mark tells the program what a photograph shows at a point. The program cannot see floors and corners by itself.

| `kind` | Points |
|---|---|
| `floor` | Points on the line where the wall meets the floor |
| `ceiling` | Points on the line where the wall meets the ceiling |
| `left`, `right` | Points on the left or the right end of the wall |
| `door`, `paper`, `projection`, `object`, `socket` | The 4 corners, clockwise from the top left. Also an `id` |

- Read the points from the picture that `grid` makes, not from the photograph.
- A complete room needs the floor, and the left or the right end of the main wall.
- Each wall has its own ceiling mark. A wall without one gets the height from the record.
- If two marks have the same `id`, the program takes the mean.
- A wall without works is placed at the end of the wall beside it. Mark that end first.

## Measuring

- The sizes of the works give the scale. If one size does not agree with the others, the program reports it and does not use it.
- A place that comes from prints is correct to some millimetres. A place that comes from marks is correct to about 1 cm.
- The typical work gives the level, so one crooked work does not turn the room.
- The program recognises flat works by their images. Sculpture, mirrors, screens and works behind strong reflections are not measured.

## Coordinates

The left end of the main wall at the floor is the origin. X goes right along the wall, Y goes up, and Z goes into the room. `measured.json` is in centimetres. GLB and PLY files are in metres with the same axes, so both models fit together without a change.

In the GLB, each work has `catalogueId`, `title`, `widthCm`, `heightCm` and `position` in its `extras`. Walls and floor show only from inside, so a viewer can look into the room from outside.
