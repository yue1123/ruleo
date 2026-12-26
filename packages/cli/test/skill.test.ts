/**
 * skills/ruleo 是给 agent 的使用手册，和 CLI 分开写，容易脱节：
 * 手册里写的命令、子命令、参数都要存在，CLI 的每条命令、每个给项目用的共享包都要在手册里提到
 */

import path from 'node:path'
import { it, expect } from 'vitest'
import { globSync, readdirSync, readFileSync } from 'node:fs'

import { runCli } from '../src/testing.ts'
import { project, PACKAGE_ROOT } from './helpers.ts'

const SKILL = path.join(PACKAGE_ROOT, '../../skills/ruleo')
const cwd = project({})

const text = readdirSync(SKILL, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.md'))
  .map((file) => readFileSync(path.join(SKILL, file), 'utf8'))
  .join('\n')

/** 手册里的每条 `pnpm ruleo …`（行内代码和代码块），去掉前缀、注释、重定向和传给脚本的参数 */
const commands = [
  ...new Set(
    [...text.matchAll(/pnpm ruleo ([^`\n]+)/gu)].map((match) =>
      (match[1] ?? '').split(/ (?:#|>|--) /u, 1)[0]?.trim(),
    ),
  ),
].filter((command) => command !== undefined && !command.startsWith('<'))

it('手册里有命令可以查', () => {
  expect(commands.length).toBeGreaterThan(20)
})

it.each(commands)('pnpm ruleo %s 存在', async (command = '') => {
  const words = command.split(/\s+/u)
  // --help 写在最前面：只校验命令和子命令，不执行；i18n 后面的 --help 会转给 x18n
  const names = words.filter((word) => !word.startsWith('-'))
  const { stdout, stderr, exitCode } = await runCli(['--help', ...names], { cwd })
  expect(exitCode, stderr).toBe(0)
  // i18n 后面的参数是 x18n 的，这里查不了
  if (names[0] === 'i18n') return
  const known = new Set(`${stdout} --help`.match(/--[a-z][\w-]*/gu))
  expect(words.filter((word) => word.startsWith('--') && !known.has(word))).toEqual([])
})

it('CLI 的每条命令都在手册里', async () => {
  const { stdout } = await runCli(['--help', '--json'], { cwd })
  const all = (JSON.parse(stdout) as { commands: { name: string }[] }).commands
  const mentioned = new Set(commands.map((command) => command?.split(' ', 1)[0]))
  expect(all.map((each) => each.name).filter((name) => !mentioned.has(name))).toEqual([])
})

it('给项目用的共享包都在索引里', () => {
  // cli 就是手册本身讲的；create 等同于 ruleo create，templates 是它们内部用的
  const internal = new Set(['@ruleo/cli', '@ruleo/create', '@ruleo/templates'])
  const root = path.join(PACKAGE_ROOT, '../..')
  const names = globSync('{configs,packages}/*/package.json', { cwd: root }).map(
    (file) => (JSON.parse(readFileSync(path.join(root, file), 'utf8')) as { name: string }).name,
  )
  expect(names.length).toBeGreaterThan(internal.size)
  expect(names.filter((name) => !internal.has(name) && !text.includes(`\`${name}\``))).toEqual([])
})

it('SKILL.md 链接到每一篇说明，链接都有对应的文件', () => {
  const index = readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8')
  const linked = [...index.matchAll(/\]\((references\/[^)#]+)/gu)].map((match) => match[1])
  const files = globSync('references/*.md', { cwd: SKILL })
  expect(new Set(linked)).toEqual(new Set(files))
})
