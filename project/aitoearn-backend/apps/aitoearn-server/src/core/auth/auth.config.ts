import { z } from 'zod'

/**
 * 验证码发送适配器配置。
 * 未配置时仅开发环境可用：服务端直接使用 verification.testCode 作为验证码，并显式写入日志。
 */
export const verificationSenderConfigSchema = z.object({
  endpoint: z.url().describe('适配器 HTTP 地址，服务端以 POST JSON 方式投递验证码'),
  token: z.string().optional().describe('适配器鉴权 Token，存在时以 Authorization: Bearer 方式发送'),
})

export const loginVerificationConfigSchema = z.object({
  codeExpiresInSeconds: z.number().int().min(60).default(600).describe('验证码有效期（秒）'),
  resendIntervalSeconds: z.number().int().min(1).default(60).describe('同一目标重复发送验证码的最小间隔（秒）'),
  testCode: z.string().regex(/^\d{6}$/).default('123456').describe('开发环境未配置发送适配器时使用的测试验证码'),
  mail: verificationSenderConfigSchema.optional().describe('邮箱验证码发送适配器'),
  sms: verificationSenderConfigSchema.optional().describe('短信验证码发送适配器'),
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

export type VerificationSenderConfig = z.infer<typeof verificationSenderConfigSchema>
