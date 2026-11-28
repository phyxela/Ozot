import { describe, expect, it } from 'vitest'
import { detectFormat } from './detect'

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)))

/** Minimal ISO BMFF ftyp box: size, "ftyp", major brand, minor version, compatible brands. */
const ftyp = (major: string, ...compatible: string[]) => {
  const size = 16 + compatible.length * 4
  return bytes([0, 0, 0, size], 'ftyp', major, [0, 0, 0, 0], ...compatible)
}

describe('detectFormat', () => {
  it('recognises images by their signature', () => {
    expect(detectFormat(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg')
    expect(detectFormat(bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a]))).toBe('png')
    expect(detectFormat(bytes('GIF89a'))).toBe('gif')
    expect(detectFormat(bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 '))).toBe('webp')
  })

  it('tells HEIC and AVIF apart by their brands', () => {
    expect(detectFormat(ftyp('heic', 'mif1', 'heic'))).toBe('heic')
    expect(detectFormat(ftyp('avif', 'mif1', 'avif'))).toBe('avif')
    // mif1 as major brand but avif in the compatible list → AVIF
    expect(detectFormat(ftyp('mif1', 'avif', 'miaf'))).toBe('avif')
    expect(detectFormat(ftyp('isom', 'mp41'))).toBe('unknown')
  })

  it('recognises PDFs', () => {
    expect(detectFormat(bytes('%PDF-1.7\n'))).toBe('pdf')
  })

  it('tells Office files apart from plain ZIPs', () => {
    const zip = (...names: string[]) => bytes([0x50, 0x4b, 0x03, 0x04], ...names.map((n) => `${n}\0`))
    expect(detectFormat(zip('[Content_Types].xml', 'word/document.xml'))).toBe('docx')
    expect(detectFormat(zip('[Content_Types].xml', 'xl/workbook.xml'))).toBe('xlsx')
    expect(detectFormat(zip('[Content_Types].xml', 'ppt/presentation.xml'))).toBe('pptx')
    expect(detectFormat(zip('photos/word/notes.txt'))).toBe('zip')
  })

  it('returns unknown for anything else, including empty files', () => {
    expect(detectFormat(new Uint8Array())).toBe('unknown')
    expect(detectFormat(bytes('hello world'))).toBe('unknown')
  })
})
