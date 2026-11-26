import { build } from 'esbuild';
const entry = process.argv[2] ?? 'tests/selftest.ts';
const stubVue = { name: 'stub-vue', setup(b) { b.onLoad({ filter: /\.vue$/ }, () => ({ contents: 'export default {};', loader: 'js' })); } };
await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: 'node_modules/.cache-run.mjs', plugins: [stubVue], logLevel: 'warning' });
