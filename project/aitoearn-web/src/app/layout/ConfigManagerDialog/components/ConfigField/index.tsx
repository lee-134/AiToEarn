/**
 * ConfigField - 配置字段渲染入口
 * 按值类型分发到基础控件、对象分组或数组分组。
 */
'use client'

import type { ConfigFieldProps } from '../../types'
import { isRecord } from '../../utils/configPath'
import { ArrayField } from './components/ArrayField'
import { ObjectField } from './components/ObjectField'
import { PrimitiveField } from './components/PrimitiveField'

export function ConfigField(props: ConfigFieldProps) {
  const { value } = props

  if (Array.isArray(value))
    return <ArrayField {...props} value={value} />

  if (isRecord(value))
    return <ObjectField {...props} value={value} />

  return <PrimitiveField {...props} />
}
