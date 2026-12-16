import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { createBrowserRouter, RouterProvider, type RouteObject } from 'react-router-dom';
import { NotFoundPage } from './pages/NotFound.page';
import type { DensityMode } from './theme/density';
import { DensityScope } from './theme/DensityScope';

function lazyPage<T extends object, K extends keyof T & string>(
  loader: () => Promise<T>,
  exportName: K
) {
  const LazyComponent = lazy(async () => {
    const mod = await loader();
    return { default: mod[exportName] as ComponentType };
  });
  return (
    <Suspense fallback={null}>
      <LazyComponent />
    </Suspense>
  );
}

function lazyScaleExplorer() {
  const LazyScaleExplorer = lazy(async () => {
    const [{ ScaleExplorerPage }, { AudioEngineProvider }] = await Promise.all([
      import('./pages/ScaleExplorer.page'),
      import('./pages/composition-workbench/audio/AudioEngineProvider'),
    ]);
    return {
      default: function ScaleExplorerRoute() {
        return (
          <AudioEngineProvider>
            <ScaleExplorerPage />
          </AudioEngineProvider>
        );
      },
    };
  });
  return (
    <Suspense fallback={null}>
      <LazyScaleExplorer />
    </Suspense>
  );
}

const notFoundElement = (
  <DensityScope density="reader">
    <NotFoundPage />
  </DensityScope>
);

/**
 * Every shell route MUST declare an explicit `DensityMode` (`GOVERNANCE-23`).
 * Enforced by TypeScript here and mechanically audited across every `src/pages/*.page.tsx`
 * by `scripts/density-guard.mjs` (`[route-density]`).
 */
function densityRoute(
  path: string,
  density: DensityMode,
  element: ReactNode,
  withErrorBoundary = true
): RouteObject {
  const wrapped = <DensityScope density={density}>{element}</DensityScope>;
  return withErrorBoundary
    ? { path, element: wrapped, errorElement: notFoundElement }
    : { path, element: wrapped };
}

const router = createBrowserRouter(
  [
    densityRoute(
      '/',
      'general',
      lazyPage(() => import('./pages/Home.page'), 'HomePage')
    ),
    densityRoute(
      '/username-seeds',
      'general',
      lazyPage(() => import('./pages/UsernameSeeds.page'), 'UsernameSeedsPage')
    ),
    densityRoute(
      '/interval-placement',
      'daw',
      lazyPage(() => import('./pages/IntervalPlacement.page'), 'IntervalPlacementPage')
    ),
    densityRoute(
      '/composition-workbench',
      'daw',
      lazyPage(() => import('./pages/CompositionWorkbench.page'), 'CompositionWorkbenchPage')
    ),
    densityRoute(
      '/point-construction',
      'daw',
      lazyPage(() => import('./pages/PointConstruction.page'), 'PointConstructionPage')
    ),
    densityRoute(
      '/radial-growth-tree',
      'daw',
      lazyPage(() => import('./pages/RadialGrowthTree.page'), 'RadialGrowthTreePage')
    ),
    densityRoute(
      '/segment-tangent-construction',
      'daw',
      lazyPage(
        () => import('./pages/SegmentTangentConstruction.page'),
        'SegmentTangentConstructionPage'
      )
    ),
    densityRoute(
      '/theme',
      'general',
      lazyPage(() => import('./pages/ThemeEditor.page'), 'ThemeEditorPage')
    ),
    densityRoute(
      '/ui',
      'daw',
      lazyPage(() => import('./pages/UiShowcase.page'), 'UiShowcasePage')
    ),
    densityRoute('/scale-explorer', 'daw', lazyScaleExplorer()),
    densityRoute(
      '/raga-explorer',
      'daw',
      lazyPage(() => import('./pages/RagaExplorer.page'), 'RagaExplorerPage')
    ),
    densityRoute(
      '/harmonic-field-lab',
      'daw',
      lazyPage(() => import('./pages/HarmonicFieldLab.page'), 'HarmonicFieldLabPage')
    ),
    densityRoute(
      '/affine-focus',
      'daw',
      lazyPage(() => import('./pages/AffineFocus.page'), 'AffineFocusPage')
    ),
    densityRoute(
      '/onfinthes',
      'daw',
      lazyPage(() => import('./pages/Onfinthes.page'), 'OnfinthesPage')
    ),
    densityRoute('*', 'reader', <NotFoundPage />, false),
  ],
  {
    basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/',
  }
);

export function Router() {
  return <RouterProvider router={router} />;
}
