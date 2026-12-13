import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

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

// Google Docs and Slides: the page is a canvas, and typing goes to a hidden
// contenteditable inside a same-origin iframe. This fake Docs takes text only
// through paste events (cancelling them, as Docs does) and keeps it in `typed`,
// standing in for the canvas.
function fakeDocs({ takesPaste = true, frameClass = 'docs-texteventtarget-iframe' } = {}) {
  const frame = document.createElement('iframe');
  frame.className = frameClass;
  frame.srcdoc = '<body><div contenteditable="true" role="textbox" aria-label="Document content"></div></body>';
  document.body.append(frame);
  const win = frame.contentWindow;
  const inner = frame.contentDocument;
  const box = inner.querySelector('[contenteditable]');
  // What browsers do and happy-dom doesn't: frameElement, and the iframe
  // being the page's active element while focus is inside it.
  Object.defineProperty(win, 'frameElement', { configurable: true, value: frame });
  let proto = document;
  while (!Object.getOwnPropertyDescriptor(proto, 'activeElement')) proto = Object.getPrototypeOf(proto);
  const realActive = Object.getOwnPropertyDescriptor(proto, 'activeElement');
  let inFrame = false;
  Object.defineProperty(document, 'activeElement', {
    configurable: true,
    get: () => (inFrame ? frame : realActive.get.call(document)),
  });
  // Focusing the box focuses its frame, even if the box was its document's
  // active element already.
  const focusBox = box.focus.bind(box);
  box.focus = (opts) => {
    realActive.get.call(document)?.blur?.();
    focusBox(opts);
    inFrame = true;
  };
  document.addEventListener('focusin', () => {
    inFrame = false;
  });
  const docs = { frame, box, typed: '', pastes: 0 };
  if (takesPaste) {
    box.addEventListener('paste', (e) => {
      docs.pastes++;
      docs.typed += e.clipboardData.getData('text/plain');
      e.preventDefault();
    });
  }
  docs.focus = () => box.focus();
  docs.cleanup = () => {
    delete document.activeElement;
    frame.remove();
  };
  return docs;
}

describe('Google Docs', () => {
  let docs;
  afterEach(() => docs?.cleanup());

  it('types through a paste event, not into the hidden box', () => {
    docs = fakeDocs();
    docs.focus();
    expect(I.isDocsTextTarget(docs.box)).toBe(true);
    expect(I.isDocsTextTarget($('ce'))).toBe(false);
    expect(I.insertText(docs.box, 'é')).toBe(true);
    expect(I.insertText(docs.box, '→ ok')).toBe(true);
    expect(docs.typed).toBe('é→ ok');
    expect(docs.box.textContent).toBe('');
  });

  it('finds the Docs box when focus is in its iframe', () => {
    docs = fakeDocs();
    docs.focus();
    expect(document.activeElement).toBe(docs.frame);
    const { el, blocked } = I.deepActiveElement();
    expect(blocked).toBe(false);
    expect(el).toBe(docs.box);
  });

  it('types into Docs after focus moved to the panel, and gives focus back', async () => {
    docs = fakeDocs();
    const own = document.createElement('input');
    document.body.append(own);
    docs.focus();
    // The panel opens and notes the Docs box, then its search box takes focus.
    const tracker = I.createFieldTracker((n) => n === own);
    tracker.captureNow();
    own.focus();
    expect(document.activeElement).toBe(own);
    expect(await I.typeOrCopy('ç', tracker)).toBe('inserted');
    expect(docs.typed).toBe('ç');
    expect(document.activeElement).toBe(docs.frame);
    expect(docs.frame.contentDocument.activeElement).toBe(docs.box);
    // Esc: back to the document.
    own.focus();
    expect(tracker.restore()).toBe(docs.box);
    expect(document.activeElement).toBe(docs.frame);
    tracker.stop();
    own.remove();
  });

  it('copies instead when Docs does not take the paste', async () => {
    docs = fakeDocs({ takesPaste: false });
    docs.focus();
    let copied = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (t) => { copied = t; } },
    });
    const tracker = I.createFieldTracker(() => false);
    expect(I.insertText(docs.box, '€')).toBe(false);
    expect(await I.typeOrCopy('€', tracker)).toBe('copied');
    expect(copied).toBe('€');
    expect(docs.box.textContent).toBe('');
    tracker.stop();
  });

  it('other same-site frames still get normal typing', () => {
    docs = fakeDocs({ frameClass: 'editor-frame' });
    docs.focus();
    expect(I.isDocsTextTarget(docs.box)).toBe(false);
    expect(I.insertText(docs.box, 'ñ')).toBe(true);
    expect(docs.box.textContent).toBe('ñ');
    expect(docs.pastes).toBe(0);
  });
});
