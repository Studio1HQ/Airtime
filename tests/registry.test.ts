import { expect, test } from 'bun:test'
import { allBundles, bundleSizeBytes } from '../src/features/models/registry'

test('every model file is pinned with a SHA-256 and an https URL', () => {
  for (const bundle of allBundles) {
    for (const file of bundle.files) {
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(file.url.startsWith('https://')).toBe(true)
      expect(file.sizeBytes).toBeGreaterThan(0)
    }
  }
})

test('the full download stays under 300 MB', () => {
  expect(bundleSizeBytes(allBundles)).toBeLessThan(300e6)
})
