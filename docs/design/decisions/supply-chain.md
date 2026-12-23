# 依赖的供应链防护：用 pnpm 自带的设置

- 状态：已采纳
- 日期：2026-11-25

## 背景

代码主要由 agent 来写，而 agent 加依赖很随意：遇到问题先装个包，包名还可能是编出来的。有人专门抢注这类名字，在里面放恶意的安装脚本（slopsquatting）。正常的包被盗号发布恶意版本，也屡见不鲜。

这类攻击有两个共同点：

- **恶意版本活不长**：通常几个小时内就会被发现并从 npm 撤下，中招的是这段时间里安装的人
- **靠安装脚本动手**：`postinstall` 在 `pnpm install` 时就执行，不用等代码被引用

## 决策

本仓库和模板生成的项目，都在 `pnpm-workspace.yaml` 里写三项设置（单包项目也用这个文件，不写 `packages` 字段）：

```yaml
minimumReleaseAge: 1440
minimumReleaseAgeExclude:
  - '@ruleo/*'
strictDepBuilds: true
ignoredBuiltDependencies:
  - core-js
  - lefthook
  - vue-demi
```

| 设置                       | 作用                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------ |
| `minimumReleaseAge`        | 只安装发布满 1 天（单位是分钟）的版本，避开恶意版本最危险的那几个小时                                  |
| `minimumReleaseAgeExclude` | 排除 `@ruleo/*`：共享包刚发布就要能装上                                                                 |
| `strictDepBuilds`          | 依赖带安装脚本、又没有被明确允许或忽略时，安装直接失败（pnpm 10 默认只是跳过并警告，警告很容易被忽略） |
| `ignoredBuiltDependencies` | 看过脚本、确认不需要运行的包。允许运行的写进 `onlyBuiltDependencies`，用 `pnpm approve-builds` 选择    |

`pnpm-workspace.yaml` 和 `.npmrc` 加进 Git hooks 的 [`risky-paths`](/reference/git-hooks/rules#risky-paths)：agent 改了它们（调低 `minimumReleaseAge`、允许某个包跑脚本），提交时要人确认。

模板的 `AGENTS.md` 里写明：刚发布的版本装不上是预期的；新依赖要跑安装脚本时告诉用户，由用户决定。

## 原因

- **pnpm 自带，不加新工具**：pnpm 10.16 起支持 `minimumReleaseAge`，`strictDepBuilds` 更早。使用方本来就用 pnpm，不用额外装扫描工具，也不用联网查漏洞库
- **1 天**：足够覆盖大多数恶意版本被发现、撤下的时间。代价是新版本晚一天才能用，修安全漏洞的紧急版本可以临时加进 `minimumReleaseAgeExclude`（这个改动同样要人确认）
- **把「忽略」写明**：现有依赖里 lefthook、core-js（本仓库还有 esbuild）带安装脚本，pnpm 10 默认就不运行，一直没出问题。写进 `ignoredBuiltDependencies` 不改变行为，只是把「看过、不需要」记下来；以后再出现新的带脚本的包，安装会失败，逼着有人看一眼。第一个这样被拦下的是 `@tanstack/vue-query` 依赖的 vue-demi，看过后也加进了忽略列表（见 [模板的数据请求和工具库](./data-libraries#代价与约束)）
- **配置文件要人确认**：防护写在文件里，agent 同样能改掉，所以和 lint、tsconfig 一样纳入 `risky-paths`

## 代价与约束

- 新依赖带安装脚本时 `pnpm install` 会失败，要人看过脚本再决定放进哪个列表
- 手动把包加进 `ignoredBuiltDependencies` 后，直接 `pnpm install` 仍会报 `ERR_PNPM_IGNORED_BUILDS`（pnpm 10.18.1）：上次的结果记在 `node_modules/.modules.yaml` 里，要删掉 `node_modules` 再装
- 想用刚发布的版本要等一天，或者临时排除它
- 不检查「新增依赖」本身：agent 正常加依赖很频繁，每次都要人确认代价太大。被抢注的包名几乎都是新发布的，已经被 `minimumReleaseAge` 挡住
