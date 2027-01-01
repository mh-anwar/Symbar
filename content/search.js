// Search over the symbol sets (content/symbols.js) by name, extra words or the
// symbol itself. Plain script shared by the toolbar, the quick popup and
// Settings: it only sets globalThis.SymbarSearch.
//
// Every word typed has to match. One-letter words match whole words only (so
// "e acute" finds é but not every name with an "e" in it); longer words match
// the start of a word ("arr" finds arrows). Accents are ignored in names, so
// "trema" and "tréma" both work. Typing the symbol itself finds it, in either
// case ("é" finds é and É).
(() => {
  if (globalThis.SymbarSearch) return;

  /** Lower case without accents: "Tréma" -> "trema". */
  function fold(text) {
    return String(text)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }

  function isAsciiWord(word) {
    return /^[a-z0-9]+$/.test(word);
  }

  /**
   * Score one item against the query words; 0 = no match. Higher is better:
   * the symbol itself, then common aliases, whole-word matches and prefixes.
   */
  function scoreItem(item, words) {
    const [symbol, name, extra, alias] = item;
    const nameWords = fold(name).split(/[\s-]+/).filter(Boolean);
    const extraWords = fold(extra || '').split(/\s+/).filter(Boolean);
    const all = nameWords.concat(extraWords);
    let score = 0;
    for (const raw of words) {
      if (raw.toLowerCase() === symbol.toLowerCase()) {
        score += raw === symbol ? 101 : 100;
        continue;
      }
      // A single symbol typed (é, →) only finds itself, not names with an "e".
      if ([...raw].length === 1 && !isAsciiWord(raw.toLowerCase())) return 0;
      const word = fold(raw);
      if (!isAsciiWord(word)) return 0;
      // Enter chooses the first result. Prefer "squared" (²) over "squared plus" (⊞).
      if (alias === word) score += 11;
      else if (nameWords.includes(word)) score += 10;
      else if (extraWords.includes(word)) score += 8;
      else if (word.length > 1 && (alias?.startsWith(word) || all.some((w) => w.startsWith(word)))) score += 3;
      else return 0;
    }
    return score;
  }

  /**
   * Matching items across all sets, best first, each symbol once.
   * Returns [{ symbol, name, set }].
   */
  function search(query, sets, limit = 80) {
    const words = String(query).normalize('NFC').replace(/([a-z0-9])-(?=[a-z0-9])/gi, '$1 ').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const seen = new Map();
    let order = 0;
    for (const set of sets) {
      for (const item of set.items) {
        if (seen.has(item[0])) continue;
        const score = scoreItem(item, words);
        if (score > 0) {
          seen.set(item[0], {
            symbol: item[0],
            name: item[1],
            set: set.label,
            score,
            order: order++,
          });
        }
      }
    }
    return [...seen.values()]
      .sort((a, b) => b.score - a.score || a.name.length - b.name.length || a.order - b.order)
      .slice(0, limit)
      .map(({ symbol, name, set }) => ({ symbol, name, set }));
  }

  /** The name of a symbol, from the first set that has it ('' if none). */
  function nameOf(symbol, sets) {
    for (const set of sets) {
      for (const item of set.items) if (item[0] === symbol) return item[1];
    }
    return '';
  }

  globalThis.SymbarSearch = { search, nameOf, fold };
})();
