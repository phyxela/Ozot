/**
 * Minimal XMP reader.
 *
 * XMP is XML (RDF). Web Workers have no XML parser, and a full one would be a large attack
 * surface, so this reads only the properties Ozot reports, with simple linear-time scans.
 * A property can appear as an attribute (ns:Prop="value") or an element
 * (<ns:Prop>value</ns:Prop>, possibly wrapping rdf:Seq / rdf:Alt / rdf:Bag lists).
 */

const MAX_XMP = 4 << 20

export interface XmpHistoryEntry {
  action?: string
  when?: string
  softwareAgent?: string
}

export interface XmpData {
  /** Property name (with prefix, e.g. "dc:creator") → values. */
  props: Map<string, string[]>
  history: XmpHistoryEntry[]
}

/** Properties Ozot looks for. */
export const XMP_PROPS = [
  'dc:creator',
  'dc:rights',
  'dc:title',
  'dc:description',
  'dc:subject',
  'xmp:CreatorTool',
  'xmp:CreateDate',
  'photoshop:AuthorsPosition',
  'photoshop:City',
  'photoshop:State',
  'photoshop:Country',
  'photoshop:Credit',
  'photoshop:Source',
  'Iptc4xmpCore:Location',
  'Iptc4xmpCore:CreatorContactInfo',
  'exif:GPSLatitude',
  'exif:GPSLongitude',
  'exif:DateTimeOriginal',
  'aux:SerialNumber',
  'aux:LensSerialNumber',
  'aux:OwnerName',
  'exifEX:BodySerialNumber',
  'exifEX:LensSerialNumber',
  'exifEX:CameraOwnerName',
  'xmpMM:DocumentID',
  'xmpMM:OriginalDocumentID',
  'photoshop:DocumentAncestors',
] as const

export function parseXmp(packets: string[]): XmpData {
  const props = new Map<string, string[]>()
  const history: XmpHistoryEntry[] = []

  for (const raw of packets) {
    const xml = raw.length > MAX_XMP ? raw.slice(0, MAX_XMP) : raw
    for (const name of XMP_PROPS) {
      const values = [...attributeValues(xml, name), ...elementValues(xml, name)]
      if (values.length) props.set(name, [...(props.get(name) ?? []), ...values])
    }
    history.push(...readHistory(xml))
  }

  // De-duplicate values per property.
  for (const [k, v] of props) props.set(k, [...new Set(v.map(unescapeXml).map((s) => s.trim()).filter(Boolean))])
  for (const [k, v] of props) if (!v.length) props.delete(k)
  return { props, history }
}

/** All values of ns:Prop="…" attributes. */
function attributeValues(xml: string, name: string): string[] {
  const out: string[] = []
  const needle = `${name}=`
  let i = xml.indexOf(needle)
  while (i !== -1 && out.length < 100) {
    const before = xml.charCodeAt(i - 1)
    // must be preceded by whitespace (so "dc:creator" doesn't match "xdc:creator")
    if (i > 0 && (before === 32 || before === 9 || before === 10 || before === 13)) {
      const quote = xml[i + needle.length]
      if (quote === '"' || quote === "'") {
        const end = xml.indexOf(quote, i + needle.length + 1)
        if (end !== -1) out.push(xml.slice(i + needle.length + 1, end))
      }
    }
    i = xml.indexOf(needle, i + needle.length)
  }
  return out
}

/** Text content of <ns:Prop>…</ns:Prop>, including list items inside it. */
function elementValues(xml: string, name: string): string[] {
  const out: string[] = []
  const open = `<${name}`
  const close = `</${name}>`
  let i = xml.indexOf(open)
  while (i !== -1 && out.length < 100) {
    const after = xml[i + open.length]
    if (after === '>' || after === ' ' || after === '\n' || after === '\t' || after === '\r') {
      const tagEnd = xml.indexOf('>', i)
      if (tagEnd === -1) break
      if (xml[tagEnd - 1] === '/') {
        i = xml.indexOf(open, tagEnd)
        continue
      }
      const end = xml.indexOf(close, tagEnd)
      if (end === -1) break
      const inner = xml.slice(tagEnd + 1, end)
      const items = listItems(inner)
      if (items.length) out.push(...items)
      else if (!inner.includes('<')) out.push(inner)
      i = xml.indexOf(open, end + close.length)
    } else {
      i = xml.indexOf(open, i + open.length)
    }
  }
  return out
}

/** Text of each <rdf:li>…</rdf:li>. */
function listItems(inner: string): string[] {
  const out: string[] = []
  let i = inner.indexOf('<rdf:li')
  while (i !== -1 && out.length < 500) {
    const tagEnd = inner.indexOf('>', i)
    if (tagEnd === -1) break
    const end = inner.indexOf('</rdf:li>', tagEnd)
    if (end === -1) break
    const text = inner.slice(tagEnd + 1, end)
    if (!text.includes('<')) out.push(text)
    i = inner.indexOf('<rdf:li', end)
  }
  return out
}

/** xmpMM:History entries (each edit/save recorded by Adobe and other apps). */
function readHistory(xml: string): XmpHistoryEntry[] {
  const start = xml.indexOf('<xmpMM:History')
  if (start === -1) return []
  const end = xml.indexOf('</xmpMM:History>', start)
  if (end === -1) return []
  const block = xml.slice(start, end)
  const entries: XmpHistoryEntry[] = []
  let i = block.indexOf('<rdf:li')
  while (i !== -1 && entries.length < 1000) {
    const next = block.indexOf('<rdf:li', i + 7)
    const item = block.slice(i, next === -1 ? block.length : next)
    const get = (n: string) => attributeValues(item, n)[0] ?? elementValues(item, n)[0]
    entries.push({ action: get('stEvt:action'), when: get('stEvt:when'), softwareAgent: get('stEvt:softwareAgent') })
    i = next
  }
  return entries.map((e) => ({
    action: e.action && unescapeXml(e.action),
    when: e.when && unescapeXml(e.when),
    softwareAgent: e.softwareAgent && unescapeXml(e.softwareAgent),
  }))
}

function unescapeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]{1,6});/g, (_, h: string) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d{1,7});/g, (_, d: string) => safeChar(parseInt(d, 10)))
    .replace(/&amp;/g, '&')
}

function safeChar(code: number): string {
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
}

/** XMP GPS coordinates look like "48,51.4428N" or "48,51,26.57N". */
export function parseXmpCoordinate(value: string): number | undefined {
  const m = /^\s*(\d{1,3}),(\d{1,2}(?:\.\d+)?)(?:,(\d{1,2}(?:\.\d+)?))?\s*([NSEW])\s*$/.exec(value)
  if (!m) return undefined
  const deg = Number(m[1]) + Number(m[2]) / 60 + (m[3] ? Number(m[3]) / 3600 : 0)
  return m[4] === 'S' || m[4] === 'W' ? -deg : deg
}
