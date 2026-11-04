// expect: max-params
export function createUser(name: string, age: number, email: string, role: string): string {
  return `${name}/${age}/${email}/${role}`
}
