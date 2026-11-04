export interface UserService {
  // expect: @typescript-eslint/method-signature-style
  load(id: number): Promise<string>
}
