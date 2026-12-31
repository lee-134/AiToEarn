import { z } from 'zod'

const httpSenderConfigSchema = z.object({
  provider: z.literal('http'),
  endpoint: z.url().describe('HTTP 网关地址，服务端以 POST JSON 方式投递验证码'),
  token: z.string().optional().describe('HTTP 网关鉴权 Token，存在时以 Authorization: Bearer 方式发送'),
})

const smtpSenderConfigSchema = z.object({
  provider: z.literal('smtp'),
  host: z.string().min(1).describe('SMTP 服务器地址，例如 smtp.qq.com'),
  port: z.number().int().min(1).max(65535).default(465).describe('SMTP 端口：SSL 常用 465，STARTTLS 常用 587'),
  secure: z.boolean().default(true).describe('是否使用 SSL 直连，465 端口通常为 true'),
  user: z.string().min(1).describe('SMTP 登录账号，通常是完整邮箱地址'),
  pass: z.string().min(1).describe('SMTP 授权码（非登录密码），仅从配置读取，不写入日志与仓库'),
  from: z.string().min(1).describe('发件人，例如 AiToEarn <noreply@example.com>'),
})

/** 历史配置没有 provider 字段，按 http 处理以保持兼容 */
function withDefaultHttpProvider<const T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => {
    if (value && typeof value === 'object' && !('provider' in value)) {
      return { ...value, provider: 'http' }
    }
    return value
  }, schema)
}

export const mailSenderConfigSchema = withDefaultHttpProvider(
  z.discriminatedUnion('provider', [httpSenderConfigSchema, smtpSenderConfigSchema]),
)

export const smsSenderConfigSchema = withDefaultHttpProvider(httpSenderConfigSchema)

export const loginVerificationConfigSchema = z.object({
  codeExpiresInSeconds: z.number().int().min(60).default(600).describe('验证码有效期（秒）'),
  resendIntervalSeconds: z.number().int().min(1).default(60).describe('同一目标重复发送验证码的最小间隔（秒）'),
  testCode: z.string().regex(/^\d{6}$/).default('123456').describe('开发环境未配置发送适配器时使用的测试验证码'),
  mail: mailSenderConfigSchema.optional().describe('邮箱验证码发送适配器：http 网关或 smtp 直连'),
  sms: smsSenderConfigSchema.optional().describe('短信验证码发送适配器：仅支持 http 网关'),
}).default({
  codeExpiresInSeconds: 600,
  resendIntervalSeconds: 60,
  testCode: '123456',
})

export const loginConfigSchema = z.object({
  tokenExpiresInSeconds: z.number().int().min(60).default(60 * 60 * 24 * 30).describe('登录 token 有效期（秒）'),
  verification: loginVerificationConfigSchema,
  google: z.object({
    clientIds: z.array(z.string()).default([]).describe('允许的 Google OAuth Client ID 列表，生产环境必须配置'),
  }).default({ clientIds: [] }),
}).default({
  tokenExpiresInSeconds: 60 * 60 * 24 * 30,
  verification: {
    codeExpiresInSeconds: 600,
    resendIntervalSeconds: 60,
    testCode: '123456',
  },
  google: { clientIds: [] },
})

export type SmtpSenderConfig = z.infer<typeof smtpSenderConfigSchema>
export type MailSenderConfig = z.infer<typeof mailSenderConfigSchema>
export type SmsSenderConfig = z.infer<typeof smsSenderConfigSchema>
export type VerificationSenderConfig = MailSenderConfig | SmsSenderConfig
