import { isBuiltin } from 'node:module';
import path from 'node:path';

/**
 * The layers of src/, and what each one may import. Everything points inwards: the domain knows nobody,
 * and nobody knows the app. A folder that is not here (src/app) may import all of them.
 */
const LAYERS = {
  domain: ['domain'],
  i18n: ['domain', 'i18n', 'messages'],
  ui: ['domain', 'i18n', 'ui'],
  server: ['domain', 'i18n', 'server'],
  features: ['domain', 'i18n', 'ui', 'server', 'features'],
};

/** The rules of the law must run anywhere, so the domain stays free of frameworks, databases and Node. */
const FRAMEWORK = /^(react|react-dom|next|next-intl|@base-ui|server-only|drizzle-orm|pg|@electric-sql)(\/|$)/;

/** `asSystem` skips the wall between companies. These are the only places with a reason to. */
const SYSTEM_FILE = 'src/server/db/scope';
const MAY_BE_SYSTEM = [
  /^src\/server\/auth\//,
  /^src\/server\/demo\//,
  /^src\/app\/api\/health\/route$/,
  /^src\/server\/db\/scope$/,
];

const withoutExtension = (file) => file.replace(/\.[cm]?[jt]sx?$/, '');

const fileInRepo = (context) =>
  withoutExtension(path.relative(context.cwd, context.filename).split(path.sep).join('/'));

/** Where an import leads, from the root of the repo. Null for a package. */
function targetOf(source, file) {
  if (source.startsWith('@/')) return withoutExtension(`src/${source.slice(2)}`);
  if (source.startsWith('@messages/')) return withoutExtension(source.slice(1));
  if (/^\.\.?(\/|$)/.test(source)) return withoutExtension(path.posix.join(path.posix.dirname(file), source));
  return null;
}

function layerOf(file) {
  const [top, folder, ...rest] = file.split('/');
  if (top === 'messages') return 'messages';
  if (top !== 'src') return null;
  // A file right in src/, such as src/proxy.ts, belongs to the app.
  return rest.length > 0 || folder in LAYERS ? folder : 'app';
}

/** Calls `check` for everything that pulls in another file, however it is written. */
function onImport(check) {
  const visit = (node, isType) => {
    if (typeof node.source?.value === 'string') check(node, node.source.value, isType);
  };
  return {
    // `import { type A }` is not enough: TypeScript keeps the import itself, and the file still loads.
    ImportDeclaration: (node) => visit(node, node.importKind === 'type'),
    ExportNamedDeclaration: (node) => visit(node, node.exportKind === 'type'),
    ExportAllDeclaration: (node) => visit(node, node.exportKind === 'type'),
    ImportExpression: (node) => visit(node, false),
    TSImportType: (node) => visit(node, true),
  };
}

const hasDirective = (program, name) => program.body.some((node) => node.directive === name);

const importsServerOnly = (program) =>
  program.body.some((node) => node.type === 'ImportDeclaration' && node.source.value === 'server-only');

const layers = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      layer: 'src/{{from}} may not import from {{to}}. It may import from: {{allowed}}.',
      framework: 'src/domain holds plain rules. It may not import "{{source}}".',
      serverValue:
        'This file can reach the browser, so it may only take types from src/server. Write "import type", or mark the file with "import \'server-only\'".',
    },
  },
  create(context) {
    const file = fileInRepo(context);
    const from = layerOf(file);
    const allowed = LAYERS[from];
    const program = context.sourceCode.ast;
    // A page is server code until it says otherwise. A feature has to say that it is server code.
    const mayReachBrowser =
      from === 'features'
        ? !importsServerOnly(program) && !hasDirective(program, 'use server')
        : hasDirective(program, 'use client');

    return onImport((node, source, isType) => {
      if (from === 'domain' && (FRAMEWORK.test(source) || isBuiltin(source))) {
        context.report({ node, messageId: 'framework', data: { source } });
      }
      const target = targetOf(source, file);
      const to = target && layerOf(target);
      if (!to) return;
      if (allowed && !allowed.includes(to)) {
        context.report({ node, messageId: 'layer', data: { from, to, allowed: allowed.join(', ') } });
      } else if (to === 'server' && !isType && mayReachBrowser) {
        context.report({ node, messageId: 'serverValue' });
      }
    });
  },
};

const systemAccess = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      system:
        'asSystem sees every company at once. Only src/server/auth, src/server/demo and the health check may use it. Use inCompany.',
    },
  },
  create(context) {
    const file = fileInRepo(context);
    if (MAY_BE_SYSTEM.some((place) => place.test(file))) return {};

    return onImport((node, source, isType) => {
      if (isType || targetOf(source, file) !== SYSTEM_FILE) return;
      const names = node.specifiers?.map((one) => (one.imported ?? one.local).name);
      // Without a list of names (`* as scope`, `export *`, `import()`) the function comes along too.
      const takesAll = !names || node.specifiers.some((one) => one.type === 'ImportNamespaceSpecifier');
      if (takesAll || names.includes('asSystem')) context.report({ node, messageId: 'system' });
    });
  },
};

const LOGICAL = {
  ml: 'ms',
  mr: 'me',
  pl: 'ps',
  pr: 'pe',
  'scroll-ml': 'scroll-ms',
  'scroll-mr': 'scroll-me',
  'scroll-pl': 'scroll-ps',
  'scroll-pr': 'scroll-pe',
  left: 'start',
  right: 'end',
  'border-l': 'border-s',
  'border-r': 'border-e',
  'rounded-l': 'rounded-s',
  'rounded-r': 'rounded-e',
  'rounded-tl': 'rounded-ss',
  'rounded-tr': 'rounded-se',
  'rounded-br': 'rounded-ee',
  'rounded-bl': 'rounded-es',
  'text-left': 'text-start',
  'text-right': 'text-end',
  'float-left': 'float-start',
  'float-right': 'float-end',
  'clear-left': 'clear-start',
  'clear-right': 'clear-end',
};
/** These need a size after them. The check on the size keeps words like "right-to-left" out. */
const SIZED = /^((?:scroll-)?[mp][lr]|left|right)-(?:\d|\[|\(|(?:px|auto|full)$)/;
const EDGE = /^(border-[lr]|rounded-(?:[lr]|[tb][lr]))(?:-|$)/;
const SIDE = /^(?:text|float|clear)-(?:left|right)$/;
/** Tailwind has no word for these that turns around by itself. */
const ONE_WAY =
  /^(?:translate-x-(?!0$).+|(?:origin|object|bg)-(?:(?:top|bottom)-)?(?:left|right)(?:-(?:top|bottom))?|bg-(?:linear|gradient)-to-[tb]?[lr](?:\/.+)?)$/;

const TAILWIND_BREAKPOINTS = ['sm', 'md', 'lg', 'xl', '2xl'];

/** Splits "rail:hover:-ml-2" at the colons, but not inside brackets: "[&:hover]:ml-2". */
const partsOf = (token) => token.split(/:(?![^[(]*[\])])/);

const classNames = {
  meta: {
    type: 'problem',
    schema: [{ type: 'object', properties: { breakpoints: { type: 'array', items: { type: 'string' } } } }],
    defaultOptions: [{ breakpoints: TAILWIND_BREAKPOINTS }],
    messages: {
      physical: '"{{token}}" does not turn around in Arabic. Use {{logical}} instead of {{physical}}.',
      oneWay: '"{{token}}" does not turn around in Arabic. Write it twice, with ltr: and with rtl:.',
      breakpoint: '"{{token}}" does nothing: there is no breakpoint "{{name}}". There are: {{breakpoints}}.',
    },
  },
  create(context) {
    const [{ breakpoints }] = context.options;

    function check(node, text) {
      for (const token of text.split(/\s+/)) {
        const variants = partsOf(token);
        const utility = variants.pop().replace(/^!/, '').replace(/^-/, '').replace(/!$/, '');

        for (const variant of variants) {
          const [, limit, name] = /^(?:not-)?(min-|max-)?([\w-]+)$/.exec(variant) ?? [];
          if (name && !breakpoints.includes(name) && (limit || TAILWIND_BREAKPOINTS.includes(name))) {
            context.report({
              node,
              messageId: 'breakpoint',
              data: { token, name, breakpoints: breakpoints.join(', ') },
            });
          }
        }

        // With a direction in front, someone has thought about both.
        if (variants.includes('ltr') || variants.includes('rtl')) continue;
        const physical = (SIZED.exec(utility) ?? EDGE.exec(utility))?.[1] ?? SIDE.exec(utility)?.[0];
        if (physical) {
          context.report({
            node,
            messageId: 'physical',
            data: { token, physical, logical: LOGICAL[physical] },
          });
        } else if (ONE_WAY.test(utility)) {
          context.report({ node, messageId: 'oneWay', data: { token } });
        }
      }
    }

    // Every string, not only className: classes also live in tables like `looks` in button-style.ts.
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateElement(node) {
        // A word that touches `${}` is only half a word. Before the hole it may still be a class: `ml-${n}`.
        // Any size will do to judge it, except 0: "translate-x-0" is allowed.
        const [first] = node.parent.quasis;
        const text = node === first ? node.value.raw : node.value.raw.replace(/^\S+/, '');
        check(node, node.tail ? text : text.replace(/-$/, '-1'));
      },
    };
  },
};

const plugin = { rules: { layers, 'system-access': systemAccess, 'class-names': classNames } };
export default plugin;
