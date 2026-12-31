import { describe, expect, it } from 'vitest'
import { loginVerificationConfigSchema, mailSenderConfigSchema, smsSenderConfigSchema } from './auth.config'

describe('mailSenderConfigSchema', () => {
  it('未声明 provider 时按 http 解析，保持历史配置兼容', () => {
    const parsed = mailSenderConfigSchema.parse({ endpoint: 'https://mail.example.com/send', token: 'token' })

    expect(parsed).toEqual({
      provider: 'http',
      endpoint: 'https://mail.example.com/send',
      token: 'token',
    })
  })

  it('解析 SMTP 配置并补齐端口与 SSL 默认值', () => {
    const parsed = mailSenderConfigSchema.parse({
      provider: 'smtp',
      host: 'smtp.qq.com',
      user: 'bot@qq.com',
      pass: 'auth-code',
      from: 'AiToEarn <bot@qq.com>',
    })

    expect(parsed).toEqual({
      provider: 'smtp',
      host: 'smtp.qq.com',
      port: 465,
      secure: true,
      user: 'bot@qq.com',
      pass: 'auth-code',
      from: 'AiToEarn <bot@qq.com>',
    })
  })

  it('smtp 缺少必填字段时校验失败', () => {
    expect(() => mailSenderConfigSchema.parse({
      provider: 'smtp',
      user: 'bot@qq.com',
      pass: 'auth-code',
      from: 'AiToEarn <bot@qq.com>',
    })).toThrow()
  })

  it('smtp 端口类型与范围非法时校验失败', () => {
    const base = { provider: 'smtp', host: 'smtp.qq.com', user: 'bot@qq.com', pass: 'auth-code', from: 'from' }

    expect(() => mailSenderConfigSchema.parse({ ...base, port: 70000 })).toThrow()
    expect(() => mailSenderConfigSchema.parse({ ...base, port: '465' })).toThrow()
  })
})

describe('smsSenderConfigSchema', () => {
  it('未声明 provider 时按 http 解析', () => {
    expect(smsSenderConfigSchema.parse({ endpoint: 'https://sms.example.com/send' }))
      .toEqual({ provider: 'http', endpoint: 'https://sms.example.com/send' })
  })

  it('短信适配器不支持 smtp', () => {
    expect(() => smsSenderConfigSchema.parse({
      provider: 'smtp',
      host: 'smtp.qq.com',
      user: 'bot@qq.com',
      pass: 'auth-code',
      from: 'from',
    })).toThrow()
  })
})

describe('loginVerificationConfigSchema', () => {
  it('未配置发送适配器时保持为空，并使用默认测试验证码', () => {
    const parsed = loginVerificationConfigSchema.parse({})

    expect(parsed).toEqual({
      codeExpiresInSeconds: 600,
      resendIntervalSeconds: 60,
      testCode: '123456',
    })
  })
})
