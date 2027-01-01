import { beforeAll, describe, expect, it } from 'vitest';

let search;
let SETS;
beforeAll(async () => {
  await import('../content/symbols.js');
  await import('../content/search.js');
  SETS = globalThis.SymbarSymbols;
  search = (q, limit) => globalThis.SymbarSearch.search(q, SETS, limit).map((r) => r.symbol);
});

describe('symbol sets', () => {
  it('every item has a symbol and a name, and no set repeats a symbol', () => {
    for (const set of SETS) {
      expect(set.items.length).toBeGreaterThan(0);
      const seen = new Set();
      for (const [symbol, name] of set.items) {
        expect(symbol).toBeTruthy();
        expect(name).toBeTruthy();
        expect(seen.has(symbol)).toBe(false);
        seen.add(symbol);
      }
    }
  });

  it('French has lower case letters, not just capitals (2.0 only had capitals)', () => {
    const french = SETS.find((s) => s.id === 'french').items.map((i) => i[0]).join('');
    for (const ch of 'éèêëàâçîïôùûüœ') expect(french).toContain(ch);
  });

  it('has superscript digits and the dashes people ask for', () => {
    const all = SETS.flatMap((s) => s.items.map((i) => i[0]));
    for (const ch of ['²', '³', '₂', '—', '–', '°']) expect(all).toContain(ch);
  });
});

describe('search', () => {
  it('finds a letter by plain words: "e acute"', () => {
    expect(search('e acute').slice(0, 2)).toEqual(['é', 'É']);
  });

  it('one-letter words match whole words only', () => {
    // 2.0 matched every name containing an "e" anywhere.
    expect(search('e grave')).toEqual(['è', 'È']);
  });

  it('matches the start of longer words', () => {
    const arrows = search('arr', 200);
    expect(arrows).toContain('→');
    expect(arrows).toContain('←');
  });

  it('ignores accents in names and finds French and German words', () => {
    expect(search('tréma')).toContain('ë');
    expect(search('trema')).toContain('ë');
    expect(search('umlaut')).toContain('ö');
    expect(search('cedille')).toContain('ç');
  });

  it('typing the symbol finds it in either case, without unrelated matches', () => {
    expect(search('é')).toEqual(['é', 'É']);
    expect(search('É')).toEqual(['É', 'é']);
    expect(search('E\u0301')).toEqual(['É', 'é']);
    expect(search('e\u0301')).toEqual(['é', 'É']);
  });

  it.each([
    ['plus-minus', '±'], ['less-than or equal to', '≤'], ['minus-or-plus', '∓'],
    ['left arrow', '←'], ['arrow right', '→'], ['up arrow', '↑'], ['down arrow', '↓'],
    ['left right arrow', '↔'], ['up down arrow', '↕'], ['leftwards arrow', '←'],
    ['squared', '²'], ['squared plus', '⊞'], ['superscript two', '²'],
    ['trademark', '™'], ['trade mark', '™'], ['registered trademark', '®'],
  ])('puts the intended symbol first for Enter on "%s"', (query, expected) => {
    expect(search(query, 1)).toEqual([expected]);
  });

  it('finds things by common names', () => {
    expect(search('degree')[0]).toBe('°');
    expect(search('euro')[0]).toBe('€');
    expect(search('em dash')[0]).toBe('—');
  });

  it('returns nothing for nonsense and for an empty query', () => {
    expect(search('zzqx')).toEqual([]);
    expect(search('   ')).toEqual([]);
  });

  it('lists each symbol once even when it is in several sets', () => {
    const r = search('euro');
    expect(r.filter((s) => s === '€')).toHaveLength(1);
  });
});
