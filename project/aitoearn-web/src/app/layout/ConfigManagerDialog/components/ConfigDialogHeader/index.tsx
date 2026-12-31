/**
 * ConfigDialogHeader - 弹窗头部
 * 展示标题、说明、服务状态、未保存变更数量与重启健康检查进度。
 */
'use client'

import type { ConfigEditorStatus } from '../../types'
import { AlertCircle, CheckCircle2, FileSliders, Loader2 } from 'lucide-react'
import { useTransClient } from '@/app/i18n/client'
import { Badge } from '@/components/ui/badge'

function StatusBadge({ status }: { status: ConfigEditorStatus['service'] }) {
  const { t } = useTransClient('configManager')

  if (status === 'restarting') {
    return (
      <Badge variant="outline" className="gap-1 rounded-full border-warning/30 bg-warning/10 text-warning">
        <Loader2 className="h-3 w-3 animate-spin" />
        {t('status.restarting')}
      </Badge>
    )
  }

  if (status === 'failed') {
    return (
      <Badge variant="outline" className="gap-1 rounded-full border-destructive/30 bg-destructive/10 text-destructive">
        <AlertCircle className="h-3 w-3" />
        {t('status.failed')}
      </Badge>
    )
  }

  if (status === 'running') {
    return (
      <Badge variant="outline" className="gap-1 rounded-full border-success/30 bg-success/10 text-success">
        <CheckCircle2 className="h-3 w-3" />
        {t('status.running')}
      </Badge>
    )
  }

  return <Badge variant="secondary" className="rounded-full">{t('status.unknown')}</Badge>
}

interface ConfigDialogHeaderProps {
  status: ConfigEditorStatus['service']
  dirtyCount: number
  healthProgress: { current: number, total: number } | null
}

export function ConfigDialogHeader({ status, dirtyCount, healthProgress }: ConfigDialogHeaderProps) {
  const { t } = useTransClient('configManager')

  return (
    <header className="flex shrink-0 flex-col gap-3 border-b border-border px-5 py-4 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-cyan/10 text-brand-cyan">
          <FileSliders className="h-5 w-5" aria-hidden />
        </div>
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold leading-6 text-foreground">{t('title')}</h2>
          <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-muted-foreground">{t('description')}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 md:mr-8 md:justify-end">
        <StatusBadge status={status} />
        {dirtyCount > 0 && (
          <Badge
            variant="outline"
            className="gap-1 rounded-full border-warning/30 bg-warning/10 text-warning"
            title={t('messages.dirtyHint')}
          >
            {t('status.dirtyCount', { count: dirtyCount })}
          </Badge>
        )}
        {healthProgress && (
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {t('messages.healthChecking', { current: healthProgress.current, total: healthProgress.total })}
          </span>
        )}
      </div>
    </header>
  )
}
