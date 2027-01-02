export interface GraphThemeTokens {
  primary: string
  warning: string
  error: string
  muted: string
  card: string
  surface: string
  text: string
}

const FALLBACK_TOKENS: GraphThemeTokens = {
  primary: 'var(--primary)',
  warning: 'var(--status-warning)',
  error: 'var(--status-error)',
  muted: 'var(--text-muted)',
  card: 'var(--card)',
  surface: '#161A23',
  text: 'var(--text-primary)'
}

/** Detects WebGL support without throwing in jsdom or restricted browsers. */
export function supportsWebGL(): boolean {
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    const context =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl')
    return Boolean(context)
  } catch {
    return false
  }
}

/** Returns true when the user prefers reduced motion. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/** Subscribes to reduced-motion media-query changes. */
export function onReducedMotionChange(listener: (reduced: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }
  const media = window.matchMedia('(prefers-reduced-motion: reduce)')
  const handler = (event: MediaQueryListEvent) => listener(event.matches)
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', handler)
    return () => media.removeEventListener('change', handler)
  }
  return () => {}
}

/** Reads semantic graph colors from CSS custom properties for the active theme. */
export function getGraphThemeTokens(): GraphThemeTokens {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return FALLBACK_TOKENS
  }
  const styles = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string): string => {
    const value = styles.getPropertyValue(name).trim()
    return value || fallback
  }
  return {
    primary: read('--primary', FALLBACK_TOKENS.primary),
    warning: read('--status-warning', FALLBACK_TOKENS.warning),
    error: read('--status-error', FALLBACK_TOKENS.error),
    muted: read('--text-muted', FALLBACK_TOKENS.muted),
    card: read('--card', FALLBACK_TOKENS.card),
    surface: read('--surface-secondary', FALLBACK_TOKENS.surface),
    text: read('--text-primary', FALLBACK_TOKENS.text)
  }
}

/** Subscribes to data-theme mutations on the document root. */
export function onThemeChange(listener: () => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return () => {}
  }
  const observer = new MutationObserver((mutations) => {
    if (mutations.some((mutation) => mutation.attributeName === 'data-theme')) listener()
  })
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme']
  })
  return () => observer.disconnect()
}
