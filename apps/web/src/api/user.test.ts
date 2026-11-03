import { fetchUsers } from './user'

describe('fetchUsers', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('把 DTO 转换为 User', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve([{ id: 1, name: 'Ada', email: 'ada@example.com', phone: 'x' }]),
      }),
    )
    await expect(fetchUsers()).resolves.toEqual([{ id: 1, name: 'Ada', email: 'ada@example.com' }])
  })
})
