import fs from 'fs';
import path from 'path';
import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);

function resolveRepoAndRemotionDirs(contextDir?: string): {
  repoRoot: string;
  remotionRoot: string;
} {
  const candidates = [
    contextDir,
    process.cwd(),
    path.resolve(process.cwd(), 'remotion'),
    path.resolve(__dirname),
  ].filter((d): d is string => Boolean(d));

  for (const start of candidates) {
    let cur = path.resolve(start);
    for (let depth = 0; depth < 6; depth++) {
      if (
        fs.existsSync(path.join(cur, 'src', 'director', 'protocol.ts')) &&
        fs.existsSync(path.join(cur, 'remotion', 'src', 'index.ts'))
      ) {
        return {
          repoRoot: cur,
          remotionRoot: path.join(cur, 'remotion'),
        };
      }
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
  }

  const fallbackRemotion = contextDir ? path.resolve(contextDir) : process.cwd();
  return {
    repoRoot: path.resolve(fallbackRemotion, '..'),
    remotionRoot: fallbackRemotion,
  };
}

export function overrideDirectorWebpackConfig(
  currentConfiguration: Parameters<Parameters<typeof Config.overrideWebpackConfig>[0]>[0],
) {
  const { repoRoot, remotionRoot } = resolveRepoAndRemotionDirs(currentConfiguration.context);
  const srcRoot = path.resolve(repoRoot, 'src');
  const assetsIconsRoot = path.resolve(repoRoot, 'assets', 'icons');
  const emptyShim = path.resolve(remotionRoot, 'src', 'shims', 'empty.ts');

  const existingRules = currentConfiguration.module?.rules ?? [];

  // Exclude assets/icons/*.svg from Remotion's default file/asset rules so our asset/source rule handles them cleanly.
  const patchedRules = existingRules.map((rule) => {
    if (
      rule &&
      typeof rule === 'object' &&
      'test' in rule &&
      rule.test instanceof RegExp &&
      rule.test.test('icon.svg')
    ) {
      const existingExclude = rule.exclude;
      return {
        ...rule,
        exclude: existingExclude
          ? Array.isArray(existingExclude)
            ? [...existingExclude, assetsIconsRoot]
            : [existingExclude, assetsIconsRoot]
          : assetsIconsRoot,
      };
    }
    return rule;
  });

  return {
    ...currentConfiguration,
    resolve: {
      ...currentConfiguration.resolve,
      extensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.web.js', '.js', '.json'],
      alias: {
        ...(currentConfiguration.resolve?.alias ?? {}),
        '@': srcRoot,
        'react-native$': 'react-native-web',
        'react-native-mmkv': emptyShim,
        'react-native-reanimated': emptyShim,
        'react-native-svg': emptyShim,
        'expo-haptics': emptyShim,
        'expo-av': emptyShim,
        'expo-audio': emptyShim,
        'expo-file-system': emptyShim,
      },
    },
    module: {
      ...currentConfiguration.module,
      rules: [
        ...patchedRules,
        {
          test: /\.svg$/i,
          include: [assetsIconsRoot],
          type: 'asset/source',
        },
        {
          test: /\.(webp|png|jpe?g)$/i,
          type: 'asset/resource',
        },
      ],
    },
  };
}

Config.overrideWebpackConfig(overrideDirectorWebpackConfig);
