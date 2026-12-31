/**
 * RegisterPage - 注册页面
 * 邮箱验证码 + 密码注册
 */

import type { Metadata } from 'next'
import { useTranslation } from '@/app/i18n'
import { fallbackLng, languages } from '@/app/i18n/settings'
import { getMetadata } from '@/utils/metadata'
import RegisterContent from './components/RegisterContent'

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
      title: t('seo.registerTitle'),
      description: t('seo.registerDescription'),
      keywords: t('seo.registerKeywords'),
    },
    lng,
    '/auth/register',
  )
}

async function RegisterPage() {
  return <RegisterContent />
}

export default RegisterPage
