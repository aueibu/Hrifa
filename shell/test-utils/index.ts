import baseUserEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';

type SetupOptions = Parameters<typeof baseUserEvent.setup>[0];

export * from '@testing-library/react';
export { render } from './render';
export { PointerEventsCheckLevel };
export const userEvent = {
  ...baseUserEvent,
  setup: (options?: SetupOptions) =>
    baseUserEvent.setup({
      pointerEventsCheck: PointerEventsCheckLevel.Never,
      ...options,
    }),
};
