import { Module } from '@nestjs/common'
import { ModelCatalogService } from './model-catalog.service'
import { ModelsConfigController } from './models-config.controller'
import { ModelsConfigService } from './models-config.service'

@Module({
  controllers: [ModelsConfigController],
  providers: [
    ModelsConfigService,
    ModelCatalogService,
  ],
  exports: [
    ModelsConfigService,
    ModelCatalogService,
  ],
})
export class ModelsConfigModule {}
