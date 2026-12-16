import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DensityScope } from './DensityScope';

describe('DensityScope', () => {
  afterEach(() => {
    delete document.documentElement.dataset.density;
  });

  it('keeps html[data-density] intact when overlapping same-density scopes unmount out of order', () => {
    const first = render(
      <DensityScope density="daw">
        <span>first</span>
      </DensityScope>
    );
    expect(document.documentElement.dataset.density).toBe('daw');

    const second = render(
      <DensityScope density="daw">
        <span>second</span>
      </DensityScope>
    );
    expect(document.documentElement.dataset.density).toBe('daw');

    first.unmount();
    expect(document.documentElement.dataset.density).toBe('daw');

    second.unmount();
    expect(document.documentElement.dataset.density).toBeUndefined();
  });

  it('restores initial density cleanly when different-density scopes unmount out of order', () => {
    const a = render(
      <DensityScope density="general">
        <span>a</span>
      </DensityScope>
    );
    expect(document.documentElement.dataset.density).toBe('general');

    const b = render(
      <DensityScope density="daw">
        <span>b</span>
      </DensityScope>
    );
    expect(document.documentElement.dataset.density).toBe('daw');

    // Outgoing route A unmounts after incoming route B mounted.
    a.unmount();
    expect(document.documentElement.dataset.density).toBe('daw');

    // Route B unmounts: must NOT resurrect already-unmounted A ('general').
    b.unmount();
    expect(document.documentElement.dataset.density).toBeUndefined();
  });

  it('allows nested local scopes with syncDocument={false} without mutating html', () => {
    document.documentElement.dataset.density = 'general';
    const { container, unmount } = render(
      <DensityScope density="daw" syncDocument={false}>
        <span>local</span>
      </DensityScope>
    );
    expect(container.querySelector('[data-density="daw"]')).not.toBeNull();
    expect(document.documentElement.dataset.density).toBe('general');
    unmount();
    expect(document.documentElement.dataset.density).toBe('general');
  });
});
