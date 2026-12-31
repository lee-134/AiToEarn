/**
 * ConfigDialogFooter - 弹窗底部操作区
 * 左侧展示操作提示与错误摘要，右侧固定 重新加载/校验/保存/重启 四个动作。
 */
'use client'

import type { ReactNode } from 'react'
import { AlertCircle } from 'lucide-react'
import { useTransClient } from '@/app/i18n/client'
import { Button } from '@/components/ui/button'
import { cn } from '@/utils/className'

export interface ConfigFooterAction {
  key: string
  label: string
  icon: ReactNode
  loading?: boolean
  disabled?: boolean
  primary?: boolean
  onClick: () => void
}

interface ConfigDialogFooterProps {
  hint: ReactNode
  errorCount: number
  onJumpToFirstError: () => void
  actions: ConfigFooterAction[]
}

export function ConfigDialogFooter({ hint, errorCount, onJumpToFirstError, actions }: ConfigDialogFooterProps) {
  const { t } = useTransClient('configManager')

  return (
    <footer className="flex shrink-0 flex-col gap-3 border-t border-border bg-background px-5 py-3 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {hint}
        {errorCount > 0 && (
          <button
            type="button"
            onClick={onJumpToFirstError}
            className="flex w-fit cursor-pointer items-center gap-1 text-[11px] text-destructive underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <AlertCircle className="h-3 w-3" aria-hidden />
            {t('validation.summary', { count: errorCount })}
          </button>
        )}
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        {actions.map(action => (
          <Button
            key={action.key}
            type="button"
            variant={action.primary ? 'default' : 'outline'}
            disabled={action.disabled}
            onClick={action.onClick}
            className={cn(
              'h-9 cursor-pointer gap-1.5 rounded-lg px-3 text-[13px]',
              action.primary && 'bg-gradient-back text-gradient-foreground shadow-sm hover:opacity-90',
            )}
          >
            {action.loading ? <span className="animate-spin">{action.icon}</span> : action.icon}
            {action.label}
          </Button>
        ))}
      </div>
    </footer>
  )
}
