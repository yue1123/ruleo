export interface User {
  id: number
  name: string
}

export async function fetchUser(id: number): Promise<User> {
  const response = await fetch(`/api/users/${id}`)
  return (await response.json()) as User
}
