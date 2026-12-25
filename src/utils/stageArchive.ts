// 分阶段生成结果版本化存档：保留每次运行的阶段产物与版本号，方便对比和回滚。
// 仅写入浏览器 localStorage，不改界面交互；可通过导出的函数读取与回滚。

import type { StageName } from './stageSpec'

const ARCHIVE_KEY = 'storyboard_stage_archive_v1'
const MAX_RUNS = 20

export interface StageVersion {
  stage: StageName
  version: number
  strategy: string
  temperature: number
  reviewedScore: number | null
  rewritten: boolean
  payload: unknown
  createdAt: string
}

export interface StageRun {
  runId: string
  theme: string
  createdAt: string
  stages: StageVersion[]
}

export function loadStageArchive(): StageRun[] {
  try {
    const raw = localStorage.getItem(ARCHIVE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as StageRun[]) : []
  } catch {
    return []
  }
}

function saveStageArchive(runs: StageRun[]): void {
  try {
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify(runs.slice(0, MAX_RUNS)))
  } catch {
    // 隐私模式或配额不足时忽略存档失败，不影响生成主流程
  }
}

export function createStageRun(theme: string): StageRun {
  const run: StageRun = {
    runId: `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    theme,
    createdAt: new Date().toISOString(),
    stages: [],
  }
  saveStageArchive([run, ...loadStageArchive()])
  return run
}

export function appendStageVersion(
  runId: string,
  entry: Omit<StageVersion, 'version' | 'createdAt'>
): StageVersion {
  const runs = loadStageArchive()
  const run = runs.find(r => r.runId === runId)
  if (!run) {
    const created: StageVersion = { ...entry, version: 1, createdAt: new Date().toISOString() }
    saveStageArchive([{ runId, theme: '', createdAt: created.createdAt, stages: [created] }, ...runs])
    return created
  }
  const version = run.stages.filter(s => s.stage === entry.stage).length + 1
  const saved: StageVersion = { ...entry, version, createdAt: new Date().toISOString() }
  run.stages.push(saved)
  saveStageArchive(runs)
  return saved
}

export function getStageRun(runId: string): StageRun | undefined {
  return loadStageArchive().find(r => r.runId === runId)
}

// 回滚：返回某阶段指定版本的产物；version 省略时取该阶段最新版本
export function rollbackStageVersion(runId: string, stage: StageName, version?: number): unknown | null {
  const run = getStageRun(runId)
  if (!run) return null
  const matches = run.stages.filter(s => s.stage === stage)
  const found = version === undefined ? matches[matches.length - 1] : matches.find(s => s.version === version)
  return found ? found.payload : null
}
