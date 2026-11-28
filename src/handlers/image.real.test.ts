import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { inspect } from '../core/inspect'

/** Files written by ffmpeg, libvips and libavif — see src/test-fixtures/README.md. */
const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../test-fixtures/${name}`, import.meta.url)))

describe.each([
  ['ffmpeg-exif.jpg', 'jpeg'],
  ['vips.png', 'png'],
  ['vips.webp', 'webp'],
  ['avifenc.avif', 'avif'],
])('real file %s', (name, format) => {
  it('is recognised and its hidden data found', async () => {
    const bytes = fixture(name)
    const inv = await inspect({ bytes, facts: { name, size: bytes.length, declaredType: '', lastModified: 0 } })
    const ids = inv.findings.map((f) => f.id)
    expect(inv.format.id).toBe(format)
    expect(ids).toContain('image.gps')
    expect(ids).toContain('image.author')
    expect(ids).toContain('image.serial')
    expect(ids).toContain('image.date')
    expect(ids).not.toContain('image.damaged')
    const gps = inv.findings.find((f) => f.id === 'image.gps')!
    expect(Number(gps.raw?.Latitude)).toBeCloseTo(48.8582, 3)
    expect(Number(gps.raw?.Longitude)).toBeCloseTo(2.2945, 3)
  })
})

describe('real file cropped-preview.jpg', () => {
  it('flags the mismatched hidden preview and returns it for display', async () => {
    const bytes = fixture('cropped-preview.jpg')
    const inv = await inspect({ bytes, facts: { name: 'cropped-preview.jpg', size: bytes.length, declaredType: '', lastModified: 0 } })
    const thumb = inv.findings.find((f) => f.id === 'image.thumbnail')!
    expect(thumb.severity).toBe('critical')
    expect(thumb.raw?.['Preview size']).toBe('96 × 96')
    expect(thumb.raw?.['Photo size']).toBe('160 × 90')
    expect(thumb.preview?.bytes[0]).toBe(0xff)
  })
})
