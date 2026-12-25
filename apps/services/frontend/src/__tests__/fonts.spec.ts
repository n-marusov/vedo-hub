// Regression tests for KI-017: the frontend must serve self-hosted fonts and
// must not load Google Fonts (or any external font CDN) at runtime.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Vitest runs with the frontend package as cwd.
const frontendRoot = process.cwd()
const readFrontendFile = (path: string): string => readFileSync(resolve(frontendRoot, path), 'utf8')

describe('self-hosted typography (KI-017)', () => {
  it('should not reference runtime Google Fonts or external font CDNs in index.html', () => {
    // given/when: the SPA HTML entry point is inspected
    const html = readFrontendFile('index.html')

    // then: no external font stylesheet or CDN host is referenced
    expect(html).not.toMatch(
      /fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit\.net|fonts\.bunny\.net/i
    )
    expect(html).not.toMatch(/<link[^>]+href=["']https?:\/\//i)
  })

  it('should declare Inter and JetBrains Mono faces backed by local woff2 files', () => {
    // given: the self-hosted font stylesheet
    const css = readFrontendFile('src/styles/fonts.css')

    // then: both families are declared from local assets and never from a URL
    expect(css).toMatch(
      /@font-face\s*\{[^}]*font-family:\s*'Inter'[^}]*url\('\.\.\/assets\/fonts\/inter-[^']+\.woff2'\)/s
    )
    expect(css).toMatch(
      /@font-face\s*\{[^}]*font-family:\s*'JetBrains Mono'[^}]*url\('\.\.\/assets\/fonts\/jetbrains-mono-[^']+\.woff2'\)/s
    )
    expect(css).not.toMatch(/url\(['"]?https?:\/\//i)

    // and: the referenced font files ship with the app
    expect(existsSync(resolve(frontendRoot, 'src/assets/fonts/inter-latin.woff2'))).toBe(true)
    expect(existsSync(resolve(frontendRoot, 'src/assets/fonts/jetbrains-mono-latin.woff2'))).toBe(
      true
    )
  })

  it('should load the self-hosted font stylesheet from the frontend entry point', () => {
    // given/when: main.ts is inspected
    const main = readFrontendFile('src/main.ts')

    // then: fonts.css is part of the application stylesheet bundle
    expect(main).toContain("import './styles/fonts.css'")
  })
})
