/**
 * Photo inspection: turns the metadata hidden in JPEG, PNG, WebP, HEIC and AVIF files
 * into findings a non-expert can understand.
 */
import { jpegSize, readImageMetadata, type ImageMetadata } from '../parsers/containers'
import { IPTC_FIELDS, parseIptc } from '../parsers/iptc'
import { numbers, parseExif, TAG, text, userComment, xpText, type ExifData, type TiffEntry } from '../parsers/tiff'
import { parseXmp, parseXmpCoordinate, type XmpData } from '../parsers/xmp'
import type { Finding, Handler } from '../core/types'

export const imageHandler: Handler = {
  id: 'image',
  formats: ['jpeg', 'png', 'webp', 'heic', 'avif'],

  async inspect(input, format) {
    const meta = await readImageMetadata(input.bytes, format.id)
    let exif: ExifData | undefined
    if (meta.exif) {
      try {
        exif = parseExif(meta.exif)
      } catch {
        meta.damaged = true
      }
    }
    const xmp = parseXmp(meta.xmp)
    const iptc = meta.iptc ? parseIptc(meta.iptc) : new Map<number, string[]>()
    return describe({ meta, exif, xmp, iptc })
  },
}

interface Sources {
  meta: ImageMetadata
  exif?: ExifData
  xmp: XmpData
  iptc: Map<number, string[]>
}

const MAX_SHOWN = 280

export function describe({ meta, exif, xmp, iptc }: Sources): Finding[] {
  const findings: Finding[] = []
  const ifd0 = exif?.ifd0 ?? new Map()
  const ex = exif?.exif ?? new Map()
  const gps = exif?.gps ?? new Map()
  const x = (name: string) => xmp.props.get(name) ?? []
  const ip = (dataset: number) => iptc.get(dataset) ?? []
  const pngText = new Map<string, string>()
  for (const t of meta.text) pngText.set(t.key, t.value)
  const usedPngKeys = new Set<string>()
  const png = (key: string) => {
    const v = pngText.get(key)
    if (v !== undefined) usedPngKeys.add(key)
    return v ? [v] : []
  }

  // ---- Exact location
  const location = gpsLocation(gps) ?? xmpLocation(xmp)
  if (location) {
    const { lat, lon } = location
    const coords = `${formatDeg(lat, 'N', 'S')}, ${formatDeg(lon, 'E', 'W')}`
    let extra = ''
    if (location.altitude !== undefined) extra = ` at an altitude of about ${Math.round(location.altitude)} m`
    findings.push({
      id: 'image.gps',
      category: 'location',
      severity: 'critical',
      title: 'Exact location where the photo was taken',
      explanation: `This photo contains GPS coordinates: ${coords}${extra}. Anyone you send it to can put this place on a map — often precise enough to find the building.`,
      raw: compact({
        Latitude: lat.toFixed(6),
        Longitude: lon.toFixed(6),
        Altitude: location.altitude !== undefined ? `${location.altitude.toFixed(1)} m` : '',
        'GPS time (UTC)': location.time ?? '',
        Direction: location.direction !== undefined ? `${Math.round(location.direction)}°` : '',
        Source: location.source,
      }),
      link: {
        href: `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lon.toFixed(6)}#map=17/${lat.toFixed(6)}/${lon.toFixed(6)}`,
        label: 'See this place on OpenStreetMap (opens another website)',
      },
    })
  }

  // ---- Place names
  const place = unique([
    ...ip(92),
    ...ip(90),
    ...x('photoshop:City'),
    ...x('Iptc4xmpCore:Location'),
    ...ip(95),
    ...x('photoshop:State'),
    ...ip(101),
    ...x('photoshop:Country'),
  ])
  if (place.length) {
    findings.push({
      id: 'image.place',
      category: 'location',
      severity: 'warning',
      title: 'Place names',
      explanation: `The photo is labelled with where it was taken: ${place.join(', ')}.`,
      raw: { Place: place.join(', ') },
    })
  }

  // ---- People's names
  const names = unique([
    text(ifd0.get(TAG.Artist)),
    xpText(ifd0.get(TAG.XPAuthor)),
    text(ex.get(TAG.CameraOwnerName)),
    ...ip(80),
    ...x('dc:creator'),
    ...x('aux:OwnerName'),
    ...x('exifEX:CameraOwnerName'),
    ...png('Author'),
  ])
  const contact = unique([...ip(118), ...ip(122), ...x('photoshop:AuthorsPosition'), ...ip(85)])
  if (names.length) {
    findings.push({
      id: 'image.author',
      category: 'identity',
      severity: 'critical',
      title: names.length === 1 ? 'A person’s name' : 'People’s names',
      explanation: `The photo records who took or owns it: ${quoteList(names)}.${contact.length ? ` It also includes: ${quoteList(contact)}.` : ''}`,
      raw: compact({ 'Name(s)': names.join('; '), Other: contact.join('; ') }),
    })
  } else if (contact.length) {
    findings.push({
      id: 'image.author',
      category: 'identity',
      severity: 'warning',
      title: 'Author details',
      explanation: `The photo includes details about who made it: ${quoteList(contact)}.`,
    })
  }

  // ---- Serial numbers
  const serials: Record<string, string> = compact({
    'Camera serial number': unique([
      text(ex.get(TAG.BodySerialNumber)),
      text(ifd0.get(TAG.CameraSerialNumber)),
      ...x('aux:SerialNumber'),
      ...x('exifEX:BodySerialNumber'),
    ]).join(', '),
    'Lens serial number': unique([
      text(ex.get(TAG.LensSerialNumber)),
      ...x('aux:LensSerialNumber'),
      ...x('exifEX:LensSerialNumber'),
    ]).join(', '),
  })
  if (Object.keys(serials).length) {
    findings.push({
      id: 'image.serial',
      category: 'device',
      severity: 'critical',
      title: 'Serial number of the camera',
      explanation:
        'The photo contains the serial number of the camera or lens that took it. It can link this photo to every other photo from the same camera, and to its owner if the camera was registered, repaired or sold.',
      raw: serials,
    })
  }

  // ---- Date taken
  const taken = exifDate(text(ex.get(TAG.DateTimeOriginal)), text(ex.get(TAG.OffsetTimeOriginal)))
    ?? exifDate(text(ex.get(TAG.DateTimeDigitized)))
    ?? isoDate(x('exif:DateTimeOriginal')[0] ?? x('xmp:CreateDate')[0])
    ?? exifDate(text(ifd0.get(TAG.DateTime)))
    ?? textDate(png('Creation Time')[0])
  if (taken) {
    findings.push({
      id: 'image.date',
      category: 'history',
      severity: 'warning',
      title: 'When the photo was taken',
      explanation: `The photo records the moment it was taken: ${taken.human}.`,
      raw: { Recorded: taken.raw },
    })
  }

  // ---- Device
  const make = text(ifd0.get(TAG.Make))
  const model = text(ifd0.get(TAG.Model))
  const device = model.toLowerCase().startsWith(make.toLowerCase()) ? model : [make, model].filter(Boolean).join(' ')
  const lens = unique([text(ex.get(TAG.LensModel))])[0]
  const host = text(ifd0.get(TAG.HostComputer))
  if (device || lens || host) {
    const parts: string[] = []
    if (device) parts.push(`taken with ${article(device)} ${device}`)
    if (lens && !device.includes(lens)) parts.push(`using the lens “${lens}”`)
    let explanation = parts.length ? `The photo says it was ${parts.join(', ')}.` : ''
    if (host) explanation += ` It also names the device that processed it: “${host}”.`
    findings.push({
      id: 'image.device',
      category: 'device',
      severity: 'warning',
      title: 'The camera or phone used',
      explanation: explanation.trim(),
      raw: compact({ Make: make, Model: model, Lens: lens ?? '', 'Host computer': host }),
    })
  }

  // ---- Hidden preview image
  if (exif?.thumbnail && exif.thumbnail[0] === 0xff && exif.thumbnail[1] === 0xd8) {
    const thumb = jpegSize(exif.thumbnail)
    const mismatch = thumb && meta.width && meta.height ? shapesDiffer(thumb, { width: meta.width, height: meta.height }) : false
    findings.push({
      id: 'image.thumbnail',
      category: 'hidden-content',
      severity: mismatch ? 'critical' : 'warning',
      title: mismatch ? 'A hidden preview that doesn’t match the photo' : 'A hidden preview copy of the photo',
      explanation: mismatch
        ? 'The file contains a small preview image with a different shape from the photo itself. This usually means the photo was cropped or edited afterwards, but the preview still shows the original — possibly including what was cut out. Check it below.'
        : 'The file carries a small preview copy of the photo, shown below. It normally matches the photo, but after some edits it can still show an earlier version.',
      raw: compact({
        'Preview size': thumb ? `${thumb.width} × ${thumb.height}` : 'unknown',
        'Photo size': meta.width && meta.height ? `${meta.width} × ${meta.height}` : 'unknown',
      }),
      preview: { mime: 'image/jpeg', bytes: exif.thumbnail.slice(), alt: 'Preview image hidden inside the file' },
    })
  }

  // ---- Edit history
  const history = xmp.history.filter((h) => h.action || h.softwareAgent)
  const ancestors = x('photoshop:DocumentAncestors')
  if (history.length || ancestors.length) {
    const apps = unique(history.map((h) => h.softwareAgent ?? ''))
    const dates = history.map((h) => h.when).filter((w): w is string => !!w).sort()
    let explanation = ''
    if (history.length) {
      explanation = `The file keeps a log of ${history.length} edit${history.length === 1 ? '' : 's'}`
      if (apps.length) explanation += ` made with ${quoteList(apps)}`
      if (dates.length) {
        const first = isoDate(dates[0])?.human
        const last = isoDate(dates[dates.length - 1])?.human
        explanation += first === last ? `, on ${first}` : `, from ${first} to ${last}`
      }
      explanation += '.'
    }
    if (ancestors.length) {
      explanation += ` It also lists ${ancestors.length} other file${ancestors.length === 1 ? '' : 's'} it was made from.`
    }
    findings.push({
      id: 'image.history',
      category: 'history',
      severity: 'warning',
      title: 'Editing history',
      explanation: explanation.trim(),
      raw: compact({
        Edits: String(history.length),
        Apps: apps.join('; '),
        'Source files': ancestors.length ? String(ancestors.length) : '',
      }),
    })
  }

  // ---- AI image generation details (PNG text from Stable Diffusion, ComfyUI, NovelAI…)
  const aiKeys = ['parameters', 'prompt', 'workflow', 'Dream', 'sd-metadata', 'invokeai_metadata', 'generation_data']
  const aiTexts = aiKeys.flatMap((k) => png(k).map((v) => ({ k, v })))
  const software = unique([text(ifd0.get(TAG.Software)), ...x('xmp:CreatorTool'), ...png('Software')])
  const aiSoftware = software.find((s) => /stable diffusion|midjourney|dall.?e|novelai|comfyui|firefly|imagen/i.test(s))
  if (aiTexts.length || aiSoftware) {
    findings.push({
      id: 'image.ai',
      category: 'history',
      severity: 'warning',
      title: 'How this image was generated',
      explanation: aiTexts.length
        ? `The file contains the instructions and settings used to generate it with AI: “${shorten(aiTexts[0].v)}”`
        : `The file says it was generated with AI software: ${aiSoftware}.`,
      raw: Object.fromEntries(aiTexts.map(({ k, v }) => [k, shorten(v, 1000)])),
    })
  }

  // ---- Captions, titles, keywords
  const defaults = /^(OLYMPUS DIGITAL CAMERA|SONY DSC|DIGITAL CAMERA|DCIM.*|default|Image|Screenshot)$/i
  const captions = unique([
    text(ifd0.get(TAG.ImageDescription)),
    userComment(ex.get(TAG.UserComment)),
    xpText(ifd0.get(TAG.XPTitle)),
    xpText(ifd0.get(TAG.XPComment)),
    xpText(ifd0.get(TAG.XPSubject)),
    ...ip(5),
    ...ip(105),
    ...ip(120),
    ...x('dc:title'),
    ...x('dc:description'),
    ...png('Title'),
    ...png('Description'),
    ...png('Comment'),
  ]).filter((s) => !defaults.test(s) && !(aiTexts.length && s.startsWith('{')))
  const keywords = unique([xpText(ifd0.get(TAG.XPKeywords)), ...ip(25), ...x('dc:subject')])
  if (captions.length || keywords.length) {
    const parts: string[] = []
    if (captions.length) parts.push(`${captions.length === 1 ? 'a caption' : 'captions'}: ${quoteList(captions.map((c) => shorten(c)))}`)
    if (keywords.length) parts.push(`keywords: ${keywords.map((k) => shorten(k, 60)).join(', ')}`)
    findings.push({
      id: 'image.text',
      category: 'hidden-content',
      severity: 'warning',
      title: 'Hidden text in the file',
      explanation: `Text is stored inside the photo that isn’t visible in the picture — ${parts.join('; and ')}.`,
    })
  }

  // ---- Copyright and credit
  const rights = unique([text(ifd0.get(TAG.Copyright)), ...x('dc:rights'), ...ip(116), ...ip(110), ...x('photoshop:Credit'), ...ip(115), ...x('photoshop:Source'), ...png('Copyright'), ...png('Source')])
  if (rights.length) {
    findings.push({
      id: 'image.rights',
      category: 'identity',
      severity: 'warning',
      title: 'Copyright or credit notice',
      explanation: `The photo carries a copyright or credit line: ${quoteList(rights.map((r) => shorten(r)))}. That’s often intended, but it can name a person or organisation.`,
    })
  }

  // ---- Software
  const plainSoftware = software.filter((s) => s !== aiSoftware)
  if (plainSoftware.length) {
    findings.push({
      id: 'image.software',
      category: 'history',
      severity: 'info',
      title: 'Software that saved the file',
      explanation: `The photo was last processed or saved with ${quoteList(plainSoftware)}.`,
    })
  }

  // ---- Unique identifiers
  const ids = compact({
    'Image unique ID': text(ex.get(TAG.ImageUniqueID)),
    'Document ID': x('xmpMM:DocumentID')[0] ?? '',
    'Original document ID': x('xmpMM:OriginalDocumentID')[0] ?? '',
  })
  if (Object.keys(ids).length) {
    findings.push({
      id: 'image.ids',
      category: 'history',
      severity: 'info',
      title: 'Unique identifiers',
      explanation: 'The file carries IDs that stay the same across copies and edits. They can be used to recognise this photo, or to link it to other versions of it.',
      raw: ids,
    })
  }

  // ---- Manufacturer data
  const makerNote: TiffEntry | undefined = ex.get(TAG.MakerNote)
  if (makerNote && makerNote.data.length > 0) {
    findings.push({
      id: 'image.makernote',
      category: 'device',
      severity: 'info',
      title: 'Manufacturer’s private data',
      explanation: `The photo includes a block of private data from the camera maker (${formatBytes(makerNote.data.length)}). Its contents vary by brand and can include settings, internal serial numbers or the owner’s name. Ozot can’t read it in detail yet.`,
    })
  }

  // ---- Content Credentials
  if (meta.c2pa) {
    findings.push({
      id: 'image.c2pa',
      category: 'history',
      severity: 'warning',
      title: 'Content Credentials',
      explanation:
        'The file carries Content Credentials (C2PA): a signed record of how the image was made and edited. It can include the names of people or organisations, the apps used, and earlier versions. Ozot can’t read its details yet.',
    })
  }

  // ---- Remaining PNG text
  const otherText = meta.text.filter((t) => !usedPngKeys.has(t.key) && t.value.trim())
  if (otherText.length) {
    findings.push({
      id: 'image.png-text',
      category: 'hidden-content',
      severity: 'info',
      title: 'Other text stored in the file',
      explanation: `The file contains ${otherText.length} other text field${otherText.length === 1 ? '' : 's'}: ${otherText.map((t) => `“${t.key}”`).slice(0, 8).join(', ')}.`,
      raw: Object.fromEntries(otherText.slice(0, 20).map((t) => [t.key, shorten(t.value, 500)])),
    })
  }

  // ---- Damaged data
  if (meta.damaged || exif?.damaged) {
    findings.push({
      id: 'image.damaged',
      category: 'file',
      severity: 'info',
      title: 'Part of the hidden data couldn’t be read',
      explanation: 'Some of the information inside this file is damaged or in an unusual format, so these results may be incomplete.',
    })
  }

  // ---- Nothing found
  if (!findings.some((f) => f.severity !== 'info')) {
    findings.push({
      id: 'image.clean',
      category: 'file',
      severity: 'info',
      title: 'No hidden location, device or author details found',
      explanation:
        'Ozot checked the hidden data in this image and found nothing personal. Keep in mind that the picture itself can still reveal things: faces, street signs, screens, documents or reflections.',
    })
  }

  return findings
}

// ------------------------------------------------------------------ helpers

interface Location {
  lat: number
  lon: number
  altitude?: number
  direction?: number
  time?: string
  source: string
}

function gpsLocation(gps: Map<number, TiffEntry>): Location | undefined {
  const latE = gps.get(TAG.GPSLatitude)
  const lonE = gps.get(TAG.GPSLongitude)
  if (!latE || !lonE) return undefined
  let lat = dms(numbers(latE))
  let lon = dms(numbers(lonE))
  if (lat === undefined || lon === undefined) return undefined
  if (text(gps.get(TAG.GPSLatitudeRef)).toUpperCase() === 'S') lat = -lat
  if (text(gps.get(TAG.GPSLongitudeRef)).toUpperCase() === 'W') lon = -lon
  if (!validCoordinate(lat, lon)) return undefined

  const altE = gps.get(TAG.GPSAltitude)
  let altitude = altE ? numbers(altE)[0] : undefined
  if (altitude !== undefined && !Number.isFinite(altitude)) altitude = undefined
  if (altitude !== undefined && gps.get(TAG.GPSAltitudeRef) && numbers(gps.get(TAG.GPSAltitudeRef)!)[0] === 1) altitude = -altitude
  const dirE = gps.get(TAG.GPSImgDirection)
  const direction = dirE ? numbers(dirE)[0] : undefined
  const date = text(gps.get(TAG.GPSDateStamp))
  const tE = gps.get(TAG.GPSTimeStamp)
  const t = tE ? numbers(tE) : []
  const time =
    date && t.length === 3 && t.every(Number.isFinite)
      ? `${date.replace(/:/g, '-')} ${t.map((n) => String(Math.floor(n)).padStart(2, '0')).join(':')}`
      : undefined
  return { lat, lon, altitude, direction: Number.isFinite(direction) ? direction : undefined, time, source: 'EXIF GPS' }
}

function xmpLocation(xmp: XmpData): Location | undefined {
  const lat = parseXmpCoordinate(xmp.props.get('exif:GPSLatitude')?.[0] ?? '')
  const lon = parseXmpCoordinate(xmp.props.get('exif:GPSLongitude')?.[0] ?? '')
  if (lat === undefined || lon === undefined || !validCoordinate(lat, lon)) return undefined
  return { lat, lon, source: 'XMP' }
}

function dms(values: number[]): number | undefined {
  if (!values.length || !values.every(Number.isFinite)) return undefined
  const [d, m = 0, s = 0] = values
  return d + m / 60 + s / 3600
}

function validCoordinate(lat: number, lon: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return false
  return !(lat === 0 && lon === 0) // 0,0 is a common "no fix" placeholder
}

function formatDeg(value: number, pos: string, neg: string): string {
  return `${Math.abs(value).toFixed(5)}° ${value >= 0 ? pos : neg}`
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function human(y: number, mo: number, d: number, h?: number, mi?: number, offset?: string): string | undefined {
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2200)) return undefined
  let s = `${d} ${MONTHS[mo - 1]} ${y}`
  if (h !== undefined && mi !== undefined && h <= 23 && mi <= 59) s += ` at ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`
  if (offset) s += ` (UTC${offset})`
  return s
}

/** EXIF dates look like "2024:05:12 14:30:22". */
function exifDate(value: string, offset?: string): { human: string; raw: string } | undefined {
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(value)
  if (!m) return undefined
  const off = offset && /^[+-]\d{2}:\d{2}$/.test(offset) ? offset : undefined
  const h = human(+m[1], +m[2], +m[3], m[4] ? +m[4] : undefined, m[5] ? +m[5] : undefined, off)
  return h ? { human: h, raw: off ? `${value} ${off}` : value } : undefined
}

/** XMP dates are ISO 8601: "2024-05-12T14:30:22+02:00". */
function isoDate(value: string | undefined): { human: string; raw: string } | undefined {
  if (!value) return undefined
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?/.exec(value)
  if (!m) return undefined
  const off = m[6] === 'Z' ? '+00:00' : m[6]
  const h = human(+m[1], +m[2], +m[3], m[4] ? +m[4] : undefined, m[5] ? +m[5] : undefined, off)
  return h ? { human: h, raw: value } : undefined
}

function textDate(value: string | undefined): { human: string; raw: string } | undefined {
  if (!value) return undefined
  return isoDate(value) ?? exifDate(value) ?? { human: shorten(value, 60), raw: value }
}

function shapesDiffer(a: { width: number; height: number }, b: { width: number; height: number }): boolean {
  const ra = a.width / a.height
  const rb = b.width / b.height
  // Same shape either way round (rotation is stored separately), within rounding.
  const close = (x: number, y: number) => Math.abs(x - y) / y < 0.04
  return !close(ra, rb) && !close(ra, 1 / rb)
}

function unique(values: (string | undefined)[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const v of values) {
    const s = (v ?? '').trim()
    if (s && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase())
      out.push(s)
    }
  }
  return out
}

function compact(record: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(record).filter(([, v]) => v))
}

function quoteList(values: string[]): string {
  return values.map((v) => `“${v}”`).join(', ')
}

function shorten(s: string, max = MAX_SHOWN): string {
  const flat = s.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

function article(word: string): string {
  return /^[aeiou]/i.test(word) ? 'an' : 'a'
}

function formatBytes(n: number): string {
  return n < 1024 ? `${n} bytes` : `${Math.round(n / 1024)} KB`
}
