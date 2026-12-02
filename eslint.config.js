import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // `const { id, ...patch } = row` drops keys on purpose; `_name` marks an intentionally unused value.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true, varsIgnorePattern: '^_', argsIgnorePattern: '^_' }],
    },
  },
  {
    // Design tokens (docs/DESIGN-TOKENS.md): warn when a value that has a token is written by hand.
    // Only token values are flagged, so intentional one-offs (20px, gap 5, …) stay quiet.
    files: ['src/App.tsx', 'src/components/**/*.{ts,tsx}', 'src/web/**/*.{ts,tsx}'],
    ignores: [
      // Fixed-look images: share card and tier table capture must not follow theme/size presets.
      'src/components/MatchShareCard.tsx',
      'src/components/TierTableCaptureView.tsx',
      'src/components/TierTableScreenshotPreview.tsx',
      'src/components/TierTableWatermarkOverlay.tsx',
    ],
    rules: {
      'no-restricted-syntax': ['warn',
        // `> Literal` / `> ConditionalExpression > Literal`: the value itself or one side of a ternary
        // (a plain descendant match would also hit the index in `space[4]`).
        {
          selector: ":matches(Property[key.name='fontSize'] > Literal, Property[key.name='fontSize'] > ConditionalExpression > Literal)[raw=/^['\"]?(8|9|10|11|12|13|14|15|16|18|22|24)(px)?['\"]?$/]",
          message: 'Use a font-size token: fs.* from src/theme (fsPx.* for SVG attributes).',
        },
        {
          selector: ":matches(Property[key.name=/^(gap|rowGap|columnGap)$/] > Literal, Property[key.name=/^(gap|rowGap|columnGap)$/] > ConditionalExpression > Literal)[raw=/^['\"]?(2|4|6|8|10|12|16|20|24)(px)?['\"]?$/]",
          message: 'Use a spacing token: space[1..9] from src/theme.',
        },
        {
          selector: ":matches(Property[key.name='borderRadius'] > Literal, Property[key.name='borderRadius'] > ConditionalExpression > Literal)[raw=/^['\"]?(4|6|8|10|12|999)(px)?['\"]?$/]",
          message: 'Use a radius token: radius.* from src/theme.',
        },
        {
          selector: "JSXAttribute[name.name='style'] Property[key.name=/^(color|background|backgroundColor)$/] Literal[value=/^(#fff|#ffffff|rgba\\(0, ?0, ?0, ?0\\.78\\)|rgba\\(255, ?255, ?255, ?0\\.0[23]\\))$/i]",
          message: 'Use a theme color: c.textOnColor / c.overlay / c.surfaceTint / c.surfaceTintRaised from src/theme.',
        },
      ],
    },
  },
])
