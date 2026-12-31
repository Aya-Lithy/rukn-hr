import { globSync, readFileSync } from 'node:fs';
import ts from 'typescript';

/** One place in the source that writes a message. */
export interface Use {
  /** The full name of the message. A part that is only known later is a star: `deadlines.groups.*`. */
  key: string;
  /** Messages that a star does not stand for here: `is === 'law' ? t('more.law') : t(`more.${is}`)`. */
  except: readonly string[];
  /** True when the sentence goes through `format.text`, so its digits follow the reader. */
  inReadersDigits: boolean;
  /** File and line, for the message of a failing test. */
  at: string;
}

const isCallTo = (node: ts.Node, name: string): node is ts.CallExpression =>
  ts.isCallExpression(node) && node.expression.getText() === name;

const unwrap = (node: ts.Expression): ts.Expression =>
  ts.isAwaitExpression(node) || ts.isParenthesizedExpression(node) || ts.isAsExpression(node)
    ? unwrap(node.expression)
    : node;

/** `useTranslations('home.law')` gives "home.law". Null for anything that is not a translator. */
function namespaceOf(made: ts.Expression): string | null {
  const call = unwrap(made);
  if (!isCallTo(call, 'useTranslations') && !isCallTo(call, 'getTranslations')) return null;
  const [asked] = call.arguments;
  if (!asked) return '';
  if (ts.isStringLiteral(asked)) return asked.text;
  return /namespace: '([\w.]+)'/.exec(asked.getText())?.[1] ?? null;
}

/**
 * The names that an argument can stand for: a word, one of two words, or a word with a part that varies.
 * A name that is not known at all here, such as `t(name)`, gives nothing.
 */
function keysOf(node: ts.Expression): string[] {
  const key = unwrap(node);
  if (ts.isStringLiteralLike(key)) return [key.text];
  if (ts.isConditionalExpression(key)) return [...keysOf(key.whenTrue), ...keysOf(key.whenFalse)];
  if (!ts.isTemplateExpression(key)) return [];
  const pattern = key.head.text + key.templateSpans.map((span) => `*${span.literal.text}`).join('');
  return /\w/.test(pattern) ? [pattern] : [];
}

/** Reads the source, and finds every place where a message is written. */
export function findUses(): Use[] {
  return globSync('src/**/*.{ts,tsx}')
    .filter((file) => !file.includes('.test.'))
    .flatMap((file) =>
      usesIn(
        ts.createSourceFile(
          file,
          readFileSync(file, 'utf8'),
          ts.ScriptTarget.Latest,
          true,
          ts.ScriptKind.TSX,
        ),
      ),
    );
}

function usesIn(source: ts.SourceFile): Use[] {
  /** Translators by name, each with the block where the name means that. */
  const translators: { name: string; namespace: string; scope: ts.Node }[] = [];
  const calls: ts.CallExpression[] = [];
  const scopeOf = (node: ts.Node): ts.Node =>
    ts.findAncestor(node, (one) => ts.isBlock(one) || ts.isSourceFile(one)) ?? source;

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const learn = (name: ts.Node, made: ts.Expression | undefined) => {
        const namespace = made && namespaceOf(made);
        if (typeof namespace === 'string')
          translators.push({ name: name.getText(), namespace, scope: scopeOf(node) });
      };
      if (ts.isArrayBindingPattern(node.name)) {
        const made = unwrap(node.initializer);
        const list = isCallTo(made, 'Promise.all') ? made.arguments[0] : made;
        if (list && ts.isArrayLiteralExpression(list))
          node.name.elements.forEach((name, index) => learn(name, list.elements[index]));
      } else learn(node.name, node.initializer);
    }
    if (ts.isCallExpression(node)) calls.push(node);
    ts.forEachChild(node, visit);
  };
  visit(source);

  const translatorOf = (call: ts.CallExpression): string | null => {
    const called = ts.isPropertyAccessExpression(call.expression)
      ? call.expression.expression
      : call.expression;
    if (!ts.isIdentifier(called)) return namespaceOf(called);
    const known = translators.filter(
      (one) => one.name === called.text && call.pos >= one.scope.pos && call.end <= one.scope.end,
    );
    // The closest one wins, as in the language itself.
    return known.sort((a, b) => b.scope.pos - a.scope.pos)[0]?.namespace ?? null;
  };

  const isInText = (node: ts.Node): boolean =>
    ts.findAncestor(node, (one) => isCallTo(one, 'format.text')) !== undefined;
  /** Also true for a sentence that is kept in a constant first, when every use of the constant is wrapped. */
  const isWrapped = (call: ts.CallExpression): boolean => {
    if (isInText(call)) return true;
    const kept = call.parent;
    if (!ts.isVariableDeclaration(kept)) return false;
    const uses: ts.Node[] = [];
    const look = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && node.text === kept.name.getText() && node.parent !== kept) uses.push(node);
      ts.forEachChild(node, look);
    };
    look(scopeOf(kept));
    return uses.length > 0 && uses.every(isInText);
  };

  const namesOf = (call: ts.CallExpression): string[] => {
    const namespace = translatorOf(call);
    const [key] = call.arguments;
    if (namespace === null || !key) return [];
    return keysOf(key).map((one) => (namespace ? `${namespace}.${one}` : one));
  };
  /** What the same choice already names in full. */
  const namedBeside = (call: ts.CallExpression): string[] => {
    const choice = ts.findAncestor(call, ts.isConditionalExpression);
    if (!choice) return [];
    return calls
      .filter((one) => one !== call && one.pos >= choice.pos && one.end <= choice.end)
      .flatMap(namesOf)
      .filter((name) => !name.includes('*'));
  };

  return calls.flatMap((call) => {
    const at = `${source.fileName.replaceAll('\\', '/')}:${source.getLineAndCharacterOfPosition(call.getStart()).line + 1}`;
    return namesOf(call).map((key) => ({
      key,
      except: key.includes('*') ? namedBeside(call) : [],
      inReadersDigits: isWrapped(call),
      at,
    }));
  });
}

/** True when a use can stand for a message. A star is one part of a name, or a piece of a word. */
export const isUseOf = (use: Use, key: string): boolean =>
  !use.except.includes(key) &&
  new RegExp(`^${use.key.replaceAll('.', '\\.').replaceAll('*', '\\w+')}$`).test(key);
