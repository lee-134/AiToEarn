/**
 * ForgotPasswordContent - 找回密码页面内容组件
 * 已登录用户直接回首页，未登录用户展示重置密码表单
 */

'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

import { useTransClient } from '@/app/i18n/client'
import { useUserStore } from '@/store/user'

import { AuthPageShell } from '../../../components/AuthPageShell'
import { AuthSwitchLink } from '../../../components/AuthSwitchLink'
import { ResetPasswordForm } from './ResetPasswordForm'

export default function ForgotPasswordContent() {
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
      title={t('forgotPasswordTitle')}
      subtitle={t('forgotPasswordSubtitle')}
      footer={(
        <AuthSwitchLink
          text={t('rememberedPassword')}
          linkText={t('goLogin')}
          href="/auth/login"
        />
      )}
    >
      <ResetPasswordForm />
    </AuthPageShell>
  )
}
