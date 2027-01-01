import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('respects Escape during a pending quick popup and clears the old field on focus changes', async () => {
  await import('../content/insert.js');
  await import('../content/popup.js');
  vi.useFakeTimers();
  const first = document.createElement('input');
  const second = document.createElement('input');
  document.body.append(first, second);
  const settings = { popup_enabled: true, recently_used: ['é'] };
  const pending = Promise.withResolvers();
  const get = vi.spyOn(chrome.storage.sync, 'get').mockResolvedValue(settings).mockReturnValueOnce(pending.promise);
  first.focus();
  await vi.advanceTimersByTimeAsync(250);
  expect(get).toHaveBeenCalledOnce();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  pending.resolve(settings);
  await vi.advanceTimersByTimeAsync(0);
  expect(document.querySelector('symbar-popup')).toBeNull();

  second.focus();
  await vi.advanceTimersByTimeAsync(250);
  const popup = document.querySelector('symbar-popup');
  expect(popup.style.display).toBe('block');
  first.focus();
  expect(popup.style.display).toBe('none');
  await vi.advanceTimersByTimeAsync(250);
  expect(popup.style.display).toBe('block');
});
