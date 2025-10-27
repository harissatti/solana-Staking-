const webpack = require('webpack');

module.exports = function override(config) {
  const fallback = config.resolve.fallback || {};
  Object.assign(fallback, {
    "crypto": require.resolve("crypto-browserify"),
    "stream": require.resolve("stream-browserify"),
    "assert": require.resolve("assert"),
    "http": require.resolve("stream-http"),
    "https": require.resolve("https-browserify"),
    "os": require.resolve("os-browserify"),
    "url": require.resolve("url"),
    "process": require.resolve("process/browser.js"),
    "vm": require.resolve("vm-browserify")
  });
  config.resolve.fallback = fallback;
  
  // Suppress source map warnings
  config.module.rules.push({
    test: /\.js$/,
    enforce: "pre",
    use: ["source-map-loader"],
    exclude: [
      /node_modules\/@reown\/appkit-ui/,
      /node_modules\/@reown\/appkit-utils/,
      /node_modules\/@reown\/appkit-wallet/,
      /node_modules\/@reown\/appkit/
    ]
  });
  
  config.plugins = (config.plugins || []).concat([
    new webpack.ProvidePlugin({
      process: 'process/browser.js',
      Buffer: ['buffer', 'Buffer']
    })
  ]);
  
  // Ignore source map warnings
  config.ignoreWarnings = [
    /Failed to parse source map/,
    /Module Warning \(from .*source-map-loader.*\):/
  ];
  
  return config;
}