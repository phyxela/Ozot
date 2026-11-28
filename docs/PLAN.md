# Ozot — Product Plan

> **See what's hidden in your file, and what you'll lose before you convert it.**
> Everything runs on your device. Files are never uploaded.

## The idea

Ozot combines two things no single tool does today:

1. **Privacy inspector** — drop a file and see everything it reveals: GPS location,
   author names, edit history, tracked changes, comments, hidden text, embedded
   thumbnails, previous versions of a PDF. Then clean it.
2. **Honest converter** — before converting, Ozot shows a **loss report**: what will be
   kept, what will be approximated, and what will be lost. After converting, a
   **before/after comparison** proves it.

The two share one core: Ozot has to *understand* what is inside a file. Once it
knows
that, "what does this reveal?" and "what will this conversion lose?" are two
questions about the same inventory.

### Why it's different (research, Nov 2026)

- Metadata removers (metadataviewer.org, Barecopy, MetaStrip, mat2, ExifCleaner) strip
  fields but mostly **flag** tracked changes and comments instead of handling them,
  and none explain conversion loss.
- Converters never say what they drop. The closest thing is `docxaudit`, a developer
  command-line tool for DOCX→PDF only, and commercial comparison SDKs.
- Nothing combines both, and nothing explains findings in plain language.

## Core concept: the file inventory

Every supported format gets a **handler** that turns a file into an inventory:

```
File ──► Handler.inspect() ──► Inventory
                                 ├─ content    (text, images, pages, frames, layers…)
                                 ├─ structure  (styles, tables, formulas, transparency…)
                                 └─ hidden     (metadata, GPS, comments, revisions…)

Inventory + target format ──► Handler.plan()    ──► Loss report (kept / approximated / lost)
Inventory + options       ──► Handler.clean()   ──► Cleaned file
Inventory + target format ──► Handler.convert() ──► New file ──► inspect() again ──► Diff
```

Re-inspecting the output and diffing the two inventories means the "after" report is
**verified**, not just predicted. This is the heart of Ozot's honesty.

Each finding has a severity and a plain-language explanation, e.g.:

> 🔴 **Exact location** — This photo contains GPS coordinates pointing to a house in
> Lyon (45.76, 4.83). Anyone you send it to can see where it was taken.

## Version 1 scope

Pick formats where both features shine, and do them very well rather than doing many
formats badly.

| Format | Inspect (hidden data) | Clean | Convert + loss report |
|---|---|---|---|
| **JPEG / PNG / WebP / HEIC / AVIF** | EXIF, GPS, camera serial, XMP edit history, embedded thumbnail (can show the *uncropped* original), colour profile | ✅ | Between all of them: transparency, animation, bit depth, colour profile, quality |
| **DOCX** | Author, company, last editor, comments, tracked changes, hidden text, revision IDs, template paths, embedded files | ✅ incl. accepting/rejecting tracked changes properly | → PDF, → plain text, → Markdown |
| **PDF** | Metadata, previous versions (incremental saves), annotations, attachments, JavaScript, hidden layers, text under black boxes (failed redactions) | ✅ | → images, → text |

### Not in V1 (later)
- Video and audio, XLSX/PPTX, ODT
- AI-based conversions ("conversion by meaning")
- Batch processing and saved recipes
- Browser extension / "check before you send" integration

## Tech stack

| Part | Choice | Why |
|---|---|---|
| App | **Vite + TypeScript + Svelte** | Fast, small bundles, easy to learn |
| Images | `exifr` (read), `jSquash` / `wasm-vips` (encode), `libheif-js` (HEIC) | Run in the browser via WebAssembly |
| DOCX | `JSZip` + direct XML parsing | DOCX is a zip of XML files; full control over tracked changes |
| PDF | `pdf.js` (render, read), `pdf-lib` (edit) | Mature, maintained |
| Heavy work | Web Workers | UI stays responsive |
| Offline | PWA (service worker) | Works with no connection, which proves nothing is uploaded |
| Tests | Vitest + a folder of real sample files | Each finding is backed by a fixture |
| Hosting | GitHub Pages | Free, static, deploys from the repo |

## Milestones

1. **Skeleton** — project setup, drag-and-drop, handler interface, worker plumbing, deploy to GitHub Pages.
2. **Images: inspect + clean** — first end-to-end feature; good for testing the UX.
3. **Images: convert + loss report + visual diff.**
4. **DOCX: inspect + clean** — the tracked-changes handling that other tools skip.
5. **PDF: inspect + clean** — previous versions and failed redactions.
6. **DOCX/PDF conversions + loss reports.**
7. **Polish** — plain-language copy, accessibility, offline mode, landing page.

## Principles

- **Never upload.** No server code at all. The network tab should stay empty.
- **Never lie.** If Ozot isn't sure something is gone, it says so.
- **Explain, don't dump.** Show "who wrote this" instead of `dc:creator`. Raw fields stay available for experts.
- **Verify.** Re-inspect every output and show the diff.
