/** how long the sponsor screen fades in; it drives the stylesheet's animation length */
export const SPONSOR_FADE_MS = 300

/** both readings come from `performance.now()`, which a wall-clock step can't move */
export const isSponsorFading = (openedAt: number, now: number): boolean =>
  now - openedAt < SPONSOR_FADE_MS
