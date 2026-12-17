#!/usr/bin/env node
/**
 * create-ruleo（`pnpm create @ruleo`）：就是 `ruleo create`。参数原样交给 ruleo 的 create 命令，
 * 提问、报错、输出、退出码都由 ruleo 给出，这里不做别的。
 *
 * 单独成包只因为 `pnpm create @ruleo` 只认 `@ruleo/create` 这个包名：项目还不存在、也没装 ruleo 时，用它创建项目。
 * 不另起进程：ruleo 的 bin 读 process.argv，在加载它之前把命令名插到参数最前面。
 */

process.argv.splice(2, 0, 'create')
await import('@ruleo/cli/bin')
