# Archives

An archive is a large body of documents that somebody else keeps: public records, papers, photographs, or sound and film. The museum has a record for it, and the archive can have an **atlas**: a page of its own that shows all its files, with a search, charts and the scans.

The program of the atlas is public. The data of an atlas, its texts, its fonts and its scans stay in `data/archives` on this PC.

## The record

**Archive** is the fifth kind of record. It has the tab **Archives** and its own section in the search. Two of its fields are special:

| Field | What it does |
| --- | --- |
| Atlas | The name of a folder in `data/archives`. The page of the record then shows the numbers of the atlas, a search of its files, and its findings. **Open the atlas** opens it |
| Scans open to | **Members** opens the scans to the members of the library. With **Owner only** or **None**, only the owner opens them |

An atlas is served only while a record names its folder. Delete the record, and the atlas and its scans are closed.

**Before you open the scans**, read the terms of the keeper for the pages themselves. The terms of a website often apply only to its texts. Write the terms in the field Terms of use.

## Files in the search and in references

- After **Search**, the search page shows the first five files of each atlas and the number of all. The atlas opens with the same words.
- The search of the service and the search in the atlas follow the same rules, and must give the same numbers. `Words` in `museum/archives.py` and `museum/atlas/src/search.ts` are the two copies. Change both.
- A work, an exhibition or each other record can refer to one file, as it can to a book: search for it in the part **References**. The reference keeps the title. If the archive goes away, the title stays here without a link.

## The folder of an atlas

```
data/archives/<name>/
   atlas.json       the files, the countries and themes, the findings, packed for the page
   text.json        the words of the page in each language
   notes.json       the summaries, which the page loads after it is open
   contents.json    the tables of contents, which the page loads after it is open
   about.json       what the page of the record shows
   index.sqlite3    the files for the search of the service, and the list of the scans
   fonts/           the fonts that atlas.css names, with their licence
   scans/           the PDF files. A path in the index is below this folder, with "/"
```

The name has 1 to 81 lower-case letters, digits or hyphens. Do not change it later: it is in the address of the atlas.

The project that made the collection makes this folder. Its program checks that each scan has the number of pages that the catalogue says. The museum only reads the folder. If you replace a file, the page takes the new one at the next visit.

If a scan is already on the same disk, use a hard link and not a copy. The file is then on the disk one time, and it stays if one of the two names goes away.

## The atlas page

`museum/atlas` is a separate package without a framework. It builds to one HTML file with no data in it. The service gives this file at `/atlas/<name>`. The page then asks for the data below `/api/v1/archives/<name>`.

- **A stranger** gets the empty page, and each request for data gives `401`. The page goes to the sign-in, which returns to the same view.
- **The address has the full view** after the `#`: the language, the search, each filter, the open file, the page of the scan and the step of the walk. Thus a copied link shows the same view. Do not change the meaning of a key, because people keep links.

| Key | Meaning | Key | Meaning |
| --- | --- | --- | --- |
| `l` | Language | `f`, `w` | Kind of file, years of waiting |
| `n` | Night, only if a person chose it | `i` | Open file |
| `q` | Search | `v`, `p` | Part and page of its scan |
| `st` | Access | `g` | Step of the walk |
| `c`, `t`, `h` | Country, theme, hidden subject | `e`, `r`, `d`, `k` | Closing years, release years, release date, class |

- **The walk** goes through the findings one by one. **Play** shows the releases year by year.
- **The reader** shows a scan page by page with small pictures of all pages. The arrow keys turn the page, and `+`, `-` and `0` change the size.
- **The history:** an open file and an open scan are one step each. Thus Back closes the scan, then the file. Close does the same and leaves no dead step (`back` in `state.ts`).
- **On a phone** (`isPhone` in `dom.ts`, 860 pixels or less, or a phone on its side):
  - The search and the number of files stay at the top. The number goes to the list.
  - A file covers the page. A tag in it closes it first, because the result is on the page below.
  - The list shows 20 files at a time with two arrows. A long list that moves inside the page holds the finger.
  - The reader has its controls at the bottom. Two fingers or two taps change the size, and the small pictures cover the scan until you select one.
- **The figures have a second form for 620 pixels or less.** One unit is then one pixel, so the letters keep their size. `figures-narrow.ts` has the four figures with a different order, and the others take the width. A text with `data-room` becomes smaller if it does not fit. Look at all four languages.
- **A finger on a figure shows the numbers** above the finger, also when it moves to the next bar.
- The reader writes the address 200 ms after the last page, because Safari stops a page that changes its address more than 100 times in 30 seconds.
- The page has its own design, which belongs to the atlas and not to the library. It follows the light or dark setting of the PC.

## How a page of a scan is drawn

The full PDF files are large, some more than 100 MB. Thus the reader asks for one page at a time as a picture, in one of four widths.

`museum/drawing.py` draws the page with pypdfium2. It runs in two processes of its own, so a broken PDF cannot stop the site. If a process dies or needs more than 30 seconds, the next request starts a new one. A page takes about a third of a second. The last 96 pictures stay in memory, and the browser keeps what it got. Nothing is written to the disk.

## Check an atlas

`test_archives.py` tests the service with a small made-up atlas. For a real atlas, start the service on a copy of the catalogue, and compare the numbers on the page with the source of the collection, in each language and at 1440, 820 and 390 pixels. The project of the collection has the program for this check.
