/**
 * ObjectField - 对象类型字段
 * 折叠分组展示子字段，标题行保留说明、修改数量与字段数。
 */
'use client'

import type { ConfigFieldProps, ConfigPath } from '../../../../types'
import { useEffect, useMemo, useState } from 'react'
import { useTransClient } from '@/app/i18n/client'
import { Badge } from '@/components/ui/badge'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { cn } from '@/utils/className'
import { ConfigField } from '../..'
import {
  countLeafFields,
  countModifiedLeafFields,
  getConfigFieldDescription,
  getConfigFieldLabel,
} from '../../../../utils/configFieldMeta'
import { isRecord, joinPath } from '../../../../utils/configPath'
import { filterRecordEntries, normalizeConfigQuery } from '../../../../utils/configSearch'
import { compactBadgeClassName, ExpandIcon, PathJumpButton } from '../FieldParts'

function isPathPrefix(path: ConfigPath, targetPath: ConfigPath | null) {
  if (!targetPath || path.length > targetPath.length)
    return false
  return path.every((segment, index) => segment === targetPath[index])
}

export function ObjectField(props: ConfigFieldProps & { value: Record<string, unknown> }) {
  const { path, fieldKey, value, originalValue, disabled, focusPath, highlightedPathKey, fieldErrors, query, onValueChange, onNavigateToJson } = props
  const { t } = useTransClient('configManager')
  const [open, setOpen] = useState(true)

  const pathKey = joinPath(path)
  const label = getConfigFieldLabel(t, path, fieldKey)
  const description = getConfigFieldDescription(t, path, fieldKey)
  const modifiedCount = countModifiedLeafFields(value, originalValue)
  const leafCount = countLeafFields(value)
  const normalizedQuery = normalizeConfigQuery(query)
  const originalRecord = isRecord(originalValue) ? originalValue : undefined
  const focusPathKey = focusPath ? joinPath(focusPath) : ''

  const filteredEntries = useMemo(
    () => filterRecordEntries(normalizedQuery, value, key => getConfigFieldLabel(t, [...path, key], key)),
    [normalizedQuery, path, t, value],
  )
  // 分组本身命中关键字时不再裁剪子字段，避免出现“暂无字段”的空分组
  const entries = normalizedQuery && filteredEntries.length === 0
    ? Object.entries(value)
    : filteredEntries

  useEffect(() => {
    if (isPathPrefix(path, focusPath))
      setOpen(true)
  }, [focusPath, focusPathKey, path])

  const expanded = normalizedQuery ? true : open

  return (
    <Collapsible
      open={expanded}
      onOpenChange={setOpen}
      data-config-path-key={pathKey}
      className={cn(
        'group/config-node border-b border-border/60 last:border-b-0',
        pathKey === highlightedPathKey && 'bg-primary/5 ring-2 ring-inset ring-primary/45',
      )}
    >
      <div
        className={cn(
          'flex w-full items-center justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-accent/50',
          path.length <= 1 && 'bg-muted/40',
        )}
      >
        <CollapsibleTrigger className="flex min-w-0 flex-1 cursor-pointer flex-col rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
          <span className="flex min-w-0 items-center gap-2">
            <ExpandIcon open={expanded} />
            <span className="truncate text-[13px] font-semibold text-foreground">{label}</span>
            {modifiedCount > 0 && (
              <span className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] leading-none text-warning ring-1 ring-warning/30">
                {modifiedCount}
              </span>
            )}
          </span>
          {description && (
            <span className="mt-0.5 line-clamp-1 pl-5 text-[11px] leading-4 text-muted-foreground">{description}</span>
          )}
        </CollapsibleTrigger>
        <div className="flex shrink-0 items-center gap-1.5">
          <PathJumpButton path={path} onNavigateToJson={onNavigateToJson} />
          <Badge variant="outline" className={compactBadgeClassName}>{t('panel.fieldSummary', { count: leafCount })}</Badge>
        </div>
      </div>

      <CollapsibleContent className="border-t border-border/60 bg-background/70">
        {entries.length === 0 && (
          <div className="m-2 rounded-lg border border-dashed border-border bg-background px-3 py-4 text-center text-xs text-muted-foreground">
            {t('common.emptyObject')}
          </div>
        )}
        <div className="md:pl-4">
          {entries.map(([key, itemValue]) => (
            <ConfigField
              key={`${pathKey}.${key}`}
              path={[...path, key]}
              fieldKey={key}
              value={itemValue}
              originalValue={originalRecord ? originalRecord[key] : undefined}
              disabled={disabled}
              focusPath={focusPath}
              highlightedPathKey={highlightedPathKey}
              fieldErrors={fieldErrors}
              query={query}
              onValueChange={onValueChange}
              onNavigateToJson={onNavigateToJson}
            />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
