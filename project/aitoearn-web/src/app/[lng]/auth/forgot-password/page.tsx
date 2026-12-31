/**
 * ForgotPasswordPage - 找回密码页面
 * 邮箱验证码重置密码
 */

import type { Metadata } from 'next'
import { useTranslation } from '@/app/i18n'
import { fallbackLng, languages } from '@/app/i18n/settings'
import { getMetadata } from '@/utils/metadata'
import ForgotPasswordContent from './components/ForgotPasswordContent'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lng: string }>
}): Promise<Metadata> {
  let { lng } = await params
  if (!languages.includes(lng))
    lng = fallbackLng
  const { t } = await useTranslation(lng, 'login')

  return getMetadata(
    {
      title: t('seo.forgotPasswordTitle'),
      description: t('seo.forgotPasswordDescription'),
      keywords: t('seo.forgotPasswordKeywords'),
    },
    lng,
    '/auth/forgot-password',
  )
}

async function ForgotPasswordPage() {
  return <ForgotPasswordContent />
}

export default ForgotPasswordPage
