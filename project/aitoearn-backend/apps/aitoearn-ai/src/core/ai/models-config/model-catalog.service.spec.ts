import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ModelCatalogService, UpstreamModelStatus } from './model-catalog.service'

const { configMock } = vi.hoisted(() => ({
  configMock: {
    ai: {
      models: {
        showAll: false,
        upstream: {
          enabled: true,
          ttlSeconds: 300,
          timeoutMs: 1000,
        },
        chat: [
          { name: 'gpt-6.2-sol' },
          { name: 'claude-opus-5-5' },
          { name: 'not-exists-model' },
        ],
        image: {
          generation: [
            { name: 'gpt-image-2.5', runtimeModel: 'gpt-image-2.5' },
            { name: 'gpt-image-legacy' },
          ],
          edit: [{ name: 'gpt-image-2.5', runtimeModel: 'gpt-image-2.5' }],
        },
        video: {
          generation: [
            { name: 'doubao-seedance-2-0-260128' },
            { name: 'grok-imagine-video' },
          ],
        },
      },
      openai: {
        apiKey: 'test-key',
        baseUrl: 'https://relay.example.com/v1',
        timeout: 1000,
      },
      draftGeneration: {
        imageModels: [
          { model: 'gpt-image-2.5', runtimeModel: 'gpt-image-2.5' },
          { model: 'gpt-image-legacy' },
        ],
      },
    },
  },
}))

vi.mock('../../../config', () => ({ config: configMock }))

function mockFetchSuccess(modelIds: string[]) {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ data: modelIds.map(id => ({ id, object: 'model' })) }),
  })
}

describe('modelCatalogService', () => {
  let service: ModelCatalogService

  beforeEach(() => {
    configMock.ai.models.showAll = false
    configMock.ai.models.upstream.enabled = true
    configMock.ai.openai.apiKey = 'test-key'
    service = new ModelCatalogService()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('只返回上游真实存在的配置模型', async () => {
    const fetchMock = mockFetchSuccess(['gpt-6.2-sol', 'claude-opus-5-5', 'gpt-image-2.5', 'gpt-image-legacy'])
    vi.stubGlobal('fetch', fetchMock)

    const chatModels = await service.filterAvailable(configMock.ai.models.chat, model => model.name)
    expect(chatModels.map(model => model.name)).toEqual(['gpt-6.2-sol', 'claude-opus-5-5'])

    const imageModels = await service.filterAvailable(
      configMock.ai.models.image.generation,
      model => model.runtimeModel ?? model.name,
    )
    expect(imageModels.map(model => model.name)).toEqual(['gpt-image-2.5', 'gpt-image-legacy'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://relay.example.com/v1/models')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer test-key')
  })

  it('上游不可达时回退到配置清单', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connect timeout')))

    const chatModels = await service.filterAvailable(configMock.ai.models.chat, model => model.name)
    expect(chatModels).toHaveLength(3)

    const snapshot = await service.getUpstreamSnapshot()
    expect(snapshot.status).toBe(UpstreamModelStatus.Unavailable)
    expect(snapshot.error).toContain('connect timeout')
  })

  it('上游返回非 2xx 时回退到配置清单', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }))

    const videoModels = await service.filterAvailable(configMock.ai.models.video.generation, model => model.name)
    expect(videoModels).toHaveLength(2)

    const snapshot = await service.getUpstreamSnapshot()
    expect(snapshot.status).toBe(UpstreamModelStatus.Unavailable)
  })

  it('showAll 打开时跳过过滤且不请求上游', async () => {
    configMock.ai.models.showAll = true
    const fetchMock = mockFetchSuccess(['gpt-6.2-sol'])
    vi.stubGlobal('fetch', fetchMock)

    const chatModels = await service.filterAvailable(configMock.ai.models.chat, model => model.name)
    expect(chatModels).toHaveLength(3)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('upstream.enabled 关闭时直接使用配置清单', async () => {
    configMock.ai.models.upstream.enabled = false
    const fetchMock = mockFetchSuccess(['gpt-6.2-sol'])
    vi.stubGlobal('fetch', fetchMock)

    const chatModels = await service.filterAvailable(configMock.ai.models.chat, model => model.name)
    expect(chatModels).toHaveLength(3)
    expect(fetchMock).not.toHaveBeenCalled()

    const snapshot = await service.getUpstreamSnapshot()
    expect(snapshot.status).toBe(UpstreamModelStatus.Disabled)
  })

  it('缓存生效，refresh 时强制重新拉取', async () => {
    const fetchMock = mockFetchSuccess(['gpt-6.2-sol'])
    vi.stubGlobal('fetch', fetchMock)

    await service.filterAvailable(configMock.ai.models.chat, model => model.name)
    await service.filterAvailable(configMock.ai.models.chat, model => model.name)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await service.getUpstreamSnapshot(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('catalog 状态返回隐藏模型清单', async () => {
    vi.stubGlobal('fetch', mockFetchSuccess(['gpt-6.2-sol', 'gpt-image-2.5', 'doubao-seedance-2-0-260128']))

    const status = await service.getCatalogStatus()
    expect(status.showAll).toBe(false)
    expect(status.upstream.status).toBe(UpstreamModelStatus.Ok)
    expect(status.upstream.count).toBe(3)
    expect(status.chat).toEqual({ configured: 3, shown: 1, hidden: ['claude-opus-5-5', 'not-exists-model'] })
    expect(status.imageGeneration).toEqual({ configured: 2, shown: 1, hidden: ['gpt-image-legacy'] })
    expect(status.videoGeneration).toEqual({ configured: 2, shown: 1, hidden: ['grok-imagine-video'] })
  })
})
