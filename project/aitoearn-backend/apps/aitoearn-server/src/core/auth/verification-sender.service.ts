import type { SmtpSenderConfig, VerificationSenderConfig } from './auth.config'
import { Injectable, Logger } from '@nestjs/common'
import { AppException, ResponseCode } from '@yikart/common'
import axios from 'axios'
import nodemailer from 'nodemailer'

export type VerificationChannel = 'mail' | 'sms'

export interface VerificationPayload {
  channel: VerificationChannel
  target: string
  code: string
  expiresInSeconds: number
}

/**
 * 验证码发送适配器：支持 HTTP 网关与 SMTP 直连两种投递方式。
 * 未配置 adapter 时的开发环境测试验证码逻辑不在这里，由 VerificationCodeService 处理。
 */
@Injectable()
export class VerificationSenderService {
  private readonly logger = new Logger(VerificationSenderService.name)

  async send(config: VerificationSenderConfig, payload: VerificationPayload): Promise<void> {
    try {
      if (config.provider === 'smtp') {
        await this.sendBySmtp(config, payload)
        return
      }

      await axios.post(config.endpoint, payload, {
        headers: config.token ? { Authorization: `Bearer ${config.token}` } : undefined,
        timeout: 10_000,
      })
    }
    catch (error) {
      // 只记录错误消息，避免把 SMTP 授权码等凭据写进日志
      this.logger.error({
        message: '验证码发送失败',
        channel: payload.channel,
        provider: config.provider,
        target: maskTarget(payload.target),
        error: error instanceof Error ? error.message : String(error),
      })
      throw new AppException(ResponseCode.LoginCodeSendFailed)
    }
  }

  private async sendBySmtp(config: SmtpSenderConfig, payload: VerificationPayload): Promise<void> {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: {
        user: config.user,
        pass: config.pass,
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
    })

    await transporter.sendMail({
      from: config.from,
      to: payload.target,
      subject: `【AiToEarn】验证码 ${payload.code} / Your verification code`,
      text: buildMailText(payload),
      html: buildMailHtml(payload),
    })
  }
}

/** 日志里对收件人做脱敏，保留首尾字符便于排查 */
function maskTarget(target: string): string {
  if (target.length <= 4) {
    return '***'
  }
  return `${target.slice(0, 2)}***${target.slice(-2)}`
}

function buildMailText(payload: VerificationPayload): string {
  const minutes = Math.round(payload.expiresInSeconds / 60)

  return [
    '您好，',
    `您的 AiToEarn 验证码是：${payload.code}，${minutes} 分钟内有效。`,
    '请勿将验证码泄露给他人；如非本人操作，请忽略本邮件。',
    '',
    'Hello,',
    `Your AiToEarn verification code is ${payload.code}. It is valid for ${minutes} minutes.`,
    'Never share this code with anyone. If you did not request it, please ignore this email.',
  ].join('\n')
}

function buildMailHtml(payload: VerificationPayload): string {
  const minutes = Math.round(payload.expiresInSeconds / 60)

  return `<!doctype html>
<html lang="zh-CN">
  <body style="margin:0;padding:24px;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#111;">
    <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;">
      <h1 style="margin:0 0 16px;font-size:20px;">AiToEarn 验证码</h1>
      <p style="margin:0 0 8px;font-size:14px;line-height:1.6;">您的验证码是：</p>
      <p style="margin:0 0 16px;font-size:32px;font-weight:600;letter-spacing:6px;">${payload.code}</p>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">验证码 ${minutes} 分钟内有效，请勿泄露给他人；如非本人操作，请忽略本邮件。</p>
      <hr style="border:none;border-top:1px solid #e5e5e5;margin:24px 0;" />
      <p style="margin:0 0 4px;font-size:14px;line-height:1.6;">Your verification code is <strong>${payload.code}</strong>.</p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#666;">It is valid for ${minutes} minutes. Never share this code with anyone. If you did not request it, please ignore this email.</p>
    </div>
  </body>
</html>`
}
