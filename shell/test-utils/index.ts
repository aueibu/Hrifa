import baseUserEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';

type SetupOptions = Parameters<typeof baseUserEvent.setup>[0];

const FAST_DEFAULTS: SetupOptions = {
  pointerEventsCheck: PointerEventsCheckLevel.Never,
};

const withDefaults = <T extends SetupOptions>(options?: T): T =>
  ({
    ...FAST_DEFAULTS,
    ...options,
  }) as T;

export * from '@testing-library/react';
export { render } from './render';
export { PointerEventsCheckLevel };
export const userEvent = {
  ...baseUserEvent,
  setup: (options?: SetupOptions) => baseUserEvent.setup(withDefaults(options)),
  clear: (element: Parameters<typeof baseUserEvent.clear>[0]) =>
    baseUserEvent.setup(FAST_DEFAULTS).clear(element),
  click: (
    element: Parameters<typeof baseUserEvent.click>[0],
    options?: Parameters<typeof baseUserEvent.click>[1]
  ) => baseUserEvent.click(element, withDefaults(options)),
  copy: (options?: Parameters<typeof baseUserEvent.copy>[0]) =>
    baseUserEvent.copy(withDefaults(options)),
  cut: (options?: Parameters<typeof baseUserEvent.cut>[0]) =>
    baseUserEvent.cut(withDefaults(options)),
  dblClick: (
    element: Parameters<typeof baseUserEvent.dblClick>[0],
    options?: Parameters<typeof baseUserEvent.dblClick>[1]
  ) => baseUserEvent.dblClick(element, withDefaults(options)),
  deselectOptions: (
    select: Parameters<typeof baseUserEvent.deselectOptions>[0],
    values: Parameters<typeof baseUserEvent.deselectOptions>[1],
    options?: Parameters<typeof baseUserEvent.deselectOptions>[2]
  ) => baseUserEvent.deselectOptions(select, values, withDefaults(options)),
  hover: (
    element: Parameters<typeof baseUserEvent.hover>[0],
    options?: Parameters<typeof baseUserEvent.hover>[1]
  ) => baseUserEvent.hover(element, withDefaults(options)),
  keyboard: (
    text: Parameters<typeof baseUserEvent.keyboard>[0],
    options?: Parameters<typeof baseUserEvent.keyboard>[1]
  ) => baseUserEvent.keyboard(text, withDefaults(options)),
  paste: (
    clipboardData?: Parameters<typeof baseUserEvent.paste>[0],
    options?: Parameters<typeof baseUserEvent.paste>[1]
  ) => baseUserEvent.paste(clipboardData, withDefaults(options)),
  pointer: (
    input: Parameters<typeof baseUserEvent.pointer>[0],
    options?: Parameters<typeof baseUserEvent.pointer>[1]
  ) => baseUserEvent.pointer(input, withDefaults(options)),
  selectOptions: (
    select: Parameters<typeof baseUserEvent.selectOptions>[0],
    values: Parameters<typeof baseUserEvent.selectOptions>[1],
    options?: Parameters<typeof baseUserEvent.selectOptions>[2]
  ) => baseUserEvent.selectOptions(select, values, withDefaults(options)),
  tab: (options?: Parameters<typeof baseUserEvent.tab>[0]) =>
    baseUserEvent.setup(FAST_DEFAULTS).tab(options),
  tripleClick: (
    element: Parameters<typeof baseUserEvent.tripleClick>[0],
    options?: Parameters<typeof baseUserEvent.tripleClick>[1]
  ) => baseUserEvent.tripleClick(element, withDefaults(options)),
  type: (
    element: Parameters<typeof baseUserEvent.type>[0],
    text: Parameters<typeof baseUserEvent.type>[1],
    options?: Parameters<typeof baseUserEvent.type>[2]
  ) => baseUserEvent.type(element, text, withDefaults(options)),
  unhover: (
    element: Parameters<typeof baseUserEvent.unhover>[0],
    options?: Parameters<typeof baseUserEvent.unhover>[1]
  ) => baseUserEvent.unhover(element, withDefaults(options)),
  upload: (
    element: Parameters<typeof baseUserEvent.upload>[0],
    fileOrFiles: Parameters<typeof baseUserEvent.upload>[1],
    options?: Parameters<typeof baseUserEvent.upload>[2]
  ) => baseUserEvent.upload(element, fileOrFiles, withDefaults(options)),
};
