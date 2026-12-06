// Metro config: Expo defaults plus react-native-svg-transformer, so `import Peek from
// '@/assets/monsters/peek.svg'` gives a React component on iOS, Android and web.
// SVGR options (unique ids per file) live in .svgrrc.js.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.transformer = {
  ...config.transformer,
  babelTransformerPath: require.resolve('react-native-svg-transformer/expo'),
};
config.resolver = {
  ...config.resolver,
  assetExts: config.resolver.assetExts.filter((ext) => ext !== 'svg'),
  sourceExts: [...config.resolver.sourceExts, 'svg'],
};

module.exports = config;
