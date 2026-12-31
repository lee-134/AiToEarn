/**
 * FieldParts - 配置字段的公共小部件
 * 统一字段行内的定位按钮、展开图标与徽标样式。
 */
'use client'

import type { ConfigPath } from '../../../../types'
import { Braces, ChevronDown } from 'lucide-react'
import { useTransClient } from '@/app/i18n/client'
import { Button } from '@/components/ui/button'
import { cn } from '@/utils/className'

export const compactBadgeClassName = 'h-5 shrink-0 whitespace-nowrap rounded-full px-1.5 py-0 text-[10px] font-normal leading-none'

export const fieldControlClassName = 'h-8 rounded-lg border-input bg-background text-[13px] shadow-none'

export function ExpandIcon({ open }: { open: boolean }) {
  return (
    <ChevronDown
      className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150', !open && '-rotate-90')}
      aria-hidden
    />
  )
}

export function PathJumpButton({ path, onNavigateToJson }: {
  path: ConfigPath
  onNavigateToJson: (path: ConfigPath) => void
}) {
  const { t } = useTransClient('configManager')

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      tabIndex={-1}
      className="h-5 w-5 shrink-0 cursor-pointer text-muted-foreground opacity-0 transition-opacity hover:bg-transparent hover:text-foreground group-hover/config-item:opacity-100 focus-visible:opacity-100"
      aria-label={t('actions.goToJsonField')}
      onMouseDown={event => event.preventDefault()}
      onClick={(event) => {
        event.stopPropagation()
        onNavigateToJson([...path])
      }}
    >
      <Braces className="h-3.5 w-3.5" />
    </Button>
  )
}

export function ModifiedDot({ title }: { title: string }) {
  return (
    <span
      className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning"
      title={title}
      aria-label={title}
      role="img"
    />
  )
}
