import { ButtonHTMLAttributes } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline'
  size?: 'sm' | 'md'
}

export default function Button({ variant = 'primary', size = 'md', className = '', ...props }: ButtonProps) {
  const bases = {
    sm: 'px-3 py-1 rounded font-medium transition-colors disabled:opacity-50 text-sm',
    md: 'px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50'
  }
  const variants = {
    primary: 'bg-accent hover:bg-accent-light text-white',
    secondary: 'bg-surface-lighter hover:bg-surface-light text-gray-300',
    outline: 'border border-gray-600 hover:bg-surface-light text-gray-300'
  }

  return (
    <button className={`${bases[size]} ${variants[variant]} ${className}`} {...props} />
  )
}
