// 样例：手写的 .d.ts。属性名描述的是别处定好的东西（这里是后端接口的字段），不查格式；
// 接口名是自己起的，照常检查

interface BackendUser {
  readonly user_id: number
  readonly Display_name: string
}

// expect: @typescript-eslint/naming-convention
interface backend_order {
  readonly order_id: number
}
