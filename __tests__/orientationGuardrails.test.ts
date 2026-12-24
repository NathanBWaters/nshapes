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
    const uiDirs = ['src/components', 'src/lab', 'src/fx', 'src/coop', 'src/spotlight', 'app'];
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
