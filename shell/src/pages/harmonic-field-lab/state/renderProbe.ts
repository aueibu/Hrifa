/**
 * Zero-overhead render probe for redraw-guard tests (M4b), following the `panelProbe.ts` pattern.
 * When no probe is installed (`probe === null`), `noteRender` is an immediate no-op.
 */
type RenderProbe = (id: string) => void;

let probe: RenderProbe | null = null;

/** Installs (or with null, removes) the render probe. */
export function setRenderProbe(next: RenderProbe | null): void {
  probe = next;
}

export function noteRender(id: string): void {
  probe?.(id);
}
