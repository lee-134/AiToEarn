import type { VerificationSenderConfig } from './auth.config'
import { Injectable, Logger } from '@nestjs/common'
import { AppException, ResponseCode } from '@yikart/common'
import axios from 'axios'

export type VerificationChannel = 'mail' | 'sms'

export interface VerificationPayload {
  channel: VerificationChannel
  target: string
  code: string
  expiresInSeconds: number
}

/**
 * 验证码发送适配器：把验证码投递到配置的 HTTP 网关，由网关决定走邮件还是短信服务商。
 * 未配置 adapter 时的开发环境测试验证码逻辑不在这里，由 VerificationCodeService 处理。
 */
@Injectable()
export class VerificationSenderService {
  private readonly logger = new Logger(VerificationSenderService.name)

  async send(sender: VerificationSenderConfig, payload: VerificationPayload): Promise<void> {
    try {
      await axios.post(sender.endpoint, payload, {
        headers: sender.token ? { Authorization: `Bearer ${sender.token}` } : undefined,
        timeout: 10_000,
      })
    }
    catch (error) {
      this.logger.error({
        message: '验证码发送适配器调用失败',
        channel: payload.channel,
        endpoint: sender.endpoint,
        error,
      })
      throw new AppException(ResponseCode.LoginCodeSendFailed)
    }
  }
}
