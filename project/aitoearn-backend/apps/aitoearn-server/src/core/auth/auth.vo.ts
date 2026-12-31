import { UserInfoVoSchema } from '@yikart/aitoearn-server-shared'
import { createZodDto } from '@yikart/common'
import { z } from 'zod'

const LoginVoSchema = z.object({
  token: z.string().describe('登录 token，用于 Authorization: Bearer'),
  userInfo: UserInfoVoSchema.describe('登录用户信息'),
})
export class LoginVo extends createZodDto(LoginVoSchema, 'LoginVo') {}

const SendCodeVoSchema = z.object({
  testCode: z.string().optional().describe('开发环境未配置发送适配器时返回的测试验证码'),
})
export class SendCodeVo extends createZodDto(SendCodeVoSchema, 'SendCodeVo') {}
