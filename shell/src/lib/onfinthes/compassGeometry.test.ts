import { describe, expect, it } from 'vitest';
import { buildPitchCompassModel, renderPitchCompassSvg } from './compassGeometry';
import { createStarterInventory } from './spectralCore';

describe('compassGeometry', () => {
  // verify_onfinthes #11
  it('renders valid SVG with zero NaN, undefined, or raw hex colors across all 6 starter cells', () => {
    const inv = createStarterInventory();
    expect(inv).toHaveLength(6);

    for (const cell of inv) {
      const model = buildPitchCompassModel(cell, 48);
      expect(model.vertices).toHaveLength(cell.voices.length);
      expect(model.refTicks).toHaveLength(4);
      for (const v of model.vertices) {
        expect(Number.isFinite(v.x)).toBe(true);
        expect(Number.isFinite(v.y)).toBe(true);
      }

      const svg = renderPitchCompassSvg(cell, 48);
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      expect(svg.includes('NaN')).toBe(false);
      expect(svg.includes('undefined')).toBe(false);
      expect(svg).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    }
  });

  it('renders held halos and falls back safely for null or empty cells', () => {
    const base = createStarterInventory()[0];
    const withHeld = { ...base, heldIndices: [0] };
    const heldSvg = renderPitchCompassSvg(withHeld, 64);
    expect(heldSvg).toContain('r="5.2"');

    const emptySvg = renderPitchCompassSvg(null, 48);
    expect(emptySvg.startsWith('<svg')).toBe(true);
    expect(emptySvg.endsWith('</svg>')).toBe(true);
    expect(emptySvg.includes('NaN')).toBe(false);
  });
});
