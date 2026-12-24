/**
 * 让 jsdom 环境的测试能上传 `FormData`，并在 MSW 的 mock 里用 `request.formData()` 读出来。在测试的 setup 文件里引入。
 *
 * jsdom 没有 fetch，测试里用的是 Node 的，但 Blob、File、FormData 是 jsdom 的，两边的类互不认识：
 *
 * - Node 解析 multipart 时用全局的 File（jsdom 的）创建文件，再检查它是不是 Node 的 File，于是抛断言错误
 * - 创建 Request 时 Vitest 把 jsdom 的 FormData 换成 Node 的，文件名丢了，内容也因为上一条的原因是空的
 *
 * 不把全局的类换成 Node 的：jsdom 的 FileReader、XMLHttpRequest、`new FormData(form)` 只认自己的类。
 * Vitest 或 jsdom 修好后删掉这个文件，是否修好看 test/jsdom-form-data.test.ts
 */

import { File as NodeFile } from 'node:buffer'

/** 创建 Request 时把 jsdom 的 FormData 换成 Node 的，文件原样放进去 */
async function patchRequest(): Promise<void> {
  // 全局的 FormData 已经是 jsdom 的，Node 的只能从 fetch 的返回值上取
  const { constructor } = await new Response(new URLSearchParams()).formData()
  const NodeFormData = constructor as typeof FormData
  // eslint-disable-next-line unicorn/no-global-object-property-assignment -- 这个文件就是用来修补测试环境的全局类的
  globalThis.Request = class extends Request {
    constructor(...[input, init]: ConstructorParameters<typeof Request>) {
      if (!(init?.body instanceof FormData)) {
        super(input, init)
        return
      }
      const body = new NodeFormData()
      for (const [name, value] of init.body) body.append(name, value as string)
      super(input, { ...init, body })
    }
  }
}

/** 让 Node 把 jsdom 的 File 当成自己的：Node 只看原型链，再读 name、type、size 和 stream()，其中 stream() jsdom 没有 */
function patchFile(): void {
  const parent: unknown = Object.create(NodeFile.prototype, {
    // 原型链是 File → Blob → 这里。盖住 Node 的 File 才有的属性，否则读 blob.name 会抛错，而不是得到 undefined
    name: { writable: true },
    lastModified: { writable: true },
    stream: {
      value(this: Blob) {
        return new ReadableStream({
          start: async (controller) => {
            controller.enqueue(new Uint8Array(await this.arrayBuffer()))
            controller.close()
          },
        })
      },
    },
  })
  Object.setPrototypeOf(Blob.prototype, parent as object)
}

// 只在 jsdom 环境里做（Vitest 会设好全局的 jsdom）：文件开头写了 @vitest-environment node 的测试用的都是 Node 的类
if ('jsdom' in globalThis) {
  patchFile()
  await patchRequest()
}
