import { scryptSync } from 'node:crypto'
import { ResponseCode } from '@yikart/common'
import { describe, expect, it, vi } from 'vitest'
import { AuthService } from './auth.service'

vi.mock('../../config', () => ({
  config: {
    environment: 'development',
    auth: { secret: 'test-secret-test-secret-test-secret' },
    login: {
      tokenExpiresInSeconds: 3600,
      verification: { testCode: '123456' },
      google: { clientIds: [] },
    },
  },
}))

vi.mock('@yikart/mongodb', () => ({
  UserRepository: class {},
  UserStatus: { STOP: 0, OPEN: 1 },
  UserType: { CREATOR: 'CREATOR', BUSINESS_OWNER: 'BUSINESS_OWNER' },
}))

const verifyIdToken = vi.fn()

vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    verifyIdToken = verifyIdToken
  },
}))

function createUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1',
    name: 'Tester',
    mail: 'tester@example.com',
    status: 1,
    isDelete: false,
    ...overrides,
  }
}

function createService() {
  const userRepository = {
    getByMail: vi.fn(),
    getByMailWithPassword: vi.fn(),
    getByPhone: vi.fn(),
    create: vi.fn(),
    updatePasswordById: vi.fn(),
  }
  const verificationCodeService = {
    send: vi.fn(),
    verify: vi.fn(),
  }
  const jwtService = {
    signAsync: vi.fn().mockResolvedValue('signed-token'),
  }

  return {
    userRepository,
    verificationCodeService,
    jwtService,
    service: new AuthService(userRepository as any, verificationCodeService as any, jwtService as any),
  }
}

describe('authService 邮箱验证码登录', () => {
  it('校验验证码后为已注册用户签发 token', async () => {
    const { service, userRepository, verificationCodeService, jwtService } = createService()
    userRepository.getByMail.mockResolvedValue(createUser())

    const result = await service.loginByMailCode({ mail: 'tester@example.com', code: '123456' })

    expect(verificationCodeService.verify).toHaveBeenCalledWith('mail', 'tester@example.com', '123456')
    expect(userRepository.create).not.toHaveBeenCalled()
    expect(jwtService.signAsync).toHaveBeenCalledWith(
      { id: 'user-1', mail: 'tester@example.com', name: 'Tester' },
      { secret: 'test-secret-test-secret-test-secret', expiresIn: 3600 },
    )
    expect(result.token).toBe('signed-token')
    expect(result.user.id).toBe('user-1')
  })

  it('邮箱未注册时自动创建账号并以邮箱前缀作为用户名', async () => {
    const { service, userRepository } = createService()
    userRepository.getByMail.mockResolvedValue(null)
    userRepository.create.mockResolvedValue(createUser({ id: 'user-2', name: 'newbie', mail: 'newbie@example.com' }))

    const result = await service.loginByMailCode({ mail: 'newbie@example.com', code: '123456', inviteCode: 'ABC123' })

    expect(userRepository.create).toHaveBeenCalledWith(expect.objectContaining({
      mail: 'newbie@example.com',
      name: 'newbie',
      inviteCode: 'ABC123',
    }))
    expect(result.token).toBe('signed-token')
  })

  it('验证码校验失败时不再查询用户', async () => {
    const { service, userRepository, verificationCodeService } = createService()
    verificationCodeService.verify.mockRejectedValue(new Error('invalid code'))

    await expect(service.loginByMailCode({ mail: 'tester@example.com', code: '000000' }))
      .rejects
      .toThrow('invalid code')
    expect(userRepository.getByMail).not.toHaveBeenCalled()
  })

  it('禁用用户无法登录', async () => {
    const { service, userRepository } = createService()
    userRepository.getByMail.mockResolvedValue(createUser({ status: 0 }))

    await expect(service.loginByMailCode({ mail: 'tester@example.com', code: '123456' }))
      .rejects
      .toMatchObject({ code: ResponseCode.UserStatusError })
  })
})

describe('authService 手机验证码登录', () => {
  it('手机号未注册时使用脱敏手机号作为用户名创建账号', async () => {
    const { service, userRepository, verificationCodeService } = createService()
    userRepository.getByPhone.mockResolvedValue(null)
    userRepository.create.mockResolvedValue(createUser({ id: 'user-3', name: '138****8000', mail: undefined }))

    const result = await service.loginByPhoneCode({ phone: '13800138000', code: '123456' })

    expect(verificationCodeService.verify).toHaveBeenCalledWith('sms', '13800138000', '123456')
    expect(userRepository.create).toHaveBeenCalledWith(expect.objectContaining({
      phone: '13800138000',
      name: '138****8000',
    }))
    expect(result.token).toBe('signed-token')
  })
})

describe('authService Google 登录', () => {
  it('使用 Google 身份信息创建账号', async () => {
    const { service, userRepository } = createService()
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({ email: 'google@example.com', name: 'Google User', picture: 'https://avatar' }),
    })
    userRepository.getByMail.mockResolvedValue(null)
    userRepository.create.mockResolvedValue(createUser({ id: 'user-4', mail: 'google@example.com' }))

    const result = await service.loginByGoogle({
      clientId: 'client-id',
      credential: 'google-credential',
    })

    expect(userRepository.create).toHaveBeenCalledWith(expect.objectContaining({
      mail: 'google@example.com',
      name: 'Google User',
      avatar: 'https://avatar',
    }))
    expect(result.token).toBe('signed-token')
  })

  it('google 凭证校验失败时返回业务错误码', async () => {
    const { service } = createService()
    verifyIdToken.mockRejectedValue(new Error('invalid token'))

    await expect(service.loginByGoogle({ clientId: 'client-id', credential: 'bad-credential' }))
      .rejects
      .toMatchObject({ code: ResponseCode.LoginGoogleCredentialInvalid })
  })
})

describe('authService 注册与密码', () => {
  it('邮箱已注册时注册失败', async () => {
    const { service, userRepository } = createService()
    userRepository.getByMail.mockResolvedValue(createUser())

    await expect(service.register({
      mail: 'tester@example.com',
      code: '123456',
      password: 'password123',
    }))
      .rejects
      .toMatchObject({ code: ResponseCode.LoginMailAlreadyRegistered })
    expect(userRepository.create).not.toHaveBeenCalled()
  })

  it('注册时保存 scrypt 密码哈希与随机盐', async () => {
    const { service, userRepository, jwtService } = createService()
    userRepository.getByMail.mockResolvedValue(null)
    userRepository.create.mockImplementation(async (data: Record<string, unknown>) => createUser(data))

    const result = await service.register({
      mail: 'tester@example.com',
      code: '123456',
      password: 'password123',
      name: '注册用户',
    })

    const createArg = userRepository.create.mock.calls[0][0]
    expect(createArg.name).toBe('注册用户')
    expect(createArg.password).toHaveLength(128)
    expect(createArg.salt).toHaveLength(32)
    expect(jwtService.signAsync).toHaveBeenCalled()
    expect(result.token).toBe('signed-token')
  })

  it('密码正确时允许登录，密码错误时返回业务错误码', async () => {
    const { service, userRepository } = createService()
    const salt = '0123456789abcdef0123456789abcdef'
    const password = scryptSync('password123', salt, 64).toString('hex')
    userRepository.getByMailWithPassword.mockResolvedValue(createUser({ salt, password }))

    await expect(service.loginByPassword({ mail: 'tester@example.com', password: 'wrong-password' }))
      .rejects
      .toMatchObject({ code: ResponseCode.LoginPasswordInvalid })

    const result = await service.loginByPassword({ mail: 'tester@example.com', password: 'password123' })
    expect(result.token).toBe('signed-token')
    expect(userRepository.getByMailWithPassword).toHaveBeenCalledWith('tester@example.com')
  })

  it('重置密码时会写入新的哈希与盐', async () => {
    const { service, userRepository } = createService()
    userRepository.getByMail.mockResolvedValue(createUser())
    userRepository.updatePasswordById.mockResolvedValue(true)

    await service.resetPassword({
      mail: 'tester@example.com',
      code: '123456',
      password: 'new-password123',
    })

    expect(userRepository.updatePasswordById).toHaveBeenCalledWith('user-1', expect.any(String), expect.any(String))
    const [, password, salt] = userRepository.updatePasswordById.mock.calls[0]
    expect(scryptSync('new-password123', salt, 64).toString('hex')).toBe(password)
  })

  it('重置密码时用户不存在会返回业务错误码', async () => {
    const { service, userRepository } = createService()
    userRepository.getByMail.mockResolvedValue(null)

    await expect(service.resetPassword({
      mail: 'missing@example.com',
      code: '123456',
      password: 'new-password123',
    }))
      .rejects
      .toMatchObject({ code: ResponseCode.UserNotFound })
  })
})
