# generate

- 不执行模板仓库里的代码，占位符只做替换：模板来自另一个仓库，能带代码就是每次运行都执行远端代码
- 不能写出目标目录的名字规则写死，不加关掉它的选项；`generate.names` 只能收紧
- 多了一种会让写入中途失败的情况时，在 `disk.ts` 的 `planFile` 里提前算成冲突：有冲突要一个文件都不写
- 改了清单格式、变量、报错 code，同步 `docs/cli/reference.md#generators-json`
