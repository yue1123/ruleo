// 应当零报错：Stylelint 关闭规则的原生写法就是 null，stylelint.config.* 里不检查 unicorn/no-null
const config = { rules: { 'color-named': null } }

export default config
