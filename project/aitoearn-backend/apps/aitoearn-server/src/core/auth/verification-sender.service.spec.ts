import type { SmtpSenderConfig } from './auth.config'
import { Logger } from '@nestjs/common'
import { ResponseCode } from '@yikart/common'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VerificationSenderService } from './verification-sender.service'

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  createTransport: vi.fn(),
  sendMail: vi.fn(),
}))

vi.mock('axios', () => ({
  default: { post: mocks.post },
}))

vi.mock('nodemailer', () => ({
  default: { createTransport: mocks.createTransport },
}))

const smtpConfig: SmtpSenderConfig = {
  provider: 'smtp',
  host: 'smtp.qq.com',
  port: 465,
  secure: true,
  user: 'bot@qq.com',
  pass: 'qq-smtp-auth-code',
  from: 'AiToEarn <bot@qq.com>',
}

const payload = {
  channel: 'mail' as const,
  target: 'someone@example.com',
  code: '135790',
  expiresInSeconds: 600,
}

describe('verificationSenderService HTTP 适配器', () => {
  beforeEach(() => {
    mocks.post.mockReset()
    mocks.post.mockResolvedValue({ status: 200 })
  })

  it('按网关地址投递验证码并携带鉴权头', async () => {
    const service = new VerificationSenderService()
    await service.send({ provider: 'http', endpoint: 'https://mail.example.com/send', token: 'gateway-token' }, payload)

    expect(mocks.post).toHaveBeenCalledWith(
      'https://mail.example.com/send',
      payload,
      expect.objectContaining({ headers: { Authorization: 'Bearer gateway-token' } }),
    )
  })

  it('网关调用失败时返回业务错误码', async () => {
    mocks.post.mockRejectedValue(new Error('connect ECONNREFUSED'))
    const service = new VerificationSenderService()

    await expect(service.send({ provider: 'http', endpoint: 'https://mail.example.com/send' }, payload))
      .rejects
      .toMatchObject({ code: ResponseCode.LoginCodeSendFailed })
  })
})

describe('verificationSenderService SMTP 适配器', () => {
  beforeEach(() => {
    mocks.createTransport.mockReset()
    mocks.sendMail.mockReset()
    mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail })
    mocks.sendMail.mockResolvedValue({ messageId: 'test' })
  })

  it('使用配置的 SMTP 凭据发信，邮件包含验证码与有效期', async () => {
    const service = new VerificationSenderService()
    await service.send(smtpConfig, payload)

    expect(mocks.createTransport).toHaveBeenCalledWith(expect.objectContaining({
      host: 'smtp.qq.com',
      port: 465,
      secure: true,
      auth: { user: 'bot@qq.com', pass: 'qq-smtp-auth-code' },
    }))

    const mail = mocks.sendMail.mock.calls[0][0]
    expect(mail).toMatchObject({
      from: 'AiToEarn <bot@qq.com>',
      to: 'someone@example.com',
    })
    expect(mail.subject).toContain('135790')
    expect(mail.text).toContain('135790')
    expect(mail.text).toContain('10 分钟')
    expect(mail.text).toContain('10 minutes')
    expect(mail.html).toContain('135790')
    expect(mail.html).toContain('10 分钟')
  })

  it('发信失败时返回业务错误码，且日志不包含授权码', async () => {
    const errorSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    mocks.sendMail.mockRejectedValue(new Error('Invalid login: 535 Authentication failed'))
    const service = new VerificationSenderService()

    await expect(service.send(smtpConfig, payload))
      .rejects
      .toMatchObject({ code: ResponseCode.LoginCodeSendFailed })

    const logged = JSON.stringify(errorSpy.mock.calls)
    expect(logged).not.toContain('qq-smtp-auth-code')
    expect(logged).toContain('Authentication failed')

    errorSpy.mockRestore()
  })
})
