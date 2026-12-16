import { useEffect, useId, useLayoutEffect, type ReactNode } from 'react';
import type { DensityMode } from './density';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface ActiveMount {
  id: string;
  density: DensityMode;
}

const activeMounts: ActiveMount[] = [];
let initialDocumentDensity: string | undefined;

function applyDocumentDensity(density: string | undefined): void {
  if (typeof document === 'undefined') {
    return;
  }
  const root = document.documentElement;
  if (density === undefined) {
    delete root.dataset.density;
  } else {
    root.dataset.density = density;
  }
}

export interface DensityScopeProps {
  /** Declared typography and spacing density tier for this route or surface. */
  density: DensityMode;
  /** Syncs `document.documentElement.dataset.density` so portals (menus, modals, tooltips) inherit it. */
  syncDocument?: boolean;
  children: ReactNode;
}

/**
 * Wraps a route or surface in its declared `[data-density="daw" | "general" | "reader"]` scope.
 * Uses `display: contents` so full-viewport flex/grid pages keep their exact layout box, and
 * coordinates `<html>` sync through an ordered mount stack so overlapping transitions or nested
 * scopes never clobber an active route's density.
 */
export function DensityScope({ density, syncDocument = true, children }: DensityScopeProps) {
  const mountId = useId();

  useIsomorphicLayoutEffect(() => {
    if (!syncDocument || typeof document === 'undefined') {
      return;
    }
    if (activeMounts.length === 0) {
      initialDocumentDensity = document.documentElement.dataset.density;
    }
    activeMounts.push({ id: mountId, density });
    applyDocumentDensity(density);

    return () => {
      const idx = activeMounts.findIndex((entry) => entry.id === mountId);
      if (idx !== -1) {
        activeMounts.splice(idx, 1);
      }
      if (activeMounts.length > 0) {
        applyDocumentDensity(activeMounts[activeMounts.length - 1].density);
      } else {
        applyDocumentDensity(initialDocumentDensity);
      }
    };
  }, [density, mountId, syncDocument]);

  return (
    <div data-density={density} style={{ display: 'contents' }}>
      {children}
    </div>
  );
}
