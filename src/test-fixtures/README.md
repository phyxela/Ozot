# Test fixtures

Small real images made by independent software, so the parsers are tested against files
Ozot didn't build itself. All carry the same fake data: GPS at the Eiffel Tower, "Apple
iPhone 15 Pro", artist "Jane Doe", taken 12 May 2024 14:30:22, serial "SN-12345678".

| File | Made with |
|---|---|
| `ffmpeg-exif.jpg` | ffmpeg test pattern (64×48), EXIF segment added by `src/test-utils/build.ts` |
| `vips.png` | `vips copy ffmpeg-exif.jpg vips.png` (libvips/libpng re-write the EXIF) |
| `vips.webp` | `vips copy ffmpeg-exif.jpg vips.webp` (libvips/libwebp) |
| `avifenc.avif` | `avifenc --exif exif.tiff ffmpeg-exif.jpg avifenc.avif` (libavif, ISO BMFF container) |

`cropped-preview.jpg` is different: a 160×90 ffmpeg colour-bar photo whose embedded preview is a
square 96×96 ffmpeg test pattern — like a photo that was cropped after the preview was made.
It carries "Canon EOS R6", a date, and GPS in Lyon.

No real person's data is in these files.
