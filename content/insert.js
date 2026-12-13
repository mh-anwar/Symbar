// Typing a symbol into whatever text box the user was in. Plain script shared
// by the toolbar and the quick popup; it only sets globalThis.SymbarInsert.
//
// insertText goes through document.execCommand('insertText') first: it is the
// one way that behaves like real typing everywhere (undo works, and React, Vue,
// Gmail, Notion and friends see a normal input event). If the browser refuses,
// it falls back to editing the value or the selection directly and firing an
// input event. Nothing here reads what is in the box beyond the caret position.
//
// Google Docs and Slides are the exception: see isDocsTextTarget below.
(() => {
  if (globalThis.SymbarInsert) return;

  // Input types you can type a symbol into. Not number, date, color, etc.
  const TEXT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'password', '']);

  // Tag names rather than instanceof: the element may be in another frame.
  function isTextInput(el) {
    return el.tagName === 'INPUT' && TEXT_TYPES.has((el.getAttribute('type') || '').toLowerCase());
  }

  function isTextArea(el) {
    return el.tagName === 'TEXTAREA';
  }

  /** A box the user can type into right now. */
  function isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    if (isTextInput(el) || isTextArea(el)) return !el.disabled && !el.readOnly;
    return el.isContentEditable === true;
  }

  /**
   * The focused element, looking inside open shadow roots and same-origin
   * iframes. `blocked` is true when focus is in an iframe we can't look into
   * (another site's frame), where only copy and paste can help.
   */
  function deepActiveElement(doc = document) {
    let el = doc.activeElement;
    for (let i = 0; el && i < 20; i++) {
      if (el.shadowRoot?.activeElement) {
        el = el.shadowRoot.activeElement;
        continue;
      }
      if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
        let inner = null;
        try {
          inner = el.contentDocument;
        } catch {
          inner = null;
        }
        if (!inner) return { el: null, blocked: true };
        el = inner.activeElement;
        continue;
      }
      break;
    }
    return { el: el || null, blocked: false };
  }

  /**
   * Google Docs and Slides draw the document on a canvas and take typing from
   * a hidden contenteditable inside an iframe with this class (same origin as
   * the page). Text put into that box with execCommand never reaches the
   * document, and Docs keeps its own cursor, so the box's DOM selection means
   * nothing. Docs does handle a paste event on it, at its own cursor.
   */
  function isDocsTextTarget(el) {
    try {
      const frame = el?.ownerDocument?.defaultView?.frameElement;
      return !!frame && frame.classList.contains('docs-texteventtarget-iframe');
    } catch {
      return false;
    }
  }

  /**
   * Hand `text` to Docs as a paste. Docs cancels the event when it takes the
   * text, so an event nobody cancelled means nothing was typed. The real
   * clipboard isn't touched.
   */
  function pasteIntoDocs(el, text) {
    const view = el.ownerDocument.defaultView;
    let event;
    try {
      const data = new view.DataTransfer();
      data.setData('text/plain', text);
      // Firefox ignores clipboardData here and builds it from dataType and data.
      event = new view.ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        composed: true,
        clipboardData: data,
        dataType: 'text/plain',
        data: text,
      });
    } catch {
      return false;
    }
    if (event.clipboardData?.getData('text/plain') !== text) return false;
    return el.dispatchEvent(event) === false;
  }

  function fireInput(el, text) {
    const view = el.ownerDocument.defaultView || globalThis;
    let event;
    try {
      event = new view.InputEvent('input', {
        bubbles: true,
        inputType: 'insertText',
        data: text,
      });
    } catch {
      event = new view.Event('input', { bubbles: true });
    }
    el.dispatchEvent(event);
  }

  /** Fallback for inputs and textareas: replace the selection in the value. */
  function insertIntoValue(el, text) {
    let start = null;
    let end = null;
    try {
      start = el.selectionStart;
      end = el.selectionEnd;
    } catch {
      // email inputs have no selection API in some browsers
    }
    if (typeof start === 'number' && typeof end === 'number') {
      el.setRangeText(text, start, end, 'end');
    } else {
      el.value += text;
    }
    fireInput(el, text);
    return true;
  }

  /** Fallback for contenteditable: put a text node at the selection. */
  function insertIntoEditable(el, text) {
    const doc = el.ownerDocument;
    const sel = doc.getSelection();
    let range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
    if (!range || !el.contains(range.commonAncestorContainer)) {
      range = doc.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
    }
    range.deleteContents();
    const node = doc.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(range);
    fireInput(el, text);
    return true;
  }

  /**
   * Type `text` into `el`, which should already have focus. Returns true if
   * it went in.
   */
  function insertText(el, text) {
    if (!isEditable(el)) return false;
    if (isDocsTextTarget(el)) return pasteIntoDocs(el, text);
    const doc = el.ownerDocument;
    const before = isTextInput(el) || isTextArea(el) ? el.value : null;
    let ok = false;
    try {
      ok = doc.execCommand('insertText', false, text);
    } catch {
      ok = false;
    }
    // Some browsers say yes without doing anything (or the page cancelled it).
    if (ok && before !== null && el.value === before) ok = false;
    if (ok) return true;
    try {
      return isTextInput(el) || isTextArea(el)
        ? insertIntoValue(el, text)
        : insertIntoEditable(el, text);
    } catch {
      return false;
    }
  }

  /**
   * Remembers the last text box the user was in (and where the caret was), so
   * a symbol can still go there after focus moved to the toolbar's search box.
   * `isOwn(node)` says whether a node belongs to Symbar's own UI.
   */
  function createFieldTracker(isOwn) {
    let field = null;
    let range = null;
    let selection = null;

    const remember = (el) => {
      if (!isEditable(el) || isOwn(el)) return;
      field = el;
      saveCaret();
    };

    function saveCaret() {
      if (!field) return;
      if (isTextInput(field) || isTextArea(field)) {
        try {
          if (typeof field.selectionStart === 'number') {
            selection = [field.selectionStart, field.selectionEnd];
          }
        } catch {
          selection = null;
        }
        return;
      }
      const sel = field.ownerDocument.getSelection();
      if (sel && sel.rangeCount) {
        const r = sel.getRangeAt(0);
        if (field.contains(r.commonAncestorContainer)) range = r.cloneRange();
      }
    }

    const onFocusIn = (e) => remember(e.composedPath ? e.composedPath()[0] : e.target);
    const onSelection = () => {
      const { el } = deepActiveElement();
      if (el && el === field) saveCaret();
    };
    // Focus moving into an iframe only shows up as the window losing focus.
    const onBlur = () => {
      setTimeout(() => {
        const { el } = deepActiveElement();
        if (el) remember(el);
      }, 0);
    };

    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('selectionchange', onSelection, true);
    document.addEventListener('keyup', onSelection, true);
    window.addEventListener('blur', onBlur);

    return {
      isOwn,
      /** Note the box focused right now (when the toolbar opens). */
      captureNow() {
        const { el } = deepActiveElement();
        if (el) remember(el);
      },
      /** The remembered box, if it is still on the page and editable. */
      get field() {
        return field && field.isConnected && isEditable(field) ? field : null;
      },
      /** Focus the remembered box and put the caret back where it was. */
      restore() {
        const el = this.field;
        if (!el) return null;
        // Copy first: focusing fires focusin, which saves the caret again, and
        // Firefox has already moved it to the start of a contenteditable then.
        const savedRange = range;
        const savedSelection = selection;
        try {
          el.focus({ preventScroll: true });
        } catch {
          return null;
        }
        // Docs keeps its own cursor; the selection in its hidden box is not it.
        if (isDocsTextTarget(el)) return el;
        try {
          if (savedSelection && (isTextInput(el) || isTextArea(el))) {
            el.setSelectionRange(savedSelection[0], savedSelection[1]);
          } else if (savedRange && el.contains(savedRange.commonAncestorContainer)) {
            const sel = el.ownerDocument.getSelection();
            sel.removeAllRanges();
            sel.addRange(savedRange);
          }
          range = savedRange;
          selection = savedSelection;
        } catch {
          // caret stays where focus() put it
        }
        return el;
      },
      saveCaret,
      stop() {
        document.removeEventListener('focusin', onFocusIn, true);
        document.removeEventListener('selectionchange', onSelection, true);
        document.removeEventListener('keyup', onSelection, true);
        window.removeEventListener('blur', onBlur);
        field = null;
        range = null;
        selection = null;
      },
    };
  }

  /**
   * Put `text` where the user was typing. Returns 'inserted', 'copied' (no box
   * to type into, or one we can't reach, so it went to the clipboard) or
   * 'failed'.
   */
  async function typeOrCopy(text, tracker) {
    const { el: active, blocked } = deepActiveElement();
    let target = null;
    if (active && isEditable(active) && !tracker.isOwn?.(active)) target = active;
    if (!target && !blocked) target = tracker.restore();
    if (target && insertText(target, text)) {
      tracker.saveCaret();
      return 'inserted';
    }
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      return 'failed';
    }
  }

  globalThis.SymbarInsert = {
    isEditable,
    isDocsTextTarget,
    deepActiveElement,
    insertText,
    createFieldTracker,
    typeOrCopy,
  };
})();
