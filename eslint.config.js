// ESLint flat config: Expo's base plus the Meshfolk design rules that a linter can check.
// Run with `npm run lint`.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// Files that may hold raw colours and font names: the theme only.
const THEME_FILES = ['src/theme/**'];

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'node_modules/*', '.expo/*', 'supabase/*', 'tests/*', 'mf/*', 'web-build/*'],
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
    // expo-speech-recognition is native code that Expo Go does not have: importing its
    // JavaScript crashes there. src/lib/speech/engine.ts loads the module with
    // requireOptionalNativeModule; everything else imports its types only.
    files: ['app/**/*.{ts,tsx}', 'src/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'expo-speech-recognition',
              allowTypeImports: true,
              message: 'Use useSpeechInput from @/lib/speech. Only `import type` from this package (it crashes Expo Go).',
            },
          ],
        },
      ],
    },
  },
]);
