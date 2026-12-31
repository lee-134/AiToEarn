import { InjectModel } from '@nestjs/mongoose'
import { Model } from 'mongoose'
import { UserType } from '../enums'
import { User, UserAiInfo } from '../schemas'
import { BaseRepository, LeanDoc } from './base.repository'

export class UserRepository extends BaseRepository<User> {
  constructor(
    @InjectModel(User.name)
    userModel: Model<User>,
  ) {
    super(userModel)
  }

  override async getById(id: string): Promise<LeanDoc<User> | null> {
    let userInfo
    try {
      userInfo = await this.model.findById(id).lean({ virtuals: true }).exec()
    }
    catch {
      return null
    }
    return userInfo as LeanDoc<User> | null
  }

  async getByMail(mail: string): Promise<LeanDoc<User> | null> {
    return await this.model.findOne({ mail }).lean({ virtuals: true }).exec() as LeanDoc<User> | null
  }

  async getByMailWithPassword(mail: string): Promise<LeanDoc<User> | null> {
    return await this.model.findOne({ mail }).select('+password +salt').lean({ virtuals: true }).exec() as LeanDoc<User> | null
  }

  async getByPhone(phone: string): Promise<LeanDoc<User> | null> {
    return await this.model.findOne({ phone }).lean({ virtuals: true }).exec() as LeanDoc<User> | null
  }

  async updatePasswordById(userId: string, password: string, salt: string): Promise<boolean> {
    const res = await this.model.updateOne(
      { _id: userId },
      { $set: { password, salt } },
    )
    return res.modifiedCount > 0
  }

  async updateAiConfigById(userId: string, aiConfig: Partial<UserAiInfo>): Promise<boolean> {
    const res = await this.model.updateOne(
      { _id: userId },
      { $set: { aiInfo: aiConfig } },
    )
    return res.modifiedCount > 0
  }

  async updateAiConfigItemById(userId: string, type: 'image' | 'edit' | 'video' | 'agent', value: {
    defaultModel: string
    option?: Record<string, any>
  }): Promise<boolean> {
    const res = await this.model.updateOne(
      { _id: userId },
      { $set: { [`aiInfo.${type}`]: { defaultModel: value.defaultModel, option: value.option } } },
    )
    return res.modifiedCount > 0
  }

  async updateUserTypeById(userId: string, userType: UserType): Promise<boolean> {
    const res = await this.model.updateOne(
      { _id: userId },
      { $set: { userType } },
    )
    return res.modifiedCount > 0
  }
}
