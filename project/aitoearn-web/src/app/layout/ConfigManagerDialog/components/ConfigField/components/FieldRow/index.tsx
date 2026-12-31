/**
 * FieldRow - 单个配置字段的行布局
 * 左侧为标签、说明与提示信息，右侧为控件与字段级错误。
 */
'use client'

import type { ReactNode } from 'react'
import type { ConfigFieldHints, ConfigPath, ConfigValue } from '../../../../types'
import { AlertCircle } from 'lucide-react'
import { useTransClient } from '@/app/i18n/client'
import { Label } from '@/components/ui/label'
import { cn } from '@/utils/className'
import { formatConfigValuePreview } from '../../../../utils/configFieldMeta'
import { joinPath } from '../../../../utils/configPath'
import { ModifiedDot, PathJumpButton } from '../FieldParts'

interface FieldRowProps {
  path: ConfigPath
  label: string
  description?: string
  hints?: ConfigFieldHints
  modified: boolean
  originalValue?: ConfigValue
  inputId?: string
  error?: string
  highlightedPathKey: string
  onNavigateToJson: (path: ConfigPath) => void
  children: ReactNode
}

function MetaChip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded bg-muted/70 px-1.5 py-0.5 text-[10px] leading-4 text-muted-foreground">
      {children}
    </span>
  )
}

export function FieldRow({
  path,
  label,
  description,
  hints,
  modified,
  originalValue,
  inputId,
  error,
  highlightedPathKey,
  onNavigateToJson,
  children,
}: FieldRowProps) {
  const { t } = useTransClient('configManager')
  const pathKey = joinPath(path)
  const highlighted = pathKey === highlightedPathKey
  const hasRange = hints?.min !== undefined || hints?.max !== undefined
  const originalPreview = modified
    ? (formatConfigValuePreview(originalValue) || t('common.emptyValue'))
    : ''

  return (
    <div
      data-config-path-key={pathKey}
      className={cn(
        'group/config-item grid gap-x-4 gap-y-1 border-b border-border/60 px-3 py-2.5 transition-colors last:border-b-0',
        'md:grid-cols-[minmax(132px,208px)_minmax(0,1fr)] md:items-start',
        error ? 'bg-destructive/[0.04]' : 'hover:bg-accent/40',
        highlighted && 'bg-primary/5 ring-2 ring-inset ring-primary/45',
        !error && highlighted && 'animate-pulse',
      )}
    >
      <div className="min-w-0 md:pt-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <Label
            htmlFor={inputId}
            title={label}
            className="min-w-0 truncate text-[13px] font-medium leading-5 text-foreground"
          >
            {label}
          </Label>
          {hints?.required && (
            <span className="shrink-0 text-[13px] leading-none text-destructive" aria-hidden>*</span>
          )}
          {modified && <ModifiedDot title={t('status.modified')} />}
          <PathJumpButton path={path} onNavigateToJson={onNavigateToJson} />
        </div>

        {description && (
          <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-muted-foreground">{description}</p>
        )}

        {(hasRange || originalPreview) && (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {hasRange && (
              <MetaChip>
                {hints?.min !== undefined && hints?.max !== undefined
                  ? t('meta.range', { min: hints.min, max: hints.max })
                  : hints?.min !== undefined
                    ? t('meta.min', { min: hints.min })
                    : t('meta.max', { max: hints?.max })}
              </MetaChip>
            )}
            {originalPreview && (
              <MetaChip>
                <span className="text-muted-foreground/80">{t('meta.original')}</span>
                <span className="ml-1 max-w-[140px] truncate align-bottom font-mono text-foreground/80">{originalPreview}</span>
              </MetaChip>
            )}
          </div>
        )}
      </div>

      <div className="min-w-0">
        {children}
        {error && (
          <p role="alert" className="mt-1 flex items-start gap-1 text-[11px] leading-4 text-destructive">
            <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            <span className="min-w-0">{error}</span>
          </p>
        )}
      </div>
    </div>
  )
}
