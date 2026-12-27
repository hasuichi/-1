// 无意义词汇净化与旁白画面证据链：
// 1) 清除剧本/分镜里的元叙述、抽象标签与空转套话，只保留镜框内可拍的具体动作、物件与空间关系；
// 2) 校验旁白是否锚定当前镜画面的具体证据，杜绝「三天后」「最早的记录」等无依据臆造。

import { extractNounPhrases, isConcreteNoun } from './wordClass'

// 纯元叙述/抽象空转分句：不对应任何可拍对象或物理动作，一律整句剔除
const MEANINGLESS_CLAUSE =
  /退路|去路出现变数|距离(?:仍在|继续|骤然)?收(?:窄|紧)|身后(?:出现紧逼的动静|距离)|代价|不可撤回|承担可见后果|两全|选择定义立场|选择定下结果|局面被推到|逼近临界点|必须做决定|必须决断|开始显性化|第一次办法失败|具体阻力|更深的阻碍|此路不通|受阻的痕迹|反馈暴露出|接受这种|接受这种直接跑法|按习惯摆弄|尚未察觉追逼|尚未意识到|尚未被解释|待解释的细节|值得追查的疑点|一条先前铺垫|开篇埋下|开篇偏差|此前铺垫|前一轮留下|前一轮折返|同一条因果|关键因果|因果在同一画面|获得明确解释|显出真实作用|取得|获得改变策略所需的认识|获得足够支撑|判断随之翻转|初步判断|问题收束为|结论获得|排除了偶然解释|得到有据回答|多知道了一条|比开篇多知道|比开篇|不再意味着同一件事|此刻只被看见|先于任何人表态|常态被建立|第一处物证|不再能被当作偶然|关联显露出来|对应关系更加明确|对应关系|关系完整显露|被遮挡的关联|可见对照|可辨对照|差别一眼可见|可辨的间距|留出可辨|尚无人处理的偏差|显出那一处不合手|不合手|未整理妥帖|形成可见|可见变化|可见回应|可见结果|状态改变|与开篇形成|前后状态可以对照|前后两次使用|与第一次相互印证|相互印证|第一次与目标发生接触|以真实形态进入|可比较的选项|抽象期待|可验证的对象|单一角度不足|足以证明稳定表现|决定体验的细部|收边与接缝的差别|没有回落|保持状态|按真实方式使用|连续使用中|最终比较|真实使用中|处于初始状态|停在惯常位置|恢复平静|归于新的平衡|带着已被理解|带着代价|以与开篇不同的状态|余味|留在画面里|留在画面中|落在画面里|屋脊与墙线|前后构成可辨的空间层次|的质感的结果|的异常变化|全片闭合|故事闭合|纪录闭合|以可见状态回应|所承诺的确定感|的分量|指向的意义|让事实收束|将就时|仍留在原来的位置|此刻的限制|限制了可用的选择|只能改换方式|被迫改变方向|被迫奔逃|从安稳|从泛泛观看|从空白观察|从外观比较|从推测|从个例|从单点|从犹豫|从从容|从轻率|从有余地|从紧逼|从盲目|从分散线索|从表层印象|从习以为常|从抽象|从初始|从看见|从误判|从弄清事实|从冲突爆发|从待解决|从吟|从跟随|从静到动|变化留下的|这一处不合|留下可辨|留下可见|说明此路|点破|交代信息|水镜|核心问题|核心物件|核心对象|核心行为|须落实|叙事关键词|节奏|张力|情绪价值|镜头|画面中心|观众与|观众此刻|观众还|对白点破|在阻力中完成改变|做出取舍|变化已经影响|第一次为|视角转到|贴近[^，；]{0,20}细看|关键部位|落在近处|并排停在[^\s，；]{0,20}被|边线彼此照应|占据画框|填满画框|填满画面|完整入画|自头部取至|手部与[^，；]{0,16}接触的局部|的一角贴近前景|落在开阔处|在光里渐次淡开|周围陈设顺着视线|材质与边沿的细微起伏|画面极限放大|表面的纹路与接缝|地平线横贯视野|取景[^，；]{0,18}|中层区域|动作在中途|同步给出回应|一处尚无人处理|留在画面边缘|该细节此刻只被看见|由此打破|问题收束|可验证的判断|结论获得足够支撑|此前的信息缺口|获得有据回答|展开，[^，；]{0,16}落在近处|第一眼所见|让观众先看见|先让观众|开始记录第一手痕迹|成为第一条证据|带着[^，；]{0,10}的痕迹|被推入行动|周围的光线在这一处收拢|画面收束于|画面集中于|在[^，；]{0,14}处收拢|新露出的一处细节|并排停在[^，；]{0,16}一侧|边线彼此照应|新露出|的做法在|相的这道做法|推入行|被推到最紧的一瞬|在远处位置清楚|占据整个画框|侧身处于中景|被观察并厘清真相|慢慢绕着|并肩停在|的中段|贴在一侧|位置清楚|前后层次分明|沿纵深分布|结构依次|层次清楚|陈设层次|像刚经历了一次靠近|终于落到了它身上|被带至|紧随其后停在|依次向纵深排布|露出下方[^，；]{0,20}的纹理|轮廓挨得比之前更近|这一下过后|距离再也回不到最初|局部细节清晰呈现|作为陪衬进入画框|衬着这一刻|组合关系|画面聚焦|在近景中紧密相邻|紧邻其侧|微微移位|距离再也回不到|的轮廓的局部|焦点聚焦|聚焦[^，；]{0,14}/

// 句中可安全剥离的抽象修饰（不破坏主动作）
const INLINE_NOISE =
  /(?:承接上一刻：|起始状态：|承接上镜[^：:]{0,12}的结果：|因此|由此)(?=[一-龥])/g

// 旁白无依据臆造：没有画面/剧情证据时禁止出现
export const UNSUPPORTED_NARRATION =
  /三天后|多年后|多年以后|次日|第二天|入夜前|隔了一季|天亮以后|同一天，傍晚|后来才知道|最早的记录|在那之前|此前一直|一直没被人动过|沿用至今|从那天起|此后|再没人动过|再没变过|这一处我特意|这一天比平时|这个点来的人不多|同样的情形，早些时候|同样的东西，做法不同|这种情形早有/

// 语义空转高频词：用于诊断「无意义词汇密度」，非一律删除
const EMPTY_WORDS =
  /这一处|那一处|状态|变化|顺序|位置|差别|后来|起初|直到|可见|可辨|从此|之后|之前|余下|边缘|半途|跟着|随之|同步|彼此|呼应|铺垫|偏差|痕迹|结果|结论|判断|认识|意义|分量|平衡|代价|退路|去路|关口|临界点/

export function meaninglessHits(text: string): string[] {
  const hits: string[] = []
  const clauses = splitClauses(text)
  for (const clause of clauses) {
    const m = clause.match(MEANINGLESS_CLAUSE)
    if (m) hits.push(m[0])
  }
  return Array.from(new Set(hits))
}

export function emptyWordCount(text: string): number {
  return (text.match(new RegExp(EMPTY_WORDS.source, 'g')) || []).length
}

function splitClauses(text: string): string[] {
  return (text || '')
    .split(/[；;]/)
    .flatMap(c => c.split(/[，,]/))
    .map(s => s.trim().replace(/^[。.:：、\s]+|[。.:：、\s]+$/g, ''))
    .filter(Boolean)
}

const STRONG_ACTION =
  /(?:拿起|放下|推开|拉住|合上|拧开|按住|挪|放|推|拉|翻|折|滴|刮|压|撑|倒|走近|退开|绕开|掀|夹|扫过|蹭出|搅散|露出|卡住|松开|剪断|扣上|打开|搁|摆|插|握|提|拎|擦|抹|盖|垫|绕|穿|系|别|拨|摸|摊|收|取|拆|装|点|熄|晃|沉|浮|滑|滚|裂|断|弯|翘|皱)/

// 判断一个分句是否承载具体可见信息：具体名词 + 明确动作，而非机位或抽象标签
function isConcreteClause(clause: string): boolean {
  if (!clause || clause.length < 6 || MEANINGLESS_CLAUSE.test(clause)) return false
  const nouns = extractNounPhrases(clause).filter(n => n.length >= 2 && isConcreteNoun(n))
  if (!nouns.length) return false
  return STRONG_ACTION.test(clause) || (nouns.length >= 2 && /(?:停|落|贴|靠|亮|响)/.test(clause))
}

// 机位词、空间泛称与抽象标签不得作为旁白的物件锚点
const NON_ANCHOR =
  /视角|取景|聚焦|近处|远处|局部|中层|上层|下层|前景|后景|背景|视野|接触处|关键|边缘|表面|一侧|另一侧|旁边|周围|四周|画面|画框|结果|变化|状态|顺序|位置|差别|动作|方式|做法|工序|细节|纹路|接缝|那一面|镜头|场景|现场|室内|轮廓|一道浅折|折痕处|组合关系|外面|里面|上面|下面|前边|后边|左边|右边|屋里|屋外|桌上|地上|封信|半截|一格|一枚|老钟表匠/

// 净化分句级空转：保留带具体名词与动作的 clauses，裁去纯抽象尾巴与句中元叙述前缀
export function purgeMeaningless(text: string): string {
  if (!text) return ''
  const cleaned = text.replace(INLINE_NOISE, '')
  const kept: string[] = []
  for (const clause of splitClauses(cleaned)) {
    if (!isConcreteClause(clause)) continue
    if (kept.some(prev => prev === clause || prev.includes(clause) || clause.includes(prev))) continue
    kept.push(clause)
  }
  // 若所有分句都被判为空转，尝试只裁去末尾抽象尾巴，保住主动作不丢
  if (!kept.length) {
    for (const clause of splitClauses(cleaned)) {
      if (MEANINGLESS_CLAUSE.test(clause)) continue
      const parts = clause.split(/[，,]/)
      while (parts.length > 1 && (!isConcreteClause(parts[parts.length - 1]) || MEANINGLESS_CLAUSE.test(parts[parts.length - 1]))) parts.pop()
      const tail = parts.join('，').trim()
      if (isConcreteClause(tail)) {
        kept.push(tail)
        break
      }
    }
  }
  return kept.join('，')
    .replace(/，{2,}|；{2,}/g, '，')
    .replace(/^[，,、；;\s]+|[，,、；;\s。]+$/g, '')
    .trim()
}

export interface ShotEvidence {
  brief: string
  description: string
}

// 提取当前镜画面的具体物件锚点（只取画面中真实出现的具象名词）
export function shotObjectAnchors(shot: ShotEvidence): string[] {
  const pool = `${shot.description}；${shot.brief}`
  return Array.from(new Set(
    extractNounPhrases(pool).filter(n =>
      n.length >= 2 && n.length <= 6 && isConcreteNoun(n) && !NON_ANCHOR.test(n) &&
      !/^(?:被|把|从|在|的|一|新|压|推|收|束|相|开|厘|观|看|核|顺|先|再|这|那|每|各|整|全|其|该)/.test(n) &&
      !/收束|推入|厘清|真相|相的|新露出|细节|做法|一道|一侧|边线|收拢|顺手/.test(n)
    )
  ))
}

// 旁白画面贴合度：必须锚定当前镜的具体名词，不得臆造时间/历史，不得照念画面，不得含无意义词
export function narrationFitsShot(line: string, shot: ShotEvidence): { ok: boolean; reason: string } {
  const body = line
    .replace(/^(?:台词|旁白|对白)\s*[：:]\s*/, '')
    .replace(/[「」“”"'.。！？、，,；;：:\s…—\-（）()]/g, '')
  if (!body || body.length < 5) return { ok: false, reason: '旁白过短' }
  if (UNSUPPORTED_NARRATION.test(body)) return { ok: false, reason: '无画面依据的时间或历史臆造' }
  if (meaninglessHits(body).length) return { ok: false, reason: '包含无意义元叙述' }
  const anchors = shotObjectAnchors(shot)
  if (!anchors.some(n => body.includes(n))) return { ok: false, reason: '未锚定当前镜具体物件' }
  // 整句照念拦截：与当前画面连续重合 8 字以上视为复述
  const pic = `${shot.description}${shot.brief}`.replace(/[^\u4e00-\u9fa5]/g, '')
  for (let len = Math.min(14, body.length); len >= 8; len--) {
    for (let i = 0; i <= body.length - len; i++) {
      if (pic.includes(body.slice(i, i + len))) return { ok: false, reason: '照念当前画面' }
    }
  }
  return { ok: true, reason: '' }
}
