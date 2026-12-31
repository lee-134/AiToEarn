import { Module } from '@nestjs/common'
import { JwtModule } from '@nestjs/jwt'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { VerificationCodeService } from './verification-code.service'
import { VerificationSenderService } from './verification-sender.service'

@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, VerificationCodeService, VerificationSenderService],
})
export class AuthModule {}
