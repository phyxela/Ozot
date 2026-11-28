import { describe, expect, it } from 'vitest'
import { inspect } from '../core/inspect'
import { dateInName } from './basic'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const input = (name: string, bytes = PNG) => ({
  bytes,
  facts: { name, size: bytes.length, declaredType: '', lastModified: 0 },
})

describe('basic checks', () => {
  it('flags a file whose name lies about its type', async () => {
    const inv = await inspect(input('holiday.jpg'))
    expect(inv.format.id).toBe('png')
    const finding = inv.findings.find((f) => f.id === 'basic.extension-mismatch')
    expect(finding?.severity).toBe('warning')
    expect(finding?.explanation).toContain('JPEG image')
  })

  it('does not flag a correctly named file', async () => {
    const inv = await inspect(input('holiday.png'))
    expect(inv.findings.some((f) => f.id === 'basic.extension-mismatch')).toBe(false)
  })

  it('orders findings from most to least sensitive', async () => {
    const inv = await inspect(input('IMG_20240512_143022.jpg'))
    const order = inv.findings.map((f) => f.severity)
    expect(order).toEqual([...order].sort((a, b) => ['critical', 'warning', 'info'].indexOf(a) - ['critical', 'warning', 'info'].indexOf(b)))
  })
})

describe('dateInName', () => {
  it.each([
    ['IMG_20240512_143022.jpg', '12 May 2024 at 14:30'],
    ['PXL_20231101_090512345.jpg', '1 November 2023 at 09:05'],
    ['Screenshot 2024-05-12 at 14.30.22.png', '12 May 2024 at 14:30'],
    ['report-2025-03-07.pdf', '7 March 2025'],
  ])('finds the date in %s', (name, expected) => {
    expect(dateInName(name)?.human).toContain(expected)
  })

  it.each(['notes.docx', 'invoice-12345678.pdf', 'version-2024.txt'])('ignores %s', (name) => {
    expect(dateInName(name)).toBeNull()
  })
})
