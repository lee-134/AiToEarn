/**
 * RegisterContent - 注册页面内容组件
 * 已登录用户直接回首页，未登录用户展示注册表单
 */

'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

import { useTransClient } from '@/app/i18n/client'
import { useUserStore } from '@/store/user'

import { AuthPageShell } from '../../../components/AuthPageShell'
import { AuthSwitchLink } from '../../../components/AuthSwitchLink'
import { RegisterForm } from './RegisterForm'

export default function RegisterContent() {
  const router = useRouter()
  const { token, _hasHydrated } = useUserStore()
  const { t } = useTransClient('login')

  useEffect(() => {
    if (_hasHydrated && token) {
      router.replace('/')
    }
  }, [_hasHydrated, token, router])

  if (!_hasHydrated || token) {
    return null
  }

  return (
    <AuthPageShell
      title={t('registerTitle')}
      subtitle={t('registerSubtitle')}
      footer={(
        <AuthSwitchLink
          text={t('hasAccount')}
          linkText={t('goLogin')}
          href="/auth/login"
        />
      )}
    >
      <RegisterForm />
    </AuthPageShell>
  )
}
