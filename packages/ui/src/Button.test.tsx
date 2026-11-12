import { render, screen } from '@testing-library/react'

import { Button } from './Button'

describe('Button', () => {
  it('默认渲染为 type=button', () => {
    render(<Button>保存</Button>)
    expect(screen.getByRole('button', { name: '保存' })).toHaveAttribute('type', 'button')
  })
})
