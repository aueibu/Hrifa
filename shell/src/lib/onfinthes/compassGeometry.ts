/**
 * Onfinthes — Pure 0–1200¢ Continuous Pitch-Compass Ring Geometry & SVG Renderer.
 * Zero DOM dependencies. Zero 12-EDO Grid. Uses Hrifa semantic CSS variables only.
 */

import type { Cell, CompassModel, CompassRefTick, CompassVertex, SpectrumId } from './types';

// Reference JI compass landmarks (1/1=0¢, 5/4=386¢, 3/2=702¢, 7/4=969¢)
const JI_REF_CENTS = [0, 386.31, 701.96, 968.83] as const;

function spectrumColorVar(specId: SpectrumId): string {
  switch (specId) {
    case 'wood':
      return 'var(--mark-orange)';
    case 'metallic':
      return 'var(--mark-violet)';
    case 'pure':
      return 'var(--mark-green)';
    case 'harmonic':
      return 'var(--accent)';
  }
}

export function buildPitchCompassModel(
  cell: Pick<Cell, 'voices' | 'heldIndices'> | null | undefined,
  size = 48
): CompassModel {
  const s = Math.max(28, Number(size) || 48);
  const cx = s / 2;
  const cy = s / 2;
  const radius = s * 0.37;

  const refTicks: CompassRefTick[] = JI_REF_CENTS.map((cents) => {
    const ang = (cents / 1200) * Math.PI * 2 - Math.PI / 2;
    return {
      cents,
      x1: cx + Math.cos(ang) * (radius - 2.5),
      y1: cy + Math.sin(ang) * (radius - 2.5),
      x2: cx + Math.cos(ang) * (radius + 2.5),
      y2: cy + Math.sin(ang) * (radius + 2.5),
    };
  });

  if (!cell || !cell.voices || !cell.voices.length) {
    return {
      size: s,
      cx,
      cy,
      radius,
      refTicks,
      vertices: [],
      polygonPoints: '',
    };
  }

  const heldSet = new Set(cell.heldIndices || []);
  const vertices: CompassVertex[] = cell.voices.map((v, idx) => {
    const cents = Number.isFinite(v.cents) ? ((v.cents % 1200) + 1200) % 1200 : 0;
    const ang = (cents / 1200) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(ang) * radius;
    const y = cy + Math.sin(ang) * radius;
    const spectrumId: SpectrumId = v.spectrumId || 'harmonic';
    return {
      voiceIdx: idx,
      x,
      y,
      cents,
      spectrumId,
      held: heldSet.has(idx),
      colorVar: spectrumColorVar(spectrumId),
    };
  });

  const sorted = vertices.slice().sort((a, b) => a.cents - b.cents);
  const polygonPoints =
    sorted.length >= 2 ? sorted.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') : '';

  return {
    size: s,
    cx,
    cy,
    radius,
    refTicks,
    vertices,
    polygonPoints,
  };
}

export function renderPitchCompassSvg(
  cell: Pick<Cell, 'voices' | 'heldIndices'> | null | undefined,
  size = 48
): string {
  const model = buildPitchCompassModel(cell, size);
  const { size: s, cx, cy, radius: r, refTicks, vertices, polygonPoints } = model;

  if (!vertices.length) {
    return `<svg viewBox="0 0 ${s} ${s}" width="${s}" height="${s}" aria-hidden="true"><circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="none" stroke="var(--border)" stroke-width="1"/></svg>`;
  }

  const ticksSvg = refTicks
    .map(
      (t) =>
        `<line x1="${t.x1.toFixed(1)}" y1="${t.y1.toFixed(1)}" x2="${t.x2.toFixed(1)}" y2="${t.y2.toFixed(1)}" stroke="var(--border)" stroke-width="1"/>`
    )
    .join('');

  const polySvg = polygonPoints
    ? `<polygon points="${polygonPoints}" fill="var(--accent)" fill-opacity="0.14" stroke="var(--accent)" stroke-opacity="0.72" stroke-width="1.2"/>`
    : '';

  const markersSvg = vertices
    .map((p) => {
      const col = p.colorVar;
      const halo = p.held
        ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5.2" fill="none" stroke="var(--text)" stroke-opacity="0.55" stroke-width="1"/>`
        : '';
      if (p.spectrumId === 'wood') {
        return `${halo}<rect x="${(p.x - 2.6).toFixed(1)}" y="${(p.y - 2.6).toFixed(1)}" width="5.2" height="5.2" fill="${col}"/>`;
      }
      if (p.spectrumId === 'metallic') {
        const d = 3.5;
        return `${halo}<polygon points="${p.x.toFixed(1)},${(p.y - d).toFixed(1)} ${(p.x + d).toFixed(1)},${p.y.toFixed(1)} ${p.x.toFixed(1)},${(p.y + d).toFixed(1)} ${(p.x - d).toFixed(1)},${p.y.toFixed(1)}" fill="${col}"/>`;
      }
      if (p.spectrumId === 'pure') {
        return `${halo}<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.8" fill="var(--panel)" stroke="${col}" stroke-width="1.5"/>`;
      }
      return `${halo}<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.9" fill="${col}"/>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${s} ${s}" width="${s}" height="${s}" class="pitch-compass" aria-hidden="true">
      <circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="none" stroke="var(--border)" stroke-width="1" stroke-opacity="0.75"/>
      ${ticksSvg}
      ${polySvg}
      ${markersSvg}
    </svg>`;
}
