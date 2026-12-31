import type { ConfigFieldHints, ConfigPath, ConfigValue } from '../types'
import { formatConfigKey, isRecord, stableStringify } from './configPath'

const sensitiveKeyPattern = /apiKey|key|secret|password|token|credential|accessKey|privateKey/i

/** 根据字段名后缀推断数字单位，避免每个数字字段单独配置 */
const unitRules: ReadonlyArray<readonly [RegExp, string]> = [
  [/Ms$/, 'ms'],
  [/Seconds?$/, 's'],
  [/Secs?$/, 's'],
  [/Minutes?$/, 'min'],
  [/Hours?$/, 'h'],
  [/Days?$/, 'd'],
  [/Mb$/, 'MB'],
  [/Px$/, 'px'],
  [/Fps$/, 'fps'],
]

/** 数值范围提示与校验，键为字段名最后一段 */
const numberRanges: Record<string, { min?: number, max?: number }> = {
  port: { min: 1, max: 65535 },
  concurrency: { min: 0, max: 1000 },
  lowPriorityConcurrency: { min: 0, max: 1000 },
  uploadConcurrency: { min: 1, max: 64 },
  retry: { min: 0, max: 20 },
  retryCount: { min: 0, max: 20 },
  maxCount: { min: 0, max: 1000 },
  queuePriority: { min: 1, max: 9 },
  lowPriorityMinPriority: { min: 1, max: 9 },
  maxSizeMb: { min: 1, max: 4096 },
  retentionDays: { min: 1, max: 3650 },
  maxInputImages: { min: 0, max: 64 },
  minFps: { min: 1, max: 120 },
  maxFps: { min: 1, max: 120 },
  minWidth: { min: 1, max: 16384 },
  maxWidth: { min: 1, max: 16384 },
  taskTimeoutMs: { min: 1000 },
  timeout: { min: 0 },
}

/** 枚举字段，当前值命中选项时使用下拉选择 */
const enumOptions: Record<string, readonly string[]> = {
  environment: ['development', 'production'],
  level: ['trace', 'debug', 'info', 'warn', 'error', 'fatal'],
  status: ['available', 'unavailable'],
}

const requiredKeys = new Set(['environment', 'port', 'appDomain', 'globalPrefix', 'uri', 'host'])

export function getLastStringSegment(path: ConfigPath, fallback: string) {
  const segment = [...path].reverse().find(item => typeof item === 'string')
  return typeof segment === 'string' ? segment : fallback
}

export function translateWithFallback(t: (key: string) => string, key: string, fallback: string) {
  const translated = t(key)
  return translated === key ? fallback : translated
}

export function getConfigFieldLabel(t: (key: string) => string, path: ConfigPath, fieldKey: string) {
  const key = getLastStringSegment(path, fieldKey)
  return translateWithFallback(t, `fields.${key}`, formatConfigKey(key))
}

/** 字段说明优先取完整路径，其次取字段名 */
export function getConfigFieldDescription(t: (key: string) => string, path: ConfigPath, fieldKey: string) {
  const fullKey = path.filter((segment): segment is string => typeof segment === 'string').join('.')
  const lastKey = getLastStringSegment(path, fieldKey)

  return translateWithFallback(t, `fieldDescriptions.${fullKey}`, '')
    || translateWithFallback(t, `fieldDescriptions.${lastKey}`, '')
}

export function getConfigFieldHints(path: ConfigPath, fieldKey: string, value: ConfigValue): ConfigFieldHints {
  const key = getLastStringSegment(path, fieldKey)
  const hints: ConfigFieldHints = {}

  if (typeof value === 'number') {
    const unitRule = unitRules.find(([pattern]) => pattern.test(key))
    if (unitRule)
      hints.unit = unitRule[1]

    const range = numberRanges[key]
    if (range) {
      hints.min = range.min
      hints.max = range.max
    }
  }

  const options = enumOptions[key]
  if (options && typeof value === 'string' && (value === '' || options.includes(value)))
    hints.options = options

  if (requiredKeys.has(key))
    hints.required = true

  return hints
}

export function isSensitiveConfigPath(path: ConfigPath) {
  return path.some(segment => typeof segment === 'string' && sensitiveKeyPattern.test(segment))
}

export function isConfigValueModified(value: ConfigValue, originalValue: ConfigValue) {
  return stableStringify(value) !== stableStringify(originalValue)
}

export function countLeafFields(value: unknown): number {
  if (Array.isArray(value)) {
    if (value.length === 0)
      return 1
    return value.reduce<number>((count, item) => count + countLeafFields(item), 0)
  }

  if (isRecord(value)) {
    const entries = Object.values(value)
    if (entries.length === 0)
      return 1
    return entries.reduce<number>((count, item) => count + countLeafFields(item), 0)
  }

  return 1
}

export function countModifiedLeafFields(value: unknown, originalValue: unknown): number {
  if (value === undefined && originalValue !== undefined)
    return countLeafFields(originalValue)

  if (Array.isArray(value)) {
    if (!Array.isArray(originalValue))
      return countLeafFields(value)
    if (value.length === 0)
      return isConfigValueModified(value, originalValue) ? 1 : 0

    const maxLength = Math.max(value.length, originalValue.length)
    let count = 0
    for (let index = 0; index < maxLength; index += 1)
      count += countModifiedLeafFields(value[index], originalValue[index])
    return count
  }

  if (isRecord(value)) {
    if (!isRecord(originalValue))
      return countLeafFields(value)

    const keys = new Set([...Object.keys(value), ...Object.keys(originalValue)])
    if (keys.size === 0)
      return isConfigValueModified(value, originalValue) ? 1 : 0

    let count = 0
    keys.forEach((key) => {
      count += countModifiedLeafFields(value[key], originalValue[key])
    })
    return count
  }

  return isConfigValueModified(value, originalValue) ? 1 : 0
}

/** 原始值预览，用于在字段旁展示“原值/默认值” */
export function formatConfigValuePreview(value: ConfigValue, maxLength = 48) {
  if (value == null)
    return ''
  if (typeof value === 'boolean')
    return String(value)
  if (typeof value === 'number')
    return String(value)
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength)}…` : trimmed
  }
  if (Array.isArray(value) || isRecord(value))
    return `${countLeafFields(value)}`
  return String(value)
}
