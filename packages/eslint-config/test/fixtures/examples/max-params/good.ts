export interface CreateUserInput {
  name: string
  age: number
  email: string
  role: string
}

export function createUser({ name, age, email, role }: CreateUserInput): string {
  return `${name}/${age}/${email}/${role}`
}
