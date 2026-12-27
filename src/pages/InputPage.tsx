import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { AspectRatio, GenerateParams, GenerationProgress, QualityTier, ScriptModelConfig, ShotCountMode, Storyboard, VideoCategory, VisualStyle } from '../types'
import { generateStoryboard } from '../api'
import { checkSensitive } from '../utils/safety'
import { VISUAL_STYLES, resolveStyleProfile } from '../utils/styleProfiles'
import { VIDEO_CATEGORIES, resolveVideoCategory } from '../utils/videoCategories'
import { resolveRandomShotRange } from '../utils/storyboardEngine'
import { fetchWebSuggestionPool, getSuggestionRound, totalSuggestionRounds } from '../utils/suggestions'
import { analyzeThemeDetailed } from '../utils/cinematography'
import { DEFAULT_SCRIPT_MODEL, loadScriptModelConfig, saveScriptModelConfig } from '../utils/scriptModel'
import {
  DEFAULT_IMAGE_ENGINE, IMAGE_MODEL_PRESETS, loadImageEngineConfig, saveImageEngineConfig,
  type ImageEngineConfig, type ImageEngineProvider,
} from '../utils/imageGenerator'
import SearchModal from '../components/SearchModal'
import { useToast } from '../components/Toast'

type DurationPreset = 15 | 30 | 60 | 180 | 300 | 600 | 1800 | 'custom'

interface Props {
  onSuccess: (data: Storyboard, params: GenerateParams) => void
}

const DURATIONS: { label: string; value: DurationPreset }[] = [
  { label: '15s', value: 15 },
  { label: '30s', value: 30 },
  { label: '60s', value: 60 },
  { label: '180s', value: 180 },
  { label: '300s', value: 300 },
  { label: '600s', value: 600 },
  { label: '1800s（30分钟）', value: 1800 },
]
const RATIOS: AspectRatio[] = [
  '16:9', '9:16', '1:1', '4:3', '3:4', '21:9',
  '2:1', '2.39:1', '4:5', '5:4', '9:21', '1:2',
]
const COUNT_MODES: { label: string; value: ShotCountMode }[] = [
  { label: '自动', value: 'auto' },
  { label: '固定数量', value: 'fixed' },
  { label: '随机生成', value: 'random' },
]
const COUNT_PRESETS = [5, 8, 12, 16, 20, 30, 40, 60]

function pillClass(active: boolean): string {
  return active
    ? 'bg-gradient-to-r from-primary to-primary-2 text-white font-semibold'
    : 'bg-black/30 border border-border text-muted'
}

export default function InputPage({ onSuccess }: Props) {
  const { showToast } = useToast()
  const [inputMode, setInputMode] = useState<'theme' | 'script'>('theme')
  const [pastedScript, setPastedScript] = useState('')
  const [pastedShotMode, setPastedShotMode] = useState<'auto' | 'custom'>('auto')
  const [pastedFixedCount, setPastedFixedCount] = useState('8')
  const [theme, setTheme] = useState('')
  const [specificContent, setSpecificContent] = useState('')
  const [durationPreset, setDurationPreset] = useState<DurationPreset>(30)
  const [customDuration, setCustomDuration] = useState('')
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9')
  const [videoCategory, setVideoCategory] = useState<VideoCategory>('电影')
  const [hasCharacter, setHasCharacter] = useState(true)
  const [style, setStyle] = useState<VisualStyle>('写实')
  const [customStyle, setCustomStyle] = useState('')
  const [mood, setMood] = useState('')
  const [shotCountMode, setShotCountMode] = useState<ShotCountMode>('auto')
  const [fixedCount, setFixedCount] = useState('8')
  const [randomMin, setRandomMin] = useState('8')
  const [randomMax, setRandomMax] = useState('30')
  const [searchContext, setSearchContext] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [autoSearch, setAutoSearch] = useState(true)
  const [defaultNarration, setDefaultNarration] = useState(true)
  const [qualityTier, setQualityTier] = useState<QualityTier>('standard')
  const [qualityMinutes, setQualityMinutes] = useState('45')
  const [imageEngine, setImageEngine] = useState<ImageEngineConfig>(() => loadImageEngineConfig())
  const [imageEngineOpen, setImageEngineOpen] = useState(false)
  const [progress, setProgress] = useState<GenerationProgress | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const [suggestionRound, setSuggestionRound] = useState(0)
  const [webSuggestionPool, setWebSuggestionPool] = useState<string[]>([])
  const [suggestionsLoading, setSuggestionsLoading] = useState(false)
  const [suggestionsError, setSuggestionsError] = useState('')
  const [suggestionRefresh, setSuggestionRefresh] = useState(0)
  const [customSuggestion, setCustomSuggestion] = useState('')
  const [customAddedThisRound, setCustomAddedThisRound] = useState<string[]>([])
  // 用户自行添加的创意关键词：不做相关度查验，直接作为检索角度种子开拓联网联想
  const [creativeSeeds, setCreativeSeeds] = useState<string[]>([])
  const [selectedSuggestions, setSelectedSuggestions] = useState<string[]>([])
  const [enrichSuggestions, setEnrichSuggestions] = useState(false)
  const [scriptModelConfig, setScriptModelConfig] = useState<ScriptModelConfig>(() => loadScriptModelConfig())
  const [scriptModelOpen, setScriptModelOpen] = useState(() => !scriptModelConfig.apiKey.trim())
  const suggestionAbortRef = useRef<AbortController | null>(null)
  const seenKeywordsRef = useRef<string[]>([])
  const lastRefreshRef = useRef(0)
  const lastContextRef = useRef('')
  const lastThemeRef = useRef('')

  const updateScriptModel = (patch: Partial<ScriptModelConfig>) => {
    setScriptModelConfig(prev => {
      const next = { ...prev, ...patch }
      saveScriptModelConfig(next)
      return next
    })
  }

  const updateImageEngine = (patch: Partial<ImageEngineConfig>) => {
    setImageEngine(prev => {
      const next = { ...prev, ...patch }
      saveImageEngineConfig(next)
      return next
    })
  }

  const deepMinutesInvalid =
    qualityTier === 'deep' &&
    (!/^\d+$/.test(qualityMinutes.trim()) || Number(qualityMinutes) < 30 || Number(qualityMinutes) > 120)

  const customDurationInvalid =
    durationPreset === 'custom' &&
    customDuration.trim() !== '' &&
    (!/^\d+$/.test(customDuration.trim()) || Number(customDuration.trim()) < 6 || Number(customDuration.trim()) > 1800)

  const maxShotsByDuration = Math.max(1, Math.floor((durationPreset === 'custom' ? Number(customDuration) || 0 : durationPreset) / 2))

  const activeProfile = resolveStyleProfile(style, customStyle)

  // 关键词：由联网检索产生，按主题相关过滤；不限名词（可为动作、情绪、氛围、物件）；按轮次展示
  const themeCore = analyzeThemeDetailed(theme, mood, specificContent)
  const suggestionPool = webSuggestionPool
  const suggestionRounds = totalSuggestionRounds(suggestionPool)
  const baseRoundItems = getSuggestionRound(suggestionPool, suggestionRound)
  const maxSuggestionPicks = Math.min(20, Math.max(8, Math.floor(maxShotsByDuration)))
  const customAddedThisRoundCount = customAddedThisRound.length
  // 已选关键词始终并入当前可见列表：重新检索、换一个或加载失败时都不会视觉消失
  const roundItems = Array.from(new Set([...baseRoundItems, ...customAddedThisRound, ...selectedSuggestions]))
  const allKnownKeywords = Array.from(new Set([...roundItems, ...suggestionPool, ...creativeSeeds]))
  const typedKeyword = customSuggestion.trim()
  const typedMatches = typedKeyword
    ? allKnownKeywords.filter(item => item.includes(typedKeyword)).slice(0, 6)
    : []
  const cleanTheme = theme.trim()

  useEffect(() => {
    suggestionAbortRef.current?.abort()
    if (!cleanTheme) {
      seenKeywordsRef.current = []
      lastRefreshRef.current = 0
      lastContextRef.current = ''
      lastThemeRef.current = ''
      setWebSuggestionPool([])
      setSuggestionsLoading(false)
      setSuggestionsError('')
      return
    }
    const themeKey = `${cleanTheme}|${themeCore.coreObject}|${themeCore.coreAction}`
    const contextKey = `${themeKey}|${specificContent.trim()}|${mood.trim()}`
    const themeChanged = lastThemeRef.current !== themeKey
    const contextChanged = lastContextRef.current !== contextKey
    const refreshChanged = lastRefreshRef.current !== suggestionRefresh
    lastThemeRef.current = themeKey
    lastContextRef.current = contextKey
    lastRefreshRef.current = suggestionRefresh
    const isRefresh = refreshChanged && !contextChanged
    // 仅主题本身变化时重建词池；已选关键词与自添创意种子始终保留
    if (themeChanged) {
      seenKeywordsRef.current = []
      setWebSuggestionPool([])
      setSuggestionRound(0)
      setSuggestionsError('')
    }
    const controller = new AbortController()
    suggestionAbortRef.current = controller
    setSuggestionsLoading(true)
    setSuggestionsError('')
    const timer = window.setTimeout(async () => {
      try {
        const pool = await fetchWebSuggestionPool(
          cleanTheme, themeCore.coreObject, themeCore.coreAction, controller.signal,
          specificContent.trim(), mood.trim(), suggestionRefresh, seenKeywordsRef.current,
          scriptModelConfig, undefined, creativeSeeds
        )
        if (controller.signal.aborted) return
        const fresh = pool.filter(item => !seenKeywordsRef.current.includes(item))
        seenKeywordsRef.current = Array.from(new Set([...seenKeywordsRef.current, ...pool]))
        if (!fresh.length) {
          setSuggestionsError('本轮未检索到新的关键词，已保留原有词池与已选关键词，请再点「重新检索」或自行添加')
          return
        }
        setWebSuggestionPool(prev => Array.from(new Set([...prev, ...fresh])))
        setSuggestionRound(0)
        if (isRefresh) showToast(`重新检索到 ${fresh.length} 个不同关键词，已选关键词保持不变`)
      } catch {
        if (!controller.signal.aborted) {
          setSuggestionsError('联网检索暂不可用，已保留原有词池与已选关键词；可点「重新检索」或直接自行添加')
        }
      } finally {
        if (!controller.signal.aborted) setSuggestionsLoading(false)
      }
    }, 350)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [cleanTheme, themeCore.coreObject, themeCore.coreAction, specificContent, mood, suggestionRefresh, creativeSeeds])

  const handleThemeChange = (value: string) => {
    setTheme(value)
    setCustomSuggestion('')
    setSuggestionsError('')
  }

  const toggleSuggestion = (item: string) => {
    if (selectedSuggestions.includes(item)) {
      setSelectedSuggestions(prev => prev.filter(s => s !== item))
      return
    }
    if (selectedSuggestions.length >= maxSuggestionPicks) {
      showToast(`考虑脚本生成可行性，最多挑选 ${maxSuggestionPicks} 个关键词`)
      return
    }
    setSelectedSuggestions(prev => [...prev, item])
  }

  const selectExistingKeyword = (item: string) => {
    if (selectedSuggestions.includes(item)) {
      showToast(`「${item}」已在已选列表中`)
    } else if (selectedSuggestions.length >= maxSuggestionPicks) {
      showToast(`考虑脚本生成可行性，最多挑选 ${maxSuggestionPicks} 个关键词`)
      return
    } else {
      setSelectedSuggestions(prev => [...prev, item])
      showToast(`已直接选中「${item}」`)
    }
    setCustomSuggestion('')
  }

  const addCustomSuggestion = () => {
    const val = customSuggestion.trim()
    if (val.length < 1 || val.length > 24) {
      showToast('请输入 1–24 字的创意关键词')
      return
    }
    // 输入内容已在选项或词池中：直接选中，而不是只提示「可自行点选」
    const exact = allKnownKeywords.find(item => item === val)
    if (exact) {
      selectExistingKeyword(exact)
      return
    }
    if (typedMatches.length === 1) {
      selectExistingKeyword(typedMatches[0])
      return
    }
    if (selectedSuggestions.includes(val)) {
      showToast('该关键词已在已选列表中')
      return
    }
    if (customAddedThisRoundCount >= maxSuggestionPicks) {
      showToast(`每轮最多自行添加 ${maxSuggestionPicks} 个关键词（与总体上限一致）`)
      return
    }
    if (selectedSuggestions.length >= maxSuggestionPicks) {
      showToast(`已选满 ${maxSuggestionPicks} 个内容，请先取消部分选择后再添加`)
      return
    }
    setCustomAddedThisRound(prev => [...prev, val])
    setCreativeSeeds(prev => Array.from(new Set([...prev, val])))
    setSelectedSuggestions(prev => [...prev, val])
    setCustomSuggestion('')
    showToast(`已添加「${val}」并作为创意角度引导重新检索`)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')

    // 粘贴已有剧本模式：无视主题、具体内容、关键词、情绪与有无人物模块
    if (inputMode === 'script') {
      if (!pastedScript.trim()) {
        setError('请粘贴已有剧本文本')
        return
      }
      const safety = checkSensitive(pastedScript)
      if (!safety.ok) {
        showToast(`剧本包含敏感词「${safety.hit}」，请修改后重试`)
        setError(`剧本包含敏感词「${safety.hit}」，请修改后重试`)
        return
      }
    } else {
      // 1) 主题非空
      if (!theme.trim()) {
        setError('请填写主题')
        return
      }
      // 2) 敏感词检测
      const safety = checkSensitive(theme)
      if (!safety.ok) {
        showToast(`主题包含敏感词「${safety.hit}」，请修改后重试`)
        setError(`主题包含敏感词「${safety.hit}」，请修改后重试`)
        return
      }
    }
    // 3) 时长合法（6–1800，保证至少 3 镜且每镜 ≥ 2 秒）
    let duration: number
    if (durationPreset === 'custom') {
      const raw = customDuration.trim()
      if (!/^\d+$/.test(raw)) {
        setError('自定义时长需为 6–1800 的整数')
        return
      }
      duration = Number(raw)
      if (duration < 6 || duration > 1800) {
        setError('自定义时长需为 6–1800 的整数')
        return
      }
    } else {
      duration = durationPreset
    }
    const maxShots = Math.floor(duration / 2)
    // 4) 自定义风格非空
    if (style === '自定义' && !customStyle.trim()) {
      setError('请填写自定义视觉风格关键词')
      return
    }
    // 镜头数量校验
    let fixed = 8
    let rMin = 8
    let rMax = 30
    if (shotCountMode === 'fixed') {
      if (!/^\d+$/.test(fixedCount.trim())) {
        setError('固定镜头数量需为 3–80 的整数')
        return
      }
      fixed = Number(fixedCount.trim())
      if (fixed < 3 || fixed > 80) {
        setError('固定镜头数量需为 3–80 的整数')
        return
      }
      if (fixed > maxShots) {
        setError(`固定镜头数不能超过 ${maxShots} 镜（${duration}s 时长下每镜至少 2 秒）`)
        return
      }
    }
    if (shotCountMode === 'random') {
      const auto = resolveRandomShotRange({
        duration, randomMin: Number(randomMin.trim()), randomMax: Number(randomMax.trim()),
      })
      rMin = auto.min
      rMax = auto.max
      if (rMin !== Number(randomMin.trim()) || rMax !== Number(randomMax.trim())) {
        showToast(`已自动校正为 ${rMin}–${rMax} 镜（满足每镜 ≥2 秒）`)
      }
    }

    if (qualityTier === 'deep' && deepMinutesInvalid) {
      setError('深度打磨时长需为 30–120 分钟的整数')
      return
    }

    if (inputMode === 'theme') {
      if (selectedSuggestions.length === 0) {
        setError(suggestionsLoading
          ? '正在联网检索关键词，也可以直接自行添加后提交'
          : '请至少选择或自行添加 1 个关键词（自行添加无需联网检索）')
        return
      }
      if (selectedSuggestions.length > maxSuggestionPicks) {
        setError(`考虑脚本生成可行性，最多挑选 ${maxSuggestionPicks} 个关键词`)
        return
      }
    }
    const model = scriptModelConfig
    const modelReady = Boolean(model.enabled && (model.apiKey.trim() || import.meta.env.VITE_LLM_API_KEY?.trim()) && model.model.trim())
    const needsModel = model.enabled && (model.useForScript !== false || Boolean(model.useForStoryboard))
    // 未填 Key 不阻断生成：自动改用本地引擎，用户可随时补填 Key 启用外接模型
    if (needsModel && !modelReady) {
      showToast('未填写外接模型 API Key，已自动改用本地引擎生成；可在「外接 AI 写作」中补填')
    }

    const isPaste = inputMode === 'script'
    const params: GenerateParams = {
      theme: isPaste ? '' : theme.trim(),
      specificContent: isPaste ? '' : specificContent.trim(),
      duration,
      aspectRatio,
      videoCategory,
      hasCharacter,
      selectedSuggestions: isPaste ? [] : selectedSuggestions,
      enrichSuggestions: isPaste ? false : enrichSuggestions,
      suggestionPool: isPaste ? [] : webSuggestionPool,
      style,
      customStyle: style === '自定义' ? customStyle.trim() : '',
      mood: isPaste ? '' : mood.trim(),
      pastedScript: isPaste ? pastedScript.trim() : undefined,
      shotCountMode: isPaste ? (pastedShotMode === 'custom' ? 'fixed' : 'auto') : shotCountMode,
      fixedCount: isPaste ? Math.max(2, Math.min(80, Math.round(Number(pastedFixedCount) || 8))) : fixed,
      randomMin: rMin,
      randomMax: rMax,
      searchContext: searchContext.trim(),
      autoSearch,
      defaultNarration,
      qualityTier,
      qualityMinutes: qualityTier === 'deep' ? Number(qualityMinutes) : 30,
      scriptModel: scriptModelConfig,
    }

    setSubmitting(true)
    setProgress({ stage: '准备生成', percent: 0 })
    try {
      const res = await generateStoryboard(params, p => setProgress(p))
      setSubmitting(false)
      setProgress(null)
      if (!res.ok || !res.data) {
        setError(res.error || '分镜生成失败，请重试')
        return
      }
      onSuccess(res.data, params)
    } catch (e) {
      setSubmitting(false)
      setProgress(null)
      setError(e instanceof Error ? e.message : '分镜生成失败，请重试')
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 sm:py-12">
      <header className="mb-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 border border-primary/30 px-3 py-1 text-xs text-blue-200 mb-4">
          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
          AI 分镜脚本工坊 · 多引擎精准出图
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight bg-gradient-to-r from-primary to-primary-2 bg-clip-text text-transparent">
          从一句话，到完整分镜
        </h1>
        <p className="mt-2.5 text-sm text-muted leading-relaxed">
          输入主题与时长，自动生成带全局视觉设定的结构化分镜脚本，逐镜生成真实画面。
        </p>
      </header>

      <form onSubmit={handleSubmit} className="rounded-2xl bg-card border border-border p-5 sm:p-7 space-y-7">
        <div className="flex gap-1.5 rounded-xl bg-black/30 border border-border p-1">
          <button
            type="button"
            onClick={() => setInputMode('theme')}
            className={`flex-1 rounded-lg px-3 py-2.5 text-xs sm:text-sm font-medium transition-all ${pillClass(inputMode === 'theme')}`}
          >
            主题创作
          </button>
          <button
            type="button"
            onClick={() => setInputMode('script')}
            className={`flex-1 rounded-lg px-3 py-2.5 text-xs sm:text-sm font-medium transition-all ${pillClass(inputMode === 'script')}`}
          >
            粘贴已有剧本
          </button>
        </div>

        {inputMode === 'script' && (
          <div className="rounded-2xl border border-primary/40 bg-primary/[0.06] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="pastedScript" className="text-sm font-semibold">
                已有剧本 <span className="text-primary">*</span>
                <span className="ml-1 text-[11px] font-normal text-muted">直接作为唯一剧本依据，按原文拆解分镜</span>
              </label>
              <span className="text-[11px] text-muted shrink-0">{pastedScript.length}/20000</span>
            </div>
            <textarea
              id="pastedScript"
              value={pastedScript}
              onChange={e => setPastedScript(e.target.value)}
              maxLength={20000}
              rows={12}
              placeholder={'可直接粘贴完整剧本、分场脚本、分镜表或逐段画面描述。例如：\n第 1 镜：清晨的钟表铺，老钟表匠把一只旧怀表放在工作台上，台灯照亮停住的指针。\n第 2 镜：他拧开后盖，镊子夹起一枚锈住的齿轮，指针轻轻颤了一下。\n台词：「还来得及。」'}
              className="w-full min-h-[240px] rounded-xl bg-bg/70 border border-border px-3.5 py-3 text-sm text-white placeholder:text-muted/60 focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/25 resize-y leading-relaxed"
            />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-slate-200 font-semibold">分镜数量</span>
              <button
                type="button"
                onClick={() => setPastedShotMode('auto')}
                className={`px-3 py-1.5 rounded-full text-xs transition-all ${pillClass(pastedShotMode === 'auto')}`}
              >
                按剧本自动
              </button>
              <button
                type="button"
                onClick={() => setPastedShotMode('custom')}
                className={`px-3 py-1.5 rounded-full text-xs transition-all ${pillClass(pastedShotMode === 'custom')}`}
              >
                指定镜数
              </button>
              {pastedShotMode === 'custom' && (
                <input
                  type="number"
                  min={2}
                  max={80}
                  value={pastedFixedCount}
                  onChange={e => setPastedFixedCount(e.target.value)}
                  className="w-20 rounded-lg bg-bg/80 border border-border px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-primary/60"
                />
              )}
              <span className="text-[11px] text-muted">受总时长约束，每镜不少于 2 秒</span>
            </div>
            <label className="flex items-start gap-2.5 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={defaultNarration}
                onChange={e => setDefaultNarration(e.target.checked)}
                className="mt-0.5 accent-primary"
              />
              <span className="text-xs text-slate-200 leading-relaxed">
                <span className="font-semibold">生成台词 / 旁白</span>
                <span className="block text-muted mt-0.5">
                  原文台词逐字保留；无台词镜依据粘贴内容衍生改写克制旁白，不新增原文没有的情节。关闭则全程无台词与旁白。
                </span>
              </span>
            </label>
            <p className="text-[11px] text-blue-100/85 leading-relaxed">
              此模式完全忽略主题、具体内容、关键词、情绪基调与有无人物设置；画面描述严格取自粘贴原文，不另写新剧本。支持「第 N 镜 / 镜头 N / 场景 N / 数字编号 / 短横线 / 空行分段 / 表格」等格式。
            </p>
          </div>
        )}

        <div>
          <span className="block text-sm font-semibold mb-2.5">时长</span>
          <div className="flex flex-wrap gap-2">
            {DURATIONS.map(d => (
              <button
                key={String(d.value)}
                type="button"
                onClick={() => setDurationPreset(d.value)}
                className={`px-3.5 py-2 rounded-full text-xs sm:text-sm transition-all ${pillClass(durationPreset === d.value)}`}
              >
                {d.label}
              </button>
            ))}
          </div>
          <div
            onClick={() => setDurationPreset('custom')}
            className={`mt-3 flex flex-wrap items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm cursor-pointer transition-all ${
              durationPreset === 'custom'
                ? 'bg-primary/10 border border-primary/50 text-white'
                : 'bg-black/30 border border-border text-muted'
            }`}
          >
            <span>自定义</span>
            <input
              type="number"
              min={6}
              max={1800}
              value={customDuration}
              onFocus={() => setDurationPreset('custom')}
              onChange={e => {
                setCustomDuration(e.target.value)
                setDurationPreset('custom')
              }}
              placeholder="6–1800"
              className="w-24 rounded-lg bg-bg/80 border border-border px-2.5 py-1 text-center text-sm text-white placeholder:text-muted/50 focus:outline-none focus:border-primary/60"
            />
            <span>秒</span>
          </div>
          <p className="mt-2 text-[11px] text-muted">每镜时长不少于 2 秒，镜头数将按总时长自动约束。</p>
          {customDurationInvalid && (
            <div className="mt-1.5 text-xs text-red-400">自定义时长需为 6–1800 的整数</div>
          )}
        </div>

        <div>
          <span className="block text-sm font-semibold mb-2.5">镜头数量（可选 / 自定义 / 随机）</span>
          <div className="flex flex-wrap gap-2">
            {COUNT_MODES.map(m => (
              <button
                key={m.value}
                type="button"
                onClick={() => setShotCountMode(m.value)}
                className={`px-4 py-2 rounded-full text-sm transition-all ${pillClass(shotCountMode === m.value)}`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {shotCountMode === 'auto' && (
            <p className="mt-2.5 text-xs text-muted">
              根据时长智能分配镜头数：≤15s → 5 镜，≤30s → 8 镜，≤60s → 10 镜，时长越长镜头越从容；每镜不少于 2 秒（当前最多 {maxShotsByDuration} 镜）
            </p>
          )}

          {shotCountMode === 'fixed' && (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {COUNT_PRESETS.map(n => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setFixedCount(String(n))}
                    className={`px-3 py-1.5 rounded-full text-xs transition-all ${pillClass(fixedCount === String(n))}`}
                  >
                    {n} 镜
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-sm text-muted">
                <span>自定义固定</span>
                <input
                  type="number"
                  min={3}
                  max={80}
                  value={fixedCount}
                  onChange={e => setFixedCount(e.target.value)}
                  className="w-24 rounded-lg bg-bg/80 border border-border px-2.5 py-1.5 text-center text-sm text-white focus:outline-none focus:border-primary/60"
                />
                <span>镜（3–80，且不超过 {maxShotsByDuration} 镜以保证每镜 ≥2 秒）</span>
              </div>
            </div>
          )}

          {shotCountMode === 'random' && (
            <div className="mt-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2.5 text-sm text-muted">
                <span>随机范围</span>
                <input
                  type="number"
                  min={3}
                  max={80}
                  value={randomMin}
                  onChange={e => setRandomMin(e.target.value)}
                  className="w-20 rounded-lg bg-bg/80 border border-border px-2 py-1.5 text-center text-sm text-white focus:outline-none focus:border-primary/60"
                />
                <span>至</span>
                <input
                  type="number"
                  min={3}
                  max={80}
                  value={randomMax}
                  onChange={e => setRandomMax(e.target.value)}
                  className="w-20 rounded-lg bg-bg/80 border border-border px-2 py-1.5 text-center text-sm text-white focus:outline-none focus:border-primary/60"
                />
                <span>镜（超出时长自动校正，每镜 ≥2 秒）</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const auto = resolveRandomShotRange({
                    duration: durationPreset === 'custom' ? Number(customDuration) || 6 : durationPreset,
                    randomMin: Number(randomMin.trim()), randomMax: Number(randomMax.trim()),
                  })
                  showToast(`实际将在 ${auto.min}–${auto.max} 镜内随机（不满足时长时自动校正，无需手动修改）`)
                }}
                className="text-xs text-primary hover:text-primary-2"
              >
                🎲 点击查看当前实际随机范围（不满足时长将自动校正）
              </button>
            </div>
          )}
        </div>

        {inputMode === 'theme' && (
        <>
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <label htmlFor="theme" className="text-sm font-semibold">
              主题 <span className="text-primary">*</span>
              <span className="ml-1 text-[11px] font-normal text-muted">全片唯一核心，决定画面、台词与镜头逻辑</span>
            </label>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="rounded-full bg-primary/15 border border-primary/40 px-3 py-1 text-xs text-blue-200 hover:bg-primary/25 transition-colors"
            >
              🔍 联网搜索
            </button>
          </div>
          <textarea
            id="theme"
            value={theme}
            onChange={e => handleThemeChange(e.target.value)}
            maxLength={200}
            placeholder="例如：赛博朋克城市里的雨夜追逐"
            className="w-full min-h-[96px] rounded-xl bg-bg/70 border border-border px-3.5 py-3 text-sm text-white placeholder:text-muted/60 focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/25 resize-y leading-relaxed"
          />
          <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-muted">
            <span>脚本所有镜头将围绕主题展开，保持场景、道具与叙事前后连贯</span>
            <span className="shrink-0">{theme.length}/200</span>
          </div>
          {searchContext && (
            <div className="mt-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-blue-100">
              <div className="flex items-start justify-between gap-2">
                <span className="break-words leading-relaxed">已注入联网参考：{searchContext.slice(0, 120)}</span>
                <button
                  type="button"
                  onClick={() => setSearchContext('')}
                  className="shrink-0 text-primary hover:text-white"
                >
                  清除
                </button>
              </div>
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <label htmlFor="specificContent" className="text-sm font-semibold">
              具体内容
              <span className="ml-1 text-[11px] font-normal text-muted">选填 · 优先级仅次于主题，描述具体的生成内容要求</span>
            </label>
          </div>
          <textarea
            id="specificContent"
            value={specificContent}
            onChange={e => setSpecificContent(e.target.value)}
            maxLength={300}
            rows={3}
            placeholder="例如：雨夜巷口一盏闪烁的霓虹灯牌、积水里的倒影与缓慢驶过的出租车，重点呈现灯牌与倒影的呼应"
            className="w-full min-h-[72px] rounded-xl bg-bg/70 border border-border px-3.5 py-2.5 text-sm text-white placeholder:text-muted/60 focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/25 resize-y leading-relaxed"
          />
          <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-muted">
            <span>将落实到全局视觉设定与逐镜画面，主题仍是全片唯一核心</span>
            <span className="shrink-0">{specificContent.length}/300</span>
          </div>
        </div>

        {theme.trim() && (
          <div className="rounded-2xl border border-primary/30 bg-primary/[0.05] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="block text-sm font-semibold">关键词</span>
                <span className="text-[11px] text-muted">
                  {suggestionsLoading
                    ? '正在联网检索与主题相关的关键词...'
                    : suggestionsError
                      ? '联网检索未成功，可直接自行添加关键词（无需联网）'
                      : `概念语义网络（分类/属于/在哪里/包含/同类/特征/组成/经历/内涵/文化/代表/绑定/引申 14 维度）· 词池 ${suggestionPool.length} 个 · 第 ${suggestionRound % suggestionRounds + 1}/${suggestionRounds} 轮 · 允许与主题零字面重合但语义强相关 · 相关性有效性 ≥ 80% · 至少选 1 个，最多 ${maxSuggestionPicks} 个`}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSuggestionRefresh(r => r + 1)}
                  disabled={suggestionsLoading}
                  className="rounded-full bg-black/30 border border-border px-3 py-1.5 text-xs text-muted hover:text-white disabled:opacity-40 transition-colors"
                >
                  ↻ 重新检索
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSuggestionRound(r => r + 1)
                    setCustomSuggestion('')
                  }}
                  disabled={suggestionsLoading || !roundItems.length}
                  className="rounded-full bg-primary/15 border border-primary/40 px-3 py-1.5 text-xs text-blue-200 hover:bg-primary/25 disabled:opacity-40 transition-colors"
                >
                  🔄 换一个
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-black/25 border border-border/70 px-3 py-2">
              <div>
                <span className="block text-xs font-medium text-white">自动补充相关元素</span>
                <span className="block text-[11px] text-muted">
                  可随时开关；补充元素不与已检索关键词重复，可从已选词角度扩展
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enrichSuggestions}
                aria-label="是否自动补充相关元素"
                onClick={() => {
                  const next = !enrichSuggestions
                  setEnrichSuggestions(next)
                  showToast(next ? '已开启自动补充相关元素' : '已关闭自动补充，仅使用所选关键词')
                }}
                className={`relative shrink-0 w-10 h-5 rounded-full transition-colors ${
                  enrichSuggestions ? 'bg-primary' : 'bg-black/50 border border-border'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                    enrichSuggestions ? 'translate-x-5' : ''
                  }`}
                />
              </button>
            </div>

            {suggestionsLoading && (
              <div className="flex items-center gap-2 py-4 text-xs text-muted">
                <span className="w-4 h-4 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
                正在联网检索与主题相关的关键词...
              </div>
            )}
            {!suggestionsLoading && suggestionsError && (
              <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                {suggestionsError}
              </div>
            )}
            {roundItems.length > 0 && (
              <div className={`flex flex-wrap gap-2 ${suggestionsLoading ? 'opacity-60' : ''}`}>
                {roundItems.map(item => {
                  const active = selectedSuggestions.includes(item)
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleSuggestion(item)}
                      className={`px-3 py-1.5 rounded-full text-xs transition-all ${pillClass(active)}`}
                      title={active ? '点击取消选择' : '点击设为脚本关键词'}
                    >
                      {active ? '✓ ' : '+ '}{item}
                    </button>
                  )
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={customSuggestion}
                onChange={e => setCustomSuggestion(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addCustomSuggestion()
                  }
                }}
                maxLength={24}
                placeholder={`输入已有关键词可直接点选，或添加新创意词（无需相关度查验，如工厂/质检/草原/泉水）`}
                aria-label="自行添加创意关键词"
                className="flex-1 min-w-[180px] rounded-lg bg-bg/80 border border-border px-3 py-1.5 text-xs text-white placeholder:text-muted/60 focus:outline-none focus:border-primary/60"
              />
              <button
                type="button"
                onClick={addCustomSuggestion}
                disabled={!customSuggestion.trim()}
                className="rounded-full bg-primary/15 border border-primary/40 px-3 py-1.5 text-xs text-blue-200 hover:bg-primary/25 disabled:opacity-40 transition-colors"
              >
                ＋ 添加关键词（{customAddedThisRoundCount}/{maxSuggestionPicks}）
              </button>
            </div>
            {typedMatches.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-muted">选项中已有匹配词，点击直接选中：</span>
                {typedMatches.map(item => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => selectExistingKeyword(item)}
                    className={`px-2.5 py-1 rounded-full text-xs transition-colors ${pillClass(selectedSuggestions.includes(item))}`}
                    title={selectedSuggestions.includes(item) ? '已在已选列表中' : '点击直接选中该关键词'}
                  >
                    {selectedSuggestions.includes(item) ? '✓ ' : '+ '}{item}
                  </button>
                ))}
              </div>
            )}
            <div className="text-[11px] text-muted">
              自添关键词不查验相关度，会直接并入创意角度引导联网检索；广告类主题将自动按品牌、材质、原料、款式、功能、体验、品控与创意意象多角度展开
            </div>
            {creativeSeeds.length > 0 && (
              <div className="text-[11px] text-blue-200/80">
                创意拓展角度：{creativeSeeds.join('、')}（重新检索时将围绕这些角度派生新词）
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/60">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                <span>已选 {selectedSuggestions.length}/{maxSuggestionPicks}（重新检索后保持不变）：</span>
                {selectedSuggestions.length ? selectedSuggestions.map(item => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleSuggestion(item)}
                    title="点击取消该关键词"
                    className="rounded-full bg-primary/20 border border-primary/40 px-2 py-0.5 text-blue-200 hover:bg-primary/35 transition-colors"
                  >
                    {item} ×
                  </button>
                )) : <span>尚未选择</span>}
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedSuggestions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSuggestions([])
                      setCustomAddedThisRound([])
                    }}
                    className="text-[11px] text-muted hover:text-white"
                  >
                    清空选择
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
        </>
        )}

        <div>
          <span className="block text-sm font-semibold mb-2.5">画幅比例（{RATIOS.length} 种）</span>
          <div className="flex flex-wrap gap-2">
            {RATIOS.map(r => (
              <button
                key={r}
                type="button"
                onClick={() => setAspectRatio(r)}
                className={`px-3.5 py-2 rounded-full text-xs sm:text-sm transition-all ${pillClass(aspectRatio === r)}`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="block text-sm font-semibold mb-2.5">视频分类（{VIDEO_CATEGORIES.length} 种 · 决定叙事结构与脚本风格）</span>
          <div className="flex flex-wrap gap-2">
            {VIDEO_CATEGORIES.map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setVideoCategory(cat)}
                className={`px-3.5 py-2 rounded-full text-xs sm:text-sm transition-all ${pillClass(videoCategory === cat)}`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="mt-2.5 rounded-xl border border-primary/25 bg-primary/[0.06] px-3.5 py-2.5 text-[11px] text-blue-100/90 leading-relaxed space-y-1">
            <div><span className="font-semibold">{resolveVideoCategory(videoCategory).label} · {resolveVideoCategory(videoCategory).en}</span>：{resolveVideoCategory(videoCategory).desc}</div>
            <div className="text-muted">叙事：{resolveVideoCategory(videoCategory).structureHint}</div>
            <div className="text-muted">旁白：{resolveVideoCategory(videoCategory).narrationStyle}</div>
          </div>
        </div>

        {inputMode === 'theme' && (
        <div>
          <span className="block text-sm font-semibold mb-2.5">画面主体（决定画面内容与台词）</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setHasCharacter(true)
                setDefaultNarration(true)
              }}
              className={`px-4 py-2 rounded-full text-sm transition-all ${pillClass(hasCharacter)}`}
            >
              有人物
            </button>
            <button
              type="button"
              onClick={() => setHasCharacter(false)}
              className={`px-4 py-2 rounded-full text-sm transition-all ${pillClass(!hasCharacter)}`}
            >
              无人物
            </button>
          </div>
          <div className="mt-2.5 rounded-xl border border-primary/25 bg-primary/[0.06] px-3.5 py-2.5 text-[11px] text-blue-100/90 leading-relaxed">
            {hasCharacter
              ? '画面描述含人物的具体形象、位置与动作；默认生成与视频分类对应的角色台词，运镜与光线独立呈现。'
              : '画面描述只呈现具体景物与物件，不出现人物；台词自动切换为景物旁白，并在出图提示词中排除人物。'}
          </div>
        </div>
        )}

        <div>
          <span className="block text-sm font-semibold mb-2.5">视觉风格（{VISUAL_STYLES.length} 种 · 决定画面美学与质感）</span>
          <div className="flex flex-wrap gap-2">
            {VISUAL_STYLES.map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setStyle(st)}
                className={`px-3.5 py-2 rounded-full text-xs sm:text-sm transition-all ${pillClass(style === st)}`}
              >
                {st}
              </button>
            ))}
          </div>
          {style === '自定义' ? (
            <div className="mt-3 space-y-2">
              <textarea
                value={customStyle}
                onChange={e => setCustomStyle(e.target.value)}
                rows={2}
                placeholder="例如：日系动画、吉卜力、水彩（支持中英文，逗号分隔，可自由编辑）"
                className="w-full min-h-[64px] rounded-xl bg-bg/70 border border-primary/40 px-3.5 py-2.5 text-sm text-white placeholder:text-muted/60 focus:outline-none focus:border-primary resize-y leading-relaxed"
              />
              <p className="text-[11px] text-muted">
                关键词将自动匹配色调、光影与镜头语言，实时拼接进画面提示词
              </p>
            </div>
          ) : (
            <p className="mt-2.5 text-[11px] text-muted leading-relaxed">
              {activeProfile.colorTone} · {activeProfile.lighting}
            </p>
          )}
          {style === '自定义' && customStyle.trim() && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {activeProfile.keywords.slice(0, 10).map(k => (
                <span
                  key={k}
                  className="text-[11px] px-2 py-0.5 rounded-full bg-primary/15 border border-primary/30 text-blue-100"
                >
                  {k}
                </span>
              ))}
            </div>
          )}
        </div>

        {inputMode === 'theme' && (
        <div>
          <label htmlFor="mood" className="block text-sm font-semibold mb-2">
            情绪基调 <span className="text-muted font-normal text-xs">（可选，可换行）</span>
          </label>
          <textarea
            id="mood"
            value={mood}
            onChange={e => setMood(e.target.value)}
            maxLength={500}
            rows={3}
            placeholder="例如：紧张、压抑、温柔，可多行补充"
            className="w-full min-h-[72px] rounded-xl bg-bg/70 border border-border px-3.5 py-2.5 text-sm text-white placeholder:text-muted/60 focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/25 resize-y leading-relaxed"
          />
        </div>
        )}

        <div className="space-y-3 rounded-2xl bg-bg/40 border border-border p-4">
          <span className="block text-sm font-semibold">智能增强与生成质量</span>

          <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-3 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scriptModelConfig.enabled}
                  onChange={e => {
                    updateScriptModel({ enabled: e.target.checked })
                    if (e.target.checked) setScriptModelOpen(true)
                  }}
                  className="mt-0.5 accent-primary"
                />
                <span className="text-xs text-slate-200 leading-relaxed">
                  <span className="font-semibold">启用外接 AI 创作（可选）</span>
                  <span className="block text-muted mt-0.5">
                    可按需分别用于剧本写作与分镜脚本写作；全部关闭时走本地程序规则生成，不要求 API Key
                  </span>
                </span>
              </label>
              <button
                type="button"
                onClick={() => setScriptModelOpen(v => !v)}
                className="shrink-0 text-[11px] text-primary hover:text-primary-2"
              >
                {scriptModelOpen ? '收起' : '配置'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-7 pt-1">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scriptModelConfig.enabled && scriptModelConfig.useForScript !== false}
                  disabled={!scriptModelConfig.enabled}
                  onChange={e => updateScriptModel({ useForScript: e.target.checked })}
                  className="mt-0.5 accent-primary disabled:opacity-40"
                />
                <span className="text-[11px] text-slate-300 leading-relaxed">
                  用外接 AI 写作剧本
                  <span className="block text-muted">「构思 → 逐镜打磨」两轮；关闭则走本地戏剧骨架</span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scriptModelConfig.enabled && scriptModelConfig.useForStoryboard}
                  disabled={!scriptModelConfig.enabled}
                  onChange={e => {
                    updateScriptModel({ useForStoryboard: e.target.checked })
                    if (e.target.checked) setScriptModelOpen(true)
                  }}
                  className="mt-0.5 accent-primary disabled:opacity-40"
                />
                <span className="text-[11px] text-slate-300 leading-relaxed">
                  用外接 AI 创作分镜脚本
                  <span className="block text-muted">逐镜重写简述、画面描述、台词旁白、音效与光线</span>
                </span>
              </label>
            </div>
            {scriptModelOpen && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <label className="block text-[11px] text-muted">
                  接口地址（兼容 /chat/completions）
                  <input
                    type="text"
                    value={scriptModelConfig.baseUrl}
                    onChange={e => updateScriptModel({ baseUrl: e.target.value })}
                    placeholder={DEFAULT_SCRIPT_MODEL.baseUrl}
                    className="mt-1 w-full rounded-lg bg-bg/80 border border-border px-2.5 py-1.5 text-xs text-white placeholder:text-muted/50 focus:outline-none focus:border-primary/60"
                  />
                </label>
                <label className="block text-[11px] text-muted">
                  模型名称
                  <input
                    type="text"
                    value={scriptModelConfig.model}
                    onChange={e => updateScriptModel({ model: e.target.value })}
                    placeholder={DEFAULT_SCRIPT_MODEL.model}
                    className="mt-1 w-full rounded-lg bg-bg/80 border border-border px-2.5 py-1.5 text-xs text-white placeholder:text-muted/50 focus:outline-none focus:border-primary/60"
                  />
                </label>
                <label className="block text-[11px] text-muted sm:col-span-2">
                  API Key（仅在本地浏览器保存并直连模型服务）
                  <input
                    type="password"
                    value={scriptModelConfig.apiKey}
                    onChange={e => updateScriptModel({ apiKey: e.target.value })}
                    placeholder="sk-..."
                    className="mt-1 w-full rounded-lg bg-bg/80 border border-border px-2.5 py-1.5 text-xs text-white placeholder:text-muted/50 focus:outline-none focus:border-primary/60"
                  />
                </label>
                <label className="block text-[11px] text-muted">
                  超时（秒）
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={Math.round(scriptModelConfig.timeoutMs / 1000)}
                    onChange={e => {
                      const sec = Number(e.target.value)
                      if (Number.isFinite(sec) && sec >= 5 && sec <= 300) updateScriptModel({ timeoutMs: sec * 1000 })
                    }}
                    className="mt-1 w-full rounded-lg bg-bg/80 border border-border px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-primary/60"
                  />
                </label>
                <div className="flex items-end text-[11px] text-muted leading-relaxed">
                  默认 DeepSeek；经 VITE_LLM_PROVIDER 可一键切换通义千问、智谱 GLM、Kimi，也支持自填其他兼容接口
                </div>
              </div>
            )}
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSearch}
              onChange={e => setAutoSearch(e.target.checked)}
              className="mt-0.5 accent-primary"
            />
            <span className="text-xs text-slate-200 leading-relaxed">
              <span className="font-semibold">默认自动联网检索专业词汇</span>
              <span className="block text-muted mt-0.5">
                自动检索主题中的摄影、布光、运镜、剪辑等术语并注入上下文，提升生成准确性（失败自动降级，不阻塞）
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={defaultNarration}
              onChange={e => setDefaultNarration(e.target.checked)}
              className="mt-0.5 accent-primary"
            />
            <span className="text-xs text-slate-200 leading-relaxed">
              <span className="font-semibold">默认生成台词 / 旁白</span>
              <span className="block text-muted mt-0.5">
                {hasCharacter
                  ? '有人物模式：按视频分类与起承转合为每一镜撰写角色台词'
                  : '无人物模式：为纯景物画面撰写客观、有画面感的旁白'}
              </span>
            </span>
          </label>

          <div className="pt-1">
            <span className="block text-xs text-muted mb-2">生成质量档位（以多轮打磨换质量）</span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setQualityTier('standard')}
                className={`px-3.5 py-2 rounded-full text-xs sm:text-sm transition-all ${pillClass(qualityTier === 'standard')}`}
              >
                标准质量 · 30 分钟打磨档
              </button>
              <button
                type="button"
                onClick={() => setQualityTier('deep')}
                className={`px-3.5 py-2 rounded-full text-xs sm:text-sm transition-all ${pillClass(qualityTier === 'deep')}`}
              >
                ✦ 深度打磨 · 30–120 分钟
              </button>
            </div>

            {qualityTier === 'standard' && (
              <p className="mt-2 text-[11px] text-muted leading-relaxed">
                已按原「深度打磨 30 分钟」质量档执行 15 轮联网检索、剧本核验与逐镜文学精修。
              </p>
            )}

            {qualityTier === 'deep' && (
              <div className="mt-3 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {[30, 45, 60, 90, 120].map(m => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setQualityMinutes(String(m))}
                      className={`px-3 py-1.5 rounded-full text-xs transition-all ${pillClass(qualityMinutes === String(m))}`}
                    >
                      {m} 分钟
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>自定义时长</span>
                  <input
                    type="number"
                    min={30}
                    max={120}
                    value={qualityMinutes}
                    onChange={e => setQualityMinutes(e.target.value)}
                    className="w-20 rounded-lg bg-bg/80 border border-border px-2 py-1.5 text-center text-sm text-white focus:outline-none focus:border-primary/60"
                  />
                  <span>分钟（30–120，时长越长执行越多轮镜头去重、措辞与提示词相关度精修）</span>
                </div>
                {deepMinutesInvalid && (
                  <div className="text-xs text-red-400">深度打磨时长需为 30–120 分钟的整数</div>
                )}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-3 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <label className="flex items-start gap-2.5">
                <span className="text-xs text-slate-200 leading-relaxed">
                  <span className="font-semibold">出图引擎（图像生成器）</span>
                  <span className="block text-muted mt-0.5">
                    正向提示词与负向约束分离；可切换 Z-Image / FLUX.1.1 Pro 等高精度模型，失败自动回退免费 FLUX
                  </span>
                </span>
              </label>
              <button
                type="button"
                onClick={() => setImageEngineOpen(v => !v)}
                className="shrink-0 text-[11px] text-primary hover:text-primary-2"
              >
                {imageEngineOpen ? '收起' : '配置'}
              </button>
            </div>
            {imageEngineOpen && (
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap gap-1.5">
                  {IMAGE_MODEL_PRESETS.map(preset => {
                    const active = imageEngine.provider === preset.provider && imageEngine.model === preset.model
                    return (
                      <button
                        key={`${preset.provider}:${preset.model}`}
                        type="button"
                        onClick={() => updateImageEngine({ provider: preset.provider as ImageEngineProvider, model: preset.model })}
                        className={`px-2.5 py-1.5 rounded-full text-[11px] transition-all ${pillClass(active)}`}
                        title={preset.desc}
                      >
                        {preset.label}
                      </button>
                    )
                  })}
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  {IMAGE_MODEL_PRESETS.find(p => p.provider === imageEngine.provider && p.model === imageEngine.model)?.desc
                    || '自定义模型：按所选协议直接调用'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block text-[11px] text-muted">
                    引擎类型
                    <select
                      value={imageEngine.provider}
                      onChange={e => {
                        const provider = e.target.value as ImageEngineProvider
                        const preset = IMAGE_MODEL_PRESETS.find(p => p.provider === provider)
                        updateImageEngine({ provider, model: preset?.model || imageEngine.model })
                      }}
                      className="mt-1 w-full rounded-lg bg-bg/80 border border-border px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-primary/60"
                    >
                      <option value="pollinations">Pollinations 免费 FLUX（免 Key）</option>
                      <option value="pollinations-pro">Pollinations 高清模型（需 Key）</option>
                      <option value="openai-compatible">OpenAI 兼容图像接口（需 Key）</option>
                    </select>
                  </label>
                  <label className="block text-[11px] text-muted">
                    模型名称
                    <input
                      type="text"
                      value={imageEngine.model}
                      onChange={e => updateImageEngine({ model: e.target.value })}
                      placeholder={DEFAULT_IMAGE_ENGINE.model}
                      className="mt-1 w-full rounded-lg bg-bg/80 border border-border px-2.5 py-1.5 text-xs text-white placeholder:text-muted/50 focus:outline-none focus:border-primary/60"
                    />
                  </label>
                  {imageEngine.provider === 'openai-compatible' && (
                    <label className="block text-[11px] text-muted sm:col-span-2">
                      接口地址（兼容 /images/generations）
                      <input
                        type="text"
                        value={imageEngine.baseUrl}
                        onChange={e => updateImageEngine({ baseUrl: e.target.value })}
                        placeholder={DEFAULT_IMAGE_ENGINE.baseUrl}
                        className="mt-1 w-full rounded-lg bg-bg/80 border border-border px-2.5 py-1.5 text-xs text-white placeholder:text-muted/50 focus:outline-none focus:border-primary/60"
                      />
                    </label>
                  )}
                  {imageEngine.provider !== 'pollinations' && (
                    <label className="block text-[11px] text-muted sm:col-span-2">
                      API Key（仅保存在本地浏览器，高清接口出错自动回退免费 FLUX）
                      <input
                        type="password"
                        value={imageEngine.apiKey}
                        onChange={e => updateImageEngine({ apiKey: e.target.value })}
                        placeholder="sk-..."
                        className="mt-1 w-full rounded-lg bg-bg/80 border border-border px-2.5 py-1.5 text-xs text-white placeholder:text-muted/50 focus:outline-none focus:border-primary/60"
                      />
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {progress && submitting && (
          <div className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-blue-100">
              <span>{progress.stage}{progress.detail ? ` · ${progress.detail}` : ''}</span>
              <span>{progress.percent}%</span>
            </div>
            <div className="h-2 rounded-full bg-bg/80 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-primary to-primary-2 transition-all duration-300"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full btn-gradient rounded-xl py-3.5 text-sm sm:text-base shadow-lg shadow-primary/20 hover:opacity-90 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed transition-all"
        >
          {submitting
            ? '正在创作分镜脚本...'
            : inputMode === 'script'
              ? '按粘贴剧本直接生成分镜脚本'
              : qualityTier === 'deep'
                ? `深度打磨生成（${qualityMinutes || '45'} 分钟质量档）`
                : '生成分镜脚本（30 分钟打磨档）'}
        </button>
      </form>

      <SearchModal
        open={searchOpen}
        initialQuery={theme}
        onClose={() => setSearchOpen(false)}
        onConfirm={ctx => {
          setSearchContext(prev => [prev, ctx].filter(Boolean).join('；').slice(0, 600))
          setSearchOpen(false)
          showToast('已注入联网参考资料')
        }}
      />
    </div>
  )
}
