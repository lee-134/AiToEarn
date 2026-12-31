/**
 * ArrayField - 数组类型字段
 * 对象数组使用可折叠子卡片，基础类型数组使用单行控件，并提供增删入口。
 */
'use client'

import type { ConfigFieldProps, ConfigPath, ConfigValue } from '../../../../types'
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTransClient } from '@/app/i18n/client'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/utils/className'
import { ConfigField } from '../..'
import {
  countLeafFields,
  countModifiedLeafFields,
  getConfigFieldDescription,
  getConfigFieldHints,
  getConfigFieldLabel,
} from '../../../../utils/configFieldMeta'
import { createEmptyValue, isRecord, joinPath } from '../../../../utils/configPath'
import { filterRecordEntries, normalizeConfigQuery } from '../../../../utils/configSearch'
import { compactBadgeClassName, ExpandIcon, fieldControlClassName, PathJumpButton } from '../FieldParts'

function isPathPrefix(path: ConfigPath, targetPath: ConfigPath | null) {
  if (!targetPath || path.length > targetPath.length)
    return false
  return path.every((segment, index) => segment === targetPath[index])
}

function getArrayItemDisplayValue(value: unknown) {
  if (typeof value === 'string')
    return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value)
  return ''
}

function getArrayItemTitle(item: unknown, fallback: string) {
  if (!isRecord(item)) {
    const value = getArrayItemDisplayValue(item)
    return value || fallback
  }

  const titleKeys = ['displayName', 'name', 'model', 'channel', 'id', 'key']
  for (const key of titleKeys) {
    const value = getArrayItemDisplayValue(item[key])
    if (value)
      return value
  }

  return fallback
}

function RemoveButton({ disabled, onRemove }: { disabled: boolean, onRemove: () => void }) {
  const { t } = useTransClient('configManager')

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={disabled}
      className="h-6 w-6 shrink-0 cursor-pointer rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
      aria-label={t('actions.remove')}
      onMouseDown={event => event.preventDefault()}
      onClick={(event) => {
        event.stopPropagation()
        onRemove()
      }}
    >
      <Trash2 className="h-3.5 w-3.5" />
    </Button>
  )
}

function PrimitiveArrayItemRow({
  index,
  itemPath,
  value,
  disabled,
  error,
  highlighted,
  onValueChange,
  onRemove,
}: {
  index: number
  itemPath: ConfigPath
  value: unknown
  disabled: boolean
  error?: string
  highlighted: boolean
  onValueChange: (path: ConfigPath, value: ConfigValue) => void
  onRemove: () => void
}) {
  const { t } = useTransClient('configManager')
  const inputId = `config-field-${joinPath(itemPath).replace(/[^\w-]/g, '-')}`
  const hints = getConfigFieldHints(itemPath, String(itemPath[itemPath.length - 1] ?? ''), value)

  return (
    <div
      data-config-path-key={joinPath(itemPath)}
      className={cn(
        'group/config-item flex items-start gap-2 border-b border-border/60 px-3 py-2 last:border-b-0',
        error ? 'bg-destructive/[0.04]' : 'hover:bg-accent/40',
        highlighted && 'bg-primary/5 ring-2 ring-inset ring-primary/45',
      )}
    >
      <span className="mt-1.5 w-7 shrink-0 font-mono text-[11px] text-muted-foreground">
        {t('common.arrayIndex', { index: index + 1 })}
      </span>
      <div className="min-w-0 flex-1">
        {typeof value === 'boolean' && (
          <div className="flex min-h-8 items-center gap-2">
            <Switch
              id={inputId}
              checked={value}
              disabled={disabled}
              onCheckedChange={checked => onValueChange(itemPath, checked)}
            />
            <span className="text-[13px] text-muted-foreground">
              {value ? t('common.enabled') : t('common.disabled')}
            </span>
          </div>
        )}

        {typeof value === 'number' && (
          <div className="relative w-full max-w-[220px]">
            <NumberInput
              id={inputId}
              value={value}
              min={hints.min}
              max={hints.max}
              disabled={disabled}
              className={cn(fieldControlClassName, hints.unit && 'pr-11')}
              onValueChange={nextValue => onValueChange(itemPath, nextValue ?? 0)}
            />
            {hints.unit && (
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                {hints.unit}
              </span>
            )}
          </div>
        )}

        {(typeof value === 'string' || value == null) && (
          <Input
            id={inputId}
            value={typeof value === 'string' ? value : ''}
            disabled={disabled}
            placeholder={value == null ? t('common.emptyValue') : undefined}
            className={fieldControlClassName}
            onChange={event => onValueChange(itemPath, event.target.value)}
          />
        )}

        {error && (
          <p role="alert" className="mt-1 text-[11px] leading-4 text-destructive">{error}</p>
        )}
      </div>
      <RemoveButton disabled={disabled} onRemove={onRemove} />
    </div>
  )
}

function ObjectArrayItem({
  index,
  itemPath,
  value,
  originalValue,
  disabled,
  focusPath,
  highlightedPathKey,
  fieldErrors,
  query,
  onValueChange,
  onNavigateToJson,
  onRemove,
}: {
  index: number
  itemPath: ConfigPath
  value: Record<string, unknown>
  originalValue: unknown
  disabled: boolean
  focusPath: ConfigPath | null
  highlightedPathKey: string
  fieldErrors: ConfigFieldProps['fieldErrors']
  query: string
  onValueChange: (path: ConfigPath, value: ConfigValue) => void
  onNavigateToJson: (path: ConfigPath) => void
  onRemove: () => void
}) {
  const { t } = useTransClient('configManager')
  const [open, setOpen] = useState(false)
  const pathKey = joinPath(itemPath)
  const originalRecord = isRecord(originalValue) ? originalValue : undefined
  const modifiedCount = countModifiedLeafFields(value, originalValue)
  const leafCount = countLeafFields(value)
  const normalizedQuery = normalizeConfigQuery(query)
  const focusPathKey = focusPath ? joinPath(focusPath) : ''
  const title = getArrayItemTitle(value, t('common.arrayItem', { index: index + 1 }))

  const entries = useMemo(
    () => filterRecordEntries(normalizedQuery, value, key => getConfigFieldLabel(t, [...itemPath, key], key)),
    [itemPath, normalizedQuery, t, value],
  )

  useEffect(() => {
    if (isPathPrefix(itemPath, focusPath))
      setOpen(true)
  }, [focusPath, focusPathKey, itemPath])

  const expanded = normalizedQuery ? true : open

  return (
    <Collapsible
      open={expanded}
      onOpenChange={setOpen}
      data-config-path-key={pathKey}
      className={cn('border-b border-border/60 last:border-b-0', pathKey === highlightedPathKey && 'bg-primary/5 ring-2 ring-inset ring-primary/45')}
    >
      <div className="flex w-full items-center justify-between gap-2 px-3 py-2 transition-colors hover:bg-accent/40">
        <CollapsibleTrigger className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
          <ExpandIcon open={expanded} />
          <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
            {t('common.arrayIndex', { index: index + 1 })}
          </span>
          <span className="truncate text-[13px] font-medium text-foreground">{title}</span>
          {modifiedCount > 0 && (
            <span className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] leading-none text-warning ring-1 ring-warning/30">
              {modifiedCount}
            </span>
          )}
        </CollapsibleTrigger>
        <span className="flex shrink-0 items-center gap-1">
          <PathJumpButton path={itemPath} onNavigateToJson={onNavigateToJson} />
          <Badge variant="outline" className={compactBadgeClassName}>{t('panel.fieldSummary', { count: leafCount })}</Badge>
          <RemoveButton disabled={disabled} onRemove={onRemove} />
        </span>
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
              path={[...itemPath, key]}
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

export function ArrayField(props: ConfigFieldProps & { value: unknown[] }) {
  const { path, fieldKey, value, originalValue, disabled, focusPath, highlightedPathKey, fieldErrors, query, onValueChange, onNavigateToJson } = props
  const { t } = useTransClient('configManager')
  const [open, setOpen] = useState(true)
  const pathKey = joinPath(path)
  const label = getConfigFieldLabel(t, path, fieldKey)
  const description = getConfigFieldDescription(t, path, fieldKey)
  const modifiedCount = countModifiedLeafFields(value, originalValue)
  const leafCount = countLeafFields(value)
  const sampleValue = value[0] ?? ''
  const originalArray = Array.isArray(originalValue) ? originalValue : []
  const focusPathKey = focusPath ? joinPath(focusPath) : ''
  const normalizedQuery = normalizeConfigQuery(query)

  const visibleItems = useMemo(() => {
    const items = value.map((item, index) => ({ item, index }))
    if (!normalizedQuery)
      return items

    const matchedItems = items.filter(({ item }) => {
      if (isRecord(item)) {
        return filterRecordEntries(
          normalizedQuery,
          item,
          key => getConfigFieldLabel(t, [...path, key], key),
        ).length > 0
      }

      return String(item ?? '').toLowerCase().includes(normalizedQuery)
    })

    // 分组本身命中关键字时保留全部条目，避免搜索结果出现空数组
    return matchedItems.length > 0 ? matchedItems : items
  }, [normalizedQuery, path, t, value])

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
          <Badge variant="secondary" className={compactBadgeClassName}>{t('common.itemCount', { count: value.length })}</Badge>
          <Badge variant="outline" className={compactBadgeClassName}>{t('panel.fieldSummary', { count: leafCount })}</Badge>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={disabled}
            className="h-6 w-6 cursor-pointer rounded-md text-muted-foreground hover:bg-background hover:text-foreground"
            aria-label={t('actions.addItem')}
            onClick={() => onValueChange(path, [...value, createEmptyValue(sampleValue)])}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <CollapsibleContent className="border-t border-border/60 bg-background/70">
        {value.length === 0 && (
          <div className="m-2 rounded-lg border border-dashed border-border bg-background px-3 py-4 text-center text-xs text-muted-foreground">
            {t('common.emptyArray')}
          </div>
        )}

        {visibleItems.map(({ item, index }) => {
          const itemPath = [...path, index]
          const itemPathKey = joinPath(itemPath)
          const removeItem = () => onValueChange(path, value.filter((_, itemIndex) => itemIndex !== index))

          if (isRecord(item)) {
            return (
              <ObjectArrayItem
                key={itemPathKey}
                index={index}
                itemPath={itemPath}
                value={item}
                originalValue={originalArray[index]}
                disabled={disabled}
                focusPath={focusPath}
                highlightedPathKey={highlightedPathKey}
                fieldErrors={fieldErrors}
                query={query}
                onValueChange={onValueChange}
                onNavigateToJson={onNavigateToJson}
                onRemove={removeItem}
              />
            )
          }

          return (
            <PrimitiveArrayItemRow
              key={itemPathKey}
              index={index}
              itemPath={itemPath}
              value={item}
              disabled={disabled}
              error={fieldErrors[itemPathKey]}
              highlighted={itemPathKey === highlightedPathKey}
              onValueChange={onValueChange}
              onRemove={removeItem}
            />
          )
        })}
      </CollapsibleContent>
    </Collapsible>
  )
}
