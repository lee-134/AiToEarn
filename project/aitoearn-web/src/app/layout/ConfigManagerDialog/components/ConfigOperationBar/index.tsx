/**
 * ConfigOperationBar - 校验 / 保存 / 重启 的状态流转条
 * 展示每一步的进行中、已完成、失败状态与当前提示。
 */
'use client'

import type { ConfigOperationState, ConfigOperationStep, ConfigOperationStepState } from '../../types'
import { AlertCircle, CheckCircle2, ChevronRight, Circle, Loader2 } from 'lucide-react'
import { Fragment } from 'react'
import { useTransClient } from '@/app/i18n/client'
import { cn } from '@/utils/className'

const stepOrder: ConfigOperationStep[] = ['validate', 'save', 'restart']

function getStepIcon(state: ConfigOperationStepState) {
  if (state === 'running')
    return <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
  if (state === 'done')
    return <CheckCircle2 className="h-3 w-3" aria-hidden />
  if (state === 'error')
    return <AlertCircle className="h-3 w-3" aria-hidden />
  return <Circle className="h-2 w-2" aria-hidden />
}

function getStepClassName(state: ConfigOperationStepState) {
  if (state === 'running')
    return 'bg-primary/10 text-primary ring-primary/25'
  if (state === 'done')
    return 'bg-success/10 text-success ring-success/25'
  if (state === 'error')
    return 'bg-destructive/10 text-destructive ring-destructive/25'
  return 'bg-muted/60 text-muted-foreground ring-border'
}

export function ConfigOperationBar({ operation }: { operation: ConfigOperationState }) {
  const { t } = useTransClient('configManager')
  const active = stepOrder.some(step => operation.steps[step] !== 'idle') || !!operation.message

  if (!active)
    return null

  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border/70 bg-muted/30 px-4 py-2 text-[11px]"
      aria-live="polite"
    >
      {stepOrder.map((step, index) => {
        const state = operation.steps[step]
        return (
          <Fragment key={step}>
            {index > 0 && <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground/50" aria-hidden />}
            <span
              className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 ring-1 transition-colors',
                getStepClassName(state),
              )}
            >
              {getStepIcon(state)}
              {t(`operation.${step}`)}
              <span className="sr-only">{t(`operation.state.${state}`)}</span>
            </span>
          </Fragment>
        )
      })}

      {operation.message && (
        <span
          className={cn(
            'ml-1 min-w-0 flex-1 truncate',
            operation.tone === 'error'
              ? 'text-destructive'
              : operation.tone === 'success'
                ? 'text-success'
                : 'text-muted-foreground',
          )}
        >
          {operation.message}
        </span>
      )}
    </div>
  )
}
