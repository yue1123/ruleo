/** 骨架的 README.md：维护这个模板仓库的人只看这一份就能改，不用先读 ruleo 的文档 */

export function readme(name: string): string {
  return `# ${name}

模板仓库：\`ruleo create\` 从这里创建项目，\`ruleo generate\` 从这里拉生成器。改完合并到 \`main\` 就生效，不用发版。

## 目录结构

\`\`\`
templates.json          有哪些项目模板，每个用到哪些层
layers/<层>/            几个模板共用的文件
templates/<模板>/       某个模板独有的文件，最后叠加
generators.json         有哪些生成器：名字怎么写、有哪些选项、模板文件在哪
generators/<生成器>/    生成器的模板文件，按框架分成 vue/、react/
\`\`\`

两份清单可以只留一份：只要项目模板就删掉 \`generators.json\` 和 \`generators/\`，只要生成器就删掉另外三个。其他文件（如这份 README）不会进入生成的项目。

## 使用

把仓库推到自己的 git 服务器，然后：

\`\`\`sh
ruleo create my-app --template vue-app --source <这个仓库的 git 地址>

cd my-app
ruleo generate list                               # 列出生成器
ruleo generate new page users --set title=用户
ruleo generate new component UserCard
ruleo generate new hook useUsers
\`\`\`

从 git 地址创建的项目记下了来源，\`generate\` 不用再写 \`--source\`。已有的项目在 \`ruleo.config.ts\` 里写 \`generate: { source: '<git 地址>' }\`。

生成的代码都带测试。已有的项目没有装测试工具时先装上，不然类型检查会报找不到这些包：

\`\`\`sh
pnpm add -D vitest jsdom @vue/test-utils                              # Vue
pnpm add -D vitest jsdom @testing-library/react @testing-library/dom  # React
\`\`\`

再在 \`vite.config.ts\` 第一行加 \`/// <reference types="vitest/config" />\`，配置里加 \`test: { environment: 'jsdom', globals: true }\`，在 \`package.json\` 加脚本 \`"test": "vitest run"\`。

## 改项目模板

- 按 \`layers\` 的顺序叠加各层，最后叠加 \`templates/<模板>/\`
- \`package.json\` 会合并，同一个键写了不同的值时报错；其他文件只能出现在一处
- 新增模板：建 \`templates/<模板>/\`，在 \`templates.json\` 里登记。新增层也一样，建 \`layers/<层>/\` 再写进模板的 \`layers\`
- \`starters\` 是起始代码：生成以后归项目的文件和目录。项目改过以后，\`ruleo upgrade-template\` 就不再动它们；以后还要靠升级修的不要写进去

## 改生成器

模板文件的路径就是输出的路径，\`.template\` 后缀会去掉。只有两种占位符，不支持条件和循环：

| 写在哪   | 写法             | 例子                            |
| -------- | ---------------- | ------------------------------- |
| 文件路径 | \`__变量__\`       | \`src/components/__name__/index.vue\` |
| 文件内容 | \`<%= 变量 %>\`    | \`export function <%= name %>()\` |

能用的变量，以名字 \`users/UserCard\` 为例：

| 变量        | 值               |
| ----------- | ---------------- |
| \`path\`      | \`users/UserCard\` |
| \`name\`      | \`UserCard\`       |
| \`directory\` | \`users\`          |
| 选项名      | \`--set\` 的值     |

后面可以接 \`.pascal\`、\`.camel\`、\`.kebab\`、\`.constant\` 换大小写，如 \`<%= name.kebab %>\` 是 \`user-card\`。

新增生成器（如 store、接口模块）：建 \`generators/<生成器>/\`，在 \`generators.json\` 里登记。不分框架的写 \`"files": "generators/<生成器>"\`，分框架的写 \`frameworks\`。生成器只新建文件，不改已有的，所以新文件要能自动生效，如模板里的路由是按 \`src/pages/\` 的目录收集的。

组件是一个目录，根组件是里面的 \`index\`；测试放在旁边的 \`__tests__/\`，项目里用 \`pnpm test\` 跑（Vitest）。路径里的 \`__tests__\` 不是变量，原样保留。改了生成器的代码，测试一起改。

## 改完怎么验证

\`--source\` 写本地目录时直接读工作区，不用先提交：

\`\`\`sh
ruleo create ../try-app --template vue-app --source .
cd ../try-app
pnpm install
ruleo generate new page users --set title=用户 --source <这个仓库的目录>
pnpm test
pnpm build
\`\`\`
`
}
