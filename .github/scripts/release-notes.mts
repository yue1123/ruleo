/**
 * 把各包 CHANGELOG.md 里这个版本的变更合成一份，给 GitHub Release 用：`node .github/scripts/release-notes.mts`。
 * 所有包共用一个版本号，每个包各建一个 Release 的话，一次发版有十几个，大半是空的。
 *
 * 一条变更说明写了几个包时，会原样出现在这几个包的日志里：这里只列一次，标题里写上这几个包。
 * 内部依赖跟着升版本的条目，使用者不用知道，去掉。
 */

import path from 'node:path'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

interface Package {
  name: string
  version: string
  private?: boolean
}

interface PublicPackage {
  name: string
  version: string
  /** 没有日志时是空的 */
  changelog: string
}

function publicPackages(root: string): PublicPackage[] {
  return ['configs', 'packages']
    .flatMap((parent) =>
      readdirSync(path.join(root, parent)).map((name) => path.join(root, parent, name)),
    )
    .filter((directory) => existsSync(path.join(directory, 'package.json')))
    .flatMap((directory) => {
      const manifest = JSON.parse(
        readFileSync(path.join(directory, 'package.json'), 'utf8'),
      ) as Package
      if (manifest.private === true) return []
      const changelog = path.join(directory, 'CHANGELOG.md')
      return {
        name: manifest.name,
        version: manifest.version,
        changelog: existsSync(changelog) ? readFileSync(changelog, 'utf8') : '',
      }
    })
}

/** 只跟着内部依赖升版本的条目：「Updated dependencies …」，或者只有一个包名和版本 */
const DEPENDENCY_ONLY = /^- (?:Updated dependencies|@[\w-]+\/[\w-]+@\S+$)/u

/** 日志里这个版本的每一条变更，保留多行的内容 */
function changesOf(changelog: string, version: string): string[] {
  const sections = changelog.split(/^## /mu)
  const section = sections.find((text) => text.split('\n', 1)[0]?.trim() === version) ?? ''
  return section
    .split(/^(?=- |### )/mu)
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith('- ') && !DEPENDENCY_ONLY.test(entry))
}

function releaseNotes(root: string): string {
  const packages = publicPackages(root)
  const versions = new Set(packages.map(({ version }) => version))
  const [version] = versions
  if (version === undefined || versions.size > 1) {
    throw new Error(
      `各包的版本号要一样，现在有 ${[...versions].join('、')}：检查 .changeset/config.json 的 fixed`,
    )
  }
  const packagesByChange = new Map<string, string[]>()
  for (const { name, changelog } of packages) {
    for (const change of changesOf(changelog, version)) {
      packagesByChange.set(change, [...(packagesByChange.get(change) ?? []), name])
    }
  }
  const changesByTitle = new Map<string, string[]>()
  for (const [change, names] of packagesByChange) {
    const title = names.length === packages.length ? '全部包' : names.join('、')
    changesByTitle.set(title, [...(changesByTitle.get(title) ?? []), change])
  }
  return [...changesByTitle]
    .map(([title, changes]) => `## ${title}\n\n${changes.join('\n')}\n`)
    .join('\n')
}

process.stdout.write(releaseNotes(process.cwd()))
