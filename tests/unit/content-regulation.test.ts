import { readFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

const forbiddenTerms = [
  ['マ', 'ッ', 'チ', 'ン', 'グ'].join(''),
  ['出', '会'].join(''),
]

const textExtensions = new Set(['.css', '.html', '.md', '.svg', '.ts', '.tsx'])

function collectFiles(path: string): string[] {
  const entries = readdirSync(path, { withFileTypes: true })
  return entries.flatMap((entry) => {
    const child = join(path, entry.name)
    if (entry.isDirectory()) return collectFiles(child)
    return textExtensions.has(extname(entry.name)) ? [child] : []
  })
}

describe('Koseligの表現レギュレーション', () => {
  it('利用者接点とプロダクト文書に禁止語彙を含めない', () => {
    const root = process.cwd()
    const files = [
      ...collectFiles(join(root, 'src')),
      ...collectFiles(join(root, 'public')),
      ...collectFiles(join(root, 'tests/e2e')),
      ...collectFiles(join(root, 'tasks')),
      join(root, 'README.md'),
    ]
    const violations = files.flatMap((file) => {
      const content = readFileSync(file, 'utf8')
      return forbiddenTerms
        .filter((term) => content.includes(term))
        .map((term) => `${file.replace(`${root}/`, '')}: ${term}`)
    })

    expect(violations).toEqual([])
  })

  it('PWA用ブランドマークをアプリ内UIへ表示しない', () => {
    const clientFiles = collectFiles(join(process.cwd(), 'src', 'client')).filter((file) => ['.tsx', '.html'].includes(extname(file)))
    const violations = clientFiles.filter((file) => readFileSync(file, 'utf8').includes('koselig-mark.svg'))

    expect(violations).toEqual([])
  })
})
