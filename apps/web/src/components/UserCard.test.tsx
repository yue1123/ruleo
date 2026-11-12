import { render, screen } from '@testing-library/react'

import { UserCard } from './UserCard'

describe('UserCard', () => {
  it('显示用户名和邮箱', () => {
    render(<UserCard user={{ id: 1, name: 'Ada', email: 'ada@example.com' }} />)
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
  })
})
