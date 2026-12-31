import type { ConfigFieldErrors, ConfigPath } from '../types'
import { getConfigFieldHints } from './configFieldMeta'
import { getValueAtPath, isRecord, joinPath } from './configPath'

type Translate = (key: string, options?: Record<string, unknown>) => string

/**
 * 本地校验（提示性质）：数字范围与必填。
 * 后端 schema 仍是最终裁判，这里只负责把明显问题提前定位到字段。
 */
export function validateConfigValues(config: Record<string, unknown>, t: Translate): ConfigFieldErrors {
  const errors: ConfigFieldErrors = {}

  const walk = (value: unknown, path: ConfigPath) => {
    if (isRecord(value)) {
      Object.entries(value).forEach(([key, nestedValue]) => walk(nestedValue, [...path, key]))
      return
    }

    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, [...path, index]))
      return
    }

    const hints = getConfigFieldHints(path, String(path[path.length - 1] ?? ''), value)
    const pathKey = joinPath(path)

    if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        errors[pathKey] = t('validation.number')
        return
      }
      if (hints.min !== undefined && value < hints.min) {
        errors[pathKey] = t('validation.min', { min: hints.min })
        return
      }
      if (hints.max !== undefined && value > hints.max)
        errors[pathKey] = t('validation.max', { max: hints.max })

      return
    }

    if (hints.required && (value == null || value === ''))
      errors[pathKey] = t('validation.required')
  }

  walk(config, [])
  return errors
}

const zodPathPattern = /(?:→\s*)?at\s+([\w$.[\]]+)/

/** 路径可能指向不存在的字段，逐层回退到配置里真实存在的节点 */
function resolveExistingPath(config: Record<string, unknown>, segments: ConfigPath): ConfigPath {
  const resolved: ConfigPath = []
  for (const segment of segments) {
    const nextPath = [...resolved, segment]
    if (getValueAtPath(config, nextPath) === undefined)
      break
    resolved.push(segment)
  }

  return resolved.length > 0 ? resolved : segments.slice(0, 1)
}

/**
 * 解析后端校验信息里的字段路径（zod 的 "✖ ... → at a.b.c" 形式），
 * 用于把服务端错误定位到具体字段。
 */
export function parseServerFieldErrors(
  message: string,
  config: Record<string, unknown>,
  t: Translate,
): ConfigFieldErrors {
  const errors: ConfigFieldErrors = {}
  let currentIssue = ''

  message.split('\n').forEach((rawLine) => {
    const line = rawLine.trim()
    if (!line)
      return

    const pathMatch = line.match(zodPathPattern)
    if (pathMatch) {
      const segments = pathMatch[1]
        .replace(/\[(\d+)\]/g, '.$1')
        .replace(/\.+$/, '')
        .split('.')
        .filter(Boolean)
        .map(segment => (/^\d+$/.test(segment) ? Number(segment) : segment))

      const path = resolveExistingPath(config, segments)
      if (path.length > 0)
        errors[joinPath(path)] = currentIssue || t('validation.serverRejected')

      return
    }

    currentIssue = line.replace(/^✖\s*/, '').trim()
  })

  return errors
}

export function getFirstErrorPathKey(errors: ConfigFieldErrors) {
  return Object.keys(errors)[0] ?? ''
}

export function pathKeyToConfigPath(pathKey: string): ConfigPath {
  return pathKey
    .split('.')
    .filter(Boolean)
    .map(segment => (/^\d+$/.test(segment) ? Number(segment) : segment))
}
