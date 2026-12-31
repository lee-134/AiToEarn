/**
 * PrimitiveField - 基础类型字段按类型渲染控件
 * 布尔用 Switch、枚举用 Select、数字带单位与范围、密钥掩码可显隐复制、长文本可展开。
 */
'use client'

import type { ConfigFieldProps } from '../../../../types'
import { Copy, Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { useTransClient } from '@/app/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/utils/className'
import { toast } from '@/utils/ui/toast'
import {
  getConfigFieldDescription,
  getConfigFieldHints,
  getConfigFieldLabel,
  isConfigValueModified,
  isSensitiveConfigPath,
} from '../../../../utils/configFieldMeta'
import { joinPath } from '../../../../utils/configPath'
import { fieldControlClassName } from '../FieldParts'
import { FieldRow } from '../FieldRow'

function shouldUseTextarea(value: string) {
  return value.includes('\n') || value.length > 96
}

export function PrimitiveField(props: ConfigFieldProps) {
  const { path, fieldKey, value, originalValue, disabled, fieldErrors, onValueChange, onNavigateToJson, highlightedPathKey } = props
  const { t } = useTransClient('configManager')
  const [revealed, setRevealed] = useState(false)
  const [expanded, setExpanded] = useState(false)

  const pathKey = joinPath(path)
  const inputId = `config-field-${pathKey.replace(/[^\w-]/g, '-')}`
  const label = getConfigFieldLabel(t, path, fieldKey)
  const description = getConfigFieldDescription(t, path, fieldKey)
  const hints = getConfigFieldHints(path, fieldKey, value)
  const modified = isConfigValueModified(value, originalValue)
  const sensitive = typeof value === 'string' && isSensitiveConfigPath(path)
  const error = fieldErrors[pathKey]
  const isLongText = typeof value === 'string' && shouldUseTextarea(value)

  const copyValue = async () => {
    try {
      await navigator.clipboard.writeText(String(value ?? ''))
      toast.success(t('messages.copyValueSuccess'))
    }
    catch {
      toast.error(t('messages.copyFailed'))
    }
  }

  return (
    <FieldRow
      path={path}
      label={label}
      description={description}
      hints={hints}
      modified={modified}
      originalValue={originalValue}
      inputId={inputId}
      error={error}
      highlightedPathKey={highlightedPathKey}
      onNavigateToJson={onNavigateToJson}
    >
      {typeof value === 'boolean' && (
        <div className="flex min-h-8 items-center gap-2">
          <Switch
            id={inputId}
            checked={value}
            disabled={disabled}
            aria-invalid={!!error}
            onCheckedChange={checked => onValueChange(path, checked)}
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
            aria-invalid={!!error}
            className={cn(fieldControlClassName, hints.unit && 'pr-11')}
            onValueChange={nextValue => onValueChange(path, nextValue ?? 0)}
          />
          {hints.unit && (
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
              {hints.unit}
            </span>
          )}
        </div>
      )}

      {typeof value === 'string' && hints.options && (
        <Select value={value} disabled={disabled} onValueChange={nextValue => onValueChange(path, nextValue)}>
          <SelectTrigger id={inputId} aria-invalid={!!error} className={cn(fieldControlClassName, 'w-full max-w-[280px]')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {hints.options.map(option => <SelectItem key={option} value={option}>{option}</SelectItem>)}
          </SelectContent>
        </Select>
      )}

      {typeof value === 'string' && !hints.options && sensitive && (
        <div className="relative w-full max-w-[420px]">
          <Input
            id={inputId}
            value={value}
            disabled={disabled}
            autoComplete="off"
            data-lpignore="true"
            data-form-type="other"
            aria-invalid={!!error}
            className={cn(fieldControlClassName, 'pr-16 font-mono', !revealed && '[-webkit-text-security:disc]')}
            onChange={event => onValueChange(path, event.target.value)}
          />
          <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={disabled}
              className="h-6 w-6 cursor-pointer rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={revealed ? t('actions.hideSensitiveValue') : t('actions.showSensitiveValue')}
              aria-pressed={revealed}
              onClick={() => setRevealed(current => !current)}
            >
              {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={disabled}
              className="h-6 w-6 cursor-pointer rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={t('actions.copyValue')}
              onClick={copyValue}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {typeof value === 'string' && !hints.options && !sensitive && isLongText && (
        <div className="w-full">
          <Textarea
            id={inputId}
            value={value}
            disabled={disabled}
            rows={expanded ? 12 : 3}
            aria-invalid={!!error}
            className={cn('min-h-16 rounded-lg text-[13px] leading-5 shadow-none', !expanded && 'max-h-24 resize-none')}
            onChange={event => onValueChange(path, event.target.value)}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-1 h-6 cursor-pointer px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            aria-expanded={expanded}
            onClick={() => setExpanded(current => !current)}
          >
            {expanded ? t('actions.collapse') : t('actions.expand')}
          </Button>
        </div>
      )}

      {typeof value === 'string' && !hints.options && !sensitive && !isLongText && (
        <Input
          id={inputId}
          value={value}
          disabled={disabled}
          aria-invalid={!!error}
          className={cn(fieldControlClassName, 'w-full')}
          onChange={event => onValueChange(path, event.target.value)}
        />
      )}

      {value == null && (
        <Input
          id={inputId}
          value=""
          disabled={disabled}
          placeholder={t('common.emptyValue')}
          aria-invalid={!!error}
          className={cn(fieldControlClassName, 'w-full max-w-[420px]')}
          onChange={event => onValueChange(path, event.target.value)}
        />
      )}
    </FieldRow>
  )
}
