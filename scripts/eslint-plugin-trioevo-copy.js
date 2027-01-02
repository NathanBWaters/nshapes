'use strict';

/**
 * Local ESLint v9 plugin enforcing TrioEvo's player-facing terminology guardrails.
 *
 * `trioevo-copy/no-set-term`:
 *   Bans the standalone word "set" / "sets" (case-insensitive) in user-visible JSX text
 *   and player-facing string/template literals across `src/**` and `app/**` (trademark risk —
 *   always use "match" / "matches", or natural verbs like "trigger" / "spark" / "light" /
 *   "choose" / "ready").
 *
 *   Cleanly avoids false positives on:
 *   - JS/TS identifiers (`useState`, `setTimeout`, `Set<T>`, `map.set`, `isSet`)
 *   - Substring words (`inset`, `offset`, `reset`, `preset`, `subset`, `asset`, `setup`, `settings`)
 *   - Imports, exports, TypeScript type annotations, and `StyleSheet.create(...)`
 *   - Equality/switch discriminants (`kind === 'set'`, `id === 'set:cards'`, `case 'set':`)
 *   - Non-UI JSX props (`testID`, `id`, `key`, `style`, `href`, `src`, `data-*`, etc.)
 *   - Non-UI object keys (`id`, `kind`, `type`, `testID`, `slug`, `route`, `icon`, `__html`, etc.)
 *   - Pure technical tokens (`set:cards`, `lab-set-lesson`, `/about/01-spot-a-set.webp`,
 *     `properties.sets`, `$set`, lowercase enum tokens in `new Set([...])`)
 *   - Developer-only calls (`console.*`, `new Error(...)`, `new RegExp(...)`, `require(...)`)
 */

const SET_WORD_RE = /(?<![A-Za-z0-9_$])sets?(?![A-Za-z0-9_])/i;
const DOTTED_PROP_SET_RE = /\b[a-z_][a-z0-9_]*\.sets?\b/g;
const NAMESPACED_ID_RE = /^[a-z][a-z0-9_-]*:[a-z0-9_:-]+$/;
const LOWER_KEBAB_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;
const LOWER_ENUM_TOKEN_RE = /^[a-z0-9_:-]+$/;
const PATH_OR_URL_RE = /^(?:\/|https?:\/\/)\S+$|^\S+\.(?:webp|png|jpe?g|gif|svg|html|json|tsx?|jsx?|css|mp3|wav)$/i;

const NON_UI_JSX_ATTRS = new Set([
  'testID',
  'testId',
  'nativeID',
  'id',
  'key',
  'className',
  'style',
  'href',
  'src',
  'rel',
  'property',
  'httpEquiv',
  'charSet',
  'target',
  'route',
  'pathname',
  'icon',
  'role',
  'accessibilityRole',
  'instanceKey',
  'seedKey',
  'sound',
  'vfx',
  'tone',
  'variant',
  'size',
  'mode',
  'kind',
  'type',
]);

const NON_UI_PROPERTY_KEYS = new Set([
  'id',
  'kind',
  'type',
  'key',
  'testID',
  'testId',
  'nativeID',
  'event',
  'eventName',
  'sourceId',
  'sourceRef',
  'slug',
  'route',
  'path',
  'href',
  'src',
  'uri',
  'url',
  'icon',
  'fontFamily',
  'className',
  '__html',
  'property',
  'storageKey',
  'css',
  'selector',
]);

const TS_TYPE_ONLY_NODES = new Set([
  'TSLiteralType',
  'TSTypeAliasDeclaration',
  'TSInterfaceDeclaration',
  'TSTypeReference',
  'TSIndexedAccessType',
  'TSMappedType',
  'TSPropertySignature',
  'TSTypeLiteral',
  'TSEnumDeclaration',
  'TSModuleDeclaration',
  'TSTypeQuery',
  'TSTypeOperator',
  'TSUnionType',
  'TSIntersectionType',
  'TSTupleType',
  'TSFunctionType',
  'TSMethodSignature',
  'TSCallSignatureDeclaration',
  'TSConstructSignatureDeclaration',
  'TSTypeAnnotation',
  'TSTypeParameterInstantiation',
  'TSTypeParameterDeclaration',
]);

const COMPARISON_OPS = new Set(['===', '!==', '==', '!=']);
const CONSOLE_METHODS = new Set(['log', 'warn', 'error', 'info', 'debug', 'trace']);
const ERROR_CTORS = new Set(['Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'URIError', 'EvalError']);
const STORAGE_KEY_METHODS = new Set(['get', 'set', 'getString', 'setString', 'delete', 'getItem', 'setItem', 'removeItem', 'getBoolean', 'getNumber']);
const ANALYTICS_EVENT_METHODS = new Set(['capture', 'track', 'trackEvent', 'captureEvent']);

function getPropertyKeyName(prop) {
  if (!prop || prop.type !== 'Property') return null;
  if (!prop.computed && prop.key.type === 'Identifier') return prop.key.name;
  if (prop.key.type === 'Literal' && typeof prop.key.value === 'string') return prop.key.value;
  return null;
}

function getJsxAttrName(attr) {
  if (!attr || attr.type !== 'JSXAttribute' || !attr.name) return null;
  if (attr.name.type === 'JSXIdentifier') return attr.name.name;
  if (attr.name.type === 'JSXNamespacedName') {
    return `${attr.name.namespace.name}:${attr.name.name.name}`;
  }
  return null;
}

function isNonUiJsxAttrName(name) {
  if (!name) return false;
  return NON_UI_JSX_ATTRS.has(name) || /testId$/i.test(name) || /^data-/i.test(name);
}

function isPassThroughWrapper(node) {
  return (
    node.type === 'TSAsExpression' ||
    node.type === 'TSTypeAssertion' ||
    node.type === 'TSNonNullExpression' ||
    node.type === 'TSSatisfiesExpression' ||
    node.type === 'ParenthesizedExpression' ||
    node.type === 'ConditionalExpression' ||
    node.type === 'LogicalExpression'
  );
}

function isStyleSheetCreate(node) {
  if (node.type !== 'CallExpression') return false;
  const c = node.callee;
  return (
    c &&
    c.type === 'MemberExpression' &&
    !c.computed &&
    c.object.type === 'Identifier' &&
    c.object.name === 'StyleSheet' &&
    c.property.type === 'Identifier' &&
    c.property.name === 'create'
  );
}

function isConsoleCall(node) {
  if (node.type !== 'CallExpression') return false;
  const c = node.callee;
  return (
    c &&
    c.type === 'MemberExpression' &&
    !c.computed &&
    c.object.type === 'Identifier' &&
    c.object.name === 'console' &&
    c.property.type === 'Identifier' &&
    CONSOLE_METHODS.has(c.property.name)
  );
}

function isErrorCtor(node) {
  if (node.type !== 'NewExpression' && node.type !== 'CallExpression') return false;
  const c = node.callee;
  return c && c.type === 'Identifier' && ERROR_CTORS.has(c.name);
}

function isRegExpCtor(node) {
  if (node.type !== 'NewExpression' && node.type !== 'CallExpression') return false;
  const c = node.callee;
  return c && c.type === 'Identifier' && c.name === 'RegExp';
}

function isRequireCall(node) {
  return node.type === 'CallExpression' && node.callee && node.callee.type === 'Identifier' && node.callee.name === 'require';
}

function isNewSetEnumLiteral(ancestors, rawText) {
  if (!LOWER_ENUM_TOKEN_RE.test(rawText)) return false;
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const anc = ancestors[i];
    if (anc.type === 'NewExpression' && anc.callee && anc.callee.type === 'Identifier' && anc.callee.name === 'Set') {
      return true;
    }
    if (anc.type !== 'ArrayExpression' && !isPassThroughWrapper(anc)) break;
  }
  return false;
}

function isFirstArgOfKeyedCall(node, ancestors) {
  // Walk up simple wrappers directly to an enclosing CallExpression argument slot
  let cur = node;
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const anc = ancestors[i];
    if (anc.type === 'CallExpression') {
      if (anc.arguments[0] !== cur) return false;
      const c = anc.callee;
      if (c && c.type === 'Identifier' && ANALYTICS_EVENT_METHODS.has(c.name)) return true;
      if (c && c.type === 'MemberExpression' && !c.computed && c.property.type === 'Identifier') {
        const propName = c.property.name;
        if (ANALYTICS_EVENT_METHODS.has(propName)) return true;
        if (STORAGE_KEY_METHODS.has(propName)) {
          const objName = c.object.type === 'Identifier' ? c.object.name : '';
          if (/storage|store|mmkv|cache|pref|map/i.test(objName)) return true;
        }
      }
      return false;
    }
    if (
      anc.type === 'TSAsExpression' ||
      anc.type === 'TSTypeAssertion' ||
      anc.type === 'TSNonNullExpression' ||
      anc.type === 'TSSatisfiesExpression' ||
      anc.type === 'ParenthesizedExpression'
    ) {
      cur = anc;
      continue;
    }
    break;
  }
  return false;
}

function classifyContext(node, ancestors, rawText) {
  let inVisibleJsxAttr = false;

  // Walk direct wrappers first to inspect the immediate syntactic slot
  let directParentIdx = ancestors.length - 1;
  let directChild = node;
  while (directParentIdx >= 0) {
    const anc = ancestors[directParentIdx];
    if (
      anc.type === 'TSAsExpression' ||
      anc.type === 'TSTypeAssertion' ||
      anc.type === 'TSNonNullExpression' ||
      anc.type === 'TSSatisfiesExpression' ||
      anc.type === 'ParenthesizedExpression'
    ) {
      directChild = anc;
      directParentIdx -= 1;
      continue;
    }
    break;
  }

  const immediateParent = directParentIdx >= 0 ? ancestors[directParentIdx] : null;
  if (immediateParent) {
    if (immediateParent.type === 'BinaryExpression' && COMPARISON_OPS.has(immediateParent.operator)) {
      return { skip: true };
    }
    if (immediateParent.type === 'SwitchCase' && immediateParent.test === directChild) {
      return { skip: true };
    }
    if (immediateParent.type === 'Property' && immediateParent.key === directChild) {
      return { skip: true };
    }
  }

  // Walk through conditional/logical wrappers to see if this expression feeds a non-UI property or JSX attribute
  let slotChild = directChild;
  for (let i = directParentIdx; i >= 0; i--) {
    const anc = ancestors[i];
    if (anc.type === 'JSXAttribute') {
      const attrName = getJsxAttrName(anc);
      if (isNonUiJsxAttrName(attrName)) return { skip: true };
      inVisibleJsxAttr = true;
      break;
    }
    if (anc.type === 'Property' && anc.value === slotChild) {
      const keyName = getPropertyKeyName(anc);
      if (keyName && NON_UI_PROPERTY_KEYS.has(keyName)) return { skip: true };
      break;
    }
    if (anc.type === 'JSXExpressionContainer' || isPassThroughWrapper(anc)) {
      slotChild = anc;
      continue;
    }
    break;
  }

  // Walk all ancestors for structural non-UI enclosures
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const anc = ancestors[i];
    if (
      anc.type === 'ImportDeclaration' ||
      anc.type === 'ExportNamedDeclaration' ||
      anc.type === 'ExportAllDeclaration' ||
      anc.type === 'ImportExpression'
    ) {
      if (anc.source === node) return { skip: true };
    }
    if (TS_TYPE_ONLY_NODES.has(anc.type)) return { skip: true };
    if (isStyleSheetCreate(anc)) return { skip: true };
    if (isConsoleCall(anc)) return { skip: true };
    if (isErrorCtor(anc)) return { skip: true };
    if (isRegExpCtor(anc)) return { skip: true };
    if (isRequireCall(anc)) return { skip: true };
  }

  if (isFirstArgOfKeyedCall(node, ancestors)) return { skip: true };
  if (isNewSetEnumLiteral(ancestors, rawText)) return { skip: true };

  // Technical string shapes (only outside JSXText and explicit visible JSX props)
  if (!inVisibleJsxAttr) {
    const trimmed = rawText.trim();
    if (NAMESPACED_ID_RE.test(trimmed) || LOWER_KEBAB_ID_RE.test(trimmed) || PATH_OR_URL_RE.test(trimmed)) {
      return { skip: true };
    }
  }

  return { skip: false };
}

function findSetTermMatch(text, stripDottedProps) {
  if (!text || typeof text !== 'string') return null;
  const cleaned = stripDottedProps ? text.replace(DOTTED_PROP_SET_RE, '') : text;
  const m = SET_WORD_RE.exec(cleaned);
  return m ? m[0] : null;
}

const noSetTermRule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow the word "set" / "sets" in player-facing UI text and copy (trademark risk; always use "match" / "matches").',
    },
    schema: [],
    messages: {
      noSetTerm:
        'Do not use "{{word}}" in player-facing text (trademark risk). Use "match" / "matches" (or a natural verb like "trigger" / "light" / "choose") instead.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      JSXText(node) {
        const hit = findSetTermMatch(node.value, false);
        if (hit) {
          context.report({
            node,
            messageId: 'noSetTerm',
            data: { word: hit },
          });
        }
      },

      Literal(node) {
        if (typeof node.value !== 'string') return;
        const hit = findSetTermMatch(node.value, true);
        if (!hit) return;
        const ancestors = sourceCode.getAncestors(node);
        if (classifyContext(node, ancestors, node.value).skip) return;
        context.report({
          node,
          messageId: 'noSetTerm',
          data: { word: hit },
        });
      },

      TemplateLiteral(node) {
        const combinedRaw = node.quasis.map(q => q.value.cooked ?? q.value.raw ?? '').join(' ');
        let hit = null;
        for (const q of node.quasis) {
          const text = q.value.cooked ?? q.value.raw ?? '';
          const m = findSetTermMatch(text, true);
          if (m) {
            hit = m;
            break;
          }
        }
        if (!hit) return;
        const ancestors = sourceCode.getAncestors(node);
        if (classifyContext(node, ancestors, combinedRaw).skip) return;
        context.report({
          node,
          messageId: 'noSetTerm',
          data: { word: hit },
        });
      },
    };
  },
};

module.exports = {
  rules: {
    'no-set-term': noSetTermRule,
  },
};
