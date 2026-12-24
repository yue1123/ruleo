// 应当零报错：mock 照后端的样子造数据，没有值的字段就是 null，不检查 unicorn/no-null

export const products = [{ product_id: 1, remark: null }]
