// Styles for the Symbar panel and the quick popup. They live in a closed
// shadow root, so the page's CSS can't reach them and they can't leak out.
// Plain script; sets globalThis.SymbarStyle.
globalThis.SymbarStyle ??= `
:host {
  all: initial;
}
* {
  box-sizing: border-box;
}
.wrap {
  --bg: #fff;
  --fg: #1f1f1e;
  --muted: #6c6c67;
  --line: #dadad6;
  --key: #f5f5f3;
  --key-line: #e4e4e0;
  --key-hover: #ebebe7;
  --accent: #2b5fc7;
  --typed: #dfe7f7;
  --shadow: 0 6px 20px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.08);
  color-scheme: light;
  font: 13px/1.4 system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif;
  color: var(--fg);
  -webkit-font-smoothing: antialiased;
}
.wrap.dark {
  --bg: #242424;
  --fg: #ececea;
  --muted: #a3a39e;
  --line: #3b3b3b;
  --key: #2e2e2e;
  --key-line: #393939;
  --key-hover: #383838;
  --accent: #8fb0f0;
  --typed: #33415c;
  --shadow: 0 6px 20px rgba(0, 0, 0, 0.45), 0 1px 3px rgba(0, 0, 0, 0.3);
  color-scheme: dark;
}
button,
input {
  font: inherit;
  color: inherit;
  margin: 0;
}
button {
  cursor: pointer;
}
:focus {
  outline: none;
}
:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
[hidden] {
  display: none !important;
}

/* ---- panel ---- */
.panel {
  position: relative;
  width: 372px;
  height: 340px;
  display: flex;
  flex-direction: column;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 10px;
  box-shadow: var(--shadow);
  overflow: hidden;
  cursor: default;
}
.panel.dragging {
  cursor: grabbing;
  user-select: none;
}
.head {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 6px 6px 8px;
  cursor: grab;
}
.search {
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--bg);
  font-size: 14px;
  cursor: text;
}
.search::placeholder {
  color: var(--muted);
}
.search:focus-visible {
  outline-offset: -1px;
  border-color: var(--accent);
}
.search::-webkit-search-cancel-button {
  display: none;
}
.icon {
  flex: none;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--muted);
}
.icon:hover,
.icon[aria-expanded='true'] {
  background: var(--key-hover);
  color: var(--fg);
}
.icon svg {
  display: block;
}

/* ---- menu ---- */
.menu {
  position: absolute;
  top: 44px;
  right: 8px;
  z-index: 2;
  min-width: 176px;
  padding: 4px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: var(--shadow);
}
.menu button {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 5px;
  background: none;
  text-align: left;
  font-size: 13px;
}
.menu button:hover,
.menu button:focus-visible {
  background: var(--key-hover);
  outline: none;
}
.menu .tick {
  width: 14px;
  flex: none;
  color: var(--accent);
}
.menu .label {
  padding: 6px 8px 2px;
  color: var(--muted);
  font-size: 12px;
}
.menu hr {
  border: 0;
  border-top: 1px solid var(--line);
  margin: 4px 2px;
}

/* ---- categories ---- */
.cats {
  display: flex;
  gap: 2px;
  padding: 0 8px;
  overflow-x: auto;
  scrollbar-width: none;
  border-bottom: 1px solid var(--line);
  flex: none;
}
.cats::-webkit-scrollbar {
  display: none;
}
.cat {
  flex: none;
  padding: 7px 7px 6px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--muted);
  white-space: nowrap;
  font-size: 13px;
}
.cat:hover {
  color: var(--fg);
}
.cat[aria-selected='true'] {
  color: var(--fg);
  font-weight: 600;
  border-bottom-color: var(--fg);
}
.cat:focus-visible {
  outline-offset: -2px;
}

/* ---- keys ---- */
.grid {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  /* Columns stretch to fill the row, so there's no ragged gap on the right. */
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(37px, 1fr));
  align-content: start;
  gap: 6px;
  padding: 8px;
  scrollbar-width: thin;
}
.sym {
  min-width: 37px;
  height: 37px;
  padding: 0 7px;
  border: 1px solid var(--key-line);
  border-radius: 6px;
  background: var(--key);
  font-size: 19px;
  line-height: 1;
  font-family: system-ui, -apple-system, 'Segoe UI', 'Segoe UI Symbol', 'Noto Sans', 'Noto Sans Math',
    sans-serif;
  transition: background-color 0.4s, border-color 0.4s;
}
.sym.text {
  font-size: 14px;
  grid-column: span 2;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sym.long {
  grid-column: span 4;
}
.grid .empty {
  grid-column: 1 / -1;
}
.sym:hover {
  background: var(--key-hover);
}
.sym.typed {
  background: var(--typed);
  border-color: var(--accent);
  transition: none;
}
.empty {
  margin: 6px 2px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}
.empty button {
  border: 0;
  padding: 0;
  background: none;
  color: var(--fg);
  text-decoration: underline;
}
.ask {
  flex: none;
  height: 30px;
  padding: 0 4px 0 12px;
  display: flex;
  align-items: center;
  gap: 10px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
}
.ask .answer {
  border: 0;
  padding: 0;
  background: none;
  color: var(--fg);
  text-decoration: underline;
}
.ask .icon {
  width: 24px;
  height: 24px;
  margin-left: auto;
}
.foot {
  flex: none;
  height: 30px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: grab;
}
.foot b {
  color: var(--fg);
  font-weight: 500;
  font-size: 15px;
}

/* ---- minimised ---- */
.mini {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--bg);
  box-shadow: var(--shadow);
  font-size: 13px;
}
.mini:hover {
  background: var(--key-hover);
}
.mini span {
  font-size: 16px;
}

/* ---- quick popup ---- */
.pop {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  max-width: 300px;
  padding: 5px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--bg);
  box-shadow: var(--shadow);
}
.pop .sym {
  min-width: 32px;
  height: 32px;
  padding: 0 6px;
  font-size: 17px;
}
.pop .sym.text {
  font-size: 13px;
}
`;
