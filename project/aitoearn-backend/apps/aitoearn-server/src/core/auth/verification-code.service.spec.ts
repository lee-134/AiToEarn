import { ResponseCode } from '@yikart/common'
import { describe, expect, it, vi } from 'vitest'
import { VerificationCodeService } from './verification-code.service'

const mocks = vi.hoisted(() => ({
  config: {
    environment: 'development' as 'development' | 'production',
    login: {
      verification: {
        codeExpiresInSeconds: 600,
        resendIntervalSeconds: 60,
        testCode: '123456',
        mail: undefined as undefined | { endpoint: string, token?: string },
        sms: undefined as undefined | { endpoint: string, token?: string },
      },
    },
  },
}))

vi.mock('../../config', () => ({ config: mocks.config }))

function createService() {
  const serverRedisService = {
    acquireLoginVerificationSendLock: vi.fn().mockResolvedValue(true),
    saveLoginVerificationCode: vi.fn().mockResolvedValue(true),
    getLoginVerificationCode: vi.fn(),
    deleteLoginVerificationCode: vi.fn().mockResolvedValue(true),
    incrementLoginVerificationAttempts: vi.fn().mockResolvedValue(1),
  }
  const verificationSenderService = {
    send: vi.fn().mockResolvedValue(undefined),
  }

  return {
    serverRedisService,
    verificationSenderService,
    service: new VerificationCodeService(serverRedisService as any, verificationSenderService as any),
  }
}

describe('verificationCodeService 发送', () => {
  it('开发环境未配置适配器时使用测试验证码并显式返回', async () => {
    mocks.config.environment = 'development'
    mocks.config.login.verification.mail = undefined
    const { service, serverRedisService, verificationSenderService } = createService()

    const result = await service.send('mail', 'tester@example.com')

    expect(result).toEqual({ testCode: '123456' })
    expect(verificationSenderService.send).not.toHaveBeenCalled()
    expect(serverRedisService.saveLoginVerificationCode).toHaveBeenCalledWith('mail', 'tester@example.com', '123456', 600)
  })

  it('生产环境未配置适配器时拒绝发送', async () => {
    mocks.config.environment = 'production'
    mocks.config.login.verification.sms = undefined
    const { service, serverRedisService } = createService()

    await expect(service.send('sms', '13800138000'))
      .rejects
      .toMatchObject({ code: ResponseCode.LoginSenderNotConfigured })
    expect(serverRedisService.saveLoginVerificationCode).not.toHaveBeenCalled()

    mocks.config.environment = 'development'
  })

  it('发送间隔内重复请求会被限频', async () => {
    mocks.config.environment = 'development'
    const { service, serverRedisService } = createService()
    serverRedisService.acquireLoginVerificationSendLock.mockResolvedValue(false)

    await expect(service.send('mail', 'tester@example.com'))
      .rejects
      .toMatchObject({ code: ResponseCode.LoginCodeSendTooFrequent })
  })

  it('配置适配器后走 HTTP 发送并生成 6 位随机验证码', async () => {
    mocks.config.environment = 'development'
    mocks.config.login.verification.mail = { endpoint: 'https://mail.example.com/send', token: 'token' }
    const { service, serverRedisService, verificationSenderService } = createService()

    const result = await service.send('mail', 'tester@example.com')

    expect(result).toEqual({})
    const payload = verificationSenderService.send.mock.calls[0][1]
    expect(payload).toMatchObject({ channel: 'mail', target: 'tester@example.com', expiresInSeconds: 600 })
    expect(payload.code).toMatch(/^\d{6}$/)
    expect(serverRedisService.saveLoginVerificationCode).toHaveBeenCalledWith('mail', 'tester@example.com', payload.code, 600)

    mocks.config.login.verification.mail = undefined
  })
})

describe('verificationCodeService 校验', () => {
  it('验证码不存在时提示已失效', async () => {
    const { service, serverRedisService } = createService()
    serverRedisService.getLoginVerificationCode.mockResolvedValue(null)

    await expect(service.verify('mail', 'tester@example.com', '123456'))
      .rejects
      .toMatchObject({ code: ResponseCode.LoginCodeExpired })
  })

  it('验证码错误时不删除验证码', async () => {
    const { service, serverRedisService } = createService()
    serverRedisService.getLoginVerificationCode.mockResolvedValue('123456')

    await expect(service.verify('mail', 'tester@example.com', '654321'))
      .rejects
      .toMatchObject({ code: ResponseCode.LoginCodeInvalid })
    expect(serverRedisService.deleteLoginVerificationCode).not.toHaveBeenCalled()
  })

  it('校验通过后删除验证码', async () => {
    const { service, serverRedisService } = createService()
    serverRedisService.getLoginVerificationCode.mockResolvedValue('123456')

    await service.verify('mail', 'tester@example.com', '123456')

    expect(serverRedisService.deleteLoginVerificationCode).toHaveBeenCalledWith('mail', 'tester@example.com')
  })

  it('超过 5 次校验后作废验证码', async () => {
    const { service, serverRedisService } = createService()
    serverRedisService.getLoginVerificationCode.mockResolvedValue('123456')
    serverRedisService.incrementLoginVerificationAttempts.mockResolvedValue(6)

    await expect(service.verify('mail', 'tester@example.com', '123456'))
      .rejects
      .toMatchObject({ code: ResponseCode.LoginCodeInvalid })
    expect(serverRedisService.deleteLoginVerificationCode).toHaveBeenCalledWith('mail', 'tester@example.com')
  })
})
