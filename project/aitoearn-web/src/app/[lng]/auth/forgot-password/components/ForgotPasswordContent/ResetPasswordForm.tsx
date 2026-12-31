/**
 * ResetPasswordForm - 邮箱验证码重置密码表单
 * 重置成功后回到登录页，由用户使用新密码或验证码登录
 */

'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { resetPasswordApi, sendEmailCodeApi } from '@/api/auth/auth.api'
import { useTransClient } from '@/app/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from '@/utils/ui/toast'

import { useCountdown } from '../../../hooks/useCountdown'
import { AUTH_CODE_TOO_FREQUENT, getAuthErrorText } from '../../../utils/authErrorText'

interface ResetPasswordFormData {
  email: string
  code: string
  password: string
  confirmPassword: string
}

export function ResetPasswordForm() {
  const router = useRouter()
  const { t } = useTransClient('login')
  const { countdown, isCounting, start: startCountdown } = useCountdown()
  const [sendingCode, setSendingCode] = useState(false)

  const schema = useMemo(
    () =>
      z.object({
        email: z.string().min(1, t('emailRequired')).email(t('emailInvalid')),
        code: z.string().min(1, t('emailCodeRequired')).length(6, t('emailCodeLength')),
        password: z.string().min(8, t('passwordTooShort')).max(64, t('passwordTooLong')),
        confirmPassword: z.string().min(1, t('confirmPasswordRequired')),
      }),
    [t],
  )

  const form = useForm<ResetPasswordFormData>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', code: '', password: '', confirmPassword: '' },
  })

  const handleSendCode = async () => {
    const emailValid = await form.trigger('email')
    if (!emailValid)
      return

    setSendingCode(true)
    try {
      const res = await sendEmailCodeApi({ mail: form.getValues('email') }, true)
      if (res?.code === 0) {
        toast.success(t('codeSentSuccess'))
        startCountdown()
        return
      }

      // 触发后端限频时同样进入倒计时，避免用户连续点击
      if (res?.code === AUTH_CODE_TOO_FREQUENT) {
        startCountdown()
      }
      toast.error(res ? getAuthErrorText(res.code, t, res.message) : t('codeSendFailed'))
    }
    catch {
      toast.error(t('codeSendFailed'))
    }
    finally {
      setSendingCode(false)
    }
  }

  const handleSubmit = async (data: ResetPasswordFormData) => {
    if (data.password !== data.confirmPassword) {
      form.setError('confirmPassword', { message: t('passwordMismatch') })
      return
    }

    try {
      const res = await resetPasswordApi({
        mail: data.email,
        code: data.code,
        password: data.password,
      })
      if (!res) {
        toast.error(t('resetPasswordError'))
        return
      }

      if (res.code === 0) {
        toast.success(t('resetPasswordSuccess'))
        router.replace('/auth/login')
        return
      }

      toast.error(getAuthErrorText(res.code, t, res.message))
    }
    catch {
      toast.error(t('resetPasswordError'))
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

      <div className="flex gap-2">
        <div className="flex-1">
          <Input
            type="text"
            inputMode="numeric"
            maxLength={6}
            autoComplete="one-time-code"
            placeholder={t('enterCode')}
            {...form.register('code')}
            className="h-12 rounded-xl border-input bg-background px-4 text-base placeholder:text-muted-foreground/70 focus:border-ring focus:ring-0"
          />
          {form.formState.errors.code && (
            <p className="mt-1 text-xs text-destructive">{form.formState.errors.code.message}</p>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={isCounting || sendingCode}
          onClick={handleSendCode}
          className="h-12 shrink-0 cursor-pointer rounded-xl px-4"
        >
          {sendingCode
            ? <Loader2 className="h-4 w-4 animate-spin" />
            : isCounting ? `${countdown}s` : t('sendCode')}
        </Button>
      </div>

      <div>
        <Input
          type="password"
          autoComplete="new-password"
          placeholder={t('newPasswordPlaceholder')}
          {...form.register('password')}
          className="h-12 rounded-xl border-input bg-background px-4 text-base placeholder:text-muted-foreground/70 focus:border-ring focus:ring-0"
        />
        {form.formState.errors.password && (
          <p className="mt-1 text-xs text-destructive">{form.formState.errors.password.message}</p>
        )}
      </div>

      <div>
        <Input
          type="password"
          autoComplete="new-password"
          placeholder={t('confirmPasswordPlaceholder')}
          {...form.register('confirmPassword')}
          className="h-12 rounded-xl border-input bg-background px-4 text-base placeholder:text-muted-foreground/70 focus:border-ring focus:ring-0"
        />
        {form.formState.errors.confirmPassword && (
          <p className="mt-1 text-xs text-destructive">{form.formState.errors.confirmPassword.message}</p>
        )}
      </div>

      <Button
        type="submit"
        disabled={form.formState.isSubmitting}
        className="h-12 w-full cursor-pointer rounded-xl text-base font-medium"
      >
        {form.formState.isSubmitting
          ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          : t('resetPassword')}
      </Button>
    </form>
  )
}
