import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';

const ROOT = path.resolve(__dirname, '..');
const toRel = (absPath: string) => path.relative(ROOT, absPath).split(path.sep).join('/');
const lineOf = (sf: ts.SourceFile, node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

function walkSourceFiles(relDirs: readonly string[], extensions: readonly string[] = ['.ts', '.tsx']): string[] {
  const results: string[] = [];
  const visit = (absDir: string) => {
    if (!fs.existsSync(absDir)) return;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const fullPath = path.join(absDir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== 'node_modules' && entry.name !== '__tests__') visit(fullPath); }
      else if (entry.isFile() && !entry.name.endsWith('.d.ts') && !/\.test\.[jt]sx?$/.test(entry.name) && extensions.some(ext => entry.name.endsWith(ext))) results.push(fullPath);
    }
  };
  for (const rel of relDirs) visit(path.join(ROOT, rel));
  return results.sort();
}

function parseTsFile(absPath: string): { source: string; sf: ts.SourceFile } {
  const source = fs.readFileSync(absPath, 'utf8');
  return { source, sf: ts.createSourceFile(absPath, source, ts.ScriptTarget.Latest, true, absPath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS) };
}

function walkAst(root: ts.Node, onNode: (node: ts.Node) => boolean | void): void {
  const visit = (n: ts.Node) => { if (onNode(n) !== true) ts.forEachChild(n, visit); };
  visit(root);
}

function unwrapJsxOpening(expr: ts.Expression): ts.JsxOpeningLikeElement | null {
  let cur = expr;
  while (ts.isParenthesizedExpression(cur)) cur = cur.expression;
  return ts.isJsxElement(cur) ? cur.openingElement : ts.isJsxSelfClosingElement(cur) ? cur : null;
}

function getJsxPropStringValue(attrs: ts.JsxAttributes, propName: string): string | null {
  for (const prop of attrs.properties) {
    if (!ts.isJsxAttribute(prop) || prop.name.getText() !== propName || !prop.initializer) continue;
    if (ts.isStringLiteral(prop.initializer)) return prop.initializer.text;
    if (ts.isJsxExpression(prop.initializer) && prop.initializer.expression && ts.isStringLiteralLike(prop.initializer.expression)) return prop.initializer.expression.text;
  }
  return null;
}

function unwrapFn(expr: ts.Expression, wrappers: ReadonlySet<string>): ts.ArrowFunction | ts.FunctionExpression | null {
  let cur = expr;
  while (ts.isParenthesizedExpression(cur) || ts.isAsExpression(cur)) cur = cur.expression;
  if (ts.isArrowFunction(cur) || ts.isFunctionExpression(cur)) return cur;
  if (ts.isCallExpression(cur) && cur.arguments.length > 0) {
    const callee = ts.isIdentifier(cur.expression) ? cur.expression.text : ts.isPropertyAccessExpression(cur.expression) ? cur.expression.name.text : null;
    if (callee && wrappers.has(callee)) return unwrapFn(cur.arguments[0], wrappers);
  }
  return null;
}

function hasCall(node: ts.Node, names: ReadonlySet<string>, allowMember = true): boolean {
  let found = false;
  walkAst(node, n => {
    if (found) return true;
    if (ts.isCallExpression(n)) {
      const c = n.expression;
      if ((ts.isIdentifier(c) && names.has(c.text)) || (allowMember && ts.isPropertyAccessExpression(c) && names.has(c.name.text))) { found = true; return true; }
    }
  });
  return found;
}

const RUN_ON_JS = new Set(['runOnJS']);

describe('Orientation & Viewport Architectural Guardrails', () => {
  it('bans raw Modal imports from react-native outside MotionModal gateway', () => {
    const allowed = new Set(['src/components/MotionModal.tsx', 'src/components/MotionModal.web.tsx']);
    const violations: string[] = [];
    for (const file of walkSourceFiles(['src', 'app'])) {
      const rel = toRel(file);
      if (allowed.has(rel)) continue;
      const { sf } = parseTsFile(file);
      walkAst(sf, node => {
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === 'react-native' && node.importClause && !node.importClause.isTypeOnly && node.importClause.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
          for (const spec of node.importClause.namedBindings.elements) {
            if (!spec.isTypeOnly && (spec.propertyName?.text ?? spec.name.text) === 'Modal') violations.push(`${rel}:${lineOf(sf, spec)} imports raw Modal`);
          }
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('keeps full portrait + landscape supportedOrientations on MotionModal native gateway', () => {
    const { sf } = parseTsFile(path.join(ROOT, 'src/components/MotionModal.tsx'));
    let orientations: string[] | null = null;
    walkAst(sf, node => {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(sf) === 'Modal') {
        for (const prop of node.attributes.properties) {
          if (ts.isJsxAttribute(prop) && prop.name.getText(sf) === 'supportedOrientations' && prop.initializer && ts.isJsxExpression(prop.initializer) && prop.initializer.expression && ts.isArrayLiteralExpression(prop.initializer.expression)) {
            orientations = prop.initializer.expression.elements.filter(ts.isStringLiteralLike).map(el => el.text);
          }
        }
      }
    });
    expect(orientations).not.toBeNull();
    expect(orientations).toEqual(expect.arrayContaining(['portrait', 'landscape', 'landscape-left', 'landscape-right']));
  });

  it('enforces Mobile WebKit/Safari viewport hygiene in global.css', () => {
    const css = fs.readFileSync(path.join(ROOT, 'global.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const violations: string[] = [];
    if (/-webkit-fill-available/i.test(css)) violations.push('global.css contains -webkit-fill-available');

    const ruleRegex = /([^{}@]+)\{([^{}]+)\}/g;
    let match: RegExpExecArray | null;
    while ((match = ruleRegex.exec(css)) !== null) {
      if (!match[1].split(',').some(sel => /(?:^|[\s>+~])body(?=$|[\s.:#\[>+~])/i.test(sel.trim())) || !/position\s*:\s*fixed\b/i.test(match[2])) continue;
      const decls = match[2];
      const hasInset = /inset\s*:\s*0(?:px)?(?:\s*;|\s*$)/i.test(decls);
      const hasEdges = ['top', 'right', 'bottom', 'left'].every(e => new RegExp(`${e}\\s*:\\s*0(?:px)?\\b`, 'i').test(decls));
      if (!hasInset && !hasEdges) violations.push(`global.css sets position: fixed on "${match[1].trim()}" without inset: 0`);
    }
    if (!/\b100dvh\b/i.test(css)) violations.push('global.css must declare 100dvh');
    if (!/overscroll-behavior\s*:\s*none\b/i.test(css)) violations.push('global.css must keep overscroll-behavior: none');
    expect(violations).toEqual([]);
  });

  it('bans direct Dimensions.get("window" | "screen") inside React UI component directories', () => {
    const uiDirs = ['src/components', 'src/adventure/components', 'src/adventure/fx', 'src/prism/components', 'src/spire/components', 'src/social/components', 'src/spotlight', 'app'];
    const violations: string[] = [];
    for (const file of walkSourceFiles(uiDirs)) {
      const [rel, { sf }] = [toRel(file), parseTsFile(file)];
      walkAst(sf, node => {
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'Dimensions' && node.expression.name.text === 'get') {
          const arg = node.arguments[0];
          const label = arg && ts.isStringLiteralLike(arg) ? arg.text : 'unknown';
          if (label === 'window' || label === 'screen' || !arg) violations.push(`${rel}:${lineOf(sf, node)} calls Dimensions.get('${label}')`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('requires Notification overlay container to set pointerEvents="none" so toasts never block cards', () => {
    const { sf } = parseTsFile(path.join(ROOT, 'src/components/Notification.tsx'));
    let hasNone = false;
    walkAst(sf, node => {
      if (ts.isReturnStatement(node) && node.expression) {
        const opening = unwrapJsxOpening(node.expression);
        if (opening && ['Animated.View', 'View'].includes(opening.tagName.getText(sf)) && getJsxPropStringValue(opening.attributes, 'pointerEvents') === 'none') hasNone = true;
      }
    });
    expect(hasNone).toBe(true);
  });

  it('requires transient FX visuals in visuals.tsx to pass through taps via pointerEvents="none"', () => {
    const { sf } = parseTsFile(path.join(ROOT, 'src/adventure/fx/visuals.tsx'));
    const [transientNames, wrappers] = [new Set(['Dot', 'Flash', 'Drop', 'Twinkle', 'Cloud', 'Stamp', 'Tag']), new Set(['memo', 'forwardRef'])];
    const violations: string[] = [];
    const checkExpr = (name: string, expr: ts.Expression) => {
      const opening = unwrapJsxOpening(expr);
      if (opening && getJsxPropStringValue(opening.attributes, 'pointerEvents') !== 'none') violations.push(`visuals.tsx:${lineOf(sf, opening)} ${name} missing pointerEvents="none"`);
    };
    const checkBody = (name: string, body: ts.ConciseBody) => {
      if (!ts.isBlock(body)) { checkExpr(name, body); return; }
      walkAst(body, n => { if (ts.isReturnStatement(n) && n.expression) checkExpr(name, n.expression); });
    };
    walkAst(sf, node => {
      if (ts.isFunctionDeclaration(node) && node.name && transientNames.has(node.name.text) && node.body) checkBody(node.name.text, node.body);
      else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && transientNames.has(node.name.text) && node.initializer) {
        const fn = unwrapFn(node.initializer, wrappers);
        if (fn) checkBody(node.name.text, fn.body);
      }
    });
    expect(violations).toEqual([]);
  });

  it('requires exit-animation safety fallback timers alongside Reanimated runOnJS in UnlockReveal and LevelPreview', () => {
    const violations: string[] = [];
    const useCbWrappers = new Set(['useCallback']);
    const hasStandaloneFallback = (sf: ts.SourceFile, guard: string, callbacks: readonly string[], timers: ReadonlySet<string>) => {
      let found = false;
      walkAst(sf, n => {
        if (found) return true;
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'useEffect' && n.arguments.length > 0 && !hasCall(n.arguments[0], RUN_ON_JS, false)) {
          const text = n.getText(sf);
          if (text.includes(guard) && callbacks.some(cb => text.includes(cb)) && hasCall(n.arguments[0], timers)) { found = true; return true; }
        }
      });
      return found;
    };

    const { sf: unlockSf } = parseTsFile(path.join(ROOT, 'src/adventure/components/UnlockReveal.tsx'));
    const unlockTimers = new Set(['setTimeout', 'later']);
    const unlockFallback = hasStandaloneFallback(unlockSf, 'exiting', ['onDone', 'goNext'], unlockTimers);
    let checkedAdvance = false;
    walkAst(unlockSf, node => {
      const body = ts.isFunctionDeclaration(node) && node.name?.text === 'advance' && node.body ? node.body
        : ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'advance' && node.initializer ? unwrapFn(node.initializer, useCbWrappers)?.body ?? null : null;
      if (body) {
        checkedAdvance = true;
        if (hasCall(body, RUN_ON_JS, false) && !hasCall(body, unlockTimers) && !unlockFallback) violations.push(`UnlockReveal.tsx:${lineOf(unlockSf, node)} advance() missing fallback timer`);
      }
    });
    if (!checkedAdvance) violations.push('UnlockReveal.tsx missing advance() handler');

    const { sf: previewSf } = parseTsFile(path.join(ROOT, 'src/adventure/components/LevelPreview.tsx'));
    const previewTimers = new Set(['setTimeout']);
    const previewFallback = hasStandaloneFallback(previewSf, 'closing', ['finishExit', 'setShown(null)'], previewTimers);
    let foundExitEffect = false;
    walkAst(previewSf, node => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'useEffect' && node.arguments.length > 0) {
        const fn = node.arguments[0];
        if ((ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) && ts.isBlock(fn.body) && hasCall(fn.body, RUN_ON_JS, false)) {
          foundExitEffect = true;
          const stmts = fn.body.statements;
          const exitIdx = stmts.findIndex(st => st.getText(previewSf).includes('setClosing(true)') || st.getText(previewSf).includes('onGone'));
          if (!(exitIdx >= 0 ? stmts.slice(exitIdx) : stmts).some(st => hasCall(st, previewTimers)) && !previewFallback) violations.push(`LevelPreview.tsx:${lineOf(previewSf, node)} missing fallback timer`);
        }
      }
    });
    if (!foundExitEffect && !previewSf.getText().includes('useModalMotion')) violations.push('LevelPreview.tsx expected exit animation safety timer or useModalMotion');
    expect(violations).toEqual([]);
  });

  it('enforces real non-forced clicks and hit-testing in e2e/orientation-rotation.spec.ts', () => {
    const specPath = path.join(ROOT, 'e2e/orientation-rotation.spec.ts');
    expect(fs.existsSync(specPath)).toBe(true);
    const { source, sf } = parseTsFile(specPath);
    const violations: string[] = [];
    walkAst(sf, node => {
      if (ts.isPropertyAssignment(node) && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) && node.name.text === 'force' && node.initializer.kind === ts.SyntaxKind.TrueKeyword) {
        violations.push(`e2e/orientation-rotation.spec.ts:${lineOf(sf, node)} uses force: true`);
      }
    });
    if (!source.includes('elementFromPoint')) violations.push('missing document.elementFromPoint');
    if (!source.includes('orientationchange')) violations.push('missing orientationchange');
    expect(violations).toEqual([]);
  });
});
