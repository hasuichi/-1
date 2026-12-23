// 安全词黑名单：在此数组追加需要拦截的词即可扩充
export const SENSITIVE_WORDS: string[] = [
  '血腥',
  '色情',
  '淫秽',
  '暴力',
  '恐怖袭击',
  '炸弹',
  '枪支',
  '毒品',
  '自残',
  '自杀',
  '赌博',
  '诈骗',
  '洗钱',
  '仇恨',
  '歧视',
  '露骨',
  '虐待',
  '贩卖人口',
]

export interface SafetyResult {
  ok: boolean
  hit?: string
}

export function checkSensitive(input: string): SafetyResult {
  const normalized = input.toLowerCase().replace(/\s+/g, '')
  for (const word of SENSITIVE_WORDS) {
    if (normalized.includes(word.toLowerCase())) {
      return { ok: false, hit: word }
    }
  }
  return { ok: true }
}
