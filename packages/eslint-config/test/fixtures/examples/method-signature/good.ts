export interface UserService {
  load: (id: number) => Promise<string>
}
