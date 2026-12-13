// Styles for the toolbar and the quick popup. They live in a closed shadow
// root, so the page's CSS can't reach them and they can't leak out. Plain
// script; sets globalThis.SymbarStyle.
globalThis.SymbarStyle ??= `
:host {
  all: initial;
}
* {
  box-sizing: border-box;
}
.wrap {
  --bg: #fbfbf9;
  --fg: #222;
  --muted: #696964;
  --line: #d5d5cf;
  --key: #fff;
  --key-hover: #efefea;
  --focus: #2f62c8;
  font: 13px/1.35 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  color: var(--fg);
  -webkit-font-smoothing: antialiased;
}
.wrap.dark {
  --bg: #1d1d1d;
  --fg: #e8e8e6;
  --muted: #a3a39e;
  --line: #3b3b3b;
  --key: #272727;
  --key-hover: #333;
  --focus: #8fb0f0;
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
:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
[hidden] {
  display: none !important;
}

/* ---- the bar ---- */
.bar {
  background: var(--bg);
  border-top: 1px solid var(--line);
  box-shadow: 0 -1px 6px rgba(0, 0, 0, 0.08);
  padding: 8px 12px 6px;
}
.top {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0 2px;
  flex: 1 1 320px;
  min-width: 0;
}
.tab {
  background: none;
  border: 0;
  border-bottom: 2px solid transparent;
  padding: 4px 7px 3px;
  white-space: nowrap;
  color: var(--muted);
}
.tab:hover {
  color: var(--fg);
}
.tab[aria-selected='true'] {
  color: var(--fg);
  border-bottom-color: var(--fg);
}
.search {
  width: 210px;
  max-width: 100%;
  height: 28px;
  padding: 3px 8px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--key);
}
.search::placeholder {
  color: var(--muted);
}
.actions {
  display: flex;
  gap: 4px;
}
.act {
  height: 28px;
  padding: 0 9px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--key);
}
.act:hover {
  background: var(--key-hover);
}
.act.x {
  font-size: 17px;
  line-height: 1;
  padding: 0 8px;
}

/* ---- symbols ---- */
.grid {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 4px;
  margin-top: 8px;
  min-height: 40px;
  max-height: var(--grid-max, 22vh);
  overflow-y: auto;
  scrollbar-width: thin;
}
.sym {
  min-width: 36px;
  height: 36px;
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--key);
  font-size: 18px;
  line-height: 1;
  font-family: system-ui, 'Segoe UI Symbol', 'Noto Sans', 'Noto Sans Math', sans-serif;
}
.sym.text {
  font-size: 14px;
}
.sym:hover {
  background: var(--key-hover);
}
.sym.done {
  background: var(--key-hover);
  border-color: var(--fg);
}
.empty {
  color: var(--muted);
  padding: 8px 2px;
}
.empty button {
  background: none;
  border: 0;
  padding: 0;
  text-decoration: underline;
}
.foot {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 6px;
  color: var(--muted);
  font-size: 12px;
  min-height: 16px;
}
.status {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.status b {
  color: var(--fg);
  font-weight: 600;
  font-size: 14px;
  margin-right: 4px;
}
.hint {
  white-space: nowrap;
}

/* ---- minimized ---- */
.mini {
  position: fixed;
  right: 14px;
  bottom: 14px;
  display: flex;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--bg);
  box-shadow: 0 1px 5px rgba(0, 0, 0, 0.15);
}
.mini button {
  background: none;
  border: 0;
  padding: 6px 10px;
}
.mini button + button {
  border-left: 1px solid var(--line);
}
.mini button:hover {
  background: var(--key-hover);
}

/* ---- quick popup ---- */
.pop {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  max-width: 320px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--bg);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}
.pop .sym {
  min-width: 30px;
  height: 30px;
  font-size: 16px;
}

@media (max-width: 640px) {
  .search {
    width: 100%;
    order: 3;
  }
  .hint {
    display: none;
  }
}
`;
