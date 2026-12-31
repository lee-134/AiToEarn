/**
 * PasswordLoginForm - 邮箱密码登录表单
 * 与邮箱验证码登录并列，作为登录页的第二种登录方式
 */

'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { passwordLoginApi } from '@/api/auth/auth.api'
import { useTransClient } from '@/app/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useUserStore } from '@/store/user'
import { toast } from '@/utils/ui/toast'

import { getAuthErrorText } from '../../../utils/authErrorText'

interface PasswordLoginFormProps {
  onLoginSuccess?: () => void
  redirectUrl?: string
}

interface PasswordLoginFormData {
  email: string
  password: string
}

export function PasswordLoginForm({ onLoginSuccess, redirectUrl }: PasswordLoginFormProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { setToken, setUserInfo } = useUserStore()
  const { t } = useTransClient('login')
  const redirect = redirectUrl ?? searchParams.get('redirect')

  const schema = useMemo(
    () =>
      z.object({
        email: z.string().min(1, t('emailRequired')).email(t('emailInvalid')),
        password: z.string().min(1, t('passwordRequired')),
      }),
    [t],
  )

  const form = useForm<PasswordLoginFormData>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  })

  const handleSubmit = async (data: PasswordLoginFormData) => {
    try {
      const res = await passwordLoginApi({ mail: data.email, password: data.password })
      if (!res) {
        toast.error(t('loginError'))
        return
      }

      if (res.code === 0 && res.data?.token) {
        setToken(res.data.token)
        if (res.data.userInfo) {
          setUserInfo(res.data.userInfo)
        }
        toast.success(t('loginSuccess'))
        if (onLoginSuccess) {
          onLoginSuccess()
        }
        else {
          router.push(redirect || '/')
        }
        return
      }

      toast.error(getAuthErrorText(res.code, t, res.message))
    }
    catch {
      toast.error(t('loginError'))
    }
  }

  return (
    <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
      <div>
        <Input
          type="email"
          autoComplete="email"
          placeholder={t('emailPlaceholder')}
          {...form.register('email')}
          className="h-12 rounded-xl border-input bg-background px-4 text-base placeholder:text-muted-foreground/70 focus:border-ring focus:ring-0"
        />
        {form.formState.errors.email && (
          <p className="mt-1 text-xs text-destructive">{form.formState.errors.email.message}</p>
        )}
      </div>

      <div>
        <Input
          type="password"
          autoComplete="current-password"
          placeholder={t('passwordPlaceholder')}
          {...form.register('password')}
          className="h-12 rounded-xl border-input bg-background px-4 text-base placeholder:text-muted-foreground/70 focus:border-ring focus:ring-0"
        />
        {form.formState.errors.password && (
          <p className="mt-1 text-xs text-destructive">{form.formState.errors.password.message}</p>
        )}
      </div>

      <Button
        type="submit"
        disabled={form.formState.isSubmitting}
        className="h-12 w-full cursor-pointer rounded-xl text-base font-medium"
      >
        {form.formState.isSubmitting
          ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          : t('login')}
      </Button>
    </form>
  )
}
