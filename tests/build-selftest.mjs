import { build } from 'esbuild';

// 纯逻辑自测：把 .vue 单文件组件桩为空模块，避免拉入 DOM/Vue 运行时
const stubVue = {
  name: 'stub-vue',
  setup(pluginBuild) {
    pluginBuild.onLoad({ filter: /\.vue$/ }, () => ({ contents: 'export default {};', loader: 'js' }));
  },
};

await build({
  entryPoints: ['tests/selftest.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: 'node_modules/.cache-selftest.mjs',
  plugins: [stubVue],
  logLevel: 'info',
});
