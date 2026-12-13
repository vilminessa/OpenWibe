/** One session a native tab title can be matched to: an opaque id and the title the tab shows. */
export interface TabCandidate {
  /** Returned when this candidate matches; for shell tabs it is the tab key. */
  id: string
  /** The session's title, as the tab renders it. Missing and empty titles never match. */
  title?: string
}

/**
 * Normalizes tab copy for comparison: trims the ends and collapses inner whitespace runs to one space. The host
 * renders titles with surrounding indentation in some places, and CSS truncation does not change the text.
 */
export function normalizeTabText(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

/**
 * Matches a native tab's title text to one open session. Matching is exact after normalization (trimmed, inner
 * whitespace collapsed), and case-sensitive. A title shared by two different sessions is ambiguous and matches
 * nothing, so a badge never lands on the wrong tab; an empty text or an empty title matches nothing either.
 */
export function matchTab(text: string, candidates: readonly TabCandidate[]): string | undefined {
  const wanted = normalizeTabText(text)
  if (wanted === "") return undefined
  let matched: string | undefined
  for (const candidate of candidates) {
    const title = candidate.title === undefined ? "" : normalizeTabText(candidate.title)
    if (title === "" || title !== wanted) continue
    // The same session listed twice is not ambiguous; two sessions with the same title are.
    if (matched !== undefined && matched !== candidate.id) return undefined
    matched = candidate.id
  }
  return matched
}
