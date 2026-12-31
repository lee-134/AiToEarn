/**
 * AuthSwitchLink - 登录、注册、找回密码之间的跳转提示
 */

'use client'

import Link from 'next/link'

interface AuthSwitchLinkProps {
  text: string
  linkText: string
  href: string
}

export function AuthSwitchLink({ text, linkText, href }: AuthSwitchLinkProps) {
  return (
    <p className="mt-6 text-center text-sm text-muted-foreground">
      {text}
      {' '}
      <Link href={href} className="font-medium text-primary underline-offset-4 hover:underline">
        {linkText}
      </Link>
    </p>
  )
}
