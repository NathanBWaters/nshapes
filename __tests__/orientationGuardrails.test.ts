import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';

const ROOT = path.resolve(__dirname, '..');

function walkSourceFiles(
  relDirs: readonly string[],
  extensions: readonly string[] = ['.ts', '.tsx']
): string[] {
  const results: string[] = [];

  const visit = (absDir: string) => {
    if (!fs.existsSync(absDir)) return;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const fullPath = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
        visit(fullPath);
      } else if (entry.isFile()) {
        if (entry.name.endsWith('.d.ts')) continue;
        if (/\.test\.[jt]sx?$/.test(entry.name)) continue;
        if (extensions.some(ext => entry.name.endsWith(ext))) {
          results.push(fullPath);
        }
      }
    }
  };

  for (const rel of relDirs) {
    visit(path.join(ROOT, rel));
  }

  return results.sort();
}

function toRel(absPath: string): string {
  return path.relative(ROOT, absPath).split(path.sep).join('/');
}

function parseTsFile(absPath: string): { source: string; sf: ts.SourceFile } {
  const source = fs.readFileSync(absPath, 'utf8');
  const scriptKind = absPath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(absPath, source, ts.ScriptTarget.Latest, true, scriptKind);
  return { source, sf };
}

function lineOf(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function getJsxPropStringValue(
  attrs: ts.JsxAttributes,
  propName: string
): string | null {
  for (const prop of attrs.properties) {
    if (!ts.isJsxAttribute(prop)) continue;
    if (prop.name.getText() !== propName) continue;
    if (!prop.initializer) return null;
    if (ts.isStringLiteral(prop.initializer)) {
      return prop.initializer.text;
    }
    if (
      ts.isJsxExpression(prop.initializer) &&
      prop.initializer.expression &&
      ts.isStringLiteralLike(prop.initializer.expression)
    ) {
      return prop.initializer.expression.text;
    }
  }
  return null;
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('Orientation & Viewport Architectural Guardrails', () => {
  it('bans raw Modal imports from react-native outside MotionModal gateway', () => {
    const allowedGateways = new Set([
      'src/components/MotionModal.tsx',
      'src/components/MotionModal.web.tsx',
    ]);
    const files = walkSourceFiles(['src', 'app']);
    const violations: string[] = [];

    for (const file of files) {
      const rel = toRel(file);
      if (allowedGateways.has(rel)) continue;
      const { sf } = parseTsFile(file);

      const visit = (node: ts.Node) => {
        if (
          ts.isImportDeclaration(node) &&
          ts.isStringLiteral(node.moduleSpecifier) &&
          node.moduleSpecifier.text === 'react-native' &&
          node.importClause &&
          !node.importClause.isTypeOnly &&
          node.importClause.namedBindings &&
          ts.isNamedImports(node.importClause.namedBindings)
        ) {
          for (const spec of node.importClause.namedBindings.elements) {
            if (spec.isTypeOnly) continue;
            const importedName = spec.propertyName?.text ?? spec.name.text;
            if (importedName === 'Modal') {
              violations.push(
                `${rel}:${lineOf(sf, spec)} imports raw Modal from 'react-native' — use MotionModal so supportedOrientations and safe web exit portal are enforced`
              );
            }
          }
        }
        ts.forEachChild(node, visit);
      };

      visit(sf);
    }

    expect(violations).toEqual([]);
  });

  it('keeps full portrait + landscape supportedOrientations on MotionModal native gateway', () => {
    const gatewayPath = path.join(ROOT, 'src/components/MotionModal.tsx');
    const { sf } = parseTsFile(gatewayPath);

    let orientations: string[] | null = null;
    const visit = (node: ts.Node) => {
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        node.tagName.getText(sf) === 'Modal'
      ) {
        for (const prop of node.attributes.properties) {
          if (!ts.isJsxAttribute(prop) || prop.name.getText(sf) !== 'supportedOrientations') {
            continue;
          }
          if (
            prop.initializer &&
            ts.isJsxExpression(prop.initializer) &&
            prop.initializer.expression &&
            ts.isArrayLiteralExpression(prop.initializer.expression)
          ) {
            orientations = prop.initializer.expression.elements
              .filter(ts.isStringLiteralLike)
              .map(el => el.text);
          }
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sf);

    expect(orientations).not.toBeNull();
    expect(orientations).toEqual(
      expect.arrayContaining(['portrait', 'landscape', 'landscape-left', 'landscape-right'])
    );
  });

  it('enforces Mobile WebKit/Safari viewport hygiene in global.css', () => {
    const cssPath = path.join(ROOT, 'global.css');
    const rawCss = fs.readFileSync(cssPath, 'utf8');
    const css = stripCssComments(rawCss);
    const violations: string[] = [];

    // 1. No -webkit-fill-available (causes stale height & coordinate drift across Safari rotation)
    if (/-webkit-fill-available/i.test(css)) {
      violations.push(
        'global.css contains -webkit-fill-available — use height: 100%; height: 100dvh; instead'
      );
    }

    // 2. No body { position: fixed } without explicit full-edge inset: 0
    const ruleRegex = /([^{}@]+)\{([^{}]+)\}/g;
    let match: RegExpExecArray | null;
    while ((match = ruleRegex.exec(css)) !== null) {
      const selectorList = match[1]
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      const bodyTargeted = selectorList.some(sel => /(?:^|[\s>+~])body(?=$|[\s.:#\[>+~])/i.test(sel));
      if (!bodyTargeted) continue;

      const decls = match[2];
      const hasFixedPosition = /position\s*:\s*fixed\b/i.test(decls);
      if (hasFixedPosition) {
        const hasInsetZero = /inset\s*:\s*0(?:px)?(?:\s*;|\s*$)/i.test(decls);
        const hasAllEdgesZero =
          /top\s*:\s*0(?:px)?\b/i.test(decls) &&
          /right\s*:\s*0(?:px)?\b/i.test(decls) &&
          /bottom\s*:\s*0(?:px)?\b/i.test(decls) &&
          /left\s*:\s*0(?:px)?\b/i.test(decls);
        if (!hasInsetZero && !hasAllEdgesZero) {
          violations.push(
            `global.css sets position: fixed on "${match[1].trim()}" without inset: 0 (causes iOS Safari rotation viewport/hit-test drift)`
          );
        }
      }
    }

    // 3. Keeps 100dvh and overscroll-behavior: none
    if (!/\b100dvh\b/i.test(css)) {
      violations.push('global.css must declare 100dvh for dynamic mobile browser viewport sizing');
    }
    if (!/overscroll-behavior\s*:\s*none\b/i.test(css)) {
      violations.push('global.css must keep overscroll-behavior: none');
    }

    expect(violations).toEqual([]);
  });

  it('bans direct Dimensions.get("window" | "screen") inside React UI component directories', () => {
    const uiDirs = [
      'src/components',
      'src/adventure/components',
      'src/adventure/fx',
      'src/prism/components',
      'src/spire/components',
      'src/social/components',
      'src/spotlight',
      'app',
    ];
    const files = walkSourceFiles(uiDirs);
    const violations: string[] = [];

    for (const file of files) {
      const rel = toRel(file);
      const { sf } = parseTsFile(file);

      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === 'Dimensions' &&
          node.expression.name.text === 'get'
        ) {
          const firstArg = node.arguments[0];
          const argLabel =
            firstArg && ts.isStringLiteralLike(firstArg) ? firstArg.text : 'unknown';
          if (argLabel === 'window' || argLabel === 'screen' || !firstArg) {
            violations.push(
              `${rel}:${lineOf(sf, node)} calls Dimensions.get('${argLabel}') — use reactive useWindowDimensions() so layouts update on orientation change`
            );
          }
        }
        ts.forEachChild(node, visit);
      };

      visit(sf);
    }

    expect(violations).toEqual([]);
  });

  it('requires Notification overlay container to set pointerEvents="none" so toasts never block cards', () => {
    const filePath = path.join(ROOT, 'src/components/Notification.tsx');
    const { sf } = parseTsFile(filePath);

    let rootOverlayHasPointerEventsNone = false;
    const visit = (node: ts.Node) => {
      if (ts.isReturnStatement(node) && node.expression) {
        let expr: ts.Expression = node.expression;
        while (ts.isParenthesizedExpression(expr)) {
          expr = expr.expression;
        }
        const opening = ts.isJsxElement(expr)
          ? expr.openingElement
          : ts.isJsxSelfClosingElement(expr)
            ? expr
            : null;
        if (opening) {
          const tag = opening.tagName.getText(sf);
          if (tag === 'Animated.View' || tag === 'View') {
            const pe = getJsxPropStringValue(opening.attributes, 'pointerEvents');
            if (pe === 'none') {
              rootOverlayHasPointerEventsNone = true;
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sf);

    expect(rootOverlayHasPointerEventsNone).toBe(true);
  });

  it('requires transient FX visuals in visuals.tsx to pass through taps via pointerEvents="none"', () => {
    const filePath = path.join(ROOT, 'src/adventure/fx/visuals.tsx');
    const { sf } = parseTsFile(filePath);

    // Every non-Ghost transient FX component must never leave a raw Animated.View/View with default pointerEvents="auto"
    const transientVisualNames = new Set([
      'Dot',
      'Flash',
      'Drop',
      'Twinkle',
      'Cloud',
      'Stamp',
      'Tag',
    ]);
    const violations: string[] = [];

    const checkReturnedJsx = (compName: string, bodyNode: ts.Node) => {
      const visitReturn = (n: ts.Node) => {
        if (ts.isReturnStatement(n) && n.expression) {
          let expr: ts.Expression = n.expression;
          while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
          const opening = ts.isJsxElement(expr)
            ? expr.openingElement
            : ts.isJsxSelfClosingElement(expr)
              ? expr
              : null;
          if (opening) {
            const pe = getJsxPropStringValue(opening.attributes, 'pointerEvents');
            if (pe !== 'none') {
              violations.push(
                `src/adventure/fx/visuals.tsx:${lineOf(sf, opening)} <${opening.tagName.getText(sf)}> in ${compName} must set pointerEvents="none"`
              );
            }
          }
        }
        ts.forEachChild(n, visitReturn);
      };
      visitReturn(bodyNode);
    };

    const unwrapFunctionExpr = (
      expr: ts.Expression
    ): ts.ArrowFunction | ts.FunctionExpression | null => {
      let cur: ts.Expression = expr;
      while (ts.isParenthesizedExpression(cur) || ts.isAsExpression(cur)) {
        cur = cur.expression;
      }
      if (ts.isArrowFunction(cur) || ts.isFunctionExpression(cur)) return cur;
      if (ts.isCallExpression(cur) && cur.arguments.length > 0) {
        const calleeName = ts.isIdentifier(cur.expression)
          ? cur.expression.text
          : ts.isPropertyAccessExpression(cur.expression)
            ? cur.expression.name.text
            : null;
        if (calleeName === 'memo' || calleeName === 'forwardRef') {
          return unwrapFunctionExpr(cur.arguments[0]);
        }
      }
      return null;
    };

    const visit = (node: ts.Node) => {
      if (
        ts.isFunctionDeclaration(node) &&
        node.name &&
        transientVisualNames.has(node.name.text) &&
        node.body
      ) {
        checkReturnedJsx(node.name.text, node.body);
      } else if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        transientVisualNames.has(node.name.text) &&
        node.initializer
      ) {
        const fn = unwrapFunctionExpr(node.initializer);
        if (fn) {
          if (ts.isBlock(fn.body)) {
            checkReturnedJsx(node.name.text, fn.body);
          } else {
            let expr: ts.Expression = fn.body;
            while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
            const opening = ts.isJsxElement(expr)
              ? expr.openingElement
              : ts.isJsxSelfClosingElement(expr)
                ? expr
                : null;
            if (opening) {
              const pe = getJsxPropStringValue(opening.attributes, 'pointerEvents');
              if (pe !== 'none') {
                violations.push(
                  `src/adventure/fx/visuals.tsx:${lineOf(sf, opening)} <${opening.tagName.getText(sf)}> in ${node.name.text} must set pointerEvents="none"`
                );
              }
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sf);

    expect(violations).toEqual([]);
  });

  it('requires exit-animation safety fallback timers alongside Reanimated runOnJS in UnlockReveal and LevelPreview', () => {
    const violations: string[] = [];

    const hasTimerCall = (node: ts.Node, allowedFnNames: ReadonlySet<string>): boolean => {
      let found = false;
      const walk = (n: ts.Node) => {
        if (found) return;
        if (ts.isCallExpression(n)) {
          const callee = n.expression;
          if (ts.isIdentifier(callee) && allowedFnNames.has(callee.text)) {
            found = true;
            return;
          }
          if (
            ts.isPropertyAccessExpression(callee) &&
            allowedFnNames.has(callee.name.text)
          ) {
            found = true;
            return;
          }
        }
        ts.forEachChild(n, walk);
      };
      walk(node);
      return found;
    };

    const hasRunOnJsCall = (node: ts.Node): boolean => {
      let found = false;
      const walk = (n: ts.Node) => {
        if (found) return;
        if (
          ts.isCallExpression(n) &&
          ts.isIdentifier(n.expression) &&
          n.expression.text === 'runOnJS'
        ) {
          found = true;
          return;
        }
        ts.forEachChild(n, walk);
      };
      walk(node);
      return found;
    };

    const unwrapCallback = (
      expr: ts.Expression
    ): ts.ArrowFunction | ts.FunctionExpression | null => {
      let cur: ts.Expression = expr;
      while (ts.isParenthesizedExpression(cur) || ts.isAsExpression(cur)) {
        cur = cur.expression;
      }
      if (ts.isArrowFunction(cur) || ts.isFunctionExpression(cur)) return cur;
      if (ts.isCallExpression(cur) && cur.arguments.length > 0) {
        const calleeName = ts.isIdentifier(cur.expression)
          ? cur.expression.text
          : ts.isPropertyAccessExpression(cur.expression)
            ? cur.expression.name.text
            : null;
        if (calleeName === 'useCallback') {
          return unwrapCallback(cur.arguments[0]);
        }
      }
      return null;
    };

    const hasStandaloneFallbackEffect = (
      sf: ts.SourceFile,
      stateGuardText: string,
      callbackNames: readonly string[],
      allowedFnNames: ReadonlySet<string>
    ): boolean => {
      let found = false;
      const walk = (n: ts.Node) => {
        if (found) return;
        if (
          ts.isCallExpression(n) &&
          ts.isIdentifier(n.expression) &&
          n.expression.text === 'useEffect' &&
          n.arguments.length > 0 &&
          !hasRunOnJsCall(n.arguments[0])
        ) {
          const effectText = n.getText(sf);
          const callsCallback = callbackNames.some(cb => effectText.includes(cb));
          if (
            effectText.includes(stateGuardText) &&
            callsCallback &&
            hasTimerCall(n.arguments[0], allowedFnNames)
          ) {
            found = true;
            return;
          }
        }
        ts.forEachChild(n, walk);
      };
      walk(sf);
      return found;
    };

    // 1. UnlockReveal.tsx: advance() drives modal/step exit via runOnJS(onDone) / runOnJS(goNext)
    {
      const filePath = path.join(ROOT, 'src/adventure/components/UnlockReveal.tsx');
      const { sf } = parseTsFile(filePath);
      let checkedAdvance = false;
      const hasExitingEffectFallback = hasStandaloneFallbackEffect(
        sf,
        'exiting',
        ['onDone', 'goNext'],
        new Set(['setTimeout', 'later'])
      );

      const visit = (node: ts.Node) => {
        const fnBody =
          ts.isFunctionDeclaration(node) && node.name?.text === 'advance' && node.body
            ? node.body
            : ts.isVariableDeclaration(node) &&
                ts.isIdentifier(node.name) &&
                node.name.text === 'advance' &&
                node.initializer
              ? unwrapCallback(node.initializer)?.body ?? null
              : null;

        if (fnBody) {
          checkedAdvance = true;
          if (hasRunOnJsCall(fnBody)) {
            const hasFallback =
              hasTimerCall(fnBody, new Set(['setTimeout', 'later'])) || hasExitingEffectFallback;
            if (!hasFallback) {
              violations.push(
                `src/adventure/components/UnlockReveal.tsx:${lineOf(sf, node)} advance() uses runOnJS exit callback without a setTimeout/later safety fallback timer`
              );
            }
          }
        }
        ts.forEachChild(node, visit);
      };

      visit(sf);
      if (!checkedAdvance) {
        violations.push('src/adventure/components/UnlockReveal.tsx missing advance() handler');
      }
    }

    // 2. LevelPreview.tsx: exit branch driving runOnJS(finishExit) must schedule a fallback setTimeout
    {
      const filePath = path.join(ROOT, 'src/adventure/components/LevelPreview.tsx');
      const { sf } = parseTsFile(filePath);
      let foundExitEffect = false;
      const hasClosingEffectFallback = hasStandaloneFallbackEffect(
        sf,
        'closing',
        ['finishExit', 'setShown(null)'],
        new Set(['setTimeout'])
      );

      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === 'useEffect' &&
          node.arguments.length > 0
        ) {
          const effectFn = node.arguments[0];
          if (
            (ts.isArrowFunction(effectFn) || ts.isFunctionExpression(effectFn)) &&
            ts.isBlock(effectFn.body) &&
            hasRunOnJsCall(effectFn.body)
          ) {
            foundExitEffect = true;
            // Inspect statements in the exit portion (after the `if (level) { ... }` open branch)
            const stmts = effectFn.body.statements;
            const exitStartIdx = stmts.findIndex(
              st => st.getText(sf).includes('setClosing(true)') || st.getText(sf).includes('onGone')
            );
            const exitSlice = exitStartIdx >= 0 ? stmts.slice(exitStartIdx) : stmts;
            const hasFallbackInExit =
              exitSlice.some(st => hasTimerCall(st, new Set(['setTimeout']))) ||
              hasClosingEffectFallback;
            if (!hasFallbackInExit) {
              violations.push(
                `src/adventure/components/LevelPreview.tsx:${lineOf(sf, node)} exit animation effect drives dismissal via runOnJS without a setTimeout safety fallback timer`
              );
            }
          }
        }
        ts.forEachChild(node, visit);
      };

      visit(sf);
      if (!foundExitEffect) {
        // Acceptable only if LevelPreview migrated off runOnJS completely (e.g., to useModalMotion)
        const usesModalMotion = sf.getText().includes('useModalMotion');
        if (!usesModalMotion) {
          violations.push(
            'src/adventure/components/LevelPreview.tsx expected exit animation safety timer or useModalMotion'
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('enforces real non-forced clicks and hit-testing in e2e/orientation-rotation.spec.ts', () => {
    const specPath = path.join(ROOT, 'e2e/orientation-rotation.spec.ts');
    expect(fs.existsSync(specPath)).toBe(true);

    const { source, sf } = parseTsFile(specPath);
    const violations: string[] = [];

    const visit = (node: ts.Node) => {
      if (
        ts.isPropertyAssignment(node) &&
        (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
        node.name.text === 'force' &&
        node.initializer.kind === ts.SyntaxKind.TrueKeyword
      ) {
        violations.push(
          `e2e/orientation-rotation.spec.ts:${lineOf(sf, node)} uses force: true — orientation E2E tests must use real non-forced clicks so occlusion/offscreen bugs cannot hide`
        );
      }
      ts.forEachChild(node, visit);
    };

    visit(sf);

    if (!source.includes('elementFromPoint')) {
      violations.push(
        'e2e/orientation-rotation.spec.ts must verify click hit-targets using document.elementFromPoint'
      );
    }
    if (!source.includes('orientationchange')) {
      violations.push(
        'e2e/orientation-rotation.spec.ts must dispatch orientationchange during viewport rotations'
      );
    }

    expect(violations).toEqual([]);
  });
});
