/**
 * LoginContent - 登录页面内容组件
 * 支持 Google 登录、邮箱验证码登录与邮箱密码登录
 */

'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

import { useTransClient } from '@/app/i18n/client'
import { useUserStore } from '@/store/user'

import { AuthPageShell } from '../../../components/AuthPageShell'
import { EmailLoginForm } from './EmailLoginForm'

export default function LoginContent() {
  const router = useRouter()
  const { token, _hasHydrated } = useUserStore()
  const { t } = useTransClient('login')

  // 已登录用户重定向
  useEffect(() => {
    if (_hasHydrated && token) {
      router.replace('/')
    }
  }, [_hasHydrated, token, router])

  // 在 hydration 完成前或已登录时显示空白（避免闪烁）
  if (!_hasHydrated || token) {
    return null
  }

  return (
    <AuthPageShell title={t('welcomeBack')} subtitle={t('loginSubtitle')}>
      <EmailLoginForm />
    </AuthPageShell>
  )
}
