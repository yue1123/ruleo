import { render, screen } from '@testing-library/react'

import { App } from '@/App'

it('渲染 Hello World', () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: 'Hello World' })).toBeInTheDocument()
})
