import type { VerificationChannel } from './verification-sender.service'
import { randomInt } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { AppException, ResponseCode } from '@yikart/common'
import { ServerRedisService } from '../../common/redis'
import { config } from '../../config'
import { VerificationSenderService } from './verification-sender.service'

export interface SendCodeResult {
  testCode?: string
}

/**
 * 登录验证码：生成、限频、落 Redis、校验。
 * 发送链路走 VerificationSenderService；未配置适配器时，只有开发环境使用固定测试验证码。
 */
@Injectable()
export class VerificationCodeService {
  private readonly logger = new Logger(VerificationCodeService.name)

  constructor(
    private readonly serverRedisService: ServerRedisService,
    private readonly verificationSenderService: VerificationSenderService,
  ) {}

  async send(channel: VerificationChannel, target: string): Promise<SendCodeResult> {
    const verification = config.login.verification
    const sender = channel === 'mail' ? verification.mail : verification.sms

    if (!sender && config.environment !== 'development') {
      throw new AppException(ResponseCode.LoginSenderNotConfigured)
    }

    const locked = await this.serverRedisService.acquireLoginVerificationSendLock(
      channel,
      target,
      verification.resendIntervalSeconds,
    )
    if (!locked) {
      throw new AppException(ResponseCode.LoginCodeSendTooFrequent)
    }

    const code = sender ? this.generateCode() : verification.testCode
    if (sender) {
      await this.verificationSenderService.send(sender, {
        channel,
        target,
        code,
        expiresInSeconds: verification.codeExpiresInSeconds,
      })
    }
    else {
      this.logger.warn(
        `[开发环境] 未配置${channel === 'mail' ? '邮件' : '短信'}验证码发送适配器，${target} 的测试验证码为 ${code}`,
      )
    }

    await this.serverRedisService.saveLoginVerificationCode(channel, target, code, verification.codeExpiresInSeconds)
    return sender ? {} : { testCode: code }
  }

  async verify(channel: VerificationChannel, target: string, code: string): Promise<void> {
    const storedCode = await this.serverRedisService.getLoginVerificationCode(channel, target)
    if (!storedCode) {
      throw new AppException(ResponseCode.LoginCodeExpired)
    }

    const attempts = await this.serverRedisService.incrementLoginVerificationAttempts(
      channel,
      target,
      config.login.verification.codeExpiresInSeconds,
    )
    // 同一验证码最多允许 5 次校验，超出后直接作废，避免暴力枚举
    if (attempts > 5) {
      await this.serverRedisService.deleteLoginVerificationCode(channel, target)
      throw new AppException(ResponseCode.LoginCodeInvalid)
    }

    if (storedCode !== code) {
      throw new AppException(ResponseCode.LoginCodeInvalid)
    }

    await this.serverRedisService.deleteLoginVerificationCode(channel, target)
  }

  private generateCode(): string {
    return randomInt(0, 1_000_000).toString().padStart(6, '0')
  }
}
