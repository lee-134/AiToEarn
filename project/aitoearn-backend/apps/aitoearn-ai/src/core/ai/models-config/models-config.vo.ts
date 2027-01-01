import { createZodDto } from '@yikart/common'
import { z } from 'zod'
import { UpstreamModelStatus } from './model-catalog.service'

const modelCatalogGroupSchema = z.object({
  configured: z.number().describe('配置清单中的模型数量'),
  shown: z.number().describe('当前对外展示的模型数量'),
  hidden: z.array(z.string()).describe('被隐藏的模型名称'),
})

export const modelCatalogStatusSchema = z.object({
  showAll: z.boolean().describe('是否开启展示全部模型'),
  upstream: z.object({
    status: z.enum(UpstreamModelStatus).describe('上游模型清单拉取状态'),
    count: z.number().describe('上游返回的模型数量'),
    fetchedAt: z.string().optional().describe('最近一次拉取时间'),
    error: z.string().optional().describe('拉取失败原因'),
  }).describe('上游模型清单状态'),
  chat: modelCatalogGroupSchema.describe('对话模型'),
  imageGeneration: modelCatalogGroupSchema.describe('图片生成模型'),
  imageEdit: modelCatalogGroupSchema.describe('图片编辑模型'),
  videoGeneration: modelCatalogGroupSchema.describe('视频生成模型'),
})

export class ModelCatalogStatusVo extends createZodDto(modelCatalogStatusSchema) {}
