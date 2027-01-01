import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

it('reopens the practice panel and inserts the first search result at the caret', async () => {
  const html = readFileSync('welcome/welcome.html', 'utf8');
  const page = new DOMParser().parseFromString(html.slice(html.indexOf('<body')), 'text/html');
  document.body.replaceChildren(...page.body.childNodes);
  chrome.tabs = { getCurrent: async () => ({ id: 1 }) };
  chrome.runtime.onMessage = { addListener: vi.fn() };
  chrome.runtime.sendMessage = vi.fn(async () => false);
  chrome.commands = { getAll: async () => [] };

  // Inspect the real panel without exposing its closed shadow root in production.
  const attach = vi.spyOn(Element.prototype, 'attachShadow');
  await import('../content/symbols.js');
  await import('../content/search.js');
  await import('../content/insert.js');
  await import('../content/toolbar-style.js');
  await import('../content/toolbar.js');
  await import('../welcome/welcome.js');
  await vi.waitFor(() => expect(SymbarToolbar.isOpen()).toBe(true));
  expect(document.getElementById('set_key').hidden).toBe(false);
  const firstPanel = attach.mock.results.at(-1).value;
  firstPanel.querySelector('[aria-label="Menu"]').click();
  firstPanel.querySelector('[aria-label="Close Symbar"]').click();
  expect(SymbarToolbar.isOpen()).toBe(false);

  const box = document.getElementById('try_box');
  expect(document.activeElement).toBe(box);
  box.value = 'caf!';
  box.setSelectionRange(3, 3);
  document.getElementById('search_symbols').click();
  await vi.waitFor(() => expect(SymbarToolbar.isOpen()).toBe(true));
  const panel = attach.mock.results.at(-1).value;
  const input = panel.querySelector('input');
  expect(panel.activeElement).toBe(input);
  input.value = 'e acute';
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  await vi.waitFor(() => expect(box.value).toBe('café!'));
  box.setSelectionRange(4, 4);
  document.dispatchEvent(new Event('selectionchange'));
  input.focus();
  input.value = 'squared';
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  await vi.waitFor(() => expect(box.value).toBe('café²!'));

  // A single Esc should leave a search and restore the original insertion point.
  box.setSelectionRange(3, 5);
  document.dispatchEvent(new Event('selectionchange'));
  input.focus();
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(SymbarToolbar.isOpen()).toBe(false);
  expect(document.activeElement).toBe(box);
  expect(box.selectionStart).toBe(3);
  expect(box.selectionEnd).toBe(5);
  attach.mockRestore();
});
