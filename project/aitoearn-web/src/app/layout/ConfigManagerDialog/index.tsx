/**
 * ConfigManagerDialog - 全局配置管理弹框
 * 左侧分组搜索导航 + 右侧按类型渲染的配置卡片，支持校验/保存/重启的状态流转。
 */
'use client'

import type { ConfigEditorStatus, ConfigFieldErrors, ConfigOperationState, ConfigOperationStep, ConfigPath, ConfigPathFocusRequest, ConfigValue } from './types'
import { AlertCircle, Bot, Braces, CheckCircle2, Loader2, RefreshCw, RotateCcw, Save, Search, Server, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  checkConfigEditorConfigReadyApi,
  getConfigEditorConfigApi,
  restartConfigEditorServiceApi,
  saveConfigEditorConfigApi,
  validateConfigEditorConfigApi,
} from '@/api/config-editor/config-editor.api'
import { ConfigEditorServiceTarget } from '@/api/config-editor/config-editor.types'
import { useTransClient } from '@/app/i18n/client'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { confirm } from '@/utils/ui/confirm'
import { toast } from '@/utils/ui/toast'
import { ConfigDialogFooter } from './components/ConfigDialogFooter'
import { ConfigDialogHeader } from './components/ConfigDialogHeader'
import { ConfigFormPanel } from './components/ConfigFormPanel'
import { ConfigJsonPanel } from './components/ConfigJsonPanel'
import { ConfigOperationBar } from './components/ConfigOperationBar'
import { ConfigSectionNav } from './components/ConfigSectionNav'
import { useConfigSectionSpy } from './hooks/useConfigSectionSpy'
import { getValueAtPath, isRecord, joinPath, setValueAtPath, stableStringify } from './utils/configPath'
import { buildConfigSections, filterConfigSections } from './utils/configSections'
import { parseServerFieldErrors, pathKeyToConfigPath, validateConfigValues } from './utils/configValidation'

export interface ConfigManagerDialogProps {
  open: boolean
  onClose: () => void
}

type LoadingAction = 'load' | 'validate' | 'save' | 'saveRestart' | 'restart'
type ConfigEditMode = 'visual' | 'json'

interface ConfigManagerError {
  title: string
  description?: string
}

const healthCheckIntervalMs = 1600
const healthCheckMaxAttempts = 75
const serverRelayPath: ConfigPath = ['relay']
const aiRelayPath: ConfigPath = ['ai', 'relay']
const serverRelayDefaultConfig: Record<string, unknown> = {
  serverUrl: '',
  apiKey: '',
  callbackUrl: '',
}
const aiRelayDefaultConfig: Record<string, unknown> = {
  url: '',
  apiKey: '',
  timeout: 300000,
}

const emptyOperationSteps: Record<ConfigOperationStep, 'idle'> = {
  validate: 'idle',
  save: 'idle',
  restart: 'idle',
}

const initialOperation: ConfigOperationState = {
  steps: { ...emptyOperationSteps },
  message: '',
  tone: 'idle',
}

function isConfigEditorServiceTarget(value: string): value is ConfigEditorServiceTarget {
  return value === ConfigEditorServiceTarget.Server || value === ConfigEditorServiceTarget.Ai
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function getResponseMessage(response: { message?: string } | null | undefined) {
  return response?.message?.trim() || ''
}

function formatJsonConfig(config: Record<string, unknown>) {
  return JSON.stringify(config, null, 2)
}

function getRelayPath(serviceTarget: ConfigEditorServiceTarget): ConfigPath {
  return serviceTarget === ConfigEditorServiceTarget.Ai ? aiRelayPath : serverRelayPath
}

function getRelayDefaultConfig(serviceTarget: ConfigEditorServiceTarget) {
  return serviceTarget === ConfigEditorServiceTarget.Ai
    ? { ...aiRelayDefaultConfig }
    : { ...serverRelayDefaultConfig }
}

function ensureRelayConfig(config: Record<string, unknown>, serviceTarget: ConfigEditorServiceTarget) {
  const relayPath = getRelayPath(serviceTarget)
  if (getValueAtPath(config, relayPath) !== undefined) {
    return { config, insertedRelayPath: null }
  }

  if (serviceTarget === ConfigEditorServiceTarget.Ai) {
    const aiConfig = config.ai
    if (!isRecord(aiConfig)) {
      return { config, insertedRelayPath: null }
    }

    return {
      config: {
        ...config,
        ai: {
          ...aiConfig,
          relay: getRelayDefaultConfig(serviceTarget),
        },
      },
      insertedRelayPath: relayPath,
    }
  }

  return {
    config: {
      ...config,
      relay: getRelayDefaultConfig(serviceTarget),
    },
    insertedRelayPath: relayPath,
  }
}

function removeValueAtPath(source: Record<string, unknown>, path: ConfigPath): Record<string, unknown> {
  const [segment, ...remainingPath] = path
  if (typeof segment !== 'string')
    return source

  const nextSource = { ...source }
  if (remainingPath.length === 0) {
    delete nextSource[segment]
    return nextSource
  }

  const nestedValue = nextSource[segment]
  if (!isRecord(nestedValue))
    return nextSource

  nextSource[segment] = removeValueAtPath(nestedValue, remainingPath)
  return nextSource
}

function stripInsertedRelayPlaceholder(
  config: Record<string, unknown>,
  insertedRelayPath: ConfigPath | null,
  serviceTarget: ConfigEditorServiceTarget,
) {
  if (!insertedRelayPath)
    return config

  const relayValue = getValueAtPath(config, insertedRelayPath)
  if (stableStringify(relayValue) !== stableStringify(getRelayDefaultConfig(serviceTarget)))
    return config

  return removeValueAtPath(config, insertedRelayPath)
}

function LoadingSkeleton() {
  return (
    <div className="flex min-h-0 flex-1">
      <div className="hidden w-[264px] shrink-0 border-r border-border p-3 md:block">
        <Skeleton className="mb-3 h-9 rounded-lg" />
        {Array.from({ length: 7 }).map((_, index) => <Skeleton key={index} className="mb-2 h-14 rounded-xl" />)}
      </div>
      <div className="flex-1 space-y-4 p-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="rounded-xl border border-border p-4">
            <Skeleton className="mb-4 h-4 w-32" />
            <Skeleton className="mb-2 h-10 rounded-lg" />
            <Skeleton className="mb-2 h-10 rounded-lg" />
            <Skeleton className="h-10 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function ConfigManagerDialog({ open, onClose }: ConfigManagerDialogProps) {
  const { t } = useTransClient('configManager')
  const [config, setConfig] = useState<Record<string, unknown> | null>(null)
  const [originalConfig, setOriginalConfig] = useState<Record<string, unknown> | null>(null)
  const [format, setFormat] = useState<ConfigEditorStatus['format']>()
  const [loadingAction, setLoadingAction] = useState<LoadingAction | null>(null)
  const [error, setError] = useState<ConfigManagerError | null>(null)
  const [successMessage, setSuccessMessage] = useState('')
  const [healthAttempts, setHealthAttempts] = useState(0)
  const [serviceStatus, setServiceStatus] = useState<ConfigEditorStatus['service']>('unknown')
  const [serviceTarget, setServiceTarget] = useState(ConfigEditorServiceTarget.Server)
  const [insertedRelayPath, setInsertedRelayPath] = useState<ConfigPath | null>(null)
  const [editMode, setEditMode] = useState<ConfigEditMode>('visual')
  const [jsonText, setJsonText] = useState('')
  const [visualFocusRequest, setVisualFocusRequest] = useState<ConfigPathFocusRequest | null>(null)
  const [jsonFocusRequest, setJsonFocusRequest] = useState<ConfigPathFocusRequest | null>(null)
  const [highlightedVisualPathKey, setHighlightedVisualPathKey] = useState('')
  const [highlightedJsonPathKey, setHighlightedJsonPathKey] = useState('')
  const [jsonScrollTop, setJsonScrollTop] = useState(0)
  const [searchQuery, setSearchQuery] = useState('')
  const [fieldErrors, setFieldErrors] = useState<ConfigFieldErrors>({})
  const [operation, setOperation] = useState<ConfigOperationState>(initialOperation)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const visualScrollTopRef = useRef(0)
  const focusRequestIdRef = useRef(0)
  const visualHighlightTimerRef = useRef<number | null>(null)
  const jsonHighlightTimerRef = useRef<number | null>(null)

  const dirty = useMemo(() => {
    if (!config || !originalConfig)
      return false
    if (editMode === 'json')
      return jsonText.trim() !== formatJsonConfig(originalConfig)
    return stableStringify(config) !== stableStringify(originalConfig)
  }, [config, editMode, jsonText, originalConfig])

  const allSections = useMemo(
    () => config ? buildConfigSections(config, originalConfig, serviceTarget, t) : [],
    [config, originalConfig, serviceTarget, t],
  )
  const sections = useMemo(
    () => config ? filterConfigSections(allSections, config, originalConfig, searchQuery, t) : [],
    [allSections, config, originalConfig, searchQuery, t],
  )
  const dirtyCount = useMemo(
    () => allSections.reduce((count, section) => count + section.modifiedFieldCount, 0),
    [allSections],
  )
  const { activeSectionId, scrollToSection } = useConfigSectionSpy(scrollContainerRef, sections)
  const disabled = !!loadingAction || serviceStatus === 'restarting'
  const serverServiceDisabled = disabled || (dirty && serviceTarget !== ConfigEditorServiceTarget.Server)
  const aiServiceDisabled = disabled || (dirty && serviceTarget !== ConfigEditorServiceTarget.Ai)

  const clearVisualHighlightLater = useCallback(() => {
    if (visualHighlightTimerRef.current !== null)
      window.clearTimeout(visualHighlightTimerRef.current)
    visualHighlightTimerRef.current = window.setTimeout(() => setHighlightedVisualPathKey(''), 2200)
  }, [])

  const clearJsonHighlightLater = useCallback(() => {
    if (jsonHighlightTimerRef.current !== null)
      window.clearTimeout(jsonHighlightTimerRef.current)
    jsonHighlightTimerRef.current = window.setTimeout(() => setHighlightedJsonPathKey(''), 2200)
  }, [])

  useEffect(() => {
    return () => {
      if (visualHighlightTimerRef.current !== null)
        window.clearTimeout(visualHighlightTimerRef.current)
      if (jsonHighlightTimerRef.current !== null)
        window.clearTimeout(jsonHighlightTimerRef.current)
    }
  }, [])

  const resetOperation = useCallback(() => {
    setOperation(initialOperation)
  }, [])

  const updateOperationStep = useCallback((
    step: ConfigOperationStep,
    state: ConfigOperationState['steps'][ConfigOperationStep],
  ) => {
    setOperation(current => ({ ...current, steps: { ...current.steps, [step]: state } }))
  }, [])

  const loadConfig = useCallback(async () => {
    setLoadingAction('load')
    setError(null)
    setSuccessMessage('')
    setFieldErrors({})
    resetOperation()

    try {
      const response = await getConfigEditorConfigApi(serviceTarget, true)
      if (!response || response.code !== 0 || !response.data?.config) {
        throw new Error(getResponseMessage(response) || t('errors.loadFailed'))
      }

      const normalizedConfig = ensureRelayConfig(response.data.config, serviceTarget)
      setConfig(normalizedConfig.config)
      setOriginalConfig(normalizedConfig.config)
      setJsonText(formatJsonConfig(normalizedConfig.config))
      setVisualFocusRequest(null)
      setJsonFocusRequest(null)
      setHighlightedVisualPathKey('')
      setHighlightedJsonPathKey('')
      visualScrollTopRef.current = 0
      setJsonScrollTop(0)
      setInsertedRelayPath(normalizedConfig.insertedRelayPath)
      setFormat(response.data.format)
      setServiceStatus('running')
      setHealthAttempts(0)
    }
    catch (loadError) {
      setServiceStatus('failed')
      setError({ title: t('errors.loadFailed'), description: getErrorMessage(loadError) })
    }
    finally {
      setLoadingAction(null)
    }
  }, [resetOperation, serviceTarget, t])

  useEffect(() => {
    if (!open)
      return
    loadConfig()
  }, [open, loadConfig])

  const handleServiceTargetChange = useCallback((value: string) => {
    if (!isConfigEditorServiceTarget(value))
      return

    setServiceTarget(value)
    setLoadingAction('load')
    setConfig(null)
    setOriginalConfig(null)
    setJsonText('')
    setInsertedRelayPath(null)
    setFormat(undefined)
    setHealthAttempts(0)
    setServiceStatus('unknown')
    setEditMode('visual')
    setVisualFocusRequest(null)
    setJsonFocusRequest(null)
    setHighlightedVisualPathKey('')
    setHighlightedJsonPathKey('')
    setSearchQuery('')
    setFieldErrors({})
    setOperation(initialOperation)
    visualScrollTopRef.current = 0
    setJsonScrollTop(0)
    setError(null)
    setSuccessMessage('')
  }, [])

  const handleValueChange = useCallback((path: ConfigPath, value: ConfigValue) => {
    setConfig((current) => {
      if (!current)
        return current
      const nextConfig = setValueAtPath(current, path, value)
      setJsonText(formatJsonConfig(nextConfig))
      return nextConfig
    })
    setFieldErrors((current) => {
      const pathKey = joinPath(path)
      if (!current[pathKey])
        return current
      const nextErrors = { ...current }
      delete nextErrors[pathKey]
      return nextErrors
    })
    if (loadingAction === null)
      setOperation(initialOperation)
    setError(null)
    setSuccessMessage('')
  }, [loadingAction])

  const parseJsonText = useCallback(() => {
    try {
      const parsed = JSON.parse(jsonText) as unknown
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        setError({ title: t('errors.jsonInvalid'), description: t('errors.jsonRootObject') })
        return null
      }

      return parsed as Record<string, unknown>
    }
    catch (jsonError) {
      setError({ title: t('errors.jsonInvalid'), description: getErrorMessage(jsonError) })
      return null
    }
  }, [jsonText, t])

  const handleVisualScrollTopChange = useCallback((scrollTop: number) => {
    visualScrollTopRef.current = scrollTop
  }, [])

  const rememberVisualScrollTop = useCallback(() => {
    const currentScrollTop = scrollContainerRef.current?.scrollTop
    if (typeof currentScrollTop === 'number')
      visualScrollTopRef.current = currentScrollTop
  }, [])

  const handleEditModeChange = useCallback((value: string) => {
    if (value !== 'visual' && value !== 'json')
      return

    if (value === 'json' && editMode === 'visual')
      rememberVisualScrollTop()

    if (value === 'visual' && editMode === 'json') {
      const parsedConfig = parseJsonText()
      if (!parsedConfig)
        return
      setConfig(parsedConfig)
      setJsonText(formatJsonConfig(parsedConfig))
    }

    if (value === 'json' && config)
      setJsonText(formatJsonConfig(config))

    setVisualFocusRequest(null)
    setJsonFocusRequest(null)
    setHighlightedVisualPathKey('')
    setHighlightedJsonPathKey('')
    setError(null)
    setSuccessMessage('')
    setEditMode(value)
  }, [config, editMode, parseJsonText, rememberVisualScrollTop])

  const handleNavigateToJson = useCallback((path: ConfigPath) => {
    rememberVisualScrollTop()

    if (config)
      setJsonText(formatJsonConfig(config))

    focusRequestIdRef.current += 1
    setJsonFocusRequest({ id: focusRequestIdRef.current, path: [...path] })
    setHighlightedJsonPathKey(joinPath(path))
    clearJsonHighlightLater()
    setError(null)
    setSuccessMessage('')
    setEditMode('json')
  }, [clearJsonHighlightLater, config, rememberVisualScrollTop])

  const handleNavigateToVisual = useCallback((path: ConfigPath) => {
    const nextConfig = editMode === 'json' ? parseJsonText() : config
    if (!nextConfig)
      return

    if (editMode === 'json') {
      setConfig(nextConfig)
      setJsonText(formatJsonConfig(nextConfig))
    }

    focusRequestIdRef.current += 1
    setVisualFocusRequest({ id: focusRequestIdRef.current, path: [...path] })
    setHighlightedVisualPathKey(joinPath(path))
    setJsonFocusRequest(null)
    setHighlightedJsonPathKey('')
    clearVisualHighlightLater()
    setError(null)
    setSuccessMessage('')
    setEditMode('visual')
  }, [clearVisualHighlightLater, config, editMode, parseJsonText])

  /** 校验失败时把视图定位到具体字段 */
  const locatePath = useCallback((pathKey: string) => {
    if (!pathKey)
      return

    setSearchQuery('')
    const path = pathKeyToConfigPath(pathKey)
    if (editMode === 'json') {
      handleNavigateToJson(path)
      return
    }

    focusRequestIdRef.current += 1
    setVisualFocusRequest({ id: focusRequestIdRef.current, path })
    setHighlightedVisualPathKey(pathKey)
    clearVisualHighlightLater()
  }, [clearVisualHighlightLater, editMode, handleNavigateToJson])

  const handleJsonTextChange = useCallback((value: string) => {
    setJsonText(value)
    setError(null)
    setSuccessMessage('')
  }, [])

  const handleJsonFocusRequestHandled = useCallback((requestId: number) => {
    setJsonFocusRequest(current => current?.id === requestId ? null : current)
  }, [])

  const handleVisualFocusRequestHandled = useCallback((requestId: number) => {
    setVisualFocusRequest(current => current?.id === requestId ? null : current)
  }, [])

  const getEditableConfig = useCallback(() => {
    if (editMode === 'visual')
      return config

    const parsedConfig = parseJsonText()
    if (parsedConfig)
      setConfig(parsedConfig)
    return parsedConfig
  }, [config, editMode, parseJsonText])

  const applyFieldErrors = useCallback((errors: ConfigFieldErrors) => {
    setFieldErrors(errors)
    const firstPathKey = Object.keys(errors)[0]
    if (firstPathKey)
      locatePath(firstPathKey)
  }, [locatePath])

  const validateConfig = useCallback(async (action: LoadingAction = 'validate', configOverride?: Record<string, unknown>) => {
    const editableConfig = configOverride ?? getEditableConfig()
    if (!editableConfig)
      return false
    const submittableConfig = stripInsertedRelayPlaceholder(editableConfig, insertedRelayPath, serviceTarget)

    setLoadingAction(action)
    setError(null)
    setSuccessMessage('')
    updateOperationStep('validate', 'running')
    setOperation(current => ({ ...current, message: t('operation.validating'), tone: 'running' }))

    try {
      const response = await validateConfigEditorConfigApi({ config: submittableConfig }, serviceTarget, true)
      if (!response || response.code !== 0) {
        throw new Error(getResponseMessage(response) || t('errors.validateFailed'))
      }

      setFieldErrors({})
      updateOperationStep('validate', 'done')
      setOperation(current => ({ ...current, message: t('messages.validateSuccess'), tone: 'success' }))
      if (action === 'validate') {
        setSuccessMessage(t('messages.validateSuccess'))
        toast.success(t('messages.validateSuccess'))
      }
      return true
    }
    catch (validateError) {
      const message = getErrorMessage(validateError)
      applyFieldErrors({
        ...validateConfigValues(editableConfig, t),
        ...parseServerFieldErrors(message, editableConfig, t),
      })
      updateOperationStep('validate', 'error')
      setOperation(current => ({ ...current, message, tone: 'error' }))
      setError({ title: t('errors.validateFailed'), description: message })
      return false
    }
    finally {
      if (action === 'validate')
        setLoadingAction(null)
    }
  }, [applyFieldErrors, getEditableConfig, insertedRelayPath, serviceTarget, t, updateOperationStep])

  const saveConfig = useCallback(async (action: LoadingAction = 'save') => {
    const editableConfig = getEditableConfig()
    if (!editableConfig)
      return false
    const submittableConfig = stripInsertedRelayPlaceholder(editableConfig, insertedRelayPath, serviceTarget)

    setLoadingAction(action)
    setError(null)
    setSuccessMessage('')

    try {
      const valid = await validateConfig(action, editableConfig)
      if (!valid)
        return false

      updateOperationStep('save', 'running')
      setOperation(current => ({ ...current, message: t('operation.saving'), tone: 'running' }))

      const response = await saveConfigEditorConfigApi({ config: submittableConfig }, serviceTarget, true)
      if (!response || response.code !== 0) {
        throw new Error(getResponseMessage(response) || t('errors.saveFailed'))
      }

      const normalizedConfig = ensureRelayConfig(submittableConfig, serviceTarget)
      setConfig(normalizedConfig.config)
      setOriginalConfig(normalizedConfig.config)
      setJsonText(formatJsonConfig(normalizedConfig.config))
      setInsertedRelayPath(normalizedConfig.insertedRelayPath)
      setFieldErrors({})
      updateOperationStep('save', 'done')
      setOperation(current => ({ ...current, message: t('messages.saveSuccess'), tone: 'success' }))
      if (action === 'save') {
        setSuccessMessage(t('messages.saveSuccess'))
        toast.success(t('messages.saveSuccess'))
      }
      return true
    }
    catch (saveError) {
      const message = getErrorMessage(saveError)
      updateOperationStep('save', 'error')
      setOperation(current => ({ ...current, message, tone: 'error' }))
      setError({ title: t('errors.saveFailed'), description: message })
      return false
    }
    finally {
      if (action === 'save')
        setLoadingAction(null)
    }
  }, [getEditableConfig, insertedRelayPath, serviceTarget, t, updateOperationStep, validateConfig])

  const waitForHealth = useCallback(async () => {
    setServiceStatus('restarting')
    setHealthAttempts(0)

    for (let attempt = 1; attempt <= healthCheckMaxAttempts; attempt += 1) {
      setHealthAttempts(attempt)
      setOperation(current => ({
        ...current,
        message: t('messages.healthChecking', { current: attempt, total: healthCheckMaxAttempts }),
        tone: 'running',
      }))
      await new Promise(resolve => window.setTimeout(resolve, healthCheckIntervalMs))
      const healthy = await checkConfigEditorConfigReadyApi(serviceTarget)
      if (healthy) {
        setServiceStatus('running')
        updateOperationStep('restart', 'done')
        setOperation(current => ({ ...current, message: t('messages.restartSuccess'), tone: 'success' }))
        setSuccessMessage(t('messages.restartSuccess'))
        toast.success(t('messages.restartSuccess'))
        return true
      }
    }

    setServiceStatus('failed')
    updateOperationStep('restart', 'error')
    setOperation(current => ({ ...current, message: t('errors.healthTimeout'), tone: 'error' }))
    setError({ title: t('errors.healthTimeout'), description: t('errors.healthTimeoutDescription') })
    return false
  }, [serviceTarget, t, updateOperationStep])

  const restartService = useCallback(async (action: LoadingAction = 'restart') => {
    setLoadingAction(action)
    setError(null)
    setSuccessMessage('')
    updateOperationStep('restart', 'running')
    setOperation(current => ({ ...current, message: t('operation.restarting'), tone: 'running' }))

    try {
      const response = await restartConfigEditorServiceApi(serviceTarget, true)
      if (!response || response.code !== 0) {
        throw new Error(getResponseMessage(response) || t('errors.restartFailed'))
      }

      await waitForHealth()
    }
    catch (restartError) {
      setServiceStatus('failed')
      updateOperationStep('restart', 'error')
      setOperation(current => ({ ...current, message: getErrorMessage(restartError), tone: 'error' }))
      setError({ title: t('errors.restartFailed'), description: getErrorMessage(restartError) })
    }
    finally {
      setLoadingAction(null)
    }
  }, [serviceTarget, t, updateOperationStep, waitForHealth])

  const handleSaveAndRestart = useCallback(async () => {
    setOperation(initialOperation)
    const saved = await saveConfig('saveRestart')
    if (!saved) {
      setLoadingAction(null)
      return
    }
    await restartService('saveRestart')
  }, [restartService, saveConfig])

  const handleValidate = useCallback(async () => {
    setOperation(initialOperation)
    await validateConfig('validate')
  }, [validateConfig])

  const handleSave = useCallback(async () => {
    setOperation(initialOperation)
    await saveConfig('save')
  }, [saveConfig])

  const handleRestart = useCallback(async () => {
    setOperation(initialOperation)
    await restartService('restart')
  }, [restartService])

  const handleReload = useCallback(() => {
    if (dirty) {
      confirm({
        title: t('confirmReload.title'),
        content: t('confirmReload.content'),
        okText: t('confirmReload.confirm'),
        cancelText: t('confirmReload.cancel'),
        okType: 'destructive',
        onOk: async () => loadConfig(),
      })
      return
    }

    loadConfig()
  }, [dirty, loadConfig, t])

  const handleJumpToFirstError = useCallback(() => {
    const firstPathKey = Object.keys(fieldErrors)[0]
    if (firstPathKey)
      locatePath(firstPathKey)
  }, [fieldErrors, locatePath])

  const handleOpenChange = useCallback(async (nextOpen: boolean) => {
    if (nextOpen)
      return

    if (loadingAction)
      return

    if (!dirty) {
      onClose()
      return
    }

    const confirmed = await confirm({
      title: t('confirmClose.title'),
      content: t('confirmClose.content', { count: dirtyCount }),
      okText: t('confirmClose.confirm'),
      cancelText: t('confirmClose.cancel'),
      okType: 'destructive',
    })

    if (confirmed)
      onClose()
  }, [dirty, dirtyCount, loadingAction, onClose, t])

  const isReloading = loadingAction === 'load'
  const isValidating = loadingAction === 'validate'
  const isSaving = loadingAction === 'save'
  const isRestarting = loadingAction === 'saveRestart' || loadingAction === 'restart'
  const errorCount = Object.keys(fieldErrors).length
  const healthProgress = serviceStatus === 'restarting'
    ? { current: healthAttempts, total: healthCheckMaxAttempts }
    : null

  const footerHint = error
    ? (
        <div className="flex items-start gap-2 text-[13px] text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span className="line-clamp-2">
            {error.title}
            {error.description ? `：${error.description}` : ''}
          </span>
        </div>
      )
    : successMessage
      ? (
          <div className="flex items-center gap-2 text-[13px] text-success">
            <CheckCircle2 className="h-4 w-4" aria-hidden />
            <span>{successMessage}</span>
          </div>
        )
      : (
          <div className="text-[13px] text-muted-foreground">
            {dirty ? t('messages.dirtyHint') : t('messages.cleanHint')}
          </div>
        )

  const footerActions = [
    {
      key: 'reload',
      label: t('actions.reload'),
      icon: isReloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />,
      loading: false,
      disabled,
      onClick: handleReload,
    },
    {
      key: 'validate',
      label: t('actions.validate'),
      icon: isValidating ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />,
      disabled: disabled || !config,
      onClick: handleValidate,
    },
    {
      key: 'save',
      label: t('actions.save'),
      icon: isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />,
      disabled: disabled || !config || !dirty,
      onClick: handleSave,
    },
    {
      key: 'restart',
      label: dirty ? t('actions.saveAndRestart') : t('actions.restart'),
      icon: isRestarting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />,
      disabled: disabled || !config,
      primary: true,
      onClick: dirty ? handleSaveAndRestart : handleRestart,
    },
  ]

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="h-[88vh] max-h-[780px] w-[calc(100vw-24px)] max-w-[1120px] gap-0 overflow-hidden p-0 sm:p-0"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">{t('title')}</DialogTitle>
        <DialogDescription className="sr-only">{t('description')}</DialogDescription>

        <div className="flex h-full min-h-0 flex-col">
          <ConfigDialogHeader status={serviceStatus} dirtyCount={dirty ? dirtyCount : 0} healthProgress={healthProgress} />

          {loadingAction === 'load' && !config
            ? <LoadingSkeleton />
            : (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="flex shrink-0 flex-col gap-2 border-b border-border px-4 py-2.5 md:flex-row md:items-center md:justify-between">
                    <Tabs value={serviceTarget} onValueChange={handleServiceTargetChange}>
                      <TabsList className="h-9 rounded-lg">
                        <TabsTrigger value={ConfigEditorServiceTarget.Server} disabled={serverServiceDisabled} className="cursor-pointer gap-1.5 text-xs">
                          <Server className="h-3.5 w-3.5" aria-hidden />
                          {t('services.server')}
                        </TabsTrigger>
                        <TabsTrigger value={ConfigEditorServiceTarget.Ai} disabled={aiServiceDisabled} className="cursor-pointer gap-1.5 text-xs">
                          <Bot className="h-3.5 w-3.5" aria-hidden />
                          {t('services.ai')}
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>

                    <div className="flex items-center gap-2 self-end md:self-auto">
                      {editMode === 'json' && (
                        <span className="hidden text-[11px] text-muted-foreground sm:inline">{t('messages.jsonHint')}</span>
                      )}
                      <Tabs value={editMode} onValueChange={handleEditModeChange}>
                        <TabsList className="h-8 rounded-lg border border-border bg-background p-0.5 shadow-sm" aria-label={t('tabs.modeSwitch')}>
                          <TabsTrigger
                            value="visual"
                            className="h-7 w-8 cursor-pointer rounded-md px-0 data-[state=active]:bg-muted data-[state=active]:shadow-none"
                            title={t('tabs.visual')}
                            aria-label={t('tabs.visual')}
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
                          </TabsTrigger>
                          <TabsTrigger
                            value="json"
                            className="h-7 w-8 cursor-pointer rounded-md px-0 data-[state=active]:bg-muted data-[state=active]:shadow-none"
                            title={t('tabs.json')}
                            aria-label={t('tabs.json')}
                          >
                            <Braces className="h-3.5 w-3.5" aria-hidden />
                          </TabsTrigger>
                        </TabsList>
                      </Tabs>
                    </div>
                  </div>

                  <ConfigOperationBar operation={operation} />

                  {editMode === 'visual'
                    ? (
                        <div className="flex min-h-0 flex-1">
                          <aside className="hidden w-[264px] shrink-0 border-r border-border md:block">
                            <ConfigSectionNav
                              sections={sections}
                              totalSectionCount={allSections.length}
                              activeSectionId={activeSectionId}
                              disabled={disabled}
                              query={searchQuery}
                              onQueryChange={setSearchQuery}
                              onSectionClick={scrollToSection}
                            />
                          </aside>

                          <main className="flex min-h-0 min-w-0 flex-1 flex-col">
                            <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2 md:hidden">
                              <div className="relative min-w-0 flex-1">
                                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                                <Input
                                  value={searchQuery}
                                  disabled={disabled}
                                  type="search"
                                  className="h-8 rounded-lg pl-8 text-[13px]"
                                  placeholder={t('search.placeholder')}
                                  aria-label={t('search.placeholder')}
                                  onChange={event => setSearchQuery(event.target.value)}
                                />
                              </div>
                              <Select value={activeSectionId} onValueChange={scrollToSection}>
                                <SelectTrigger className="h-8 w-[132px] shrink-0 rounded-lg text-xs" aria-label={t('nav.ariaLabel')}>
                                  <SelectValue placeholder={t('nav.ariaLabel')} />
                                </SelectTrigger>
                                <SelectContent>
                                  {sections.map(section => (
                                    <SelectItem key={section.id} value={section.id} className="text-xs">
                                      {section.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>

                            {config
                              ? (
                                  <ConfigFormPanel
                                    sections={sections}
                                    config={config}
                                    originalConfig={originalConfig}
                                    disabled={disabled}
                                    scrollContainerRef={scrollContainerRef}
                                    focusRequest={visualFocusRequest}
                                    highlightedPathKey={highlightedVisualPathKey}
                                    initialScrollTop={visualScrollTopRef.current}
                                    fieldErrors={fieldErrors}
                                    query={searchQuery}
                                    onFocusRequestHandled={handleVisualFocusRequestHandled}
                                    onValueChange={handleValueChange}
                                    onNavigateToJson={handleNavigateToJson}
                                    onScrollTopChange={handleVisualScrollTopChange}
                                    onSectionClick={scrollToSection}
                                  />
                                )
                              : (
                                  <div className="flex flex-1 items-center justify-center p-6">
                                    <Alert variant="destructive" className="max-w-xl">
                                      <AlertCircle className="h-4 w-4" aria-hidden />
                                      <div>
                                        <AlertTitle>{error?.title ?? t('errors.loadFailed')}</AlertTitle>
                                        {error?.description && <AlertDescription>{error.description}</AlertDescription>}
                                      </div>
                                    </Alert>
                                  </div>
                                )}
                          </main>
                        </div>
                      )
                    : (
                        <div className="min-h-0 flex-1 bg-background p-4">
                          <ConfigJsonPanel
                            jsonText={jsonText}
                            disabled={disabled}
                            hasConfig={!!config}
                            focusRequest={jsonFocusRequest}
                            highlightedPathKey={highlightedJsonPathKey}
                            initialScrollTop={jsonScrollTop}
                            onFocusRequestHandled={handleJsonFocusRequestHandled}
                            onJsonTextChange={handleJsonTextChange}
                            onScrollTopChange={setJsonScrollTop}
                            onNavigateToVisual={handleNavigateToVisual}
                          />
                        </div>
                      )}
                </div>
              )}

          <ConfigDialogFooter
            hint={footerHint}
            errorCount={errorCount}
            onJumpToFirstError={handleJumpToFirstError}
            actions={footerActions}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default ConfigManagerDialog
