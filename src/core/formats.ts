import type { FormatId, FormatInfo } from './types'

export const FORMATS: Record<FormatId, FormatInfo> = {
  jpeg: { id: 'jpeg', label: 'JPEG image', extensions: ['jpg', 'jpeg', 'jpe', 'jfif'], mime: 'image/jpeg' },
  png: { id: 'png', label: 'PNG image', extensions: ['png'], mime: 'image/png' },
  webp: { id: 'webp', label: 'WebP image', extensions: ['webp'], mime: 'image/webp' },
  gif: { id: 'gif', label: 'GIF image', extensions: ['gif'], mime: 'image/gif' },
  heic: { id: 'heic', label: 'HEIC image', extensions: ['heic', 'heif'], mime: 'image/heic' },
  avif: { id: 'avif', label: 'AVIF image', extensions: ['avif'], mime: 'image/avif' },
  pdf: { id: 'pdf', label: 'PDF document', extensions: ['pdf'], mime: 'application/pdf' },
  docx: {
    id: 'docx',
    label: 'Word document',
    extensions: ['docx', 'docm', 'dotx'],
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  xlsx: {
    id: 'xlsx',
    label: 'Excel spreadsheet',
    extensions: ['xlsx', 'xlsm', 'xltx'],
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  pptx: {
    id: 'pptx',
    label: 'PowerPoint presentation',
    extensions: ['pptx', 'pptm', 'potx'],
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
  zip: { id: 'zip', label: 'ZIP archive', extensions: ['zip'], mime: 'application/zip' },
  unknown: { id: 'unknown', label: 'Unknown file type', extensions: [], mime: 'application/octet-stream' },
}

/** Formats Ozot already inspects in depth. */
export const DEEP_FORMATS: FormatId[] = ['jpeg', 'png', 'webp', 'heic', 'avif']

/** Formats whose deep inspection is planned for V1 but not built yet (see docs/PLAN.md). */
export const PLANNED_FORMATS: FormatId[] = ['docx', 'pdf']

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}
