// SVGR config for react-native-svg-transformer. This replaces the transformer's default
// svgoConfig, so it repeats those overrides and adds one thing: prefixIds.
//
// Why: svgo shortens every id to "a", "b", ... in each file. On web, react-native-svg
// renders real DOM <svg> nodes, so two different monsters on one page would share
// clip-path ids and clip each other. Prefixing with the file name keeps ids unique.
// Colours are never touched (convertColors: false): monster colours are baked in.
const path = require('path');

module.exports = {
  native: true,
  plugins: ['@svgr/plugin-svgo', '@svgr/plugin-jsx'],
  svgoConfig: {
    plugins: [
      {
        name: 'preset-default',
        params: {
          overrides: {
            inlineStyles: { onlyMatchedOnce: false },
            removeViewBox: false,
            removeUnknownsAndDefaults: false,
            convertColors: false,
          },
        },
      },
      {
        name: 'prefixIds',
        params: {
          delim: '-',
          prefix: (_node, info) =>
            'mf-' + path.basename((info && info.path) || 'svg', '.svg').replace(/[^a-zA-Z0-9]/g, '-'),
        },
      },
    ],
  },
};
