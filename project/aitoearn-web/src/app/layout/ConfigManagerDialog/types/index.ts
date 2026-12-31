import type { MutableRefObject } from 'react'
import type { ConfigFileFormat } from '@/api/config-editor/config-editor.types'

export type ConfigPathSegment = string | number
export type ConfigPath = ConfigPathSegment[]
export type ConfigValue = unknown

/** 字段级错误，key 为 `joinPath` 生成的配置路径 */
export type ConfigFieldErrors = Record<string, string>

/** 按字段类型渲染时使用的提示信息 */
export interface ConfigFieldHints {
  /** 数字单位，例如 ms、px、MB */
  unit?: string
  min?: number
  max?: number
  /** 枚举选项，命中时使用 Select 渲染 */
  options?: readonly string[]
  required?: boolean
}

export interface ConfigSectionView {
  id: string
  label: string
  description: string
  paths: ConfigPath[]
  fieldCount: number
  modifiedFieldCount: number
  notRecommended?: boolean
}

export interface ConfigPathFocusRequest {
  id: number
  path: ConfigPath
}

export interface ConfigEditorStatus {
  service: 'unknown' | 'running' | 'restarting' | 'failed'
  format?: ConfigFileFormat
  dirty: boolean
}

/** 校验 → 保存 → 重启 的步骤状态 */
export type ConfigOperationStep = 'validate' | 'save' | 'restart'
export type ConfigOperationStepState = 'idle' | 'running' | 'done' | 'error'

export interface ConfigOperationState {
  steps: Record<ConfigOperationStep, ConfigOperationStepState>
  message: string
  tone: 'idle' | 'running' | 'success' | 'error'
}

export interface ConfigFormPanelProps {
  sections: ConfigSectionView[]
  config: Record<string, unknown>
  originalConfig: Record<string, unknown> | null
  disabled: boolean
  scrollContainerRef: MutableRefObject<HTMLDivElement | null>
  focusRequest: ConfigPathFocusRequest | null
  highlightedPathKey: string
  initialScrollTop: number
  fieldErrors: ConfigFieldErrors
  query: string
  onFocusRequestHandled: (requestId: number) => void
  onValueChange: (path: ConfigPath, value: ConfigValue) => void
  onNavigateToJson: (path: ConfigPath) => void
  onScrollTopChange: (scrollTop: number) => void
  onSectionClick: (sectionId: string) => void
}

export interface ConfigFieldProps {
  path: ConfigPath
  fieldKey: string
  value: ConfigValue
  originalValue?: ConfigValue
  disabled: boolean
  depth?: number
  focusPath: ConfigPath | null
  highlightedPathKey: string
  fieldErrors: ConfigFieldErrors
  query: string
  onValueChange: (path: ConfigPath, value: ConfigValue) => void
  onNavigateToJson: (path: ConfigPath) => void
}
