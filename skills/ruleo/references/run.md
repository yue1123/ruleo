# run：运行某个包的脚本

不用 `cd`，在仓库的哪个目录运行都一样：

```sh
pnpm ruleo run --json                                        # 列出全部脚本
pnpm ruleo run cli --json                                    # 只列一个包的
pnpm ruleo run @scope/app test                               # 运行
pnpm ruleo run @scope/app test -- src/utils/date.test.ts     # 参数写在 -- 后面
pnpm ruleo run . build                                            # 根目录的脚本
pnpm ruleo run -                                             # 再运行一次上一次的，参数也一样
```

- **包和脚本都要写**：没有终端时打不开选择列表，只写包会报错并列出它的脚本
- 包可以写完整的包名、目录（`packages/cli`）、不带 scope 的短名（只有一个包叫这个名字时）
- 输出和退出码原样来自脚本，不是 ruleo 的
- 常见的脚本名自带说明，在 `--json` 的 `description` 里；项目自己的说明写在 `ruleo.config.ts` 的 `scriptInfo`
- `--json` 只用来列出脚本，和脚本名一起写会报错。要传给脚本的 `--json` 写在 `--` 后面
- `dev` 这类一直运行的脚本，放到后台运行
