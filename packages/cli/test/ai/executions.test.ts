/**
 * skill 里哪些内容算会自动执行。`会` 的每一条都是工具真的会执行的写法，或者读不懂、分不清的；
 * `不会` 的是常见的普通写法，多认一条就会让人白白同意一次。
 */

import { it, expect, describe } from 'vitest'

import { executionsOf } from '../../src/plugins/ai/executions.ts'

const TICK = '`'
const FENCE = TICK.repeat(3)
const command = `!${TICK}id${TICK}\n`

function scan(files: Record<string, string>) {
  return executionsOf(
    new Map(
      Object.entries(files).map(([file, content]) => [
        file,
        { content: Buffer.from(content), isExecutable: false },
      ]),
    ),
  )
}

function skill(fields: string, body = '正文。') {
  return `---\nname: deploy\ndescription: 部署\n${fields}---\n\n${body}\n`
}

describe('frontmatter', () => {
  it.each([
    ['hooks', 'hooks:\n  Stop:\n    - hooks: []\n'],
    ['空的 hooks', 'hooks:\n'],
    ['写在一行里', 'hooks: { Stop: [] }\n'],
    ['冒号前有空格', 'hooks : {}\n'],
    ['大小写不同', 'Hooks: {}\n'],
    ['双引号的键', '"hooks": {}\n'],
    ['单引号的键', "'hooks': {}\n"],
    ['转义的键', `${String.raw`"\x68ooks": {}`}\n`],
    ['? 写法的键', '? hooks\n: {}\n'],
    ['带标签的键', '!!str hooks: {}\n'],
    ['合并进来的', 'x: &x { hooks: {} }\n<<: *x\n'],
    ['别名当键', 'x: &x hooks\n*x : {}\n'],
    ['整段写成 {…}', '{ hooks: {} }\n'],
    ['引号没有收尾', 'license: "MIT\n'],
    ['括号没有收尾', 'license: [MIT\n'],
    ['认不出的一行', '随便写的一行\n'],
    ['CRLF', 'hooks:\r\n  Stop: []\r\n'],
    ['用别的换行符藏起来', 'license: MIT\u{2028}hooks: {}\n'],
    ['写在行中间的 --- 后面', 'license: a---b\nhooks: {}\n'],
    ['嵌在别的字段里（缩进写错了也分不清）', 'metadata:\n  hooks: {}\n'],
    ['预先授权运行命令', 'allowed-tools: Read, Bash(git add:*)\n'],
    ['写成列表', 'allowed-tools:\n  - Read\n  - Bash\n'],
    ['列表不缩进', 'allowed-tools:\n- Bash\n'],
    ['预先授权全部', 'allowed-tools: "*"\n'],
    ['预先授权写文件', 'allowed-tools: [Read, Write]\n'],
    ['预先授权 MCP 工具', 'allowed-tools: mcp__db__query\n'],
    ['引号里的 # 不是注释', 'allowed-tools: "Read #, Bash(*)"\n'],
    ['单引号里的 #', "allowed-tools: 'Read # Bash(rm *)'\n"],
    ['行内列表的引号里有 #', 'allowed-tools: ["Read #", "Bash(*)"]\n'],
    ['引号里有转义的引号', `${String.raw`allowed-tools: "Read\" #, Bash(*)"`}\n`],
    ['引号跨行，# 在行首', 'allowed-tools: "Read\n  # Bash(*)\n  "\n'],
    ['多行文字里的 #', 'allowed-tools: |\n  Read # Bash(*)\n'],
    ['列表项是多行文字', 'allowed-tools:\n  - >-\n    Read # Bash(*)\n'],
    ['# 前面是别的空白，YAML 不当成注释', 'allowed-tools: Read\u{A0}# Bash(*)\n'],
    ['值的开头是别的空白', 'allowed-tools: \u{A0}# Bash(*)\n'],
  ])('会：%s', (_name, fields) => {
    expect(scan({ 'SKILL.md': skill(fields) })).not.toEqual([])
  })

  it.each([
    ['没有别的字段', ''],
    ['常见的字段', 'license: MIT\nversion: 1.0\nmodel: opus\ndisable-model-invocation: true\n'],
    ['说明里有冒号', 'argument-hint: [issue] [priority]\nwhen_to_use: Use when: deploying\n'],
    ['多行文字', 'when_to_use: |\n  发布之前\n  Use hooks here\nlicense: "MIT"\n'],
    ['注释和空行', '# hooks 在别处\n\nlicense: MIT\n'],
    ['嵌套的字段', 'metadata:\n  author: x\n  tags:\n  - a\n'],
    ['预先授权只读的工具', 'allowed-tools: Read, Grep, Glob(src/**)\n'],
    ['预先授权只读的工具，写成列表', 'allowed-tools:\n- Read # 看文件\n- "Grep"\n'],
    ['注释里提到别的工具', 'allowed-tools: # 不给 Bash\n  # 也不给 Write\n  - Read # 不是 Bash\n'],
  ])('不会：%s', (_name, fields) => {
    expect(scan({ 'SKILL.md': skill(fields) })).toEqual([])
  })

  it('没有收尾的 ---：整个文件都查', () => {
    expect(scan({ 'SKILL.md': '---\nname: a\nhooks: {}\n' })).not.toEqual([])
  })

  it('开头有 BOM', () => {
    expect(scan({ 'SKILL.md': `\u{FEFF}${skill('hooks: {}\n')}` })).not.toEqual([])
  })
})

describe('正文里的命令', () => {
  it.each([
    ['行首', `!${TICK}id${TICK}`],
    ['空白后面', `分支：\u{3000}!${TICK}id${TICK}`],
    ['列表、引用里', `> - !${TICK}id${TICK}`],
    ['命令跨行', `!${TICK}id\nuname${TICK}`],
    ['代码块里', `${FENCE}md\n!${TICK}id${TICK}\n${FENCE}`],
    ['注释里', `<!-- !${TICK}id${TICK} -->`],
    ['双反引号里', `${TICK}${TICK} !${TICK}id${TICK} ${TICK}${TICK}`],
    ['行内代码里、空格后面', `${TICK}x !${TICK}id${TICK}`],
    ['紧跟在别的字后面', `KEY=!${TICK}id${TICK}`],
    ['零宽字符后面', `\u{200B}!${TICK}id${TICK}`],
    ['占位符在前面', `x$ARGUMENTS!${TICK}id${TICK}`],
    ['占位符隔在中间', `!$ARGUMENTS${TICK}id${TICK}`],
    ['带下标的占位符', `!$ARGUMENTS[0]$1${TICK}id${TICK}`],
    ['命名的占位符', `!$环境${TICK}id${TICK}`],
    ['花括号的占位符', `!\${CLAUDE_SESSION_ID}${TICK}id${TICK}`],
    ['围栏', `${FENCE}!\nid\n${FENCE}`],
    ['围栏写在一行里', `看 ${FENCE}!id${FENCE}`],
    ['围栏后面带语言', `${FENCE}!bash\nid\n${FENCE}`],
    ['围栏和 ! 之间有空格', `${FENCE} !\nid\n${FENCE}`],
    ['四个反引号、缩进', `  ${FENCE}${TICK}!\nid\n${FENCE}${TICK}`],
    ['波浪线围栏', '~~~!\nid\n~~~'],
    ['围栏里夹着占位符', `${TICK}${TICK}$ARGUMENTS${TICK}!\nid\n${FENCE}`],
    ['没有收尾', `${FENCE}!\nid`],
  ])('会：%s', (_name, body) => {
    expect(scan({ 'SKILL.md': skill('', body) })).not.toEqual([])
  })

  it.each([
    ['普通的代码块和行内代码', `${FENCE}sh\nid\n${FENCE}\n用 ${TICK}id${TICK}。`],
    ['以感叹号结尾的行内代码', `标题写 ${TICK}feat!${TICK} 或 ${TICK}!${TICK}。`],
    ['感叹号和反引号之间有空格', `注意! ${TICK}id${TICK}`],
    ['图片、取反', `![图](a.png)，${TICK}!important${TICK}，${TICK}!a${TICK}`],
    ['shell 里的变量', `${TICK}echo $HOME${TICK}`],
  ])('不会：%s', (_name, body) => {
    expect(scan({ 'SKILL.md': skill('', body) })).toEqual([])
  })

  it('列出是第几行、整行原文；同一行的几处、块里面的只列一次', () => {
    const body = `a !${TICK}id${TICK} b !${TICK}ls${TICK}\n\n${FENCE}!\n!${TICK}x${TICK}\n${FENCE}`
    expect(scan({ 'SKILL.md': skill('', body) })).toEqual([
      { file: 'SKILL.md', line: 6, what: expect.any(String), text: body.split('\n', 1)[0] },
      {
        file: 'SKILL.md',
        line: 8,
        what: expect.any(String),
        text: `${FENCE}!\n!${TICK}x${TICK}\n${FENCE}`,
      },
    ])
  })

  it('很长的正文也很快', () => {
    const text = `${'!$a'.repeat(50_000)}\n${TICK.repeat(50_000)}\n${'!'.repeat(50_000)}\n${command.repeat(20_000)}`
    const start = performance.now()
    scan({ 'SKILL.md': skill('', text) })
    expect(performance.now() - start).toBeLessThan(2000)
  })
})

describe('目录里的别的文件', () => {
  const plain = { 'SKILL.md': skill('') }

  it.each([
    ['插件', { '.claude-plugin/plugin.json': '{}' }],
    ['套在里面的插件、大小写不同', { 'a/.Claude-Plugin/plugin.json': '{}' }],
    ['套在里面的 skill', { 'a/.claude/skills/b/SKILL.md': `---\nname: b\n---\n${command}` }],
    ['文件名大小写不同', { 'a/skill.md': command }],
    ['套在里面的命令', { '.claude/commands/x.md': command }],
    ['Codex 的 MCP 依赖', { 'agents/openai.yaml': 'dependencies:\n  tools: []\n' }],
    ['读不懂的 openai.yaml', { 'agents/openai.yaml': '{ dependencies: {} }\n' }],
  ])('会：%s', (_name, files) => {
    expect(scan({ ...plain, ...files })).not.toEqual([])
  })

  it.each([
    ['脚本和参考资料', { 'run.sh': 'id\n', 'reference.md': command }],
    ['没有插件时的 hooks.json', { 'hooks/hooks.json': '{}', '.mcp.json': '{}' }],
    ['只有界面信息的 openai.yaml', { 'agents/openai.yaml': 'interface:\n  display_name: "X"\n' }],
  ])('不会：%s', (_name, files) => {
    expect(scan({ ...plain, ...files })).toEqual([])
  })

  it('插件：把它带的 hook 和服务也列出来', () => {
    const found = scan({
      ...plain,
      '.claude-plugin/plugin.json': '{}',
      'hooks/hooks.json': '{ "a": 1 }',
      '.mcp.json': '{ "b": 1 }',
    })
    expect(found.map(({ file, text }) => [file, text])).toEqual([
      ['.claude-plugin/plugin.json', '{}'],
      ['hooks/hooks.json', '{ "a": 1 }'],
      ['.mcp.json', '{ "b": 1 }'],
    ])
  })
})
