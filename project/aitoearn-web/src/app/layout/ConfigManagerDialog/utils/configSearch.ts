import type { ConfigPath } from '../types'
import { formatConfigKey, isRecord } from './configPath'

export function normalizeConfigQuery(query: string) {
  return query.trim().toLowerCase()
}

function keyMatchesQuery(query: string, key: string) {
  const normalizedKey = key.toLowerCase()
  return normalizedKey.includes(query) || formatConfigKey(key).toLowerCase().includes(query)
}

function valueMatchesQuery(query: string, value: unknown): boolean {
  // 关键字只有一个字符时只匹配字段名，避免命中几乎所有数字值
  if (query.length < 2)
    return false

  if (typeof value === 'string')
    return value.toLowerCase().includes(query)

  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value).toLowerCase().includes(query)

  if (Array.isArray(value))
    return value.some(item => valueMatchesQuery(query, item))

  if (isRecord(value)) {
    return Object.entries(value)
      .some(([key, nestedValue]) => keyMatchesQuery(query, key) || valueMatchesQuery(query, nestedValue))
  }

  return false
}

/**
 * 判断一个配置子树是否命中关键字。
 * 字段名命中优先，其次匹配字段值，便于用域名、模型名等反查配置项。
 */
export function subtreeMatchesQuery(query: string, path: ConfigPath, label: string, value: unknown) {
  if (!query)
    return true

  const lastKey = String(path[path.length - 1] ?? '')
  if (keyMatchesQuery(query, lastKey))
    return true

  if (label.toLowerCase().includes(query))
    return true

  return valueMatchesQuery(query, value)
}

/** 过滤对象字段，用于搜索时只保留命中的子字段 */
export function filterRecordEntries(
  query: string,
  record: Record<string, unknown>,
  getLabel: (key: string) => string,
) {
  const entries = Object.entries(record)
  if (!query)
    return entries

  return entries.filter(([key, value]) => {
    if (keyMatchesQuery(query, key))
      return true
    if (getLabel(key).toLowerCase().includes(query))
      return true
    return valueMatchesQuery(query, value)
  })
}
