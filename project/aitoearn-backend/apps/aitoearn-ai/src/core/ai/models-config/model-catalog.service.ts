import { Injectable, Logger } from '@nestjs/common'
import { getErrorMessage } from '@yikart/common'
import { config } from '../../../config'

export enum UpstreamModelStatus {
  Ok = 'ok',
  Unavailable = 'unavailable',
  Disabled = 'disabled',
}

interface UpstreamModelSnapshot {
  status: UpstreamModelStatus
  modelIds: string[]
  fetchedAt: Date
  error?: string
}

export interface ModelCatalogGroupStatus {
  configured: number
  shown: number
  hidden: string[]
}

export interface ModelCatalogStatus {
  showAll: boolean
  upstream: {
    status: UpstreamModelStatus
    count: number
    fetchedAt?: string
    error?: string
  }
  chat: ModelCatalogGroupStatus
  imageGeneration: ModelCatalogGroupStatus
  imageEdit: ModelCatalogGroupStatus
  videoGeneration: ModelCatalogGroupStatus
}

const failureCacheTtlMs = 60 * 1000

@Injectable()
export class ModelCatalogService {
  private readonly logger = new Logger(ModelCatalogService.name)
  private snapshot: UpstreamModelSnapshot | null = null
  private pending: Promise<UpstreamModelSnapshot> | null = null

  get showAll() {
    return config.ai.models.showAll
  }

  /**
   * 获取上游模型清单快照，带缓存与失败回退；上游不可达时 status 为 unavailable
   */
  async getUpstreamSnapshot(forceRefresh = false): Promise<UpstreamModelSnapshot> {
    if (!config.ai.models.upstream.enabled) {
      return { status: UpstreamModelStatus.Disabled, modelIds: [], fetchedAt: new Date() }
    }

    if (!forceRefresh && this.snapshot && this.isFresh(this.snapshot)) {
      return this.snapshot
    }

    if (!this.pending) {
      this.pending = this.fetchUpstreamModels()
        .then((snapshot) => {
          this.snapshot = snapshot
          return snapshot
        })
        .finally(() => {
          this.pending = null
        })
    }

    return this.pending
  }

  /**
   * 过滤出当前可展示的模型：开启 showAll 或上游不可达时直接返回配置清单
   */
  async filterAvailable<T>(models: T[], getModelName: (model: T) => string): Promise<T[]> {
    if (this.showAll) {
      return models
    }

    const snapshot = await this.getUpstreamSnapshot()
    if (snapshot.status !== UpstreamModelStatus.Ok) {
      return models
    }

    const availableModelIds = new Set(snapshot.modelIds)
    return models.filter(model => availableModelIds.has(getModelName(model)))
  }

  async getCatalogStatus(forceRefresh = false): Promise<ModelCatalogStatus> {
    const snapshot = await this.getUpstreamSnapshot(forceRefresh)
    const chat = await this.filterAvailable(config.ai.models.chat, model => model.name)
    const imageGeneration = await this.filterAvailable(
      config.ai.models.image.generation,
      model => model.runtimeModel ?? model.name,
    )
    const imageEdit = await this.filterAvailable(
      config.ai.models.image.edit,
      model => model.runtimeModel ?? model.name,
    )
    const videoGeneration = await this.filterAvailable(
      config.ai.models.video.generation,
      model => model.name,
    )

    return {
      showAll: this.showAll,
      upstream: {
        status: snapshot.status,
        count: snapshot.modelIds.length,
        fetchedAt: snapshot.fetchedAt.toISOString(),
        error: snapshot.error,
      },
      chat: this.buildGroupStatus(config.ai.models.chat, chat),
      imageGeneration: this.buildGroupStatus(config.ai.models.image.generation, imageGeneration),
      imageEdit: this.buildGroupStatus(config.ai.models.image.edit, imageEdit),
      videoGeneration: this.buildGroupStatus(config.ai.models.video.generation, videoGeneration),
    }
  }

  private buildGroupStatus<T>(configuredModels: T[], shownModels: T[]): ModelCatalogGroupStatus {
    const shown = new Set(shownModels)
    return {
      configured: configuredModels.length,
      shown: shownModels.length,
      hidden: configuredModels.filter(model => !shown.has(model)).map(model => (model as { name: string }).name),
    }
  }

  private isFresh(snapshot: UpstreamModelSnapshot) {
    const ttlMs = snapshot.status === UpstreamModelStatus.Ok
      ? config.ai.models.upstream.ttlSeconds * 1000
      : Math.min(config.ai.models.upstream.ttlSeconds * 1000, failureCacheTtlMs)
    return Date.now() - snapshot.fetchedAt.getTime() < ttlMs
  }

  private async fetchUpstreamModels(): Promise<UpstreamModelSnapshot> {
    const fetchedAt = new Date()
    const { baseUrl, apiKey } = config.ai.openai
    if (!apiKey) {
      return {
        status: UpstreamModelStatus.Unavailable,
        modelIds: [],
        fetchedAt,
        error: 'ai.openai.apiKey is empty',
      }
    }

    const url = `${baseUrl.replace(/\/+$/, '')}/models`
    try {
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(config.ai.models.upstream.timeoutMs),
      })
      if (!response.ok) {
        throw new Error(`upstream responded with HTTP ${response.status}`)
      }

      const body = await response.json() as { data?: Array<{ id?: unknown }> }
      const modelIds = (body.data ?? [])
        .map(item => item?.id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
      if (modelIds.length === 0) {
        throw new Error('upstream returned an empty model list')
      }

      this.logger.log({ url, count: modelIds.length }, 'Upstream model list fetched')
      return { status: UpstreamModelStatus.Ok, modelIds, fetchedAt }
    }
    catch (error) {
      const errorMessage = getErrorMessage(error)
      this.logger.warn({ url, error: errorMessage }, 'Failed to fetch upstream model list, fallback to config')
      return { status: UpstreamModelStatus.Unavailable, modelIds: [], fetchedAt, error: errorMessage }
    }
  }
}
