import type { Phrase, PhraseValue, Quantity } from '@/domain/working';
import type { Format } from './format';

/** The translator of the `phrases` messages. Keys come from the rule engine, so tests check them, not types. */
export type Translate = (key: string, values?: Record<string, string | number>) => string;

export interface Say {
  /** Writes a sentence that the rule engine has only named. */
  phrase: (phrase: Phrase) => string;
  /** What stands at the end of a line of working. */
  quantity: (quantity: Quantity, place?: 'step' | 'total') => string;
}

export function createSay(translate: Translate, format: Format): Say {
  const days = (value: number) => translate('days', format.count(value));

  const valueOf = (value: PhraseValue): string => {
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return format.number(value);
    if ('money' in value) return format.pounds(value.money);
    if ('rate' in value) return format.rate(value.rate);
    if ('date' in value) return format.date(value.date);
    if ('month' in value) return format.month(value.month);
    return days(value.days);
  };

  return {
    phrase: ({ key, values = {} }) => {
      const words: Record<string, string | number> = {};
      for (const [name, value] of Object.entries(values)) {
        // A plain number chooses the plural form, and `n` is how it looks.
        if (typeof value === 'number') Object.assign(words, { [name]: value, n: format.number(value) });
        else words[name] = valueOf(value);
      }
      return format.text(translate(key, words));
    },
    quantity: (quantity, place = 'step') => {
      switch (quantity.kind) {
        case 'money':
          return format.money(quantity.amount);
        case 'days':
          return days(quantity.days);
        case 'rate':
          return translate('quantity.times', { value: format.rate(quantity.rate) });
        case 'share':
          return translate('quantity.share', {
            top: format.number(quantity.top),
            bottom: format.number(quantity.bottom),
          });
        case 'hours': {
          const hours = translate('hours', format.count(quantity.hours));
          return place === 'total' ? hours : translate('quantity.times', { value: hours });
        }
      }
    },
  };
}
