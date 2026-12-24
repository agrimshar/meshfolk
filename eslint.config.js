// ESLint flat config: Expo's base, the Meshfolk design rules that a linter can check, the
// boundary around the backend, and a light set for the tests and scripts.
// Run with `npm run lint`. A later block that names a rule replaces that rule's options for its
// files; it never adds to them. So each restricted-imports block below repeats what still holds.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// Files that may hold raw colours and font names: the theme only.
const THEME_FILES = ['src/theme/**'];

// expo-speech-recognition is native code that Expo Go does not have: importing its JavaScript
// crashes there. src/lib/speech/engine.ts loads the module with requireOptionalNativeModule;
// everything else imports its types only.
const NO_SPEECH_PACKAGE = {
  name: 'expo-speech-recognition',
  allowTypeImports: true,
  message: 'Use useSpeechInput from @/lib/speech. Only `import type` from this package (it crashes Expo Go).',
};

// Nothing here drops unused exports from a build, so one value import of the package's index, or
// of its icons folder, brings every icon Lucide has: 2.3 MB. The type is free.
const NO_ICON_INDEX = {
  name: 'lucide-react-native',
  allowTypeImports: true,
  message: "Use `icons` from @/components. A new icon is one line in src/components/icons.ts, from 'lucide-react-native/icons/<name>'.",
};
const NO_ICON_FOLDER = { ...NO_ICON_INDEX, name: 'lucide-react-native/icons' };

// The packages no file in the app may import as a whole.
const NO_PACKAGES = [NO_SPEECH_PACKAGE, NO_ICON_INDEX, NO_ICON_FOLDER];

// The app reaches the backend only through hooks: a screen, popup or component that calls `api`
// or `supabase` itself skips the cache, the offline queue and the error copy.
const NO_BACKEND = {
  group: ['**/lib/backend', '**/lib/supabase'],
  allowTypeImports: true,
  message: "Call a hook from the feature's hooks.ts. Only hooks, queries, offline files and src/lib import the backend.",
};

// The files that may: src/lib, and in a feature its hooks, queries and queued actions.
const BACKEND_FILES = [
  'src/lib/**',
  'src/features/**/{hooks,queries,offline}.ts',
  'src/features/**/{hooks,queries}/**/*.ts',
  'src/features/**/*{Hooks,Query,Queries}.ts',
  'src/features/**/use[A-Z]*.ts',
  // Helpers those files call, named one by one. New code goes into a hook or a query instead.
  'src/features/auth/session.tsx',
  'src/features/auth/signIn.ts',
  'src/features/chat/open.ts',
  'src/features/meet/connected.ts',
  'src/features/meet/pendingConnect.ts',
  'src/features/profile/suggest.ts',
];

// Plain Node code, outside the app: tests, build scripts and the tools' config files.
const NODE_FILES = ['tests/**/*.{ts,mjs,js}', 'scripts/**/*.{mjs,js}', '*.{js,mjs,mts}'];

module.exports = defineConfig([
  expoConfig,
  {
    // supabase/functions is Deno code: `npm run check:functions` checks it.
    ignores: ['dist/*', '**/node_modules/*', '.expo/*', '.claude/*', 'supabase/*', 'mf/*', 'web-build/*'],
  },
  {
    files: ['app/**/*.{ts,tsx}', 'src/**/*.{ts,tsx}'],
    ignores: THEME_FILES,
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          // "No hex in components": every colour comes from useTheme().colors.
          selector: 'Literal[value=/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]',
          message: 'No hex colours outside src/theme. Use useTheme().colors.<token>.',
        },
        {
          selector: 'Literal[value=/^rgba?\\(/]',
          message: 'No rgb()/rgba() colours outside src/theme. Use useTheme().colors.<token>.',
        },
        {
          // "No raw font names": type comes from <Text variant> or theme.type.
          selector: 'Property[key.name="fontFamily"]',
          message: 'No fontFamily outside src/theme. Use <Text variant="..."> or theme.type.<style>.',
        },
      ],
    },
  },
  {
    // Screens and features use the Meshfolk primitives, never the raw ones.
    files: ['app/**/*.{ts,tsx}', 'src/features/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-native',
              importNames: ['Text', 'Modal', 'Button', 'SafeAreaView'],
              message: 'Use Text, Popup, Button and Screen from @/components.',
            },
            {
              name: 'react-native-safe-area-context',
              importNames: ['SafeAreaView'],
              message: 'Use Screen from @/components.',
            },
            {
              name: 'expo-blur',
              message: 'Use Glass from @/components.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['app/**/*.{ts,tsx}', 'src/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', { paths: NO_PACKAGES, patterns: [NO_BACKEND] }],
    },
  },
  {
    files: BACKEND_FILES,
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', { paths: NO_PACKAGES }],
    },
  },
  {
    files: NODE_FILES,
    languageOptions: { globals: { Buffer: 'readonly' } },
    // The tests keep their own node_modules, which need not be installed to lint. TypeScript
    // checks the imports of tests/backend; a script stops at once on a wrong one.
    rules: { 'import/no-unresolved': 'off' },
  },
  {
    // Tests read like notes: a name kept for the reader is no fault. The rest of the base holds.
    files: ['tests/**/*.{ts,mjs,js}'],
    rules: { 'no-unused-vars': 'off', '@typescript-eslint/no-unused-vars': 'off' },
  },
]);
