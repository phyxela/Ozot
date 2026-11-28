import { describe, expect, it } from 'vitest'
import { inspect } from '../core/inspect'
import type { Finding, Inventory } from '../core/types'
import {
  ascii,
  buildHeic,
  buildJpeg,
  buildPng,
  buildTiff,
  buildWebp,
  concat,
  deflate,
  exifSegment,
  iptcSegment,
  iTXt,
  pngChunk,
  rational,
  riffChunk,
  tEXt,
  undef,
  xmpSegment,
  xp,
} from '../test-utils/build'

const run = (bytes: Uint8Array, name = 'photo.jpg'): Promise<Inventory> =>
  inspect({ bytes, facts: { name, size: bytes.length, declaredType: '', lastModified: 0 } })

const find = (inv: Inventory, id: string): Finding | undefined => inv.findings.find((f) => f.id === id)

// Eiffel Tower: 48°51'29.6"N 2°17'40.2"E
const GPS = [
  ascii(0x0001, 'N'),
  rational(0x0002, 48, 51, 29.6),
  ascii(0x0003, 'E'),
  rational(0x0004, 2, 17, 40.2),
  { tag: 0x0005, type: 1, data: [0] },
  rational(0x0006, 35),
]

const fullExif = (little = true, thumbnail?: Uint8Array) =>
  buildTiff({
    little,
    ifd0: [
      ascii(0x010f, 'Apple'),
      ascii(0x0110, 'iPhone 15 Pro'),
      ascii(0x0131, '17.4'),
      ascii(0x013b, 'Jane Doe'),
      xp(0x9c9c, 'Birthday at grandma’s'),
    ],
    exif: [
      ascii(0x9003, '2024:05:12 14:30:22'),
      ascii(0x9011, '+02:00'),
      ascii(0xa431, 'SN-12345678'),
      ascii(0xa434, 'iPhone 15 Pro back triple camera 6.86mm f/1.78'),
      undef(0x927c, new Uint8Array(2048)),
    ],
    gps: GPS,
    thumbnail,
  })

describe('JPEG photos', () => {
  it('finds location, name, serial number, date, device and more', async () => {
    const inv = await run(buildJpeg([exifSegment(fullExif())]))

    const gps = find(inv, 'image.gps')!
    expect(gps.severity).toBe('critical')
    expect(gps.raw?.Latitude).toBe('48.858222')
    expect(gps.raw?.Longitude).toBe('2.294500')
    expect(gps.explanation).toContain('48.85822° N, 2.29450° E')
    expect(gps.explanation).toContain('altitude of about 35 m')
    expect(gps.link?.href).toContain('openstreetmap.org/?mlat=48.858222&mlon=2.294500')

    expect(find(inv, 'image.author')?.explanation).toContain('Jane Doe')
    expect(find(inv, 'image.author')?.severity).toBe('critical')
    expect(find(inv, 'image.serial')?.raw?.['Camera serial number']).toBe('SN-12345678')
    expect(find(inv, 'image.date')?.explanation).toContain('12 May 2024 at 14:30 (UTC+02:00)')
    expect(find(inv, 'image.device')?.explanation).toContain('an Apple iPhone 15 Pro')
    expect(find(inv, 'image.text')?.explanation).toContain('Birthday at grandma’s')
    expect(find(inv, 'image.software')?.explanation).toContain('17.4')
    expect(find(inv, 'image.makernote')?.explanation).toContain('2 KB')
    expect(find(inv, 'image.clean')).toBeUndefined()
    expect(find(inv, 'image.damaged')).toBeUndefined()
    // Most sensitive first
    expect(inv.findings[0].severity).toBe('critical')
  })

  it('reads big-endian EXIF the same way', async () => {
    const inv = await run(buildJpeg([exifSegment(fullExif(false))]))
    expect(find(inv, 'image.gps')?.raw?.Latitude).toBe('48.858222')
    expect(find(inv, 'image.serial')).toBeDefined()
  })

  it('handles southern and western coordinates', async () => {
    const tiff = buildTiff({
      gps: [ascii(1, 'S'), rational(2, 33, 51, 21.9), ascii(3, 'W'), rational(4, 70, 39, 0)],
    })
    const gps = find(await run(buildJpeg([exifSegment(tiff)])), 'image.gps')!
    expect(Number(gps.raw?.Latitude)).toBeLessThan(0)
    expect(Number(gps.raw?.Longitude)).toBeLessThan(0)
  })

  it('ignores 0,0 placeholder coordinates', async () => {
    const tiff = buildTiff({ gps: [ascii(1, 'N'), rational(2, 0, 0, 0), ascii(3, 'E'), rational(4, 0, 0, 0)] })
    expect(find(await run(buildJpeg([exifSegment(tiff)])), 'image.gps')).toBeUndefined()
  })

  it('flags a hidden preview with a different shape as critical, and shows it', async () => {
    const thumb = buildJpeg([], 160, 160) // square preview of a 4:3 photo → cropped
    const inv = await run(buildJpeg([exifSegment(fullExif(true, thumb))], 4032, 3024))
    const f = find(inv, 'image.thumbnail')!
    expect(f.severity).toBe('critical')
    expect(f.preview?.mime).toBe('image/jpeg')
    expect(f.preview?.bytes.length).toBe(thumb.length)
    expect(f.raw?.['Preview size']).toBe('160 × 160')
  })

  it('treats a matching preview as a warning', async () => {
    const thumb = buildJpeg([], 160, 120)
    const f = find(await run(buildJpeg([exifSegment(fullExif(true, thumb))], 4032, 3024)), 'image.thumbnail')!
    expect(f.severity).toBe('warning')
  })

  it('reads XMP: creator, place, GPS, edit history', async () => {
    const xml = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
      <rdf:Description rdf:about="" photoshop:City="Lyon" photoshop:Country="France"
        exif:GPSLatitude="45,45.6N" exif:GPSLongitude="4,50.4E" xmp:CreatorTool="Adobe Photoshop 25.0">
        <dc:creator><rdf:Seq><rdf:li>Marie &amp; Paul Martin</rdf:li></rdf:Seq></dc:creator>
        <xmpMM:History><rdf:Seq>
          <rdf:li stEvt:action="created" stEvt:when="2024-01-03T10:00:00+01:00" stEvt:softwareAgent="Adobe Photoshop 25.0"/>
          <rdf:li stEvt:action="saved" stEvt:when="2024-01-05T18:20:00+01:00" stEvt:softwareAgent="Adobe Photoshop 25.0"/>
        </rdf:Seq></xmpMM:History>
      </rdf:Description></rdf:RDF></x:xmpmeta>`
    const inv = await run(buildJpeg([xmpSegment(xml)]))
    expect(find(inv, 'image.author')?.explanation).toContain('Marie & Paul Martin')
    expect(find(inv, 'image.place')?.explanation).toContain('Lyon, France')
    expect(find(inv, 'image.gps')?.raw?.Source).toBe('XMP')
    expect(Number(find(inv, 'image.gps')?.raw?.Latitude)).toBeCloseTo(45.76, 2)
    const history = find(inv, 'image.history')!
    expect(history.explanation).toContain('2 edits')
    expect(history.explanation).toContain('from 3 January 2024 at 10:00 (UTC+01:00) to 5 January 2024')
  })

  it('reads IPTC: author, city, caption, keywords', async () => {
    const inv = await run(
      buildJpeg([
        iptcSegment([
          [80, 'Alex Photographer'],
          [90, 'Marseille'],
          [120, 'Team dinner'],
          [25, 'family'],
          [25, 'holiday'],
        ]),
      ]),
    )
    expect(find(inv, 'image.author')?.explanation).toContain('Alex Photographer')
    expect(find(inv, 'image.place')?.explanation).toContain('Marseille')
    expect(find(inv, 'image.text')?.explanation).toContain('Team dinner')
    expect(find(inv, 'image.text')?.explanation).toContain('family, holiday')
  })

  it('says so when a photo has nothing personal', async () => {
    const inv = await run(buildJpeg([]))
    expect(find(inv, 'image.clean')).toBeDefined()
    expect(inv.findings.filter((f) => f.severity !== 'info')).toHaveLength(0)
  })
})

describe('other image formats', () => {
  it('PNG: EXIF chunk, author, compressed AI prompt', async () => {
    const png = buildPng([
      pngChunk('eXIf', buildTiff({ gps: GPS })),
      tEXt('Author', 'Sam Lee'),
      await iTXt('parameters', 'a cat astronaut, highly detailed\nSteps: 30, Sampler: Euler a', true),
      pngChunk('zTXt', concat(new TextEncoder().encode('Comment\0\0'), await deflate(new TextEncoder().encode('secret note')))),
    ])
    const inv = await run(png, 'image.png')
    expect(inv.format.id).toBe('png')
    expect(find(inv, 'image.gps')).toBeDefined()
    expect(find(inv, 'image.author')?.explanation).toContain('Sam Lee')
    expect(find(inv, 'image.ai')?.explanation).toContain('a cat astronaut')
    expect(find(inv, 'image.text')?.explanation).toContain('secret note')
  })

  it('WebP: EXIF chunk (with and without the Exif prefix)', async () => {
    const tiff = buildTiff({ gps: GPS })
    for (const data of [tiff, concat(new TextEncoder().encode('Exif\0\0'), tiff)]) {
      const inv = await run(buildWebp([riffChunk('EXIF', data)]), 'image.webp')
      expect(inv.format.id).toBe('webp')
      expect(find(inv, 'image.gps')).toBeDefined()
    }
  })

  it('HEIC: EXIF stored as an item', async () => {
    const inv = await run(buildHeic(fullExif()), 'IMG_0001.HEIC')
    expect(inv.format.id).toBe('heic')
    expect(find(inv, 'image.gps')?.raw?.Latitude).toBe('48.858222')
    expect(find(inv, 'image.serial')).toBeDefined()
  })
})

describe('hostile files', () => {
  const timed = async (bytes: Uint8Array, name = 'x.jpg') => {
    const t = performance.now()
    const inv = await run(bytes, name)
    return { inv, ms: performance.now() - t }
  }

  it('survives a directory that points to itself', async () => {
    const tiff = buildTiff({ ifd0: [ascii(0x010f, 'Loop')] })
    new DataView(tiff.buffer).setUint32(8 + 2 + 12, 8, true) // IFD0 "next" → IFD0
    const { inv } = await timed(buildJpeg([exifSegment(tiff)]))
    expect(find(inv, 'image.device')).toBeDefined()
  })

  it('survives offsets and counts pointing far outside the file', async () => {
    const tiff = buildTiff({ ifd0: [ascii(0x010f, 'Make that is long enough')] })
    const dv = new DataView(tiff.buffer)
    dv.setUint32(8 + 2 + 4, 0x7fffffff, true) // huge count
    const { inv } = await timed(buildJpeg([exifSegment(tiff)]))
    expect(inv.findings.length).toBeGreaterThan(0)
  })

  it('refuses a compressed text chunk that expands too much (zip bomb)', async () => {
    const bomb = await iTXt('Comment', 'A'.repeat(20 << 20), true) // 20 MB of text, ~20 KB compressed
    const { inv, ms } = await timed(buildPng([bomb]), 'bomb.png')
    expect(find(inv, 'image.damaged')).toBeDefined()
    expect(ms).toBeLessThan(3000)
  })

  it('never throws or hangs on randomly corrupted files', async () => {
    const samples = [
      buildJpeg([exifSegment(fullExif(true, buildJpeg([], 160, 120))), iptcSegment([[80, 'A']])]),
      buildPng([pngChunk('eXIf', fullExif()), tEXt('Author', 'B')]),
      buildWebp([riffChunk('EXIF', fullExif())]),
      buildHeic(fullExif()),
    ]
    let seed = 12345
    const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
    let slowest = 0
    for (const sample of samples) {
      for (let i = 0; i < 300; i++) {
        const bytes = sample.slice()
        const flips = 1 + Math.floor(rand() * 8)
        for (let f = 0; f < flips; f++) bytes[Math.floor(rand() * bytes.length)] = Math.floor(rand() * 256)
        const cut = rand() < 0.2 ? bytes.subarray(0, Math.floor(rand() * bytes.length)) : bytes
        const { ms } = await timed(cut)
        slowest = Math.max(slowest, ms)
      }
    }
    expect(slowest).toBeLessThan(250)
  })
})

describe('device names', () => {
  it('doesn’t repeat the brand when the model already includes it', async () => {
    const inv = await run(buildJpeg([exifSegment(buildTiff({ ifd0: [ascii(0x010f, 'Canon'), ascii(0x0110, 'Canon EOS R5')] }))]))
    const device = find(inv, 'image.device')!
    expect(device.explanation).toContain('a Canon EOS R5')
    expect(device.explanation).not.toContain('Canon Canon')
    expect(device.severity).toBe('warning')
  })
})
