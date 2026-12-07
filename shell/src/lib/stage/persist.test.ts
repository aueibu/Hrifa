import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAYOUT_STORAGE_KEY, stageStorageKey } from './persist';

describe('src/lib/stage purity', () => {
  it('imports nothing from React, pages, the lab, or the DOM', () => {
    const dir = join(process.cwd(), 'src', 'lib', 'stage');
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    expect(files.length).toBeGreaterThan(4);
    for (const f of files) {
      const src = readFileSync(join(dir, f), 'utf8');
      const specs = [...src.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
      expect(specs.filter((s) => !s.startsWith('./'))).toEqual([]);
      expect(src).not.toMatch(/\b(localStorage|sessionStorage|document\.|window\.)/);
    }
  });
});

describe('stageStorageKey', () => {
  it('defaults to the layout key, accepts hrifa.stage. keys and throws otherwise', () => {
    expect(stageStorageKey()).toBe(LAYOUT_STORAGE_KEY);
    expect(stageStorageKey('hrifa.stage.layout.x.v1')).toBe('hrifa.stage.layout.x.v1');
    expect(() => stageStorageKey('hrifa.workbench.x')).toThrow(/hrifa\.stage\./);
    expect(() => stageStorageKey('')).toThrow();
  });
});
