import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  globalThis.SymbarToolbar?.close();
  vi.restoreAllMocks();
});

it('does not show a delayed copy notice in a different panel', async () => {
  await import('../content/symbols.js');
  await import('../content/search.js');
  await import('../content/insert.js');
  await import('../content/toolbar-style.js');
  await import('../content/toolbar.js');
  const attach = vi.spyOn(Element.prototype, 'attachShadow');
  const copy = Promise.withResolvers();
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockReturnValueOnce(copy.promise);
  await SymbarToolbar.open({ via: 'welcome' });
  attach.mock.results.at(-1).value.querySelector('.sym').click();
  expect(write).toHaveBeenCalledOnce();
  SymbarToolbar.close();
  await SymbarToolbar.open({ via: 'welcome' });
  const footer = attach.mock.results.at(-1).value.querySelector('.foot');
  const initial = footer.textContent;
  copy.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(footer.textContent).toBe(initial);
});
