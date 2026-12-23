import type { CameraMove, ShotSize, Storyboard } from '../types'
import { analyzeThemeDetailed, CAMERA_MOVES, SHOT_SIZE_SPECS } from './cinematography'
import { deriveBriefFromVisual } from './shotBrief'

export function toMarkdown(sb: Storyboard): string {
  const gv = sb.globalVisual
  const m = sb.meta
  const core = analyzeThemeDetailed(m.theme, m.mood, m.specificContent)
  const lines: string[] = [
    `# 分镜脚本：${m.theme}`,
    '',
    '## 概览',
    `- 主题（全片唯一核心）：${m.theme}`,
    `- 具体内容（优先级仅次于主题）：${m.specificContent || '未指定'}`,
    `- 核心对象 / 核心行为：${core.coreObject} / ${core.coreAction}`,
    `- 总时长：${m.duration} 秒`,
    `- 画幅比例：${m.aspectRatio}`,
    `- 视频分类：${m.videoCategory || '电影'}`,
    `- 画面主体：${m.hasCharacter ? '有人物（默认生成台词）' : '无人物（纯景物与物件）'}`,
    `- 必现事物建议：${m.selectedSuggestions?.length ? m.selectedSuggestions.join('、') : '无'}${m.enrichSuggestions ? '（已随机补充相关元素）' : ''}`,
    `- 视觉风格：${m.style}${m.customStyle ? `（${m.customStyle}）` : ''}`,
    `- 情绪基调：${m.mood || '未指定'}`,
    `- 镜头数量：${sb.shots.length}`,
    `- 镜头模式：${m.shotCountMode}`,
    `- 联网参考：${m.searchContext || '无'}`,
    `- 自动检索专业词汇：${m.autoSearch ? '开启' : '关闭'}`,
    `- 默认旁白：${m.defaultNarration ? '开启' : '关闭'}`,
    `- 质量档位：${m.qualityTier === 'deep' ? `深度打磨（${m.qualityMinutes} 分钟档）` : '标准质量（≤5 分钟）'}`,
    `- 创建时间：${sb.createdAt}`,
    '',
    '## 全局视觉设定',
    `- 主角：${gv.character}`,
    `- 场景：${gv.scene}`,
    `- 色调：${gv.colorTone}`,
    `- 光影：${gv.lighting}`,
    `- 风格：${gv.styleKeywords.join('、')}`,
    `- 负面：${gv.negativePrompt}`,
    `- Seed：${gv.seed}`,
    '',
    '## 镜头明细',
  ]

  sb.shots.forEach(s => {
    lines.push(
      '',
      `### 镜 ${s.no}（${s.duration}s）`,
      `- 画面简述（最高优先级）：${s.brief || deriveBriefFromVisual(s.description, m.hasCharacter)}`,
      `- 画面描述（具象内容）：${s.description}`,
      `- 景别：${s.shotSize}${SHOT_SIZE_SPECS[s.shotSize as ShotSize] ? `（${SHOT_SIZE_SPECS[s.shotSize as ShotSize].en} / ${SHOT_SIZE_SPECS[s.shotSize as ShotSize].abbr}：${SHOT_SIZE_SPECS[s.shotSize as ShotSize].frame}）` : ''}`,
      `- 镜头运动：${s.cameraMove}${CAMERA_MOVES[s.cameraMove as CameraMove] ? `（${CAMERA_MOVES[s.cameraMove as CameraMove].en}：${CAMERA_MOVES[s.cameraMove as CameraMove].usage}）` : ''}`,
      `- 光线：${s.lighting}`,
      `- 台词/旁白：${s.dialogue || '（无）'}`,
      `- 音效/配乐：${s.audio || '（无）'}`,
      `- 剪辑建议：${s.editingTip || '（无）'}`,
      `- 提示词建议：${s.promptSuggestion}`,
      `- 画面生成 AI 提示词：${s.prompt}`,
      `- 画面链接：${s.imageUrl || '（未生成）'}`
    )
  })

  return lines.join('\n')
}

function csvCell(value: string | number): string {
  const text = String(value ?? '')
  if (/[",\r\n]/.test(text)) {
    return '"' + text.replace(/"/g, '""') + '"'
  }
  return text
}

export function toCSV(sb: Storyboard): string {
  const header = ['镜号', '时长(s)', '画面简述（最高优先级）', '画面描述（具象内容）', '景别', '景别说明', '镜头运动', '光线', '台词/旁白', '音效/配乐', '剪辑建议', '提示词']
  const rows = sb.shots.map(s => [
    s.no,
    s.duration,
    s.brief || deriveBriefFromVisual(s.description, sb.meta.hasCharacter),
    s.description,
    s.shotSize,
    SHOT_SIZE_SPECS[s.shotSize as ShotSize]?.frame || '',
    s.cameraMove,
    s.lighting,
    s.dialogue,
    s.audio,
    s.editingTip,
    s.prompt,
  ])
  return [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')
}

export function toJSON(sb: Storyboard): string {
  return JSON.stringify(sb, null, 2)
}

export function downloadText(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
