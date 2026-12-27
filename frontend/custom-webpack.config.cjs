const webpack = require('webpack');

// Angular already transpiles the shared ES2022 output for the configured targets.
module.exports = {
  plugins: [new webpack.ContextReplacementPlugin(/moment[/\\]locale$/, /en/)],
};
