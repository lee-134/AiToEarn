import { Controller, Get, Query } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import { Public } from '@yikart/aitoearn-auth'
import { ApiDoc } from '@yikart/common'
import { ModelCatalogService } from './model-catalog.service'
import { ModelCatalogStatusVo } from './models-config.vo'

@ApiTags('Me/Ai')
@Controller('ai')
export class ModelsConfigController {
  constructor(
    private readonly modelCatalogService: ModelCatalogService,
  ) {}

  @ApiDoc({
    summary: '获取模型清单状态',
    description: '返回当前模型展示开关、上游 /v1/models 拉取状态，以及各分组被隐藏的模型',
    response: ModelCatalogStatusVo,
  })
  @Public()
  @Get('models/catalog')
  async getCatalog(@Query('refresh') refresh?: string): Promise<ModelCatalogStatusVo> {
    const status = await this.modelCatalogService.getCatalogStatus(refresh === 'true')
    return ModelCatalogStatusVo.create(status)
  }
}
