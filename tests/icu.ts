/** A message, taken apart. This reader knows only what Rukn uses: values, plurals, choices and tags. */
export type Part =
  | { type: 'text'; text: string }
  | { type: 'value'; name: string }
  | { type: 'plural'; name: string; forms: Record<string, Part[]> }
  | { type: 'select'; name: string; forms: Record<string, Part[]> }
  | { type: 'tag'; name: string };

export function readMessage(message: string): Part[] {
  let at = 0;
  const fail = (why: string): never => {
    throw new Error(`${why} at ${at} in: ${message}`);
  };
  const take = (pattern: RegExp): string => {
    const found = new RegExp(pattern.source, 'uy');
    found.lastIndex = at;
    const text = found.exec(message)?.[0] ?? fail(`Expected ${pattern.source}`);
    at += text.length;
    return text;
  };

  const parts = (): Part[] => {
    const found: Part[] = [];
    while (at < message.length && message[at] !== '}') {
      if (message[at] === '<') {
        found.push({ type: 'tag', name: take(/<\/?\w+>/).replace(/[</>]/g, '') });
      } else if (message[at] === '{') {
        found.push(argument());
      } else {
        found.push({ type: 'text', text: take(/[^{}<]+/) });
      }
    }
    return found;
  };

  const argument = (): Part => {
    take(/\{\s*/);
    const name = take(/\w+/);
    if (/\s*\}/y.test(message.slice(at))) {
      take(/\s*\}/);
      return { type: 'value', name };
    }
    const type = take(/\s*,\s*(plural|select)\s*,\s*/).includes('plural') ? 'plural' : 'select';
    const forms: Record<string, Part[]> = {};
    while (message[at] !== '}') {
      const form = take(/=-?\d+|\w+/);
      take(/\s*\{/);
      forms[form] = parts();
      take(/\}\s*/);
    }
    take(/\}/);
    return { type, name, forms };
  };

  const all = parts();
  return at === message.length ? all : fail('A bracket too many');
}

/** Every part of a message, also the ones inside a plural or a choice. */
export const everyPart = (parts: readonly Part[]): Part[] =>
  parts.flatMap((part) =>
    'forms' in part ? [part, ...Object.values(part.forms).flatMap(everyPart)] : [part],
  );

/** The words that a reader can see, without the names of values and plural forms. */
export const wordsOf = (parts: readonly Part[]): string =>
  everyPart(parts)
    .map((part) => (part.type === 'text' ? part.text : ' '))
    .join('');
