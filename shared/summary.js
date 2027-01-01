/**
 * One line that says what a headword means, for a page's description and
 * for readers that run no scripts: the parts of speech named once, then the
 * meanings as one run of plain words.
 *
 *   summaryOf([{ type: 'noun', terms: ['love', 'affection'] }])  →  "(noun): love, affection"
 *
 * The first two wordings of each meaning, at most twelve in all, none said
 * twice; no labels, examples or statuses. Empty when there is nothing to say.
 * @param {{ type: string, terms: string[] }[]} senses
 */
export function summaryOf(senses) {
  const types = [...new Set(senses.map((s) => s.type).filter(Boolean))];
  const words = [];
  for (const s of senses) {
    for (const t of s.terms.slice(0, 2)) {
      const word = t.trim();
      if (word && !words.includes(word) && words.length < 12) words.push(word);
    }
  }
  if (!words.length) return '';
  const line = `${types.length ? `(${types.join(', ')}): ` : ''}${words.join(', ')}`;
  return line.length > 400 ? `${line.slice(0, 399)}…` : line;
}

/** The page's title and description for a headword and its summary. */
export function pageText(word, summary) {
  return { title: `${word} in English — Zotune`, description: `“${word}” in English ${summary}. Zotune, the Zolai–English dictionary.` };
}
