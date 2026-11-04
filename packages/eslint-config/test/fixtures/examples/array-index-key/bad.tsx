export function TodoList({ todos }: { todos: { id: number; title: string }[] }) {
  return (
    <ul>
      {todos.map((todo, index) => (
        // expect: @eslint-react/no-array-index-key
        <li key={index}>{todo.title}</li>
      ))}
    </ul>
  )
}
