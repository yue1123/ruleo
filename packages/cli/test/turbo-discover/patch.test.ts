/**
 * `pnpm ruleo turbo-discover --patch`：补丁要能被 git 真实应用，应用之后再检查应当没有要改的了。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

import { runCli } from '../../src/testing.ts'
import { workspace, packageJson } from '../helpers.ts'

type Files = Parameters<typeof workspace>[0]

/** 临时仓库要是 git 仓库：补丁用 git apply 应用 */
function repository(files: Files): string {
  const root = workspace(files)
  execFileSync('git', ['init', '--quiet'], { cwd: root })
  return root
}

async function patchOf(cwd: string): Promise<string> {
  const { exitCode, stdout, stderr } = await runCli(['turbo-discover', '--patch'], { cwd })
  expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: '' })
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
