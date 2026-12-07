import { render as testingLibraryRender } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  Drawer,
  MantineProvider,
  Menu,
  Modal,
  Popover,
  Tooltip,
  mergeMantineTheme,
} from '@mantine/core';
import { theme } from '../src/theme';

const zeroTransition = { defaultProps: { transitionProps: { duration: 0 } } };

const testTheme = mergeMantineTheme(theme, {
  components: {
    Drawer: Drawer.extend(zeroTransition),
    Menu: Menu.extend(zeroTransition),
    Modal: Modal.extend(zeroTransition),
    Popover: Popover.extend(zeroTransition),
    Tooltip: Tooltip.extend(zeroTransition),
  },
});

export function render(ui: React.ReactNode) {
  return testingLibraryRender(ui, {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <MantineProvider
        theme={testTheme}
        env="test"
        withCssVariables={false}
        withGlobalClasses={false}
      >
        <MemoryRouter>{children}</MemoryRouter>
      </MantineProvider>
    ),
  });
}
