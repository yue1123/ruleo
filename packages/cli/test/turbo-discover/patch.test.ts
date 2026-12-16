/**
 * `pnpm ruleo turbo-discover --patch`：补丁要能被 git 真实应用，应用之后再检查应当没有要改的了。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, renameSync, readFileSync, writeFileSync } from 'node:fs'

import { runCli } from '../../src/testing.ts'
import { project, workspace, packageJson } from '../helpers.ts'

type Files = Parameters<typeof workspace>[0]

/** 临时仓库要是 git 仓库：补丁用 git apply 应用 */
function repository(files: Files): string {
  const root = workspace(files)
  execFileSync('git', ['init', '--quiet'], { cwd: root })
  return root
}

async function patchOf(cwd: string): Promise<string> {
  const { exitCode, stdout, stderr } = await runCli(['turbo-discover', '--patch'], { cwd })
  expect(exitCode).toBe(0)
  // 没有补丁时内核会在 stderr 说明
  if (stdout !== '') expect(stderr).toBe('')
  return stdout
}

/** 把补丁交给 git：先 --check 确认能干净应用，再应用 */
function apply(cwd: string, patch: string): void {
  const file = path.join(cwd, 'turbo.patch')
  writeFileSync(file, patch)
  execFileSync('git', ['apply', '--check', file], { cwd, stdio: 'pipe' })
  execFileSync('git', ['apply', file], { cwd, stdio: 'pipe' })
}

/** 应用补丁之后还剩哪些结论要处理 */
async function remaining(cwd: string): Promise<string[]> {
  const { stdout } = await runCli(['turbo-discover', '--json'], { cwd })
  const { items } = JSON.parse(stdout) as {
    items: { data: { scripts: { package: string; script: string; verdict: string }[] } }[]
  }
  return (items[0]?.data.scripts ?? [])
    .filter(({ verdict }) => verdict !== 'ok' && verdict !== 'skip')
    .map(({ package: name, script, verdict }) => `${name}#${script} ${verdict}`)
}

describe('--patch', () => {
  it('已有的任务只改要改的字段，没有的任务加上；应用之后没有要改的了', async () => {
    const root = repository({
      'turbo.json': `{
  "$schema": "https://turborepo.dev/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"]
    },
    "lint": {},
    "lint:fix": {}
  }
}
`,
      'packages/a/package.json': packageJson('a', {
        build: 'vite build',
        lint: 'eslint .',
        'lint:fix': 'eslint . --fix',
        test: 'vitest run',
      }),
    })
    const patch = await patchOf(root)
    expect(patch).toBe(`diff --git a/turbo.json b/turbo.json
--- a/turbo.json
+++ b/turbo.json
@@ -2,9 +2,15 @@
   "$schema": "https://turborepo.dev/schema.json",
   "tasks": {
     "build": {
-      "dependsOn": ["^build"]
+      "dependsOn": ["^build"],
+      "outputs": ["dist/**"]
     },
     "lint": {},
-    "lint:fix": {}
+    "lint:fix": {
+      "cache": false
+    },
+    "test": {
+      "outputs": []
+    }
   }
 }
`)
    apply(root, patch)
    expect(await remaining(root)).toEqual([])
    expect(await patchOf(root)).toBe('')
  })

  it('turbo.jsonc 里的注释、缩进和键的顺序都不动', async () => {
    const source = `{
\t// 根目录的任务
\t"tasks": {
\t\t/* 构建 */
\t\t"build": { "outputs": ["dist/**"] }, // 行尾注释
\t\t"dev": { "cache": false }
\t}
}
`
    const root = repository({
      'turbo.json': undefined,
      'turbo.jsonc': source,
      'packages/a/package.json': packageJson('a', {
        build: 'vite build',
        dev: 'vite',
        test: 'vitest run',
      }),
    })
    const patch = await patchOf(root)
    expect(patch).toContain('diff --git a/turbo.jsonc b/turbo.jsonc\n')
    apply(root, patch)
    const applied = readFileSync(path.join(root, 'turbo.jsonc'), 'utf8')
    // 原来的每一行都还在，只多了新加的
    for (const line of ['\t// 根目录的任务', '\t\t/* 构建 */', '// 行尾注释']) {
      expect(applied).toContain(line)
    }
    expect(applied).toBe(`{
\t// 根目录的任务
\t"tasks": {
\t\t/* 构建 */
\t\t"build": { "outputs": ["dist/**"] }, // 行尾注释
\t\t"dev": { "cache": false, "persistent": true },
\t\t"test": {
\t\t\t"outputs": []
\t\t}
\t}
}
`)
    expect(await remaining(root)).toEqual([])
  })

  it('包级 turbo.json 还不存在：补丁里新建，带上 extends', async () => {
    const root = repository({
      'turbo.json': { tasks: { build: { outputs: ['dist/**'] } } },
      'packages/app/package.json': packageJson('app', { build: 'vite build' }),
      'packages/lib/package.json': packageJson('lib', { build: 'tsdown' }),
      'packages/docs/package.json': packageJson('docs', { build: 'vitepress build' }),
    })
    const patch = await patchOf(root)
    expect(patch).toBe(`diff --git a/packages/docs/turbo.json b/packages/docs/turbo.json
new file mode 100644
--- /dev/null
+++ b/packages/docs/turbo.json
@@ -0,0 +1,8 @@
+{
+  "extends": ["//"],
+  "tasks": {
+    "build": {
+      "outputs": ["dist/**", ".vitepress/dist/**"]
+    }
+  }
+}
`)
    expect(existsSync(path.join(root, 'packages/docs/turbo.json'))).toBe(false)
    apply(root, patch)
    expect(await remaining(root)).toEqual([])
  })

  it('需要人判断的脚本没有确定的答案，不进补丁；判断写进去之后改法才出现', async () => {
    const root = repository({
      'packages/a/package.json': packageJson('a', { gen: 'node gen.ts' }),
    })
    expect(await patchOf(root)).toBe('')
    expect(await remaining(root)).toEqual(['a#gen unknown'])

    writeFileSync(
      path.join(root, 'packages/a/package.json'),
      JSON.stringify(
        packageJson(
          'a',
          { gen: 'node gen.ts' },
          { turboDiscover: { scripts: { gen: { category: 'build', outputs: ['generated/**'] } } } },
        ),
      ),
    )
    const patch = await patchOf(root)
    expect(patch).toContain('+    "gen": {\n+      "outputs": ["generated/**"]\n+    }')
    apply(root, patch)
    expect(await remaining(root)).toEqual([])
  })

  it('--patch 和 --check 一起用：退出码照常，stdout 只有补丁', async () => {
    const root = repository({
      'turbo.json': { tasks: { 'lint:fix': {} } },
      'packages/a/package.json': packageJson('a', { 'lint:fix': 'eslint . --fix' }),
    })
    const { exitCode, stdout } = await runCli(['turbo-discover', '--check', '--patch'], {
      cwd: root,
    })
    expect(exitCode).toBe(1)
    expect(stdout.startsWith('diff --git a/turbo.json b/turbo.json\n')).toBe(true)
  })
})

describe('--patch：改在声明任务的地方，应用之后不再可疑', () => {
  const build = { 'packages/a/package.json': packageJson('a', { build: 'vite build' }) }

  it.each<[string, Files, string]>([
    [
      '包自己的 turbo.json 声明的',
      { ...build, 'packages/a/turbo.json': { extends: ['//'], tasks: { build: {} } } },
      'packages/a/turbo.json',
    ],
    ['根目录的 a#build', { ...build, 'turbo.json': { tasks: { 'a#build': {} } } }, 'turbo.json'],
    [
      '根目录写对了，包自己覆盖错了',
      {
        ...build,
        'turbo.json': { tasks: { build: { outputs: ['dist/**'] } } },
        'packages/a/turbo.json': { extends: ['//'], tasks: { build: { outputs: [] } } },
      },
      'packages/a/turbo.json',
    ],
    [
      '来自 extends 里别的包：在包自己的文件里覆盖',
      {
        'turbo.json': { tasks: { build: { outputs: ['dist/**'] } } },
        'packages/a/package.json': packageJson(
          'a',
          { build: 'vite build' },
          { dependencies: { shared: 'workspace:*' } },
        ),
        'packages/a/turbo.json': { extends: ['//', 'shared'], tasks: {} },
        'packages/shared/package.json': packageJson('shared', {}),
        'packages/shared/turbo.json': { extends: ['//'], tasks: { build: { outputs: [] } } },
      },
      'packages/a/turbo.json',
    ],
  ])('%s', async (_, files, file) => {
    const root = repository(files)
    expect(await remaining(root)).toEqual(['a#build suspicious'])
    const patch = await patchOf(root)
    expect(patch.match(/^diff --git .*$/gmu)).toEqual([`diff --git a/${file} b/${file}`])
    apply(root, patch)
    expect(await remaining(root)).toEqual([])
  })

  it('一个包里配错、另一个包建议加入：两条改法各在各的文件，互不覆盖', async () => {
    const root = repository({
      'packages/a/package.json': packageJson('a', { gen: 'eslint --fix' }),
      'packages/a/turbo.json': { extends: ['//'], tasks: { gen: {} } },
      'packages/b/package.json': packageJson('b', { gen: 'vite build' }),
    })
    apply(root, await patchOf(root))
    const applied = readFileSync(path.join(root, 'turbo.json'), 'utf8')
    expect(JSON.parse(applied)).toEqual({
      tasks: { gen: { outputs: ['dist/**'] } },
    })
    expect(await remaining(root)).toEqual([])
  })

  it('单包仓库：应用之后 turbo 还认得这份配置', async () => {
    const root = repository({
      'pnpm-workspace.yaml': undefined,
      'turbo.json': { tasks: { build: {}, lint: {} } },
      'package.json': packageJson(
        'single',
        { build: 'vite build', lint: 'eslint .', test: 'vitest run' },
        { packageManager: 'pnpm@10.18.1' },
      ),
    })
    expect(await remaining(root)).toEqual(['//#build suspicious', '//#test suggest'])
    apply(root, await patchOf(root))
    expect(await remaining(root)).toEqual([])
  })

  it('turbo 的根目录是 git 仓库的子目录：路径从 git 仓库的根目录写起，在哪里应用都不会被跳过', async () => {
    const outer = project({ 'README.md': '# 外层\n' })
    execFileSync('git', ['init', '--quiet'], { cwd: outer })
    const root = path.join(outer, '前端')
    renameSync(
      workspace({
        'turbo.json': { tasks: { 'lint:fix': {} } },
        'packages/a/package.json': packageJson('a', { 'lint:fix': 'eslint . --fix' }),
      }),
      root,
    )
    const patch = await patchOf(root)
    expect(patch).toContain('diff --git a/前端/turbo.json b/前端/turbo.json\n')
    apply(root, patch)
    expect(await remaining(root)).toEqual([])
  })

  it('不在 git 仓库里：路径相对仓库根目录', async () => {
    const root = workspace({
      'turbo.json': { tasks: { 'lint:fix': {} } },
      'packages/a/package.json': packageJson('a', { 'lint:fix': 'eslint . --fix' }),
    })
    expect(await patchOf(root)).toContain('diff --git a/turbo.json b/turbo.json\n')
  })
})

describe('--patch：注释都留着，待在原来说的那一项旁边', () => {
  const scripts = { build: 'vite build', 'lint:fix': 'eslint . --fix', test: 'vitest run' }

  it.each([
    [
      '最后一项后面有行尾注释',
      `{
  "tasks": {
    "build": { "outputs": ["dist/**"] },
    "lint:fix": { "cache": false } // 修复，会改源码
  }
}
`,
      `{
  "tasks": {
    "build": { "outputs": ["dist/**"] },
    "lint:fix": { "cache": false }, // 修复，会改源码
    "test": {
      "outputs": []
    }
  }
}
`,
    ],
    [
      '结尾有逗号，再跟着注释',
      `{
  "tasks": {
    "build": { "outputs": ["dist/**"] },
    "lint:fix": { "cache": false }, // 修复
    // 以后再加 deploy
  },
}
`,
      `{
  "tasks": {
    "build": { "outputs": ["dist/**"] },
    "lint:fix": { "cache": false }, // 修复
    "test": {
      "outputs": []
    },
    // 以后再加 deploy
  },
}
`,
    ],
    [
      '空的任务、数组里有注释',
      `{
  "tasks": {
    "test": {},
    "lint:fix": {
      // 能不能缓存还没想好
    },
    "build": {
      "outputs": [
        // 类型
        "types/**" // 声明文件
      ]
    }
  }
}
`,
      `{
  "tasks": {
    "test": {},
    "lint:fix": {
      // 能不能缓存还没想好
      "cache": false
    },
    "build": {
      "outputs": [
        // 类型
        "types/**", // 声明文件
        "dist/**"
      ]
    }
  }
}
`,
    ],
    [
      '数组里只有注释',
      `{
  "tasks": {
    "test": {},
    "lint:fix": { "cache": false },
    "build": {
      "outputs": [
        // 还没想好
      ]
    }
  }
}
`,
      `{
  "tasks": {
    "test": {},
    "lint:fix": { "cache": false },
    "build": {
      "outputs": [
        // 还没想好
        "dist/**"
      ]
    }
  }
}
`,
    ],
    [
      '文件开头是块注释：里面的空格不是缩进',
      `/*
 * turbo 配置
 */
{
    "tasks": {
        "build": {},
        "lint:fix": { "cache": false },
        "test": {}
    }
}
`,
      `/*
 * turbo 配置
 */
{
    "tasks": {
        "build": {
            "outputs": ["dist/**"]
        },
        "lint:fix": { "cache": false },
        "test": {}
    }
}
`,
    ],
  ])('%s', async (_, before, after) => {
    const root = repository({
      'turbo.json': undefined,
      'turbo.jsonc': before,
      'packages/a/package.json': packageJson('a', scripts),
    })
    apply(root, await patchOf(root))
    expect(readFileSync(path.join(root, 'turbo.jsonc'), 'utf8')).toBe(after)
    expect(await remaining(root)).toEqual([])
  })

  it('数组里一次补几项：顺序和已有的写法不变', async () => {
    const scriptOf = 'vite build && tsdown -d lib'
    const root = repository({
      'turbo.json': `{
  "tasks": {
    "build": {
      "outputs": [
        "types/**"
      ]
    },
    "docs": { "outputs": ["types/**"] }
  }
}
`,
      'packages/a/package.json': packageJson('a', { build: scriptOf, docs: scriptOf }),
    })
    apply(root, await patchOf(root))
    expect(readFileSync(path.join(root, 'turbo.json'), 'utf8')).toBe(`{
  "tasks": {
    "build": {
      "outputs": [
        "types/**",
        "dist/**",
        "lib/**"
      ]
    },
    "docs": { "outputs": ["types/**", "dist/**", "lib/**"] }
  }
}
`)
    expect(await remaining(root)).toEqual([])
  })

  it('outputs 里写了 $TURBO_ROOT$：只补缺的那一项', async () => {
    const root = repository({
      'turbo.json': `{ "tasks": { "build": { "outputs": ["$TURBO_ROOT$/packages/a/types/**"] } } }\n`,
      'packages/a/package.json': packageJson('a', { build: 'vite build' }),
    })
    apply(root, await patchOf(root))
    expect(readFileSync(path.join(root, 'turbo.json'), 'utf8')).toBe(
      `{ "tasks": { "build": { "outputs": ["$TURBO_ROOT$/packages/a/types/**", "dist/**"] } } }\n`,
    )
  })
})
