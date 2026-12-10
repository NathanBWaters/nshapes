/**
 * Jest-only Babel plugin that turns `lazySplit(() => import('./X'))` and
 * `lazySplitNamed(() => import('./X'), 'Foo')` into synchronous `require('./X')`
 * wrappers so synchronous React Testing Library suites never flake on Suspense,
 * while Metro (Web / iOS / Android) keeps pure ES dynamic `import()` async chunks.
 */
function lazySplitTestSyncPlugin({ types: t }) {
  return {
    visitor: {
      ImportDeclaration(path) {
        if (!path.node.source.value.endsWith("lazySplit")) return;
        const specNames = new Set(
          path.node.specifiers
            .filter((s) => t.isImportSpecifier(s))
            .map((s) => s.imported.name)
        );
        if (specNames.has("lazySplit") && !specNames.has("__lazySplitSync")) {
          path.node.specifiers.push(
            t.importSpecifier(
              t.identifier("__lazySplitSync"),
              t.identifier("__lazySplitSync")
            )
          );
        }
        if (
          specNames.has("lazySplitNamed") &&
          !specNames.has("__lazySplitNamedSync")
        ) {
          path.node.specifiers.push(
            t.importSpecifier(
              t.identifier("__lazySplitNamedSync"),
              t.identifier("__lazySplitNamedSync")
            )
          );
        }
        if (
          specNames.has("lazyModuleLoader") &&
          !specNames.has("__lazyModuleLoaderSync")
        ) {
          path.node.specifiers.push(
            t.importSpecifier(
              t.identifier("__lazyModuleLoaderSync"),
              t.identifier("__lazyModuleLoaderSync")
            )
          );
        }
      },
      CallExpression(path) {
        const { callee, arguments: args } = path.node;
        if (!t.isIdentifier(callee)) return;
        const isDefault = callee.name === "lazySplit";
        const isNamed = callee.name === "lazySplitNamed";
        const isModule = callee.name === "lazyModuleLoader";
        if (!isDefault && !isNamed && !isModule) return;
        const loaderArg = args[0];
        if (!loaderArg || !t.isArrowFunctionExpression(loaderArg)) return;
        const body = loaderArg.body;
        if (
          !t.isCallExpression(body) ||
          !t.isImport(body.callee) ||
          body.arguments.length !== 1 ||
          !t.isStringLiteral(body.arguments[0])
        ) {
          return;
        }
        const specifier = body.arguments[0];
        callee.name = isDefault
          ? "__lazySplitSync"
          : isNamed
            ? "__lazySplitNamedSync"
            : "__lazyModuleLoaderSync";
        args[0] = t.arrowFunctionExpression(
          [],
          t.callExpression(t.identifier("require"), [specifier])
        );
      },
    },
  };
}

module.exports = function (api) {
  const presetHandlesCompiler = api.caller((caller) =>
    Boolean(caller?.supportsReactCompiler)
  );
  const isWeb = api.caller((caller) =>
    Boolean(caller && (caller.platform === "web" || caller.bundler === "webpack"))
  );
  const isTest = api.env("test");

  return {
    presets: [
      [
        "babel-preset-expo",
        {
          jsxImportSource: "nativewind",
          "react-compiler": { panicThreshold: "none" },
          // Disable preset's unconfigured auto-injected worklets plugin so we register
          // it exactly once below with `omitNativeOnlyData: true` on Web (native unchanged).
          worklets: false,
          reanimated: false,
        },
      ],
      "nativewind/babel",
    ],
    plugins: [
      ...(isTest ? [lazySplitTestSyncPlugin] : []),
      ...(!presetHandlesCompiler
        ? [
            [
              "babel-plugin-react-compiler",
              {
                target: "19",
                panicThreshold: "none",
                sources: (filename) =>
                  Boolean(filename && !filename.includes("node_modules")),
              },
            ],
          ]
        : []),
      [
        "react-native-worklets/plugin",
        isWeb ? { omitNativeOnlyData: true } : {},
      ],
    ],
  };
};
