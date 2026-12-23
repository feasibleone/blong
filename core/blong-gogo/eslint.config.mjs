import config from '../../tools/eslint/config.mjs';

// The deliberately broken fixture lives under test/fixture and is excluded from lint/tsc.
export default [{ignores: ['test/**']}, ...config];
