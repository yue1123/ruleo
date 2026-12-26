/**
 * 常见脚本名的说明：不用在 `ruleo.config.ts` 里写，`ruleo run` 的列表里就有。
 *
 * 只收两种：各种项目里都是这个意思的（dev、build），和共享包、项目模板约定好的（verify、depcheck）。
 * 项目里同名的脚本不是这个意思时，在 `scriptInfo.common` 或 `scriptInfo.packages` 里改写，写成 `''` 去掉。
 */
export const DEFAULT_SCRIPT_INFO: Readonly<Record<string, string>> = {
  build: '构建',
  depcheck: '依赖检查：分层方向、循环依赖、依赖卫生',
  dev: '启动开发服务器',
  'docs:dev': '启动文档站',
  format: '用 Prettier 格式化全部文件',
  i18n: '检查界面文案：缺的、没人用的、占位符写坏的',
  knip: '找没人用的文件、导出和依赖',
  lint: '代码检查（oxlint + ESLint），只检查不修改',
  'lint:fix': '自动修复 lint 问题',
  'lint:style': '样式检查（Stylelint）',
  prepack: '打包发布前自动运行',
  prepare: '安装依赖后自动运行',
  preview: '预览构建结果',
  test: '运行测试',
  'test:e2e': '用真实浏览器跑的测试',
  'test:repeat': '把改动影响到的测试重复跑多遍，找出时过时不过的',
  typecheck: '类型检查',
  verify: '改完代码必跑：全部检查',
}
