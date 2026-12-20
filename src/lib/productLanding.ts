export function splitProductStory(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return []

  const chunks = normalized
    .split(/\n+/)
    .flatMap((paragraph) => {
      const trimmed = paragraph.trim()
      if (!trimmed) return []
      const matches = trimmed.match(/[^.!?؟\u061F\u06D4]+[.!?؟\u061F\u06D4]+(?:["')\]]+)?|[^.!?؟\u061F\u06D4]+$/g)
      if (!matches) return [trimmed]
      return matches.map((part) => part.trim()).filter(Boolean)
    })
    .map((part) => part.trim())
    .filter(Boolean)

  return chunks.length > 0 ? chunks : [normalized]
}

export function isPngImageUrl(url: string | null | undefined): boolean {
  if (!url) return false
  try {
    const path = new URL(url).pathname.toLowerCase()
    return path.endsWith('.png')
  } catch {
    return url.toLowerCase().includes('.png')
  }
}
