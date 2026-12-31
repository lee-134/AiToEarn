import { createZodDto } from '@yikart/common'
import { z } from 'zod'

const mailSchema = z.email().describe('邮箱')
const phoneSchema = z.string().regex(/^1[3-9]\d{9}$/).describe('手机号')
const codeSchema = z.string().regex(/^\d{6}$/).describe('6 位数字验证码')
const passwordSchema = z.string().min(8).max(64).describe('密码，长度 8-64')
const inviteCodeSchema = z.string().max(32).optional().describe('邀请码')

const SendMailCodeDtoSchema = z.object({
  mail: mailSchema,
})
export class SendMailCodeDto extends createZodDto(SendMailCodeDtoSchema, 'SendMailCodeDto') {}

const EmailCodeLoginDtoSchema = z.object({
  mail: mailSchema,
  code: codeSchema,
  inviteCode: inviteCodeSchema,
})
export class EmailCodeLoginDto extends createZodDto(EmailCodeLoginDtoSchema, 'EmailCodeLoginDto') {}

const SendPhoneCodeDtoSchema = z.object({
  phone: phoneSchema,
})
export class SendPhoneCodeDto extends createZodDto(SendPhoneCodeDtoSchema, 'SendPhoneCodeDto') {}

const PhoneCodeLoginDtoSchema = z.object({
  phone: phoneSchema,
  code: codeSchema,
})
export class PhoneCodeLoginDto extends createZodDto(PhoneCodeLoginDtoSchema, 'PhoneCodeLoginDto') {}

const GoogleLoginDtoSchema = z.object({
  clientId: z.string().describe('Google OAuth Client ID'),
  credential: z.string().min(16).describe('Google ID Token（credential）'),
})
export class GoogleLoginDto extends createZodDto(GoogleLoginDtoSchema, 'GoogleLoginDto') {}

const RegisterDtoSchema = z.object({
  mail: mailSchema,
  code: codeSchema,
  password: passwordSchema,
  name: z.string().min(1).max(50).optional().describe('用户名，默认取邮箱前缀'),
  inviteCode: inviteCodeSchema,
})
export class RegisterDto extends createZodDto(RegisterDtoSchema, 'RegisterDto') {}

const PasswordLoginDtoSchema = z.object({
  mail: mailSchema,
  password: z.string().min(1).max(64).describe('密码'),
})
export class PasswordLoginDto extends createZodDto(PasswordLoginDtoSchema, 'PasswordLoginDto') {}

const ResetPasswordDtoSchema = z.object({
  mail: mailSchema,
  code: codeSchema,
  password: passwordSchema,
})
export class ResetPasswordDto extends createZodDto(ResetPasswordDtoSchema, 'ResetPasswordDto') {}
