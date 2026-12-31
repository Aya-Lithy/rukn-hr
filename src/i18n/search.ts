/**
 * Makes two spellings of the same word equal, for searching only.
 *
 * People type احمد for أحمد and فاطمه for فاطمة, and nobody types the small marks. A search that insists on
 * the exact letters finds nothing and looks broken.
 */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .trim();
}

/** True when every word of the search is the start of a word in one of the texts. */
export function matches(search: string, texts: readonly string[]): boolean {
  const words = texts.flatMap((text) => fold(text).split(/[\s,،]+/));
  return fold(search)
    .split(/\s+/)
    .every((part) => words.some((word) => word.startsWith(part) || word.startsWith(`ال${part}`)));
}
