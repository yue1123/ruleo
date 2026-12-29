# 发版

平时只要合并两次 PR：第一次合并代码，第二次合并 CI 开的「发布」PR。合并后者才会发到 npm。

```mermaid
flowchart LR
  code[改代码<br/>pnpm changeset] --> merge[合并到 main] --> pr[CI 打开或更新<br/>发布 PR] --> ship[合并发布 PR] --> publish[CI 检查、发布<br/>建 Release]
  class ship ghHit
```

## 写变更说明 {#changeset}

改动影响使用者时，和代码一起提交一份变更说明：

```sh
pnpm changeset
```

选改到的包和升级类型，写一句说明，它会在 `.changeset/` 下生成一个文件。这句话原样出现在更新日志、发布 PR 和 GitHub Release 里，写给使用者看：说清现在有什么不同，要不要改配置。

| 改了什么                                     | 选      |
| -------------------------------------------- | ------- |
| 修 bug、误报，改报错文字                     | `patch` |
| 新功能、新规则、改默认值、不兼容的改动       | `minor` |
| 1.0 之前不选，选了会直接发成 1.0.0（有检查） | `major` |

- 一次改了几个包，写在同一份说明里，Release 里就只列一次
- 只改文档、测试、`playground/`、仓库自己的配置，不用写。没写说明的改动不会触发发版，也不会出现在更新日志里
- 没有终端时（agent）直接新建 `.changeset/<随便起的名字>.md`：

```md
---
'@ruleo/eslint-config': patch
---

修复 xxx 规则在 Vue 文件里的误报
```

## 发一个版本 {#ship}

1. 合并「chore: 发布 x.y.z」这个 PR。里面是改好的版本号和各包的 `CHANGELOG.md`，合并之前看一遍说明写得对不对
2. 在 Actions 里看 `release` 跑完：检查 → 打包 → 发布 → 建 Release
3. 升了 minor 时，合并模板仓库里「feat: @ruleo/\* 升级到 x.y.z」这个 PR：`^0.1.0` 不包含 `0.2.0`，合并之前新项目装的还是旧版。它由模板仓库每天检查一次 npm 后自动提，不想等就在那边的 Actions 里手动运行 `upgrade-ruleo`，见 [维护模板仓库](/guide/create/templates#upgrade-ruleo)

所有包共用一个版本号，一次全部发布，没改动的包也会跟着升。不急着发就先不合并，之后的改动会并进同一个 PR。

发布 PR 是 CI 开的，GitHub 不会为它自动运行检查。合并以后会先跑完整检查，没过就不会发布；想合并之前就看到结果，在 Actions 页面选 `verify`，对 `changeset-release/main` 分支手动运行。

## 出错了怎么办 {#failed}

- **检查没过**：修好后合并到 `main`，会重新走一遍。这次修复不要写变更说明，写了会先回到「更新发布 PR」，这个版本就跳过了
- **发到一半失败**：在 Actions 里重新运行失败的 job，已经发出去的包会跳过
- **发出去才发现有问题**：版本号不能重复使用，修好再发一个 patch。旧版本用 `npm deprecate @ruleo/xxx@x.y.z "原因"` 标记，不要 unpublish

## beta 版本 {#beta}

`.changeset/pre.json` 存在时处在 beta 阶段：流程和平时一样，发出来的是 `0.1.0-beta.0`、`0.1.0-beta.1`……已经用过的变更说明移到 `.changeset/pre/`，留着写进正式版的日志，不要删。

- **安装时不用写 `@beta`**：还没有正式版时，npm 的 `latest` 就指向最新的 beta，`pnpm add -D @ruleo/cli` 装到的就是它。`beta` 这个 tag 会停在第一个 beta，写 `@beta` 反而装到旧的
- **范围写 `^0.1.0-beta.0`**：它包含之后的 beta 和 `0.1.x` 正式版；`^0.1.0` 不包含 beta，装不上
- **发正式版**：运行 `pnpm changeset pre exit`，把改动提交到 `main`。CI 开的「发布」PR 就变成 `0.1.0`，合并后发出
- **以后再开一轮 beta**：`pnpm changeset pre enter beta`。有了正式版以后，beta 只发到 `beta` 这个 tag，要写 `@beta` 才装得到

## 首次发布 {#first}

npm 要求包已经存在，才能授权 CI 发布，所以第一个版本（`0.1.0-beta.0`）在本机手动发。只做一次：

1. 推到 GitHub，在 Actions 里看 `release`。检查和打包要通过；**`publish` 这一步会失败，是预期的**，因为 npm 还没有授权
2. 在 Settings → Actions → General 勾上「Allow GitHub Actions to create and approve pull requests」
3. 登录 npm，在推上去的那个提交上发布。提示验证时选 5 分钟内不再询问：

   ```sh
   npm login
   pnpm changeset publish --no-git-tag
   ```

4. 在本机建这一版的 Release。不要重新运行 CI 里失败的 job：npm 还没有授权，照样会失败

   ```sh
   node .github/scripts/release-notes.mts | gh release create v0.1.0-beta.0 --title v0.1.0-beta.0 --prerelease --notes-file -
   ```

5. 准备发 `0.1.0-beta.1` 时，给每个包登记可信发布者，需要 npm 11.15 以上：

   ```sh
   for p in $(ls configs packages | grep -v ':$'); do npm trust github "@ruleo/$p" --file release.yml --repo yue1123/ruleo --allow-publish --yes; sleep 2; done
   ```

   登记以后 **2 天之内**合并发布 PR，由 CI 发出去。超过 2 天没有成功发布过，登记会过期，要重新来一次

6. 确认 CI 能发布以后，在每个包的设置里选「Require two-factor authentication and disallow tokens」

以后新增一个包时，它也要先在本机发一次，再登记（第 3、5 步，只对新包做）。

## 流程写在哪 {#files}

| 文件                                | 管什么                                                            |
| ----------------------------------- | ----------------------------------------------------------------- |
| `.changeset/config.json`            | 统一版本（`fixed`）、公开发布                                     |
| `.changeset/pre.json`               | 有这个文件就是在 beta 阶段                                        |
| `.github/workflows/release.yml`     | 更新发布 PR、打包、发布、建 Release。npm 按这个文件名认，不要改名 |
| `.github/workflows/verify.yml`      | 完整检查，发布之前也跑它                                          |
| `.github/workflows/docs.yml`        | `release` 成功后发布文档站，见 [写文档：发布](./docs#deploy)      |
| `.github/scripts/release-notes.mts` | 把各包的更新日志合成一份 Release 说明                             |

为什么这样做，见 [架构决策：发版](/design/decisions/release)。
