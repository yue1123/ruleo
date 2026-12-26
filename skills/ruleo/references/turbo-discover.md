# turbo-discover：配好新脚本的 turbo

`turbo.json` 配错了不会报错，只会在命中缓存时跳过该跑的任务，或者丢掉构建产物。新增、改了 `package.json` 的脚本之后走一遍下面的流程。项目没有 `turbo.json` 时不用做。

## 流程

1. 看报告：

   ```sh
   pnpm ruleo turbo-discover
   ```

2. 按类别处理：

   | 类别       | 意思                              | 怎么处理                          |
   | ---------- | --------------------------------- | --------------------------------- |
   | 配置可疑   | 写进了 `turbo.json`，但配错了     | 改法是确定的，用补丁改（第 4 步） |
   | 建议加入   | 值得缓存，但还没写进 `turbo.json` | 同上                              |
   | 需要人判断 | 自定义脚本，看不出它做什么        | 读脚本源码，写下判断（第 3 步）   |

3. 「需要人判断」的先写判断，它的改法才会出现在补丁里。看脚本写了哪些文件、写在源码目录还是产出目录、有没有访问网络，再写进**脚本所在包**的 `package.json`：

   ```json
   {
     "turboDiscover": {
       "scripts": {
         "typegen": { "category": "side-effect", "reason": "写入 src/generated/" },
         "export": { "category": "build", "outputs": ["out/**"], "reason": "导出静态页面到 out/" }
       }
     }
   }
   ```

   | `category`    | 什么时候用                     |
   | ------------- | ------------------------------ |
   | `check`       | 只检查，不产出文件             |
   | `build`       | 产出文件，`outputs` 写产出目录 |
   | `persistent`  | 一直运行，如开发服务器         |
   | `side-effect` | 改源码、部署、发请求，不能缓存 |
   | `ignore`      | 不归 turbo 管                  |

   `reason` 写上：review 的人不用再读一遍脚本。拿不准的问用户，不要为了让报告干净随便选一个。

4. 在仓库根目录生成补丁，看过再应用，然后删掉补丁文件：

   ```sh
   pnpm ruleo turbo-discover --patch > turbo.patch
   git apply --check turbo.patch && git apply turbo.patch
   ```

   `git apply --check` 失败说明文件在扫描之后变过，重新生成一次。补丁是空的说明没有确定的改法。

5. 确认都解决了：

   ```sh
   pnpm ruleo turbo-discover --check
   ```

   `--check` 只在有「配置可疑」时失败，另外两类要看报告里还有没有。

## 报告和脚本实际做的事不一样

它按命令和工具的默认值推断，有两种常见的判断不准，都用第 3 步的写法告诉它：

- 在 `vite.config` 等配置里改过输出目录：写成 `build`，`outputs` 写实际的目录
- 先清理再构建（`rimraf dist && vite build`）被当成有副作用：写成 `build`
