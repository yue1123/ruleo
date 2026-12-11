export interface CreateUserInput {
  name: string
  age: number
  email: string
  role: string
  team: string
}

export function createUser({ name, age, email, role, team }: CreateUserInput): string {
  return `${name}/${age}/${email}/${role}/${team}`
}
