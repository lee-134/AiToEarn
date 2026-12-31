/**
 * ConfigSectionNav - 配置分组导航
 * 顶部提供关键字搜索，分组项展示说明、字段数、未保存改动与「不推荐」提示。
 */
'use client'

import type { ConfigSectionView } from '../../types'
import { Search, SearchX, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTransClient } from '@/app/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/utils/className'

interface ConfigSectionNavProps {
  sections: ConfigSectionView[]
  totalSectionCount: number
  activeSectionId: string
  disabled?: boolean
  query: string
  onQueryChange: (query: string) => void
  onSectionClick: (sectionId: string) => void
}

export function ConfigSectionNav({
  sections,
  totalSectionCount,
  activeSectionId,
  disabled,
  query,
  onQueryChange,
  onSectionClick,
}: ConfigSectionNavProps) {
  const { t } = useTransClient('configManager')
  const navRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const nav = navRef.current
    if (!nav || !activeSectionId)
      return

    const activeItem = Array.from(nav.querySelectorAll<HTMLElement>('[data-config-section-nav-id]'))
      .find(item => item.dataset.configSectionNavId === activeSectionId)

    if (!activeItem)
      return

    nav.scrollTo({
      top: Math.max(0, activeItem.offsetTop - nav.clientHeight / 2 + activeItem.clientHeight / 2),
      behavior: 'smooth',
    })
  }, [activeSectionId, sections])

  return (
    <div className="flex h-full min-h-0 flex-col bg-card/40">
      <div className="shrink-0 border-b border-border/70 px-3 py-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            disabled={disabled}
            type="search"
            enterKeyHint="search"
            className="h-9 rounded-lg pl-8 pr-8 text-[13px] [&::-webkit-search-cancel-button]:hidden"
            placeholder={t('search.placeholder')}
            aria-label={t('search.placeholder')}
            onChange={event => onQueryChange(event.target.value)}
          />
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={disabled}
              className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 cursor-pointer rounded-md text-muted-foreground hover:text-foreground"
              aria-label={t('search.clear')}
              onClick={() => onQueryChange('')}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
        <p className="mt-2 text-[11px] leading-4 text-muted-foreground" aria-live="polite">
          {query
            ? t('search.matched', { count: sections.length })
            : t('search.hint', { count: totalSectionCount })}
        </p>
      </div>

      <nav
        ref={navRef}
        className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2 pb-[35%]"
        aria-label={t('nav.ariaLabel')}
      >
        {sections.length === 0 && (
          <div className="mx-1 mt-2 flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-3 py-6 text-center">
            <SearchX className="h-5 w-5 text-muted-foreground" aria-hidden />
            <p className="text-xs font-medium text-foreground">{t('search.empty')}</p>
            <p className="text-[11px] leading-4 text-muted-foreground">{t('search.emptyHint')}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-1 h-7 cursor-pointer px-2 text-xs"
              onClick={() => onQueryChange('')}
            >
              {t('search.clear')}
            </Button>
          </div>
        )}

        {sections.map((section) => {
          const active = section.id === activeSectionId
          return (
            <button
              key={section.id}
              type="button"
              data-config-section-nav-id={section.id}
              aria-current={active ? 'true' : undefined}
              disabled={disabled}
              onClick={() => onSectionClick(section.id)}
              className={cn(
                'group relative flex w-full cursor-pointer flex-col gap-1 rounded-xl px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                active ? 'bg-brand-cyan/10' : 'hover:bg-accent/70',
              )}
            >
              {active && (
                <span
                  className="absolute bottom-2 left-0 top-2 w-[3px] rounded-full bg-gradient-back"
                  aria-hidden
                />
              )}
              <span className="flex w-full min-w-0 items-center gap-2">
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate text-[13px] font-medium',
                    active ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground',
                  )}
                >
                  {section.label}
                </span>
                {section.notRecommended && (
                  <span className="shrink-0 rounded-full bg-warning/10 px-1.5 py-0.5 text-[10px] leading-none text-warning ring-1 ring-warning/30">
                    {t('status.notRecommended')}
                  </span>
                )}
                {section.modifiedFieldCount > 0 && (
                  <span
                    className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium leading-none text-warning ring-1 ring-warning/30"
                    title={t('nav.unsavedHint', { count: section.modifiedFieldCount })}
                  >
                    {section.modifiedFieldCount}
                  </span>
                )}
                <span className="shrink-0 rounded-full bg-background px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground ring-1 ring-border tabular-nums">
                  {section.fieldCount}
                </span>
              </span>
              {section.description && (
                <span className="line-clamp-2 text-[11px] leading-4 text-muted-foreground">
                  {section.description}
                </span>
              )}
            </button>
          )
        })}
      </nav>
    </div>
  )
}
