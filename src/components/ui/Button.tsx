import { ButtonHTMLAttributes } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary'
}

export default function Button({ variant = 'primary', className = '', ...props }: ButtonProps) {
  const base = 'px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50'
  const variants = {
    primary: 'bg-accent hover:bg-accent-light text-white',
    secondary: 'bg-surface-lighter hover:bg-surface-light text-gray-300'
  }

  return (
    <button className={`${base} ${variants[variant]} ${className}`} {...props} />
  )
}
