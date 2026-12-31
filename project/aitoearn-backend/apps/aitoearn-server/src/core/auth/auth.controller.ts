import type { LoginResult } from './auth.service'
import { Body, Controller, Post } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import { Public } from '@yikart/aitoearn-auth'
import { ApiDoc } from '@yikart/common'
import {
  EmailCodeLoginDto,
  GoogleLoginDto,
  PasswordLoginDto,
  PhoneCodeLoginDto,
  RegisterDto,
  ResetPasswordDto,
  SendMailCodeDto,
  SendPhoneCodeDto,
} from './auth.dto'
import { AuthService } from './auth.service'
import { LoginVo, SendCodeVo } from './auth.vo'

@ApiTags('Auth/Login')
@Controller('login')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @ApiDoc({
    summary: '发送邮箱验证码',
    description: '向指定邮箱发送 6 位登录验证码；开发环境未配置发送适配器时返回测试验证码',
    body: SendMailCodeDto.schema,
    response: SendCodeVo,
  })
  @Post('mail')
  async sendMailCode(@Body() dto: SendMailCodeDto): Promise<SendCodeVo> {
    const result = await this.authService.sendMailCode(dto.mail)
    return SendCodeVo.create(result)
  }

  @Public()
  @ApiDoc({
    summary: '邮箱验证码登录',
    description: '验证码校验通过后登录，邮箱未注册时自动创建账号',
    body: EmailCodeLoginDto.schema,
    response: LoginVo,
  })
  @Post('mail/verify')
  async loginByMailCode(@Body() dto: EmailCodeLoginDto): Promise<LoginVo> {
    return this.toLoginVo(await this.authService.loginByMailCode(dto))
  }

  @Public()
  @ApiDoc({
    summary: '发送手机验证码',
    description: '向指定手机号发送 6 位登录验证码；开发环境未配置发送适配器时返回测试验证码',
    body: SendPhoneCodeDto.schema,
    response: SendCodeVo,
  })
  @Post('phone')
  async sendPhoneCode(@Body() dto: SendPhoneCodeDto): Promise<SendCodeVo> {
    const result = await this.authService.sendPhoneCode(dto.phone)
    return SendCodeVo.create(result)
  }

  @Public()
  @ApiDoc({
    summary: '手机验证码登录',
    description: '验证码校验通过后登录，手机号未注册时自动创建账号',
    body: PhoneCodeLoginDto.schema,
    response: LoginVo,
  })
  @Post('phone/verify')
  async loginByPhoneCode(@Body() dto: PhoneCodeLoginDto): Promise<LoginVo> {
    return this.toLoginVo(await this.authService.loginByPhoneCode(dto))
  }

  @Public()
  @ApiDoc({
    summary: 'Google 登录',
    description: '使用 Google ID Token 登录，邮箱未注册时自动创建账号',
    body: GoogleLoginDto.schema,
    response: LoginVo,
  })
  @Post('google')
  async loginByGoogle(@Body() dto: GoogleLoginDto): Promise<LoginVo> {
    return this.toLoginVo(await this.authService.loginByGoogle(dto))
  }

  @Public()
  @ApiDoc({
    summary: '邮箱验证码注册',
    description: '校验邮箱验证码后创建带密码的账号并直接返回登录态',
    body: RegisterDto.schema,
    response: LoginVo,
  })
  @Post('register')
  async register(@Body() dto: RegisterDto): Promise<LoginVo> {
    return this.toLoginVo(await this.authService.register(dto))
  }

  @Public()
  @ApiDoc({
    summary: '邮箱密码登录',
    body: PasswordLoginDto.schema,
    response: LoginVo,
  })
  @Post('password')
  async loginByPassword(@Body() dto: PasswordLoginDto): Promise<LoginVo> {
    return this.toLoginVo(await this.authService.loginByPassword(dto))
  }

  @Public()
  @ApiDoc({
    summary: '重置密码',
    description: '校验邮箱验证码后重设密码',
    body: ResetPasswordDto.schema,
  })
  @Post('password/reset')
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<void> {
    await this.authService.resetPassword(dto)
  }

  private toLoginVo(result: LoginResult): LoginVo {
    const { user } = result
    return LoginVo.create({
      token: result.token,
      userInfo: {
        id: user.id,
        name: user.name || user.mail || user.id,
        mail: user.mail,
        avatar: user.avatar,
        status: user.status,
        isDelete: user.isDelete,
      },
    })
  }
}
