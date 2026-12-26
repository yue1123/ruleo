# 写生成器

在**模板仓库**里写，不在使用它的项目里。根目录的 `generators.json` 是清单，每个生成器指向一个模板目录。怎么使用见 [generate.md](generate.md)。

## 还没有模板仓库

```sh
pnpm ruleo templates init my-templates
```

新建一个带 git 的仓库：Vue、React 的项目模板，加上 `page`、`component`、`hook` 三个生成器（都带 Vitest 测试），在它们的基础上改就行，具体写在它的 `README.md` 里。目录要不存在或是空的，不能用来给已有的仓库补文件；建在项目外面，不要建进使用它的项目里。

已有模板仓库、只是没有生成器的，在根目录加下面的 `generators.json`。

## 清单

```json
{
  "schemaVersion": 1,
  "generators": {
    "page": {
      "description": "新建一个页面（约定式路由，src/pages/ 下）",
      "name": {
        "description": "页面路径，相对 src/pages/，不带扩展名",
        "example": "users/[id]",
        "pattern": "[a-z0-9\\[\\]/-]+"
      },
      "options": {
        "title": { "description": "页面标题", "required": true },
        "layout": {
          "description": "页面布局",
          "choices": ["default", "blank"],
          "default": "default"
        }
      },
      "frameworks": { "vue": "generators/page/vue" }
    },
    "component": {
      "description": "新建一个页面组件",
      "name": {
        "description": "页面目录/组件名，组件名大驼峰",
        "example": "users/UserCard",
        "pattern": "[a-z0-9/-]+/[A-Z][A-Za-z0-9]*"
      },
      "files": "generators/component"
    }
  }
}
```

- `description`、`name.description`、`name.example` 必填。它们会显示在 `generate list` 里，agent 照着 `example` 写名字，所以要能直接用，并且符合自己的 `pattern`
- `pattern` 对整个名字匹配，不写 `^`、`$`。不要写 `([a-z0-9]+-?)+` 这种重复里再套重复的，长名字会卡住；写成 `[a-z0-9]+(?:-[a-z0-9]+)*`
- 选项名是 camelCase，不能叫 `name`、`path`、`directory`；有 `choices` 时要写 `default` 或 `required`
- `files`（一个目录）和 `frameworks`（按 `vue`、`react` 各一个目录）二选一
- `"base": "root"` 写到仓库根目录下，如新建一个包，只能配 `files`；不写时写到目标包里
- 不认识的字段会报错

## 模板文件

模板目录下每个文件对应一个输出文件，路径照搬。如 `generators/component/src/pages/__directory__/components/__name__/index.vue.template`，测试是旁边的 `__tests__/index.test.ts.template`：

```vue
<template>
  <div class="<%= name.kebab %>" />
</template>
```

| 写法                   | 作用                                                                     |
| ---------------------- | ------------------------------------------------------------------------ |
| 路径里的 `__变量__`    | 换成变量的值；`__tests__`、`__mocks__` 等原样保留                        |
| 内容里的 `<%= 变量 %>` | 换成变量的值。只有替换，没有条件和循环；差别大的写成两个生成器或两个框架 |
| `.template` 后缀       | 输出时去掉，免得模板仓库自己的 lint 和类型检查去查它                     |

| 变量        | 名字是 `users/UserCard` 时                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| `path`      | `users/UserCard`                                                                                         |
| `name`      | `UserCard`                                                                                               |
| `directory` | `users`；名字只有一段时是空的                                                                            |
| 选项名      | `--set` 的值，没写时是 `default`                                                                         |
| 加后缀      | `name.pascal`（`UserCard`）、`.camel`（`userCard`）、`.kebab`（`user-card`）、`.constant`（`USER_CARD`） |

不能用符号链接。

## 调试

在一个使用它的项目里用 `--source` 指到本地的模板仓库，直接读工作区，不用先提交：

```sh
pnpm ruleo generate list --source ../templates
pnpm ruleo generate new component users/UserCard --source ../templates --patch
```

清单或模板写错时，报错指出是哪个字段、哪个文件第几行。最后不带 `--patch` 真实生成一遍，跑 `pnpm ruleo check --changed`：生成的代码要能通过项目的全部检查。
