import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

let I;
beforeAll(async () => {
  await import('../content/insert.js');
  I = globalThis.SymbarInsert;
});

beforeEach(() => {
  document.body.innerHTML = `
    <input id="text" value="cafe">
    <input id="num" type="number">
    <input id="ro" value="x" readonly>
    <textarea id="ta">hello world</textarea>
    <div id="ce" contenteditable="true">Hello</div>
    <p id="plain">not editable</p>`;
});

const $ = (id) => document.getElementById(id);

describe('which boxes count as text boxes', () => {
  it('text inputs, textareas and contenteditable; not number, read-only or plain text', () => {
    expect(I.isEditable($('text'))).toBe(true);
    expect(I.isEditable($('ta'))).toBe(true);
    expect(I.isEditable($('ce'))).toBe(true);
    expect(I.isEditable($('num'))).toBe(false);
    expect(I.isEditable($('ro'))).toBe(false);
    expect(I.isEditable($('plain'))).toBe(false);
    expect(I.isEditable(null)).toBe(false);
  });
});

describe('insertText', () => {
  it('replaces the selection in an input and fires input', () => {
    const el = $('text');
    el.focus();
    el.setSelectionRange(4, 4);
    let inputs = 0;
    el.addEventListener('input', () => inputs++);
    expect(I.insertText(el, 'é')).toBe(true);
    expect(el.value).toBe('cafeé');
    expect(inputs).toBeGreaterThan(0);
  });

  it('types in the middle of a textarea', () => {
    const el = $('ta');
    el.focus();
    el.setSelectionRange(5, 5);
    I.insertText(el, 'ç');
    expect(el.value).toBe('helloç world');
  });

  it('types into contenteditable at the caret', () => {
    const el = $('ce');
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = document.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    expect(I.insertText(el, '→')).toBe(true);
    expect(el.textContent).toBe('Hello→');
  });

  it('refuses things that are not text boxes', () => {
    expect(I.insertText($('plain'), 'x')).toBe(false);
    expect(I.insertText($('num'), 'x')).toBe(false);
  });
});

describe('field tracker', () => {
  it('remembers the last box and its caret, and skips Symbar’s own UI', () => {
    const own = document.createElement('input');
    document.body.append(own);
    const tracker = I.createFieldTracker((n) => n === own);
    const ta = $('ta');
    ta.focus();
    ta.setSelectionRange(2, 2);
    ta.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    own.focus();
    own.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(tracker.field).toBe(ta);
    const back = tracker.restore();
    expect(back).toBe(ta);
    expect(document.activeElement).toBe(ta);
    expect(ta.selectionStart).toBe(2);
    tracker.stop();
  });

  it('puts the caret back in a contenteditable even if focusing moves it (Firefox does)', () => {
    const ce = $('ce');
    const own = document.createElement('input');
    document.body.append(own);
    const tracker = I.createFieldTracker((n) => n === own);
    ce.focus();
    ce.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    const end = document.createRange();
    end.selectNodeContents(ce);
    end.collapse(false);
    document.getSelection().removeAllRanges();
    document.getSelection().addRange(end);
    tracker.saveCaret();
    own.focus();
    // Like Firefox: focusing the box puts the caret at the start.
    ce.addEventListener('focus', () => {
      const start = document.createRange();
      start.setStart(ce.firstChild, 0);
      document.getSelection().removeAllRanges();
      document.getSelection().addRange(start);
      ce.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    tracker.restore();
    expect(I.insertText(ce, '!')).toBe(true);
    expect(ce.textContent).toBe('Hello!');
    tracker.stop();
  });

  it('typeOrCopy types into the remembered box when focus is elsewhere', async () => {
    const tracker = I.createFieldTracker(() => false);
    const el = $('text');
    el.focus();
    el.setSelectionRange(4, 4);
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    el.blur();
    expect(await I.typeOrCopy('é', tracker)).toBe('inserted');
    expect(el.value).toBe('cafeé');
    tracker.stop();
  });

  it('typeOrCopy copies when there is no box', async () => {
    const tracker = I.createFieldTracker(() => false);
    let copied = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (t) => { copied = t; } },
    });
    expect(await I.typeOrCopy('€', tracker)).toBe('copied');
    expect(copied).toBe('€');
    tracker.stop();
  });
});
