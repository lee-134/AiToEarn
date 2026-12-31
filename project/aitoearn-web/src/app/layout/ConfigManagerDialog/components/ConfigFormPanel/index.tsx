/**
 * ConfigFormPanel - 配置表单滚动区域
 * 每个分组渲染为独立卡片，作为左侧目录的滚动锚点。
 */
'use client'

import type { ConfigFormPanelProps } from '../../types'
import { SearchX } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useTransClient } from '@/app/i18n/client'
import { joinPath } from '../../utils/configPath'
import { getConfigSectionValue } from '../../utils/configSections'
import { ConfigField } from '../ConfigField'

export function ConfigFormPanel({
  sections,
  config,
  originalConfig,
  disabled,
  scrollContainerRef,
  focusRequest,
  highlightedPathKey,
  initialScrollTop,
  fieldErrors,
  query,
  onFocusRequestHandled,
  onValueChange,
  onNavigateToJson,
  onScrollTopChange,
}: ConfigFormPanelProps) {
  const { t } = useTransClient('configManager')
  const shouldRestoreInitialScrollRef = useRef(!focusRequest)
  const didRestoreInitialScrollRef = useRef(false)

  useLayoutEffect(() => {
    if (!shouldRestoreInitialScrollRef.current || didRestoreInitialScrollRef.current)
      return

    const container = scrollContainerRef.current
    if (!container)
      return

    container.scrollTop = initialScrollTop
    didRestoreInitialScrollRef.current = true
  }, [initialScrollTop, scrollContainerRef])

  useEffect(() => {
    if (!focusRequest)
      return

    let firstFrame = 0
    let secondFrame = 0
    const targetPathKey = joinPath(focusRequest.path)

    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        const container = scrollContainerRef.current
        if (!container)
          return

        const target = Array.from(container.querySelectorAll<HTMLElement>('[data-config-path-key]'))
          .find(element => element.dataset.configPathKey === targetPathKey)

        if (!target)
          return

        const containerRect = container.getBoundingClientRect()
        const targetRect = target.getBoundingClientRect()
        container.scrollTop = Math.max(0, targetRect.top - containerRect.top + container.scrollTop - 72)
        onFocusRequestHandled(focusRequest.id)
      })
    })

    return () => {
      window.cancelAnimationFrame(firstFrame)
      window.cancelAnimationFrame(secondFrame)
    }
  }, [focusRequest, onFocusRequestHandled, scrollContainerRef])

  return (
    <div
      ref={(node) => {
        scrollContainerRef.current = node
      }}
      className="h-full overflow-y-auto bg-background"
      onScroll={(event) => {
        onScrollTopChange(event.currentTarget.scrollTop)
      }}
    >
      <div className="space-y-5 px-3 py-4 pb-8 md:px-5">
        {sections.length === 0 && (
          <div className="mt-6 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card/50 px-4 py-10 text-center">
            <SearchX className="h-6 w-6 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium text-foreground">{t('search.empty')}</p>
            <p className="text-xs text-muted-foreground">{t('search.emptyHint')}</p>
          </div>
        )}

        {sections.map(section => (
          <section
            key={section.id}
            data-config-section-id={section.id}
            className="scroll-mt-4"
            aria-label={section.label}
          >
            <header className="mb-2 flex min-w-0 items-start justify-between gap-3 px-1">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2">
                  <h3 className="truncate text-[13px] font-semibold leading-5 text-foreground">{section.label}</h3>
                  {section.notRecommended && (
                    <span className="shrink-0 rounded-full bg-warning/10 px-1.5 py-0.5 text-[10px] leading-none text-warning ring-1 ring-warning/30">
                      {t('status.notRecommended')}
                    </span>
                  )}
                  {section.modifiedFieldCount > 0 && (
                    <span
                      className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] leading-none text-warning ring-1 ring-warning/30"
                      title={t('nav.unsavedHint', { count: section.modifiedFieldCount })}
                    >
                      {t('panel.modifiedSummary', { count: section.modifiedFieldCount })}
                    </span>
                  )}
                </div>
                {section.description && (
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-muted-foreground">
                    {section.description}
                  </p>
                )}
              </div>
              <span className="shrink-0 pt-0.5 text-[11px] tabular-nums text-muted-foreground">
                {t('panel.fieldSummary', { count: section.fieldCount })}
              </span>
            </header>

            <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
              {section.paths.map((path) => {
                const value = getConfigSectionValue(config, path)
                const originalValue = originalConfig ? getConfigSectionValue(originalConfig, path) : undefined
                const fieldKey = String(path[path.length - 1] ?? section.id)
                return (
                  <ConfigField
                    key={path.join('.')}
                    path={path}
                    fieldKey={fieldKey}
                    value={value}
                    originalValue={originalValue}
                    disabled={disabled}
                    focusPath={focusRequest?.path ?? null}
                    highlightedPathKey={highlightedPathKey}
                    fieldErrors={fieldErrors}
                    query={query}
                    onValueChange={onValueChange}
                    onNavigateToJson={onNavigateToJson}
                  />
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
