---
layout: home

hero:
  name: ruleo
  text: 前端架构实验
  tagline: pnpm monorepo + 传统分层，用工具把架构约束变成硬规则
  actions:
    - theme: brand
      text: 架构决策
      link: /decisions/
    - theme: alt
      text: ESLint
      link: /eslint/
    - theme: alt
      text: Git hooks
      link: /git-hooks/

features:
  - title: 规则写进工具
    details: 分层、命名导出、类型导入等约定都由 lint / dependency-cruiser / tsc 检查，不靠口头约定。
  - title: 一条命令验收
    details: pnpm verify 并行跑 typecheck、lint、depcheck、test，人和 AI 改完代码都用它自检。
  - title: 选型有记录
    details: 每个关键选择都写下背景、方案、原因和代价，方便以后回头判断还成不成立。
---
