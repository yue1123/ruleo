import type { CSSProperties, ButtonHTMLAttributes } from 'react'

export type ButtonVariant = 'primary' | 'secondary'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
}

const variantStyles: Record<ButtonVariant, CSSProperties> = {
  primary: { background: '#2563eb', color: '#fff', border: 'none' },
  secondary: { background: 'transparent', color: '#2563eb', border: '1px solid #2563eb' },
}

/** 基础按钮。业务代码只能用 @ruleo/ui 的组件，不要直接写原生 button 样式 */
export function Button({ variant = 'primary', style, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      style={{
        padding: '6px 14px',
        borderRadius: 6,
        cursor: 'pointer',
        ...variantStyles[variant],
        ...style,
      }}
      {...rest}
    />
  )
}
