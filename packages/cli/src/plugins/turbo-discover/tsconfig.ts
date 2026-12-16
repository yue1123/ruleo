/**
 * tsc / vue-tsc 会不会输出文件、输出到哪里：用工具自己的 `--showConfig` 读出合并 extends 之后的设置。
 */

import path from 'node:path'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { statSync, existsSync } from 'node:fs'

import type { TsconfigInspection } from './tools.ts'

const run = promisify(execFile)

const MAX_OUTPUT = 64 * 1024 * 1024

interface ShownConfig {
  compilerOptions?: {
    declaration?: boolean
    declarationDir?: string
    emitDeclarationOnly?: boolean
    noEmit?: boolean
    outDir?: string
  }
}

/** 从包目录往上找 node_modules/.bin 里的工具 */
function findBinary(packageDirectory: string, tool: string): string | undefined {
  for (let directory = packageDirectory; ; directory = path.dirname(directory)) {
    const candidate = path.join(directory, 'node_modules/.bin', tool)
    if (existsSync(candidate)) return candidate
    if (path.dirname(directory) === directory) return undefined
  }
}

export async function inspectTsconfig(
  packageDirectory: string,
  tool: string,
  project: string,
  signal?: AbortSignal,
): Promise<TsconfigInspection> {
  const binary = findBinary(packageDirectory, tool)
  if (!binary) return { error: `没找到 ${tool}，先安装依赖` }
  let config: ShownConfig
  try {
    const { stdout } = await run(binary, ['-p', project, '--showConfig'], {
      cwd: packageDirectory,
      encoding: 'utf8',
      // 输出里列出了 tsconfig 包含的每个文件，项目大时会超过默认的 1 MB
      maxBuffer: MAX_OUTPUT,
      signal,
    })
    config = JSON.parse(stdout) as ShownConfig
  } catch (error) {
    const failure = error as { code?: number | string; stderr?: string; stdout?: string }
    if (failure.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
      return { error: `${tool} --showConfig 的输出超过了 ${String(MAX_OUTPUT / 1024 / 1024)} MB` }
    const lines = `${failure.stdout ?? ''}${failure.stderr ?? ''}`.trim().split('\n')
    // tsc 的报错形如 error TS5058: ...；其他失败取第一行
    return { error: lines.find((line) => /error/i.test(line))?.trim() ?? lines[0] ?? String(error) }
  }
  const options = config.compilerOptions ?? {}
  if (options.noEmit) return { noEmit: true }
  // showConfig 里的路径相对 tsconfig 所在目录
  const projectPath = path.resolve(packageDirectory, project)
  const configDirectory =
    existsSync(projectPath) && statSync(projectPath).isDirectory()
      ? projectPath
      : path.dirname(projectPath)
  // 没有 outDir 时 .js 写在源码旁边；只输出声明文件时看 declarationDir
  const directories = options.emitDeclarationOnly
    ? [options.declarationDir ?? options.outDir]
    : options.outDir === undefined
      ? []
      : [options.outDir, options.declaration ? options.declarationDir : undefined]
  return {
    noEmit: false,
    outputDirectories: [
      ...new Set(
        directories
          .filter((directory): directory is string => directory !== undefined)
          .map(
            (directory) =>
              path.relative(packageDirectory, path.resolve(configDirectory, directory)) || '.',
          ),
      ),
    ],
  }
}
