/** 用户（领域模型）：前端代码只用这个类型，接口字段的变化挡在 api/ 里 */
export interface User {
  id: number
  name: string
  isAdmin: boolean
}
