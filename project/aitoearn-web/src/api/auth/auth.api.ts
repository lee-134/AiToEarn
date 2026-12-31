import type { AuthRequestOptions, CodeLoginResponse, EmailCodeLoginParams, GoogleLoginParams, LoginResponse, PasswordLoginParams, PhoneCodeLoginParams, RegisterParams, ResetPasswordParams, SendEmailCodeParams, SendPhoneCodeParams, UpdateUserInfoParams } from './auth.types'
import type { UserInfo } from '@/store/user'
import type { RequestOptions } from '@/utils/request'
import http from '@/utils/request'

/** 发送邮箱验证码，silent 为 true 时由调用方自行展示错误文案 */
export function sendEmailCodeApi(data: SendEmailCodeParams, silent?: boolean) {
  return http.post<null>('login/mail', data, silent)
}

/** 邮箱验证码登录 */
export function emailCodeLoginApi(data: EmailCodeLoginParams) {
  return http.post<CodeLoginResponse>('login/mail/verify', data)
}

/** 发送手机验证码 */
export function sendPhoneCodeApi(data: SendPhoneCodeParams) {
  return http.post<null>('login/phone', data)
}

/** 手机验证码登录 */
export function phoneCodeLoginApi(data: PhoneCodeLoginParams) {
  return http.post<CodeLoginResponse>('login/phone/verify', data)
}

/**
 * Get Current User Information
 * Retrieve the profile of the authenticated user.
 */
export function getUserInfoApi(options?: RequestOptions & AuthRequestOptions) {
  const { silent, ...requestOptions } = options ?? {}
  return http.get<UserInfo>('user/mine', undefined, silent, requestOptions)
}

/**
 * Update User Information
 * Update the profile of the authenticated user.
 */
export function updateUserInfoApi(data: UpdateUserInfoParams) {
  return http.put<UserInfo>('user/info/update', data)
}

/**
 * Google 登录
 * 使用 Google 凭证登录用户。
 */
export function googleLoginApi(data: GoogleLoginParams) {
  return http.post<LoginResponse>('login/google', data)
}

/**
 * 邮箱验证码注册
 * 注册成功后直接返回登录态。
 */
export function registerApi(data: RegisterParams, silent = true) {
  return http.post<LoginResponse>('login/register', data, silent)
}

/**
 * 邮箱密码登录
 */
export function passwordLoginApi(data: PasswordLoginParams, silent = true) {
  return http.post<LoginResponse>('login/password', data, silent)
}

/**
 * 邮箱验证码重置密码
 */
export function resetPasswordApi(data: ResetPasswordParams, silent = true) {
  return http.post<null>('login/password/reset', data, silent)
}
