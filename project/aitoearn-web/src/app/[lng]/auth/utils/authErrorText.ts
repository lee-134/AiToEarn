/**
 * authErrorText - 登录相关错误码到 i18n 文案的映射
 * 后端错误码见 ResponseCode 12100-12107，命中时展示人话提示，未命中时回退接口消息。
 */

const AUTH_ERROR_I18N_KEYS: Record<number, string> = {
  12100: 'errorCodeExpired',
  12101: 'errorCodeInvalid',
  12102: 'errorCodeTooFrequent',
  12103: 'errorCodeSendFailed',
  12104: 'errorSenderNotConfigured',
  12105: 'errorMailRegistered',
  12106: 'errorPasswordInvalid',
}

/** 验证码发送过于频繁的错误码，用于触发倒计时限频提示 */
export const AUTH_CODE_TOO_FREQUENT = 12102

export function getAuthErrorI18nKey(code: number | string | undefined): string | undefined {
  if (typeof code === 'number') {
    return AUTH_ERROR_I18N_KEYS[code]
  }

  if (typeof code === 'string' && /^\d+$/.test(code)) {
    return AUTH_ERROR_I18N_KEYS[Number(code)]
  }

  return undefined
}

export function getAuthErrorText(
  code: number | string | undefined,
  t: (key: string) => string,
  fallback?: string,
): string {
  const key = getAuthErrorI18nKey(code)
  if (key) {
    return t(key)
  }

  return fallback || t('errorUnknown')
}
