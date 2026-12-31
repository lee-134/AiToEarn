import type { LeanDoc, User } from '@yikart/mongodb'
import type { EmailCodeLoginDto, GoogleLoginDto, PasswordLoginDto, PhoneCodeLoginDto, RegisterDto, ResetPasswordDto } from './auth.dto'
import type { SendCodeResult } from './verification-code.service'
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { AppException, ResponseCode } from '@yikart/common'
import { UserRepository, UserStatus, UserType } from '@yikart/mongodb'
import { OAuth2Client } from 'google-auth-library'
import { config } from '../../config'
import { VerificationCodeService } from './verification-code.service'

const PASSWORD_KEY_LENGTH = 64

function derivePasswordKey(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, PASSWORD_KEY_LENGTH, (error, key) => {
      if (error) {
        reject(error)
        return
      }
      resolve(key)
    })
  })
}

export interface LoginResult {
  token: string
  user: LeanDoc<User>
}

@Injectable()
export class AuthService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly verificationCodeService: VerificationCodeService,
    private readonly jwtService: JwtService,
  ) {}

  async sendMailCode(mail: string): Promise<SendCodeResult> {
    return this.verificationCodeService.send('mail', mail)
  }

  async sendPhoneCode(phone: string): Promise<SendCodeResult> {
    return this.verificationCodeService.send('sms', phone)
  }

  async loginByMailCode(dto: EmailCodeLoginDto): Promise<LoginResult> {
    await this.verificationCodeService.verify('mail', dto.mail, dto.code)

    const user = await this.userRepository.getByMail(dto.mail)
    if (user) {
      this.assertUserAvailable(user)
      return this.createLoginResult(user)
    }

    const created = await this.userRepository.create({
      mail: dto.mail,
      name: dto.mail.split('@')[0],
      inviteCode: dto.inviteCode,
      status: UserStatus.OPEN,
      userType: UserType.CREATOR,
      isDelete: false,
    })
    return this.createLoginResult(created)
  }

  async loginByPhoneCode(dto: PhoneCodeLoginDto): Promise<LoginResult> {
    await this.verificationCodeService.verify('sms', dto.phone, dto.code)

    const user = await this.userRepository.getByPhone(dto.phone)
    if (user) {
      this.assertUserAvailable(user)
      return this.createLoginResult(user)
    }

    const created = await this.userRepository.create({
      phone: dto.phone,
      name: `${dto.phone.slice(0, 3)}****${dto.phone.slice(-4)}`,
      status: UserStatus.OPEN,
      userType: UserType.CREATOR,
      isDelete: false,
    })
    return this.createLoginResult(created)
  }

  async loginByGoogle(dto: GoogleLoginDto): Promise<LoginResult> {
    const profile = await this.verifyGoogleCredential(dto)
    if (!profile.email) {
      throw new AppException(ResponseCode.LoginGoogleCredentialInvalid)
    }

    const user = await this.userRepository.getByMail(profile.email)
    if (user) {
      this.assertUserAvailable(user)
      return this.createLoginResult(user)
    }

    const created = await this.userRepository.create({
      mail: profile.email,
      name: profile.name || profile.email.split('@')[0],
      avatar: profile.picture,
      status: UserStatus.OPEN,
      userType: UserType.CREATOR,
      isDelete: false,
    })
    return this.createLoginResult(created)
  }

  async loginByPassword(dto: PasswordLoginDto): Promise<LoginResult> {
    const user = await this.userRepository.getByMailWithPassword(dto.mail)
    if (!user || !user.password || !user.salt) {
      throw new AppException(ResponseCode.LoginPasswordInvalid)
    }

    const key = await derivePasswordKey(dto.password, user.salt)
    const storedKey = Buffer.from(user.password, 'hex')
    if (storedKey.length !== key.length || !timingSafeEqual(storedKey, key)) {
      throw new AppException(ResponseCode.LoginPasswordInvalid)
    }

    this.assertUserAvailable(user)
    return this.createLoginResult(user)
  }

  async register(dto: RegisterDto): Promise<LoginResult> {
    await this.verificationCodeService.verify('mail', dto.mail, dto.code)

    const existing = await this.userRepository.getByMail(dto.mail)
    if (existing) {
      throw new AppException(ResponseCode.LoginMailAlreadyRegistered)
    }

    const { password, salt } = await this.hashPassword(dto.password)
    const created = await this.userRepository.create({
      mail: dto.mail,
      name: dto.name || dto.mail.split('@')[0],
      password,
      salt,
      inviteCode: dto.inviteCode,
      status: UserStatus.OPEN,
      userType: UserType.CREATOR,
      isDelete: false,
    })
    return this.createLoginResult(created)
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    await this.verificationCodeService.verify('mail', dto.mail, dto.code)

    const user = await this.userRepository.getByMail(dto.mail)
    if (!user) {
      throw new AppException(ResponseCode.UserNotFound)
    }

    const { password, salt } = await this.hashPassword(dto.password)
    const updated = await this.userRepository.updatePasswordById(user.id, password, salt)
    if (!updated) {
      throw new AppException(ResponseCode.UserNotFound)
    }
  }

  private assertUserAvailable(user: LeanDoc<User>): void {
    if (user.isDelete || user.status !== UserStatus.OPEN) {
      throw new AppException(ResponseCode.UserStatusError)
    }
  }

  private async hashPassword(password: string): Promise<{ password: string, salt: string }> {
    const salt = randomBytes(16).toString('hex')
    const key = await derivePasswordKey(password, salt)
    return { password: key.toString('hex'), salt }
  }

  private async createLoginResult(user: LeanDoc<User>): Promise<LoginResult> {
    const token = await this.jwtService.signAsync(
      { id: user.id, mail: user.mail, name: user.name },
      { secret: config.auth.secret, expiresIn: config.login.tokenExpiresInSeconds },
    )
    return { token, user }
  }

  private async verifyGoogleCredential(dto: GoogleLoginDto): Promise<{ email?: string, name?: string, picture?: string }> {
    const clientIds = config.login.google.clientIds
    if (clientIds.length === 0 && config.environment !== 'development') {
      throw new AppException(ResponseCode.LoginSenderNotConfigured)
    }

    const audience = clientIds.length > 0 ? clientIds : [dto.clientId]
    let payload
    try {
      const ticket = await new OAuth2Client().verifyIdToken({
        idToken: dto.credential,
        audience,
      })
      payload = ticket.getPayload()
    }
    catch {
      throw new AppException(ResponseCode.LoginGoogleCredentialInvalid)
    }

    if (!payload) {
      throw new AppException(ResponseCode.LoginGoogleCredentialInvalid)
    }

    return {
      email: payload.email,
      name: payload.name,
      picture: payload.picture,
    }
  }
}
