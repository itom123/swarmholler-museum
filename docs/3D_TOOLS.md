# 3D tools

Compared on 30 December 2026. Status: chosen. The owner said "Build the skills" on the same day. [ROOMS.md](ROOMS.md) describes the program.

## The set

| Job | Tool | Licence | Tested here |
|---|---|---|---|
| Find the camera positions of installation photos, and measure the hang | COLMAP 4.2.1 | BSD | Yes |
| Build a clean room from the catalogue record or from measurements | The Blender that is installed on the PC (5.1.2), driven by Python scripts | GPL | Yes |
| Make a photo-real version of a room | Brush 0.3.0 | Apache-2.0 | Yes |
| Show both on the website | three.js r188 with Spark 2.5.0 | MIT | Yes |
| Store and deliver a clean model | glTF, as one GLB file | Open standard | Yes |

All of them are free, run on this PC and can run without a window.

**Two models for each room.** They do different jobs:

- **The clean model** has an exact place, size and catalogue number for each work. It is what the catalogue links to.
- **The photo-real version** shows the light, the wear and the feeling of the room. It knows nothing about the works in it.

Both can use the same coordinates, so a page can change from one to the other without a jump.

## The test

One corner of a real group show: 39 photos (one camera, fixed lens, reduced to 2000 pixels wide) that were made as documentation, not for 3D. The conditions were difficult: white walls, a visitor who moves, and a projection that changes.

| Step | Result | Time |
|---|---|---|
| COLMAP, without the graphics card | All 39 photos placed, mean error 0.37 px | 38 s |
| Size of five prints, measured from the photos | Typical error 1.2 mm, largest 3.2 mm | 11 s |
| Blender, without the graphics card | Room as a GLB of 4.4 MB, then a picture from the position of a real photo. The two agree by eye | 18 s |
| Brush | 1.1 MB. Good in views that it did not learn from, soft at the edges of the room. The visitor is gone | 43 s and about 0.9 GB of graphics memory |
| three.js with Spark, in a hidden Chrome | Both versions in the same place, catalogue numbers readable from the GLB, no request to an outside server | Loads in less than 0.2 s from this PC |

The error of the prints is relative: their nominal sizes gave the scale. A second check used one photo and a CD case, whose size did not set the scale. The result was within 1 cm of the standard case.

**What the test taught**

- **The plan is not the hang.** The wall was 298 cm wide, not 310. The row of small prints hung about 40 cm to the right of its planned place, and the large print about 15 cm higher. The catalogue needs separate fields for the planned and the installed position.
- **Each room needs one known size.** Without it, the shape is correct but the scale is not known. The size of one flat work is sufficient.
- **Prints help.** They gave COLMAP most of what it recognised. A room with few flat works can fail.

**Not tested:** sculpture and other objects, a full room, a bare room, large files on a phone, and compression of GLB files.

## The other tools

| Tool | Why it is not the first choice |
|---|---|
| Smithsonian Voyager 0.69.0 (Apache-2.0) | Made for museums, with annotations and tours. It loaded the room, but looks at it from outside, and has no photo-real format. Look at it again for single objects |
| model-viewer 4.4.0 (Apache-2.0) | Simple and small. It also looks at a model from outside. Good for one object on a page |
| RealityScan 2 | Free below 1 million USD of revenue in a year, but closed. As far as we know it needs an Epic account and launcher. Keep it as the fallback if COLMAP fails |
| Meshroom 2026.1 (MPL-2.0), OpenMVS 2.4 (AGPL-3.0) | They make surfaces from photos. Not necessary for flat works. Test them when the first sculpture comes |
| MCP for Blender (GPL-3.0) | Made for work in an open Blender window. Scripts do the same without one, and can be repeated |
| FreeCAD, OpenSCAD | Made for technical parts. Weak at pictures, light and glTF |
| TRELLIS.2, SAM 3D, Hunyuan3D | They invent the sides that no photo shows. An archive must not do that. Hunyuan3D 2.x also excludes the UK |
| The original Gaussian splatting code and its descendants | For research only. Brush does the same with a free licence |

## The skills

Four skills in `.claude/skills` use one program, `rooms/`:

1. `photos-to-measurements`: the place and size of each work, compared with the plan.
2. `record-to-room`: a record in, a clean GLB out, with the catalogue number on each work.
3. `photoreal-room`: Brush, in the same coordinates as the clean model.
4. `check-room`: a picture of the model from the position of a real photograph, compared with it.

Results with the photographs of the test: all five works within 2 px of the photograph in two pictures of 2000 px, and the photo-real model within 0.4 cm of the clean one. A wall socket and a CD case, whose sizes were not used, came out within 1 cm.

## Rules for running them

- Use 12 threads or fewer, at low priority. `rooms/quiet.py` does this for each command.
- COLMAP and Blender do not need the graphics card. Only Brush does: check the free memory first.
- To keep COLMAP off the graphics card, set `use_gpu` to 0 for the features and for the matching.
- **One copy of each program** (owner, 30 December 2026). The program finds the installed Blender in the Windows list of programs and never downloads one. 5.1 is the oldest version that it accepts. The build was also tested on 5.2.6 LTS and 5.3.1, so an upgrade of the installed copy is possible.
- COLMAP and Brush were not on the PC. `python -m rooms install` puts one checked copy of each in `data/tools`. Brush writes its settings for the graphics card into the folder where it starts, so the program starts it there.
- The newest release of Brush is from September 2025, but the work on it continues. Pin 0.3.0.
- Voyager's own sample page loads files from outside servers and has a Google Analytics tag. Write an own page if you use it.

## Sources

- [COLMAP](https://github.com/colmap/colmap), [Blender releases](https://download.blender.org/release/), [Brush](https://github.com/ArthurBrussee/brush), [three.js](https://github.com/mrdoob/three.js), [Spark](https://github.com/sparkjsdev/spark)
- [Voyager](https://github.com/Smithsonian/dpo-voyager), [model-viewer](https://github.com/google/model-viewer), [RealityScan licence](https://www.realityscan.com/en-US/license), [Meshroom](https://github.com/alicevision/Meshroom), [OpenMVS](https://github.com/cdcseacave/openMVS)
- [glTF extension for photo-real scenes](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_gaussian_splatting): ratified by Khronos. Not used in the test, which loaded a PLY file.
- The licences of Hunyuan3D and of the original Gaussian splatting code come from the research of 12 December 2026 and were not read again.
