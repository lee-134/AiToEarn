import { Global, Module } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { UserRepository } from '@yikart/mongodb'
import { describe, expect, it, vi } from 'vitest'
import { ServerRedisService } from '../../common/redis'
import { AuthModule } from './auth.module'
import { AuthService } from './auth.service'
import { VerificationCodeService } from './verification-code.service'

vi.mock('../../config', () => ({
  config: {
    environment: 'development',
    auth: { secret: 'test-secret-test-secret-test-secret' },
    login: {
      tokenExpiresInSeconds: 3600,
      verification: { codeExpiresInSeconds: 600, resendIntervalSeconds: 60, testCode: '123456' },
      google: { clientIds: [] },
    },
  },
}))

vi.mock('@yikart/mongodb', () => ({
  UserRepository: class {},
  UserStatus: { STOP: 0, OPEN: 1 },
  UserType: { CREATOR: 'CREATOR', BUSINESS_OWNER: 'BUSINESS_OWNER' },
}))

// 生产环境由 MongodbModule、ServerRedisModule 以全局模块提供，测试里用等价替身还原依赖图
@Global()
@Module({
  providers: [
    { provide: UserRepository, useValue: {} },
    { provide: ServerRedisService, useValue: {} },
  ],
  exports: [UserRepository, ServerRedisService],
})
class MockInfraModule {}

describe('authModule 依赖装配', () => {
  it('可以解析登录服务与验证码服务依赖', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [MockInfraModule, AuthModule],
    }).compile()

    expect(moduleRef.get(AuthService)).toBeInstanceOf(AuthService)
    expect(moduleRef.get(VerificationCodeService)).toBeInstanceOf(VerificationCodeService)
  })
})
