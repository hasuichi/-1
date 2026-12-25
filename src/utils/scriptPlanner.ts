import type { GenerateParams, ShotSize } from '../types'
import { PERSON_TRACE_PATTERN, type Arc, type ThemeAnalysis } from './cinematography'
import { isConcreteNoun, isFixedObject, isLiquidOrSoftSurface } from './wordClass'
import {
  buildThemeSupplementPool, classifyKeywordAngle, deriveAnchoredKeywords, isElementRelevant, isNearDuplicate, splitKeywords,
  type KeywordAngle,
} from './suggestions'
import {
  analyzeElementRoles,
  auditScriptPlan,
  buildCausality,
  buildElementCoverage,
  buildInputSummary,
  composeThroughline,
  detectCategoryConflicts,
  listAssumptions,
  MAX_FIX_ROUNDS,
  MAX_ISSUES_PER_ROUND,
  parseThemeRules,
  TELLING_EMOTION,
  EMOTION_PREACHING,
  type ScriptAuditIssue,
  type ScriptRuleAudit,
} from './scriptRules'
import { sanitizeVisualDescription, visualSimilarity } from './visualSanity'
import { buildDramaticSpine, keywordUsage } from './narrativeSpine'
import type { ResearchBundle } from './scriptResearch'
import type { VideoCategoryProfile } from './videoCategories'
import {
  buildModelPolishPrompt,
  buildModelPrompt,
  parseModelScript,
  requestScriptFromModel,
  type ModelScript,
  type ScriptModelConfig,
} from './scriptModel'

export interface ScriptBeat {
  index: number
  arc: Arc
  stage: Stage
  duration: number
  scene: string
  subject: string
  focus: string
  supporting: string
  action: string
  effect: string
  cause: string
  goal: string
  consequence: string
  themeBeat: string
  keywordCue?: string
  spineDriven?: boolean
  variant: number
}

export interface ScriptAct {
  arc: Arc
  summary: string
}

export interface ScriptPlan {
  logline: string
  throughline: string
  source: 'local' | 'model'
  acts: ScriptAct[]
  beats: ScriptBeat[]
  ruleAudit?: ScriptRuleAudit
}

type Stage = 'establish' | 'approach' | 'engage' | 'confront' | 'settle'
type ObjectKind = 'fixed' | 'liquid' | 'movable'
type Mode = 'char' | 'nochar'

// 画面描述禁用词：模型输出与本地剧本均须遵守，确保只写镜框内可见的具象内容
const SCRIPT_FORBIDDEN =
  /运镜|机位|镜头|拍摄|推镜|拉镜|摇镜|跟拍|环绕|俯冲|光位|色温|逆光|侧光|布光|补光|光影|光照|曝光|调色|色调|影调|转场|特效|剪辑|旁白|台词|叙事|情绪|氛围|张力|节奏|美感|专业|贴合|视线引导|视觉隐喻|象征|隐喻|\{[^}]+\}/

const ARC_LABEL: Record<Arc, string> = {
  opening: '建置',
  development: '推进',
  climax: '高潮',
  ending: '收束',
}

// 按物件物理属性与叙事阶段选择动作，杜绝「推动固定建筑」「在积水表面压出刻痕」等不合理脚本
const ACTION_TEMPLATES: Record<Stage, Record<Mode, Record<ObjectKind, string[]>>> = {
  establish: {
    char: {
      movable: [
        '{subject}在{setting}入口停步，一手扶住{focus}的边缘，{core}位于其前方',
        '{subject}站在{setting}一侧，将{focus}摆在身前，{core}与{support}依次向后排开',
        '{subject}沿{setting}边缘进入，{support}握在手中，{focus}与{core}前后相望',
      ],
      fixed: [
        '{subject}在{setting}入口停步，站定在{focus}旁，{core}位于其前方',
        '{subject}沿{setting}走近，停在{focus}一侧，{support}留在近处，{core}在前方',
        '{subject}停在{setting}中段，背靠{focus}一侧，{support}与{core}沿纵深分布',
      ],
      liquid: [
        '{subject}在{setting}入口停步，停在{focus}旁，{focus}映出周围轮廓',
        '{subject}站在{setting}一侧，{focus}铺在脚边，{core}与{support}位于其后',
        '{subject}沿{setting}边缘走近，{support}提在手里，{focus}映出{subject}的倒影',
      ],
    },
    nochar: {
      movable: [
        '{focus}静置在{setting}入口近处，{core}在前方，{support}留在原位',
        '{setting}的入口与{core}相对，{focus}位于近处，{support}贴近地面',
        '{support}靠在{setting}一侧，{focus}摆在通道正中，{core}在纵深尽头',
      ],
      fixed: [
        '{focus}立于{setting}入口一侧，{core}在前方，{support}留在近处',
        '{setting}的入口结构完整可见，{focus}与{core}沿纵深依次排布',
        '{focus}与{support}分列{setting}两侧，{core}位于通道另一端',
      ],
      liquid: [
        '{focus}铺在{setting}入口的地面上，{core}在前方，{support}留在边缘',
        '{setting}入口一侧的{focus}映出{core}轮廓，{support}静置近旁',
        '{focus}沿着{setting}的地面延展，{support}靠近一侧，{core}映在水面里',
      ],
    },
  },
  approach: {
    char: {
      movable: [
        '{subject}沿{setting}向{core}走近半步，把{focus}带到{support}旁，{core}仍在正前方',
        '{subject}侧身向前移动一步，手扶{focus}靠近{core}，{support}留在身后',
        '{subject}绕过{support}向前半步，将{focus}提至身前，{core}的距离明显缩短',
      ],
      fixed: [
        '{subject}沿{setting}向{core}走近半步，经过{focus}时侧身让出通道，{support}留在原位',
        '{subject}朝{core}迈出一步，停在{focus}与{support}之间，{focus}保持原位',
        '{subject}贴着{focus}一侧向前挪步，手里拿着{support}，{core}位于前方',
      ],
      liquid: [
        '{subject}沿{setting}向{core}走近半步，把{support}放到{focus}边缘，{core}仍在正前方',
        '{subject}靠近{focus}边缘停下，手中拎着{support}，{core}位于前方',
        '{subject}绕过{focus}外沿半步，{support}放在岸边，{core}仍在视线正前方',
      ],
    },
    nochar: {
      movable: [
        '{focus}沿{setting}向{core}移近一段，{support}留在原位，{core}位置未变',
        '{focus}与{support}在{setting}中形成新的并列关系，{core}仍在前方',
        '{support}先挪到通道一侧，{focus}沿地面顺势向前移动半步距离',
      ],
      fixed: [
        '{focus}在{setting}中保持原位，{support}沿地面靠近{core}，前后间距收窄',
        '{focus}与{core}位置均未变化，{support}向{core}一侧挪近半步距离',
        '{support}顺着{setting}的边缘滑近{core}，{focus}与{core}仍各在原位',
      ],
      liquid: [
        '{focus}的波纹沿{setting}向{core}方向扩散，{support}停在边缘未动',
        '{focus}映出{core}与{support}的轮廓，{support}沿边缘靠近{core}',
        '{support}贴着{focus}边缘挪近半步，水面映出的{core}轮廓随之晃动',
      ],
    },
  },
  engage: {
    char: {
      movable: [
        '{subject}俯身将{focus}挪到{core}近旁，{support}被放在其侧，地面露出原先遮住的痕迹',
        '{subject}双手调整{focus}的位置，使其贴近{support}，{core}在侧后方',
        '{subject}把{support}垫在{focus}下方，轻轻转动{focus}使其朝向{core}',
      ],
      fixed: [
        '{subject}停在{focus}旁俯身查看，把{support}移到{core}近旁，{focus}保持原位',
        '{subject}扶住{support}靠向{core}，{focus}在原处未动，二者间距收窄',
        '{subject}一手抵住{focus}边缘站稳，另一手把{support}摆到{core}一侧',
      ],
      liquid: [
        '{subject}蹲在{focus}旁，把{support}沿边缘轻放，{focus}泛起一圈细密涟漪',
        '{subject}俯身靠近{focus}，将{support}放在岸边，{core}位于侧后方',
        '{subject}把{support}在{focus}边缘轻点一下，水面散开细密波纹',
      ],
    },
    nochar: {
      movable: [
        '{focus}挪至{core}近旁，{support}随之改变位置，地面露出原先遮住的纹理',
        '{focus}与{support}的前后顺序发生调换，{core}仍留在原处',
        '{support}被带至{core}侧后方，{focus}紧随其后停在{setting}中段',
      ],
      fixed: [
        '{focus}维持原位，{support}移至{core}近旁，{setting}中的间距较前镜收窄',
        '{focus}与{core}保持原位置，{support}沿地面挪到两者之间',
        '{support}停在{core}正侧方，{focus}与{core}的位置依旧未变',
      ],
      liquid: [
        '{focus}的水面映出{core}与{support}的轮廓，{support}停在边缘未动',
        '{focus}表面泛起细密波纹，{support}紧贴边缘，{core}的位置未变',
        '{support}的倒影落在{focus}上，{core}的轮廓在水面轻轻晃动',
      ],
    },
  },
  confront: {
    char: {
      movable: [
        '{subject}双手把{focus}推至{core}正前方，{focus}与{core}紧紧相接，{support}紧贴一侧',
        '{subject}俯身将{focus}与{core}并拢，{support}停在一侧，边缘彼此紧邻',
        '{subject}把{support}抵在{focus}后方，用力将{focus}送到{core}跟前',
      ],
      fixed: [
        '{subject}抬手扶住{focus}边缘稳住身形，将{support}抵在{core}旁，{focus}保持原位',
        '{subject}站定在{focus}旁，把{support}推至{core}近旁，{focus}与{core}间距收至最短',
        '{subject}扶着{focus}守住位置，另一只手将{support}紧紧压向{core}一侧',
      ],
      liquid: [
        '{subject}把{support}轻放在{focus}边缘，{focus}表面涟漪向外扩散，{core}静立一旁',
        '{subject}俯身靠近{focus}，将{support}贴近岸边，{core}与{support}隔水相对',
        '{subject}把{support}在{focus}边沿轻轻一搁，涟漪一圈圈推到{core}跟前',
      ],
    },
    nochar: {
      movable: [
        '{focus}移至{core}正前方并紧紧相接，{support}停在一侧，{setting}中的间距收至最短',
        '{focus}与{core}在{setting}中央并列，{support}紧贴其侧，物件的间距骤然收窄',
        '{support}抵住{focus}后侧，{focus}顺势靠到{core}边缘，三者聚在一处',
      ],
      fixed: [
        '{focus}与{core}在原位相对，{support}滑至两者之间，{setting}中的间距收至最短',
        '{focus}与{core}的位置均未改变，{support}紧贴{core}一侧停住',
        '{support}停在{focus}与{core}之间，三者的边缘几乎连成一线',
      ],
      liquid: [
        '{focus}的涟漪扩散至{core}边缘，{support}停在近旁，{setting}中的间距收至最短',
        '{focus}的水面映出{core}与{support}紧邻的轮廓，波纹沿边缘散开',
        '{support}紧贴{focus}边缘，{core}的倒影与{support}的轮廓在水面相接',
      ],
    },
  },
  settle: {
    char: {
      movable: [
        '{subject}放缓动作，把{focus}轻轻放回{core}旁，{support}归位到一侧，双手收回',
        '{subject}将{focus}与{support}依次安置妥当，退后半步，{core}留在原处',
        '{subject}把{support}先放回原处，再将{focus}贴着{core}放稳，站直身体',
      ],
      fixed: [
        '{subject}放缓动作，把{support}放回{core}旁，退后半步靠在{focus}侧，{focus}保持原位',
        '{subject}将{support}归位到{core}一侧，站直身体，{focus}与{core}均在原位',
        '{subject}松开扶住{focus}的手，把{support}放到{core}近旁，安静退后一步',
      ],
      liquid: [
        '{subject}放缓动作，将{support}从{focus}边缘收回，{focus}的涟漪渐渐平复',
        '{subject}退后半步，{support}离岸放稳，{focus}水面恢复平整，{core}留在原处',
        '{subject}把{support}提离{focus}边缘，水面映出的{core}轮廓重新安静下来',
      ],
    },
    nochar: {
      movable: [
        '{focus}安稳停在{core}旁，{support}退至边缘，{setting}中的物件各归其位',
        '{focus}与{core}保持平稳间距，{support}静置一旁，{setting}留出大片空白',
        '{support}先退回原位，{focus}随后贴着{core}停稳，{setting}重新疏朗',
      ],
      fixed: [
        '{focus}与原位保持一致，{support}停在{core}侧后方，{setting}留出大片空白',
        '{focus}与{core}各在原地，{support}退至边缘，{setting}的空间重新疏朗',
        '{support}安静停在{core}一侧，{focus}与{core}的位置自始至终未变',
      ],
      liquid: [
        '{focus}的涟漪平复，映出{core}与{support}的静止轮廓，{setting}归于平稳',
        '{focus}水面恢复平整，{core}与{support}的倒影停在原位，{setting}留出空白',
        '{support}离开岸边后，{focus}上的波纹慢慢散尽，{core}的倒影清晰不动',
      ],
    },
  },
}

const EFFECT_TEMPLATES: Record<Stage, Record<ObjectKind, string[]>> = {
  establish: {
    movable: [
      '{focus}的边角与{support}的间距清楚，{core}在{setting}中位置明确',
      '{focus}表面可见边角与接缝，{core}与{support}前后分明',
      '{focus}与{support}一前一后停在{setting}中，{core}位于纵深方向',
    ],
    fixed: [
      '{focus}的边角与{setting}的纵深结构分明，{core}位置未变',
      '{focus}保持原位，{support}与{core}的间距清楚',
      '{focus}与{core}沿{setting}静静相对，{support}停在近处地面',
    ],
    liquid: [
      '{focus}映出{setting}的轮廓，水面细纹清晰，{core}位置未变',
      '{focus}表面平静，{support}与{core}的倒影轮廓分明',
      '{focus}的水面映出远处结构，{support}在边缘留下浅浅暗影',
    ],
  },
  approach: {
    movable: [
      '{focus}在地面留下浅浅的挪动痕迹，{core}与{focus}的间距缩小',
      '{focus}与{support}的位置较前镜改变，{core}仍在原位',
      '{focus}沿地面留下的拖痕朝向{core}，{support}的位置也已变化',
    ],
    fixed: [
      '{focus}位置未变，{support}与{core}的间距缩小',
      '{focus}与{core}保持原位，{support}的影子沿地面移近',
      '{focus}依然立在{setting}原处，{support}与{core}的直线距离收窄',
    ],
    liquid: [
      '{focus}表面波纹向外扩散，{support}与{core}的轮廓映在水面',
      '{focus}映出{support}靠近的轮廓，水面细纹缓缓散开',
      '{focus}的涟漪一圈圈向{core}方向推去，{support}停在岸边',
    ],
  },
  engage: {
    movable: [
      '{focus}挪动后露出下方原先遮住的纹理，{support}的位置较前镜改变',
      '{focus}与{support}的接触边缘分明，{core}位置未变',
      '{focus}底面原先压住的地面纹理显露出来，{support}紧贴其侧',
    ],
    fixed: [
      '{support}在{setting}地面留下浅痕，{focus}依然立在原位',
      '{focus}保持原位，{support}与{core}的间距进一步收窄',
      '{focus}与{core}均未移动，只有{support}在地面上改变了位置',
    ],
    liquid: [
      '{focus}表面泛起细密涟漪，映出的{core}轮廓随水面轻微晃动',
      '{focus}水面映出{support}的边缘轮廓，波纹沿岸边散开',
      '{support}入水处荡开一圈细纹，{core}的倒影在水面轻轻起伏',
    ],
  },
  confront: {
    movable: [
      '{focus}与{core}紧紧相接，接触处可见细微压痕，{support}紧贴一侧',
      '{focus}与{core}的间距收至最短，{support}停在一侧',
      '{focus}正面抵住{core}，{support}挤在侧边，三者几乎连成一体',
    ],
    fixed: [
      '{focus}保持原位，{support}与{core}的间距收至最短，接触边缘分明',
      '{focus}与{core}位置未变，{support}紧贴{core}一侧停住',
      '{focus}依然立在{setting}原处，{support}与{core}的边沿几乎相接',
    ],
    liquid: [
      '{focus}的涟漪扩散到{core}边缘，{support}停在近旁，水面映出轮廓',
      '{focus}的水面映出{core}与{support}紧邻的轮廓，波纹向外散开',
      '{focus}在{support}与{core}之间荡开细密水纹，倒影彼此相接',
    ],
  },
  settle: {
    movable: [
      '{focus}与{core}保持平稳间距，{support}的表面痕迹清晰可辨',
      '{focus}与{support}各归其位，{setting}留出大片空白',
      '{focus}停在{core}一侧不再移动，{support}安静留在边缘',
    ],
    fixed: [
      '{focus}与{core}各在原位，{support}的表面留下浅痕',
      '{focus}保持原位，{support}与{core}位置固定，{setting}留出空白',
      '{focus}与{core}始终未动，{support}停稳后{setting}恢复安静',
    ],
    liquid: [
      '{focus}水面恢复平整，{core}与{support}的倒影静止不动',
      '{focus}的涟漪归于平静，{core}与{support}的轮廓映在水面',
      '{focus}上的细纹慢慢散尽，{core}与{support}的倒影清晰停住',
    ],
  },
}

const SHORT_EFFECT: Record<ObjectKind, string> = {
  movable: '{focus}与{core}的间距清楚，{support}位于一侧',
  fixed: '{focus}保持原位，{support}与{core}位置分明',
  liquid: '{focus}表面泛起细密涟漪，映出{core}轮廓',
}

const GOAL_BY_STAGE: Record<Stage, string> = {
  establish: '在{setting}中确立{core}与{focus}的位置关系',
  approach: '沿{action}向{core}推进，缩短{focus}与{core}的距离',
  engage: '使{focus}与{support}发生可见的位置变化，为关键交汇铺路',
  confront: '让{focus}与{core}在{setting}中完成正面交汇',
  settle: '将{focus}与{support}安置妥当，使{action}的结果落定',
}

const RESULT_BY_STAGE: Record<Stage, string> = {
  establish: '{focus}停在{setting}里，边缘沾着一点刚落下的光',
  approach: '{focus}与{core}之间近了一寸，余下的空隙更显分明',
  engage: '{focus}与{support}挨得更近，一处浅痕悄悄露出',
  confront: '{focus}与{core}终于处在同一片光里，再没有退让的余地',
  settle: '{focus}与{core}各自安稳，{action}留下的细痕还在原处',
}

// 四幕剧情骨架：明确每幕要发生的事件，保证剧本有起承转合与因果递进
const ACT_EVENT: Record<Arc, { char: string; nochar: string }> = {
  opening: {
    char: '在{setting}中确认{core}的位置，{subject}由外向内靠近，{action}的起点由此显现',
    nochar: '{setting}的入口与{core}的相对位置先被交代，{focus}留在近处，{action}的起点埋在陈设之间',
  },
  development: {
    char: '{subject}围绕{core}逐步推进{action}，先接近{focus}，再与{support}发生接触，线索层层叠加',
    nochar: '围绕{core}的{action}沿{setting}逐步展开，{focus}与{support}的前后位置发生变化，线索依次显露',
  },
  climax: {
    char: '{subject}在{core}处正面推动{action}，直接作用于{focus}，{support}紧邻其侧，冲突抵达最紧绷处',
    nochar: '{core}与{focus}在画面中心骤然交汇，{support}随之移位，{action}在{setting}中抵达最紧绷的状态',
  },
  ending: {
    char: '{subject}放缓动作，将{focus}安置回{core}旁，{action}落定，{setting}回到安静',
    nochar: '{focus}与{support}各归其位，{core}留在{setting}原处，{action}的痕迹沉淀在物件表面',
  },
}

// 景别取景骨架：每级 2 套变体轮换，规定镜框范围与主体占比，措辞确定不模糊
const FRAME_BY_SIZE: Record<ShotSize, { char: string[]; nochar: string[] }> = {
  大远景: {
    char: [
      '{setting}铺满整个画幅，地平线横贯视野，{subject}是远处路径尽头一个极小的人形',
      '从高处俯瞰{setting}全貌，{subject}沿远处道路前行，{focus}在近处作为尺度参照',
    ],
    nochar: [
      '{setting}铺满整个画幅，地平线横贯视野，{focus}与{support}仅作为远处微小的尺度参照',
      '从高处俯瞰{setting}全貌，{focus}与{support}分列两侧，纵深关系清晰',
    ],
  },
  远景: {
    char: [
      '{setting}完整展开，{subject}立于画面中约占五分之一高度，{focus}位于前景',
      '{subject}沿{setting}边缘行进，{focus}靠近前景，{support}在中景依次排开',
    ],
    nochar: [
      '{setting}完整展开，{focus}与{support}位于中远处，地物前后层次分明',
      '{focus}靠近前景，{support}与{setting}的远景结构沿纵深依次排布',
    ],
  },
  全景: {
    char: [
      '{subject}从头到脚完整入画，立于{setting}之中，{focus}与{support}分布四周',
      '完整的{setting}包裹着{subject}全身，{focus}在右侧前景，{support}在左侧中景',
    ],
    nochar: [
      '{setting}的整体空间完整入画，{focus}与{support}居于画面中心，地面与上方空间均保留',
      '画面容纳{setting}全貌，{focus}横贯中部，{support}与另一物件形成前后呼应',
    ],
  },
  中全景: {
    char: [
      '{subject}自头部取至膝盖入画，{focus}在身旁，{setting}构成身后完整空间',
      '画面取至{subject}膝部，{support}立于前景一角，{focus}与{setting}连成纵深',
    ],
    nochar: [
      '取景{setting}的中层区域，{focus}与{support}并列为主体，前后位置关系清晰',
      '{focus}立于前景，{support}与{setting}的中段结构依次向纵深排布',
    ],
  },
  中景: {
    char: [
      '{subject}自头部取至腰部，{focus}位于画面一侧，{support}在其侧后方',
      '画面聚焦{subject}腰部以上，{focus}摆在近处台面，{support}从侧后方进入画框',
    ],
    nochar: [
      '画面集中于{focus}的中等范围，{support}位于一侧前景，{setting}的局部结构清晰',
      '{focus}居于中景中心，{support}位于其侧后方，{setting}的局部构件清晰可辨',
    ],
  },
  中近景: {
    char: [
      '{subject}自头部取至胸部，肩线与双手完整入画，{focus}紧贴身前',
      '画面取至{subject}胸口，{focus}紧贴身前，{support}留在背景中',
    ],
    nochar: [
      '画面聚焦{focus}的主体部分，{support}斜靠其侧，{setting}的材质与形状清晰',
      '{focus}填满中近景主体，{support}紧邻其旁，边缘与表面纹理一同入框',
    ],
  },
  近景: {
    char: [
      '{subject}肩部以上填满画面，面部五官与手部清晰可辨，{focus}的一角贴近前景',
      '画面集中于{subject}肩部以上，{focus}贴近前景，{support}作为背景细节',
    ],
    nochar: [
      '画面被{focus}填满，{support}的边缘与表面纹理占据视觉中心',
      '{focus}与{support}在近景中紧密相邻，局部起伏与纹理清晰呈现',
    ],
  },
  特写: {
    char: [
      '{subject}的手部与{focus}接触的局部填满画框，指节与物件表面质感分明',
      '{subject}的手指扣住{focus}边缘，表面纹理在画框内纤毫可辨',
    ],
    nochar: [
      '画面收束于{focus}与{support}相接的局部，表面纹理、边缘与形状清晰呈现',
      '特写聚焦{focus}的一处局部，{support}的边缘作为陪衬进入画框',
    ],
  },
  大特写: {
    char: [
      '画面仅剩{subject}指尖与{focus}边缘接触的一瞬，表面纹路与颗粒清晰可辨',
      '极限放大{subject}手指与{focus}边缘接触的局部，表面纹路分明',
    ],
    nochar: [
      '画面极限放大{focus}表面的纹路与接缝，{support}的细部在边缘若隐若现',
      '画面收束于{focus}表面一处刻痕或颗粒，{support}的轮廓留在景深边缘',
    ],
  },
}

function hashText(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

function fillBeatText(
  template: string,
  analysis: ThemeAnalysis,
  focus: string,
  supporting: string,
  subject?: string
): string {
  let safe = template
  if (focus === analysis.coreObject) {
    safe = safe
      .replace(/\{focus\}与\{core\}/g, '{focus}本身')
      .replace(/\{core\}与\{focus\}/g, '{core}本身')
      .replace(/\{focus\}和\{core\}/g, '{focus}本身')
      .replace(/\{core\}和\{focus\}/g, '{core}本身')
  }
  return safe
    .replace(/\{setting\}/g, analysis.setting)
    .replace(/\{detail\}/g, analysis.detail)
    .replace(/\{core\}/g, analysis.coreObject)
    .replace(/\{action\}/g, analysis.coreAction)
    .replace(/\{subject\}/g, subject || analysis.subjectLook)
    .replace(/\{focus\}/g, focus)
    .replace(/\{support\}/g, supporting)
}

function stageOf(arc: Arc, progress: number): Stage {
  if (arc === 'opening') return 'establish'
  if (arc === 'development') return progress < 0.4 ? 'approach' : 'engage'
  if (arc === 'climax') return 'confront'
  return 'settle'
}

function objectKind(item: string): ObjectKind {
  if (isFixedObject(item)) return 'fixed'
  if (isLiquidOrSoftSurface(item)) return 'liquid'
  return 'movable'
}

// 不重复焦点序列：核心对象锚定开篇与高潮，其余按优先级轮转且近 3 镜不重复
function buildFocusSequence(
  items: string[],
  coreObject: string,
  count: number,
  seed: number
): { focus: string[]; supporting: string[] } {
  const distinct: string[] = []
  items.filter(item => item !== coreObject && isConcreteNoun(item)).forEach(item => {
    if (!isNearDuplicate(item, [coreObject, ...distinct])) distinct.push(item)
  })
  const ordered = distinct.length ? distinct : [coreObject]
  const focus: string[] = []
  const supporting: string[] = []
  // 焦点始终与核心对象区分：核心对象由 {core} 占位贯穿全片，避免「X 与 X」这类无意义重复
  // 顺序轮转覆盖全部元素，使每镜平均对应一个元素；池不足时才按近 3 镜避重逻辑复用
  const coreIdx = Math.min(count - 1, Math.max(0, Math.floor(count * 0.7)))
  let cursor = seed % ordered.length

  for (let i = 0; i < count; i++) {
    const recent = focus.slice(-Math.min(3, Math.max(1, ordered.length - 1)))
    let chosen = ordered[cursor]
    for (let tries = 0; tries < ordered.length && (recent.includes(chosen) || (i === coreIdx && chosen === ordered[0])); tries++) {
      cursor = (cursor + 1) % ordered.length
      chosen = ordered[cursor]
    }
    cursor = (cursor + 1) % ordered.length
    focus.push(chosen)

    // 陪衬物件优先选可移动物件，避免「把石阶/积水移到别处」这类不合理动作
    const movable = ordered.filter(x => x !== chosen && x !== focus[i - 1] && !isFixedObject(x) && !isLiquidOrSoftSurface(x))
    const supportPool = movable.length
      ? movable
      : ordered.filter(x => x !== chosen && x !== focus[i - 1])
    const candidates = supportPool.length ? supportPool : items.filter(x => x !== chosen)
    supporting.push(candidates.length ? candidates[(seed + i * 2 + 1) % candidates.length] : chosen)
  }
  return { focus, supporting }
}

// 按叙事阶段、物件属性、单镜时长生成自洽的逐镜事件
function generateBeat(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  index: number,
  count: number,
  arc: Arc,
  duration: number,
  focus: string,
  supporting: string,
  prev?: ScriptBeat,
  seed = 1
): ScriptBeat {
  const hasCharacter = params.hasCharacter ?? true
  const mode: Mode = hasCharacter ? 'char' : 'nochar'
  const progress = count === 1 ? 0 : index / (count - 1)
  const stage = stageOf(arc, progress)
  const kind = objectKind(focus)
  const compact = duration <= 3
  const rich = duration >= 8
  const subject = hasCharacter ? analysis.subjectLook : ''

  const actionList = ACTION_TEMPLATES[stage][mode][kind]
  const effectList = EFFECT_TEMPLATES[stage][kind]
  const actionTpl = actionList[(index + (seed % 2)) % actionList.length]
  const effectTpl = compact ? SHORT_EFFECT[kind] : effectList[(index + 1 + (seed % 2)) % effectList.length]
  const action = fillBeatText(actionTpl, analysis, focus, supporting, subject)
  const effect = fillBeatText(effectTpl, analysis, focus, supporting, subject)
  const goal = fillBeatText(GOAL_BY_STAGE[stage], analysis, focus, supporting, subject)
  const consequence = fillBeatText(RESULT_BY_STAGE[stage], analysis, focus, supporting, subject)
  const cause = index === 0 || !prev
    ? `开篇在${analysis.setting}中确立${focus}与${analysis.coreObject}的位置`
    : `承接上镜${prev.focus}的结果：${prev.consequence}`
  // 主题落实句只在时长充裕或 action/effect 尚未覆盖核心对象与行为时补入，避免同一句反复堆砌
  const body = `${action}${effect}`
  const themeBeat = (!body.includes(analysis.coreObject) || !body.includes(analysis.coreAction))
    ? `${analysis.coreObject}在${analysis.setting}中保持原位，围绕${analysis.coreAction}的动作在${focus}旁继续`
    : rich ? `${analysis.coreObject}与${focus}的相对位置沿${analysis.coreAction}较前镜发生变化` : ''

  return {
    index,
    arc,
    stage,
    duration,
    scene: analysis.setting,
    subject,
    focus,
    supporting,
    action,
    effect,
    cause,
    goal,
    consequence,
    themeBeat,
    variant: (seed + index * 7) % 2,
  }
}

// 静默生成内部剧本：先确立四幕剧情与逐镜事件，再交由引擎拆解成分镜
// 本地剧本的文学润色：把模板化的空间测量词换成有画面感的白描，不新增设定、不违反物理约束
const LITERARY_LOCAL: Array<[RegExp, string]> = [
  [/间距清楚/g, '隔着一段安静距离'],
  [/保持平稳间距/g, '各留着分寸'],
  [/位置明确|位置未变/g, '停在原处'],
  [/前后分明|层次分明|前后层次分明/g, '前后错落'],
  [/边角与接缝/g, '边角磨出的浅痕'],
  [/清晰可辨|清晰可见/g, '在光里显出轮廓'],
  [/位置关系/g, '相对位置'],
  [/空间关系完整可见/g, ''],
  [/一览无余/g, '尽收眼底'],
]
function polishLocalText(text: string): string {
  return LITERARY_LOCAL.reduce((t, [re, rep]) => t.replace(re, rep), text)
    .replace(/[，,]{2,}/g, '，').replace(/^，|，$/g, '').trim()
}
function polishLocalBeat(beat: ScriptBeat): ScriptBeat {
  return {
    ...beat,
    action: polishLocalText(beat.action),
    effect: polishLocalText(beat.effect),
    cause: polishLocalText(beat.cause),
    goal: polishLocalText(beat.goal),
    consequence: polishLocalText(beat.consequence),
    themeBeat: polishLocalText(beat.themeBeat),
  }
}

export function buildScriptPlan(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile,
  count: number,
  arcs: Arc[],
  selected: string[],
  researchNouns: string[] = [],
  durations?: number[]
): ScriptPlan {
  const hasCharacter = params.hasCharacter ?? true
  const seed = hashText(`${params.theme}|${params.specificContent || ''}|${count}|${params.style}|${params.videoCategory || ''}`) + (params.generationSeed || 0)
  const supplement = buildThemeSupplementPool(params.theme, analysis, hasCharacter)
  // 关键词不限名词：具象物件进入焦点/陪衬池；动作、情绪与氛围词只作为剧情线索写入主线
  const { objects: objectKeywords, narratives: narrativeKeywords } = splitKeywords(selected)
  const trusted = Array.from(new Set([...objectKeywords, ...(params.extraItems || [])]))
  const userAnchored = [...analysis.specificItems, ...trusted]
  const autoPool = [...researchNouns, ...analysis.props, ...supplement]
    .filter(item => isElementRelevant(item, analysis, hasCharacter))
  const items = Array.from(new Set([...userAnchored, ...autoPool]))
    .filter(item => isConcreteNoun(item) && (hasCharacter || !PERSON_TRACE_PATTERN.test(item)))
  // 兜底只使用主题自身物件，绝不从泛化词库塞入与主题无关的元素
  const safeItems = items.length ? items : [analysis.coreObject].filter(isConcreteNoun)
  const sequence = buildFocusSequence(safeItems, analysis.coreObject, count, seed)
  const timeList = durations && durations.length === count ? durations : Array.from({ length: count }, () => 4)

  // 戏剧骨架：以主题矛盾驱动「目标 → 阻力 → 动作 → 结果 → 新变化」，单关键词也能形成完整因果链
  const spine = buildDramaticSpine(params, analysis, count, arcs, selected)

  const logline = `围绕「${params.theme}」，核心矛盾：${spine.premise}；隐含命题：${spine.question}；${analysis.coreObject}在${analysis.setting}中${analysis.coreAction}` +
    (analysis.specificContent ? `；具体内容要求：${analysis.specificContent}` : '') +
    (narrativeKeywords.length ? `；叙事关键词（融入动作、情绪与画面基调，不作物件名）：${narrativeKeywords.join('、')}` : '') +
    `；叙事结构遵循「${category.label}」：${category.structureHint}`

  const acts: ScriptAct[] = (['opening', 'development', 'climax', 'ending'] as Arc[]).map(arc => {
    const event = ACT_EVENT[arc][hasCharacter ? 'char' : 'nochar']
    let summary = fillBeatText(event, analysis, sequence.focus[0] || analysis.coreObject, sequence.supporting[0] || safeItems[0])
    if (analysis.specificContent) summary += `；须落实：${analysis.specificContent}`
    return { arc, summary }
  })

  const beats: ScriptBeat[] = arcs.map((arc, i) => {
    const base = polishLocalBeat(
      generateBeat(params, analysis, i, count, arc, timeList[i], sequence.focus[i], sequence.supporting[i], undefined, seed)
    )
    const dramatic = spine.beats[i]
    if (!dramatic) return base
    return polishLocalBeat({
      ...base,
      focus: dramatic.focus,
      supporting: dramatic.supporting,
      action: dramatic.action,
      effect: dramatic.effect,
      cause: dramatic.cause,
      goal: dramatic.goal,
      consequence: dramatic.consequence,
      themeBeat: dramatic.themeBeat,
      keywordCue: dramatic.keywordUse || undefined,
      spineDriven: true,
    })
  })

  const throughline = `起：${acts[0].summary}；承：${acts[1].summary}；转：${acts[2].summary}；合：${acts[3].summary}`
  const validated = validateScriptPlan({ logline, throughline, source: 'local', acts, beats }, analysis, selected, params)
  return attachRuleAudit(validated, analysis, params, selected, category.label)
}

// 按「整理输入 → 解析主题 → 分析元素 → 建立主线 → 梳理因果」建立剧本规则审计
function attachRuleAudit(
  plan: ScriptPlan,
  analysis: ThemeAnalysis,
  params: GenerateParams,
  selected: string[],
  categoryLabel: string,
  extra?: Partial<ScriptRuleAudit>
): ScriptPlan {
  const theme = parseThemeRules(analysis, params)
  const elements = analyzeElementRoles(selected, analysis, params, plan.beats.length)
  const throughline = composeThroughline(plan, analysis, params)
  const causality = buildCausality(plan, analysis)
  const { pool: elementPool, coverage: elementCoverage } = buildElementCoverage(plan, analysis)
  return {
    ...plan,
    throughline: throughline.join('；'),
    ruleAudit: {
      inputSummary: buildInputSummary(params, analysis, categoryLabel, selected),
      assumptions: listAssumptions(params, analysis, categoryLabel),
      ...theme,
      elements,
      elementPool,
      elementCoverage,
      throughline,
      causality,
      issues: [],
      rounds: 0,
      conflicts: detectCategoryConflicts(params, analysis, categoryLabel),
      ...extra,
    },
  }
}

// 剧本级自检：保证主题核心贯穿、因果成链、选中事物必现且无人物模式净化，失败则整镜重生成
function validateScriptPlan(
  plan: ScriptPlan,
  analysis: ThemeAnalysis,
  selected: string[],
  params: GenerateParams
): ScriptPlan {
  const hasCharacter = params.hasCharacter ?? true
  const beats: ScriptBeat[] = []
  plan.beats.forEach((beat, i) => {
    let next = beat
    if (!next.focus || !isConcreteNoun(next.focus) || (!hasCharacter && PERSON_TRACE_PATTERN.test(next.focus))) {
      next = { ...next, focus: analysis.coreObject || analysis.props[0] || analysis.subject.slice(0, 6) }
    }
    if (!isConcreteNoun(next.supporting) || next.supporting === next.focus || (!hasCharacter && PERSON_TRACE_PATTERN.test(next.supporting))) {
      const alt = analysis.props.find(p => isConcreteNoun(p) && p !== next.focus && (hasCharacter || !PERSON_TRACE_PATTERN.test(p)))
      next = { ...next, supporting: alt || next.focus, variant: next.variant + 1 }
    }
    if (SCRIPT_FORBIDDEN.test(`${next.action}${next.effect}${next.themeBeat}`) ||
        (!hasCharacter && PERSON_TRACE_PATTERN.test(`${next.action}${next.effect}${next.themeBeat}`)) ||
        !next.cause.includes(next.focus)) {
      // 文本不合规或因果断裂时，按该镜状态整镜重写，而不是局部拼接
      next = regenerateBeat(next, analysis, params, i > 0 ? beats[i - 1] : undefined, next.variant + 1)
    }
    beats.push(next)
  })

  placeSelectedItems(beats, selected, analysis, params)
  return { ...plan, beats: applyKeywordCues(beats, selected, analysis, params) }
}

// 按关键词角度转成具体、可入画、不违反物理与剧本规则的逐镜句段，确保以正确形式体现在剧本中
// 情绪/氛围类一律转为间距、留白、停驻与疏密等可见细节，不直接写「感到…」或抽象标签
function keywordCueClause(
  term: string,
  angle: KeywordAngle,
  beat: ScriptBeat,
  analysis: ThemeAnalysis,
  hasCharacter: boolean
): string {
  if (SCRIPT_FORBIDDEN.test(term)) return ''
  void angle
  return keywordUsage(term, beat.focus, beat.supporting, analysis, hasCharacter, beat.index, '轻轻挪动')
}

// 全部已选关键词按角度逐镜落位：先保证每个关键词至少有一镜承接，再按镜数轮转补充，
// 并把句段写入剧本 effect，使审计、画面简述、画面描述与文生图提示词链路一致
function applyKeywordCues(
  beats: ScriptBeat[],
  selected: string[],
  analysis: ThemeAnalysis,
  params: GenerateParams
): ScriptBeat[] {
  const cues = Array.from(new Set(selected.map(s => s.trim()).filter(Boolean)))
    .map(term => ({ term, angle: classifyKeywordAngle(term) }))
    .filter(c => !SCRIPT_FORBIDDEN.test(c.term))
  if (!cues.length || !beats.length) return beats
  const hasCharacter = params.hasCharacter ?? true
  const out = beats.map(b => ({ ...b }))
  const allScriptText = () => out.map(b => `${b.focus}${b.supporting}${b.action}${b.effect}${b.keywordCue || ''}`).join('；')

  // 物件类关键词若已进入焦点/陪衬池则无需重复写入句段
  const actionable = cues.filter(c =>
    c.angle !== 'object' || !allScriptText().includes(c.term)
  )
  if (!actionable.length) return out

  // 首轮：每个关键词至少落位到一个镜头，避免选了却没运用
  actionable.forEach((cue, k) => {
    const idx = Math.floor((k * out.length) / actionable.length) % out.length
    const beat = out[idx]
    const body = `${beat.focus}${beat.supporting}${beat.action}${beat.effect}${beat.keywordCue || ''}`
    if (body.includes(cue.term)) return
    const clause = keywordCueClause(cue.term, cue.angle, beat, analysis, hasCharacter)
    if (!clause || SCRIPT_FORBIDDEN.test(clause)) return
    out[idx] = {
      ...beat,
      keywordCue: clause,
      effect: beat.effect.includes(clause) ? beat.effect : `${beat.effect}；${clause}`,
    }
  })
  // 次轮：镜头多于关键词时，按镜序轮转落位其余镜头，保持叙事连贯且不堆叠同一句
  if (out.length > actionable.length) {
    out.forEach((beat, i) => {
      if (beat.keywordCue) return
      const cue = actionable[i % actionable.length]
      const body = `${beat.focus}${beat.supporting}${beat.action}${beat.effect}`
      if (body.includes(cue.term)) return
      const clause = keywordCueClause(cue.term, cue.angle, beat, analysis, hasCharacter)
      if (!clause || SCRIPT_FORBIDDEN.test(clause)) return
      out[i] = {
        ...beat,
        keywordCue: clause,
        effect: `${beat.effect}；${clause}`,
      }
    })
  }
  return out
}

// 必现事物按镜头顺序分散落位，避开相邻镜同焦点；整镜重写以保证动作与物件属性一致
function placeSelectedItems(
  beats: ScriptBeat[],
  selected: string[],
  analysis: ThemeAnalysis,
  params: GenerateParams
): void {
  const hasCharacter = params.hasCharacter ?? true
  // 仅纳入经规则分析可自然融入的元素；无法自然融入者记录原因，不强行加入
  const usable = analyzeElementRoles(selected, analysis, params, beats.length)
    .filter(r => r.included).map(r => r.element)
  usable.forEach((item, k) => {
    if (!isConcreteNoun(item) || (!hasCharacter && PERSON_TRACE_PATTERN.test(item)) || !beats.length) return
    const baseIdx = Math.min(beats.length - 1, Math.floor(((k + 0.5) * beats.length) / selected.length))
    const order = Array.from({ length: beats.length }, (_, d) => {
      const forward = baseIdx + d
      const backward = baseIdx - d
      return [forward, backward].filter(idx => idx >= 0 && idx < beats.length)
    }).flat()
    let placed = false
    for (const idx of order) {
      const b = beats[idx]
      const prevFocus = idx > 0 ? beats[idx - 1].focus : ''
      const nextFocus = idx + 1 < beats.length ? beats[idx + 1].focus : ''
      if (`${b.focus}${b.supporting}${b.action}${b.effect}`.includes(item)) { placed = true; break }
      if (item === prevFocus || item === nextFocus || item === b.supporting) continue
      beats[idx] = regenerateBeat({ ...b, focus: item }, analysis, params, idx > 0 ? beats[idx - 1] : undefined, b.variant + 1)
      placed = true
      break
    }
    // 仅当所有镜头的相邻焦点都被占用时，作为陪衬物件写入并整镜重写
    if (!placed && !isFixedObject(item) && !isLiquidOrSoftSurface(item) && item !== beats[baseIdx].focus) {
      const b = beats[baseIdx]
      beats[baseIdx] = regenerateBeat({ ...b, supporting: item }, analysis, params, baseIdx > 0 ? beats[baseIdx - 1] : undefined, b.variant + 1)
    }
  })
}

function regenerateBeat(
  beat: ScriptBeat,
  analysis: ThemeAnalysis,
  params: GenerateParams,
  prev?: ScriptBeat,
  variantOffset = 0
): ScriptBeat {
  const mode: Mode = (params.hasCharacter ?? true) ? 'char' : 'nochar'
  const kind = objectKind(beat.focus)
  const compact = beat.duration <= 3
  const rich = beat.duration >= 8
  const subject = mode === 'char' ? analysis.subjectLook : ''
  const pickVariant = (list: string[], salt: number) =>
    list[(beat.index + (beat.variant || 0) + variantOffset + salt) % list.length]

  const action = fillBeatText(pickVariant(ACTION_TEMPLATES[beat.stage][mode][kind], 1), analysis, beat.focus, beat.supporting, subject)
  const effect = fillBeatText(
    compact ? SHORT_EFFECT[kind] : pickVariant(EFFECT_TEMPLATES[beat.stage][kind], 3),
    analysis, beat.focus, beat.supporting, subject
  )
  const cause = !prev
    ? `开篇在${analysis.setting}中确立${beat.focus}与${analysis.coreObject}的位置`
    : `承接上镜${prev.focus}的结果：${prev.consequence}`
  const goal = fillBeatText(GOAL_BY_STAGE[beat.stage], analysis, beat.focus, beat.supporting, subject)
  const consequence = fillBeatText(RESULT_BY_STAGE[beat.stage], analysis, beat.focus, beat.supporting, subject)
  const body = `${action}${effect}`
  const themeBeat = (!body.includes(analysis.coreObject) || !body.includes(analysis.coreAction))
    ? `${analysis.coreObject}在${analysis.setting}中保持原位，围绕${analysis.coreAction}的动作在${beat.focus}旁继续`
    : rich ? `${analysis.coreObject}与${beat.focus}的相对位置沿${analysis.coreAction}较前镜发生变化` : ''

  return {
    ...beat,
    subject,
    action,
    effect,
    cause,
    goal,
    consequence,
    themeBeat,
    variant: (beat.variant || 0) + variantOffset,
  }
}

// 供全脚本去重时换取动作句式变体，保持剧本与画面同源
export function refreshScriptBeat(
  beat: ScriptBeat,
  analysis: ThemeAnalysis,
  params: GenerateParams,
  prev?: ScriptBeat,
  variantOffset = 1
): ScriptBeat {
  return regenerateBeat(beat, analysis, params, prev, variantOffset)
}

export interface ShotVisualPlan {
  shotSize: ShotSize
  beat: ScriptBeat
  usedSignatures: Set<string>
  analysis: ThemeAnalysis
}

function fillVisual(template: string, beat: ScriptBeat): string {
  return template
    .replace(/\{setting\}/g, beat.scene)
    .replace(/\{subject\}/g, beat.subject)
    .replace(/\{focus\}/g, beat.focus)
    .replace(/\{support\}/g, beat.supporting)
}

const FRAME_REJECT_WIDE = /填满画面|指节|手指|表面纹理|纹路|边缘轮廓|肩部以上|胸部|腰部|膝盖|紧扣|紧贴/
const FRAME_REJECT_CLOSE = /地平线|铺满整个画幅|完整入画|极小的人形|约占五分之一|从头到脚|俯瞰/
const FRAME_REJECT_MEDIUM = /地平线|铺满整个画幅|俯瞰|极小的人形|约占五分之一/

function frameFits(shotSize: ShotSize, frame: string, beat: ScriptBeat): boolean {
  const hasCharacter = Boolean(beat.subject)
  if (!hasCharacter && /\{subject\}|人物/.test(frame)) return false
  if ((shotSize === '大远景' || shotSize === '远景' || shotSize === '全景') && FRAME_REJECT_WIDE.test(frame)) return false
  if ((shotSize === '特写' || shotSize === '大特写') && FRAME_REJECT_CLOSE.test(frame)) return false
  if ((shotSize === '中景' || shotSize === '中近景' || shotSize === '近景') && FRAME_REJECT_MEDIUM.test(frame)) return false
  if ((shotSize === '大远景' || shotSize === '远景') && /俯身|手指|扣住|查看/.test(beat.action)) return false
  return true
}

function neutralFrame(shotSize: ShotSize, beat: ScriptBeat): string {
  if (shotSize === '大远景' || shotSize === '远景') {
    return `${beat.focus}与${beat.supporting}落在开阔处，远处的轮廓在光里渐次淡开`
  }
  if (shotSize === '全景' || shotSize === '中全景') {
    return `${beat.focus}与${beat.supporting}同处一段完整的空间，周围陈设顺着视线自然铺开`
  }
  if (shotSize === '特写' || shotSize === '大特写') {
    return `${beat.focus}与${beat.supporting}相接的一角被放大，材质与边沿的细微起伏清晰可感`
  }
  return `${beat.focus}停在画面里，${beat.supporting}在其身旁，背后的陈设静静衬着`
}

// 精简画面描述：消除重复场景短语、空泛套话、不确定措辞与高度相似分句
function refineVisualText(text: string, setting: string): string {
  let out = text
    .replace(/在前景或中景|或中景|或前景/g, '位于前景')
    .replace(/起点|端倪|线索/g, '痕迹')
  if (setting && setting.length >= 6) {
    const first = out.indexOf(setting)
    if (first >= 0) {
      const head = out.slice(0, first + setting.length)
      const tail = out.slice(first + setting.length).split(setting).join('此处')
      out = `${head}${tail}`
    }
  }
  for (const cliche of [
    '空间关系完整可见', '位置明确', '清晰可辨', '清晰呈现', '清晰可数', '分明',
    '层次分明', '空间秩序分明', '视觉中心', '一览无余', '约占五分之一', '位置分明',
    '构成明确的前后位置关系', '前后层次分明', '空间关系',
  ]) {
    const first = out.indexOf(cliche)
    if (first >= 0) {
      const second = out.indexOf(cliche, first + cliche.length)
      if (second >= 0) out = `${out.slice(0, second)}${out.slice(second + cliche.length)}`
    }
  }
  const clauses = out.split('；').map(s => s.trim()).filter(Boolean)
  const kept: string[] = []
  clauses.forEach(c => {
    // 剔除机械套话尾句，保留真正有动作与画面感的描述
    if (/清晰可辨|间距清楚|位置未变|位置较前镜改变|表面痕迹/.test(c) && clauses.length > 1) return
    if (!kept.some(prev => prev === c || visualSimilarity(prev, c) >= 0.62)) kept.push(c)
  })
  return kept.join('；')
    .replace(/此处之内|在此处的/g, '此处')
    .replace(/画面收束于([^；，。]+)/g, '$1')
    .replace(/表面纹理、边缘与形状清晰呈现/g, '边缘的细纹在光里慢慢显出来')
    .replace(/围绕位置变化的动作在[^；。]*继续/g, '旁边的一点微小变动仍在延续')
    .replace(/保持原位，边缘与相邻物件的间距清晰可辨/g, '静静停在原处，与相邻物件隔着一线距离')
    .replace(/前后位置关系分明|空间层次分明/g, '一前一后各自安稳')
    .replace(/位于前景/g, '靠近眼前')
    .replace(/；；+/g, '；')
    .replace(/此处此处/g, '此处')
    .replace(/，；|；，/g, '；')
    .replace(/^；|；$/g, '')
    .trim()
}

// 以物载情的收束句：按叙事弧线轮换，用可见细节替代表情与情绪判断
const LITERARY_ECHO: Record<Arc, string[]> = {
  opening: [
    '四周还留着未散尽的安静，像事情才刚起头',
    '一线细光停在边缘，把整处空间轻轻托住',
  ],
  development: [
    '这一下改动很轻，旁边的物件却都跟着换了分量',
    '细痕慢慢延开，先前安稳的次序悄悄松了一寸',
  ],
  climax: [
    '光在这一处停了片刻，连最浅的痕都显得郑重',
    '两件东西几乎相触，中间那点空隙比先前更沉',
  ],
  ending: [
    '一切慢慢落回原处，只剩那道浅痕替这一刻作证',
    '四周重新安静下来，物件各自守着被改动过的形状',
  ],
}

// 材质级艺术细节：每类材质提供多套有画面感的可见细节，按镜序轮换，避免机械重复
const ARTISTIC_DETAILS: Array<[RegExp, string[]]> = [
  [/纸|书|报|信封/, [
    '纸页边缘轻轻翘起，斜光在纸面铺开一层温软的浅色',
    '翻起的纸角带出一道细影，落在相邻的一页上',
    '纸纤维在侧光里显出细密起伏，边角微微卷着',
    '旧纸泛着淡淡的米黄，字迹在光里若隐若现，像被时间轻轻按平',
    '一页纸悬在半空，细小的尘粒在光柱里缓缓浮起又落下',
  ]],
  [/金属|栏杆|铁|锁|钥|铜/, [
    '金属边沿掠过一线冷光，细小的磨痕隐约可见',
    '交错的金属面映出一点微亮，把近旁的轮廓收了进去',
    '旧金属的表面泛着哑光，边角的弧线被光轻轻勾出',
  ]],
  [/木|门|桌|箱|椅/, [
    '木纹顺着边角蜿蜒，旧漆在光下透出温润的哑光',
    '桌面上一道浅浅旧痕，被侧光悄悄勾出轮廓',
    '木件的棱角磨得圆润，细微的纹理在光影里慢慢显出来',
    '经年摩挲的木面泛着柔和的光，把四周的安静也一并收住',
    '木纹里藏着深浅不一的年轮，像把漫长日子都压进了这一方平面',
  ]],
  [/布|伞|衣|帘|塑料|雨披/, [
    '布面垂下柔软的褶皱，边缘在微风里轻轻晃了一下',
    '织物的细密折痕顺着轮廓铺开，明暗跟着缓缓起伏',
    '一层薄薄的布影落在旁边，把物件的边线衬得更柔和',
  ]],
  [/玻璃|窗|杯|瓶|瓷/, [
    '玻璃边缘凝着一点亮光，把旁边的轮廓轻轻映出来',
    '光滑的瓷面留下一道浅浅反光，像替这一刻停了半秒',
    '透亮的器壁里晃着淡淡的光，细小的水痕贴在边沿',
    '薄薄一层玻璃把远处的轮廓揉得柔软，光在其上停了片刻',
  ]],
  [/积水|水|雪|冰/, [
    '水面映出相邻物件的模糊倒影，细纹轻轻散开',
    '浅浅的水光贴着地面铺开，把附近的轮廓轻轻收了进去',
    '薄薄一层湿意泛着微亮，映出一点安静的影子',
    '水光贴着边缘轻轻起伏，把邻近的轮廓折成一段柔软的倒影',
  ]],
]
const ARTISTIC_DETAIL = (focus: string, seed: number): string => {
  const group = ARTISTIC_DETAILS.find(([re]) => re.test(focus))?.[1]
  if (!group?.length) return ''
  return group[Math.abs(seed) % group.length]
}

// 拆解剧本为单镜画面描述：以剧本动作/效果为准，取景骨架须与景别和动作相容，并按单镜时长裁剪
export function composeShotVisual(plan: ShotVisualPlan): { description: string; signature: string } {
  const { shotSize, beat, usedSignatures, analysis } = plan
  const hasCharacter = Boolean(beat.subject)
  const frames = FRAME_BY_SIZE[shotSize][hasCharacter ? 'char' : 'nochar']
  const frameIndex = (beat.index + (beat.variant || 0)) % frames.length
  const frame = frames.find((_, idx) => frameFits(shotSize, frames[(frameIndex + idx) % frames.length], beat))
    || frames.find(f => frameFits(shotSize, f, beat))
  const fallbackProps = analysis.props.filter(p => isConcreteNoun(p) && (!hasCharacter || !PERSON_TRACE_PATTERN.test(p)))
  const focus = isConcreteNoun(beat.focus) ? beat.focus : (fallbackProps[0] || analysis.coreObject)
  const supporting = isConcreteNoun(beat.supporting) && beat.supporting !== focus
    ? beat.supporting : (fallbackProps.find(p => p !== focus) || focus)
  const safeBeat: ScriptBeat = { ...beat, focus, supporting }
  const body = `${beat.action}${beat.effect}`
  const budget = Math.max(78, Math.round((beat.duration || 4) * 30))
  const needsTheme = !body.includes(analysis.coreObject) || !body.includes(analysis.coreAction)

  // 优先级：剧本动作 > 画面效果 > 取景骨架 > 主题落实句；时长不足时先舍弃取景套话
  const prioritized = [
    { text: beat.action, priority: 0 },
    { text: beat.effect, priority: 1 },
    { text: beat.keywordCue || '', priority: 1 },
    { text: frame ? fillVisual(frame, safeBeat) : neutralFrame(shotSize, safeBeat), priority: 2 },
    ...(needsTheme && beat.themeBeat ? [{ text: beat.themeBeat, priority: 3 }] : []),
    ...((beat.duration || 4) >= 3
      ? [{ text: ARTISTIC_DETAIL(focus, beat.index + (beat.variant || 0)), priority: 4 }]
      : []),
  ]
  const selected = prioritized.filter(p => p.text).sort((a, b) => a.priority - b.priority)
  const chosen: typeof selected = []
  let used = 0
  selected.forEach(p => {
    if (chosen.length === 0 || used + p.text.length <= budget) {
      chosen.push(p)
      used += p.text.length
    }
  })
  const parts = chosen.sort((a, b) => a.priority - b.priority).map(p => p.text)
  // 动作与结果用逗号连成有先后顺序的一句，其余补充另起分句，避免「；」堆砌的机械清单感
  const lead = [parts[0], parts[1]].filter(Boolean).join('，')
  const rest = parts.slice(2).join('；')
  let description = refineVisualText([lead, rest].filter(Boolean).join('；'), beat.scene)
  if ((beat.duration || 4) >= 4 && description.length < budget + 24) {
    const echoes = LITERARY_ECHO[beat.arc]
    const echo = echoes[(beat.index + (beat.variant || 0)) % echoes.length]
    if (echo && !description.includes(echo.slice(0, 6))) description = `${description}；${echo}`
  }
  if (hasCharacter) {
    const subject = beat.subject
    if (!description.includes(subject)) {
      description = `${subject}；${description}`
    } else {
      const first = description.indexOf(subject)
      const second = description.indexOf(subject, first + subject.length)
      if (second > 0) {
        description = `${description.slice(0, second)}人物${description.slice(second + subject.length)}`
      }
    }
  }
  description = sanitizeVisualDescription(description, {
    shotSize, focus, supporting, hasCharacter,
  })
  const signature = `${shotSize}|${beat.index}|${beat.variant || 0}|${frameIndex}`
  usedSignatures.add(signature)
  return { description, signature }
}

export function scriptPlanSummary(plan: ScriptPlan): string {
  return `${plan.logline}｜${plan.acts.map(a => `${ARC_LABEL[a.arc]}：${a.summary}`).join('｜')}`
}

function themeRelated(text: string, analysis: ThemeAnalysis): boolean {
  if (text.includes(analysis.coreObject) || text.includes(analysis.coreAction)) return true
  const anchor = analysis.themeAnchor.replace(/\s+/g, '')
  for (let len = Math.min(4, anchor.length); len >= 2; len--) {
    for (let i = 0; i <= anchor.length - len; i++) {
      if (text.includes(anchor.slice(i, i + len))) return true
    }
  }
  return analysis.specificItems.some(item => text.includes(item))
}

function cleanModelText(text: string, hasCharacter: boolean): string {
  let out = text.replace(/^\s*[\d一二三四]+[.、．)）:：]\s*/, '').replace(/\s+/g, ' ').trim()
  out = out.replace(/[「」『』【】]/g, '')
  if (!hasCharacter) {
    out = out.replace(/人物|她|他|双手|面部|身体|肩部|脚步|衣摆|发丝|指尖|瞳孔|腰部|膝盖|胸部/g, '物件')
  }
  return out
}

function usableVisual(text: string | undefined, hasCharacter: boolean, minLen: number, maxLen = 92): string {
  if (!text) return ''
  const clean = cleanModelText(text, hasCharacter)
  if (clean.length < minLen || clean.length > maxLen) return ''
  if (SCRIPT_FORBIDDEN.test(clean)) return ''
  if (!hasCharacter && PERSON_TRACE_PATTERN.test(clean)) return ''
  return clean
}

// 将外接模型产出的剧本安全合并进本地骨架：逐项校验主题紧扣、具象合法与物件一致，不合规则回退本地
function mergeModelScript(
  base: ScriptPlan,
  model: ModelScript,
  analysis: ThemeAnalysis,
  params: GenerateParams,
  selected: string[]
): ScriptPlan {
  const hasCharacter = (params.hasCharacter ?? true)
  const allowedItems = new Set([
    analysis.coreObject, ...analysis.specificItems, ...selected, ...analysis.props,
    ...deriveAnchoredKeywords(params.theme, analysis.coreObject, analysis.coreAction, params.specificContent, params.mood),
  ])
  if (model.beats?.length !== base.beats.length) return base

  const logline = model.logline && themeRelated(model.logline, analysis) && !SCRIPT_FORBIDDEN.test(model.logline)
    ? model.logline.slice(0, 140) : base.logline

  const acts = base.acts.map((act, i) => {
    const summary = model.acts?.[i]?.summary
    if (!summary) return act
    const clean = cleanModelText(summary, hasCharacter)
    if (clean.length >= 16 && clean.length <= 160 && !SCRIPT_FORBIDDEN.test(clean) && themeRelated(clean, analysis)) {
      return { ...act, summary: clean }
    }
    return act
  })

  const beats = base.beats.map((beat, i) => {
    const candidate = model.beats?.[i]
    if (!candidate) return beat
    const focus = candidate.focus && isConcreteNoun(candidate.focus) && allowedItems.has(candidate.focus) &&
      (hasCharacter || !PERSON_TRACE_PATTERN.test(candidate.focus)) ? candidate.focus : beat.focus
    const supporting = candidate.supporting && isConcreteNoun(candidate.supporting) && allowedItems.has(candidate.supporting) &&
      candidate.supporting !== focus && (hasCharacter || !PERSON_TRACE_PATTERN.test(candidate.supporting))
      ? candidate.supporting : beat.supporting
    const maxAction = beat.duration <= 3 ? 46 : 84
    const maxEffect = beat.duration <= 3 ? 30 : 64
    const action = usableVisual(candidate.action, hasCharacter, 14, maxAction)
    const effect = usableVisual(candidate.effect, hasCharacter, 10, maxEffect)
    // 模型文本必须提及本镜焦点或陪衬物件，否则视为与画面不符，整镜回退本地
    const grounded = `${action}${effect}`.includes(focus) || `${action}${effect}`.includes(supporting)
    const adopt = action && effect && grounded && (themeRelated(action, analysis) || themeRelated(effect, analysis))
    return adopt
      ? { ...beat, focus, supporting, action, effect, spineDriven: true }
      : beat
  })

  // 采纳模型后重新串行因果链；优先采用模型自己写出的因果句，缺失时承接上一镜的真实结果
  const chained = beats.map((b, i) => {
    const prev = i > 0 ? beats[i - 1] : undefined
    const modelCause = model.beats?.[i]?.cause
    const cause = modelCause && modelCause.length >= 10 && modelCause.length <= 120 &&
      !SCRIPT_FORBIDDEN.test(modelCause) && (hasCharacter || !PERSON_TRACE_PATTERN.test(modelCause))
      ? modelCause
      : !prev
        ? `${b.focus}在${analysis.setting}中显露，${analysis.coreAction}由此起头`
        : `承接上一刻：${prev.effect}，${b.focus}成为这一刻的落点`
    const body = `${b.action}${b.effect}`
    const themeBeat = b.spineDriven ? '' : (!body.includes(analysis.coreObject) || !body.includes(analysis.coreAction))
      ? `${analysis.coreObject}在${analysis.setting}中保持原位，围绕${analysis.coreAction}的动作在${b.focus}旁继续`
      : ''
    return { ...b, cause, themeBeat }
  })

  const throughline = `起：${acts[0].summary}；承：${acts[1].summary}；转：${acts[2].summary}；合：${acts[3].summary}`
  return { ...base, logline, throughline, source: 'model', acts, beats: chained }
}

// 按检查结果定点修改：每轮只处理最重要的 3 个问题，整镜重写而非局部拼接
function applyRuleFixes(
  plan: ScriptPlan,
  issues: ScriptAuditIssue[],
  analysis: ThemeAnalysis,
  params: GenerateParams,
  selected: string[]
): ScriptPlan {
  const beats = plan.beats.map(b => ({ ...b }))
  const fixParams: GenerateParams = issues.some(i => i.category === '人物设置')
    ? { ...params, hasCharacter: false }
    : params
  issues.slice(0, MAX_ISSUES_PER_ROUND).forEach(issue => {
    const match = issue.location.match(/第\s*(\d+)\s*镜/)
    const idx = match ? Math.max(0, Math.min(beats.length - 1, Number(match[1]) - 1))
      : issue.location === '结尾' ? beats.length - 1 : -1
    const targets = idx >= 0 ? [idx] : beats.map((_, i) => i)
    targets.forEach(i => {
      const beat = beats[i]
      const prev = i > 0 ? beats[i - 1] : undefined
      if (issue.category === '事件因果') {
        if (prev) beats[i] = {
          ...beat,
          cause: `承接上镜${prev.focus}的结果：${prev.consequence}`,
          goal: fillBeatText(GOAL_BY_STAGE[beat.stage], analysis, beat.focus, beat.supporting, beat.subject),
          consequence: fillBeatText(RESULT_BY_STAGE[beat.stage], analysis, beat.focus, beat.supporting, beat.subject),
        }
        return
      }
      let next = regenerateBeat(beat, analysis, fixParams, prev, beat.variant + 2)
      if (issue.category === '元素作用') {
        const element = issue.detail.match(/「([^」]+)」/)?.[1]
        if (element && isConcreteNoun(element)) {
          next = regenerateBeat({ ...next, focus: element }, analysis, fixParams, prev, next.variant + 1)
        }
      }
      if (issue.category === '主题表达' || issue.category === '结尾呼应') {
        if (!`${next.action}${next.effect}${next.themeBeat}`.includes(analysis.coreObject)) {
          next = { ...next, themeBeat: `${analysis.coreObject}在${next.scene}中位置明确，围绕${analysis.coreAction}的动作继续` }
        }
      }
      if (issue.category === '类型与时长' && next.duration <= 3 && next.action.length > 46) {
        // 时长不足时删减次要分句，不加快叙述硬塞
        const clauses = next.action.split(/[，；]/)
        next = { ...next, action: clauses.slice(0, 2).join('，') }
      }
      if (issue.category === '情绪变化' &&
          (EMOTION_PREACHING.test(`${next.action}${next.effect}`) || TELLING_EMOTION.test(`${next.action}${next.effect}`))) {
        next = regenerateBeat(next, analysis, fixParams, prev, next.variant + 3)
      }
      beats[i] = next
    })
  })
  // 修改后重新串行因果链，确保不因定点修复破坏承接
  beats.forEach((b, i) => {
    if (i > 0) beats[i] = { ...b, cause: `承接上镜${beats[i - 1].focus}的结果：${beats[i - 1].consequence}` }
  })
  return validateScriptPlan({ ...plan, beats }, analysis, selected, fixParams)
}

// 按生成规则检查并修改剧本：最多 2 轮、每轮最多处理最重要的 3 个问题，无明显改进即停止
function polishScriptPlan(
  plan: ScriptPlan,
  analysis: ThemeAnalysis,
  params: GenerateParams,
  selected: string[],
  categoryLabel: string
): ScriptPlan {
  const hasCharacter = params.hasCharacter ?? true
  let beats = plan.beats.map(b => ({ ...b }))
  const spineVariant = (beat: ScriptBeat, i: number, attempt: number): ScriptBeat => {
    const altParams = { ...params, generationSeed: (params.generationSeed || 0) + attempt * 97 }
    const altSpine = buildDramaticSpine(
      altParams, analysis, plan.beats.length, plan.beats.map(b => b.arc), selected
    )
    const alt = altSpine.beats[i]
    if (!alt) return beat
    return {
      ...beat,
      focus: alt.focus, supporting: alt.supporting, action: alt.action, effect: alt.effect,
      cause: alt.cause, goal: alt.goal, consequence: alt.consequence, themeBeat: alt.themeBeat,
      keywordCue: alt.keywordUse || beat.keywordCue, spineDriven: true, variant: beat.variant + attempt,
    }
  }

  // 撰写阶段一次性结构归一：主题紧扣、全局去重、因果串行、时长匹配与无人物净化
  beats = beats.map((beat, i) => {
    if (beat.spineDriven && !SCRIPT_FORBIDDEN.test(`${beat.action}${beat.effect}${beat.themeBeat}`) &&
        (hasCharacter || !PERSON_TRACE_PATTERN.test(`${beat.action}${beat.effect}${beat.themeBeat}`))) {
      return beat
    }
    if (SCRIPT_FORBIDDEN.test(`${beat.action}${beat.effect}${beat.themeBeat}`) ||
        (!hasCharacter && PERSON_TRACE_PATTERN.test(`${beat.action}${beat.effect}${beat.themeBeat}`)) ||
        !themeRelated(`${beat.action}${beat.effect}${beat.themeBeat}`, analysis)) {
      return regenerateBeat(beat, analysis, params, i > 0 ? beats[i - 1] : undefined, beat.variant + 1)
    }
    return beat
  })
  const chained: ScriptBeat[] = []
  const repetitionScore = (b: ScriptBeat): number => {
    if (!chained.length) return 0
    return Math.max(...chained.map(old => Math.max(
      visualSimilarity(b.action, old.action),
      visualSimilarity(b.effect, old.effect),
      visualSimilarity(b.themeBeat || '—', old.themeBeat || '—') * 0.6,
      b.focus === old.focus ? 0.35 : 0
    )))
  }
  beats.forEach((beat, i) => {
    const prev = chained[i - 1]
    let next = beat
    if (repetitionScore(beat) >= 0.58) {
      let best = { beat, score: repetitionScore(beat) }
      for (let attempt = 1; attempt <= 3; attempt++) {
        const alt = beat.spineDriven
          ? spineVariant(beat, i, attempt)
          : regenerateBeat(beat, analysis, params, prev, attempt * 2 + 1)
        const score = repetitionScore(alt)
        if (score < best.score) best = { beat: alt, score }
        if (score < 0.5) break
      }
      next = best.beat
    }
    if (!next.spineDriven) {
      next = {
        ...next,
        cause: !prev
          ? `开篇在${analysis.setting}中确立${next.focus}与${analysis.coreObject}的位置`
          : `承接上镜${prev.focus}的结果：${prev.consequence}`,
        goal: fillBeatText(GOAL_BY_STAGE[next.stage], analysis, next.focus, next.supporting, next.subject),
        consequence: fillBeatText(RESULT_BY_STAGE[next.stage], analysis, next.focus, next.supporting, next.subject),
      }
    }
    chained.push(next)
  })
  beats = chained.map((beat, i) => {
    if (beat.spineDriven) return beat
    const limit = beat.duration <= 3 ? 46 : 84
    if (!hasCharacter || beat.action.length > limit || beat.action.length < 14 || beat.effect.length < 10) {
      return regenerateBeat(beat, analysis, params, i > 0 ? chained[i - 1] : undefined, beat.variant + 1)
    }
    return beat
  })
  placeSelectedItems(beats, selected, analysis, params)
  let current = validateScriptPlan({ ...plan, beats }, analysis, selected, params)
  const elements = analyzeElementRoles(selected, analysis, params, beats.length)

  // 检查 → 修改：严格限制 2 轮 × 3 个最重要问题，无明显改进或仍失败即停止
  const fixedIssues: ScriptAuditIssue[] = []
  let rounds = 0
  let stoppedReason: string | undefined
  for (let round = 0; round < MAX_FIX_ROUNDS; round++) {
    const found = auditScriptPlan(current, analysis, params, categoryLabel, elements)
    if (!found.length) break
    const fixable = found.filter(i => i.fixable).slice(0, MAX_ISSUES_PER_ROUND)
    if (!fixable.length) {
      stoppedReason = '剩余问题为类型/情绪冲突提示，需先调整输入，停止自动修改'
      break
    }
    const before = current.beats.map(b => `${b.action}|${b.effect}|${b.themeBeat}`).join('')
    current = applyRuleFixes(current, fixable, analysis, params, selected)
    const after = current.beats.map(b => `${b.action}|${b.effect}|${b.themeBeat}`).join('')
    rounds++
    found.slice(0, MAX_ISSUES_PER_ROUND).forEach(item =>
      fixedIssues.push({ ...item, fixable: item.fixable && after !== before })
    )
    if (after === before) {
      stoppedReason = '本轮修改没有明显改进，按规则停止'
      break
    }
  }
  const remaining = auditScriptPlan(current, analysis, params, categoryLabel, elements)
  if (remaining.length && !stoppedReason) stoppedReason = `已达到最多 ${MAX_FIX_ROUNDS} 轮修改上限，停止修改`
  return attachRuleAudit(current, analysis, params, selected, categoryLabel, {
    issues: fixedIssues,
    rounds,
    stoppedReason,
  })
}

// 异步剧本构建入口：必须使用外接模型构思并逐镜打磨，两阶段均失败则明确报错，不静默回退本地剧本
export async function buildScriptPlanAsync(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile,
  count: number,
  arcs: Arc[],
  selected: string[],
  modelConfig?: ScriptModelConfig,
  onStage?: (stage: string) => void,
  signal?: AbortSignal,
  research?: ResearchBundle,
  durations?: number[]
): Promise<ScriptPlan> {
  if (!modelConfig?.enabled || !modelConfig.apiKey?.trim() || !modelConfig.model?.trim()) {
    throw new Error('请先在「外接剧本模型」中填写 API Key 与模型名称，剧本必须由外接模型打磨生成')
  }
  let plan = buildScriptPlan(params, analysis, category, count, arcs, selected, research?.nouns || [], durations)

  // 阶段一：外接模型构思剧本（失败重试一次）
  const draftPrompt = buildModelPrompt(params, analysis, category, count, arcs, selected, research, durations)
  let draftOk = false
  let lastError = ''
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal?.aborted) throw new Error('已取消生成')
    try {
      onStage?.(attempt === 0 ? '正在由外接模型构思剧本' : '正在重试外接模型剧本构思')
      const raw = await requestScriptFromModel(modelConfig, draftPrompt, signal)
      const model = parseModelScript(raw)
      if (model?.beats?.length === count) {
        plan = mergeModelScript(plan, model, analysis, params, selected)
        draftOk = true
        break
      }
      lastError = '模型返回的镜头数与要求不一致'
    } catch (e) {
      lastError = e instanceof Error ? e.message : '外接模型请求失败'
    }
  }
  if (!draftOk) throw new Error(`外接模型剧本构思失败：${lastError}（请检查接口地址、模型名称与 API Key）`)

  // 阶段二：外接模型逐镜打磨（主题锚定、因果、关键词、文学性、无重复）
  const polishPrompt = buildModelPolishPrompt(
    {
      logline: plan.logline,
      acts: plan.acts.map(a => ({ summary: a.summary })),
      beats: plan.beats.map(b => ({
        focus: b.focus, supporting: b.supporting, action: b.action, effect: b.effect, cause: b.cause,
      })),
    },
    params, analysis, category, count, selected, durations, research?.usageNotes || []
  )
  let polishOk = false
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal?.aborted) throw new Error('已取消生成')
    try {
      onStage?.(attempt === 0 ? '正在由外接模型逐镜打磨剧本' : '正在重试外接模型剧本打磨')
      const raw = await requestScriptFromModel(modelConfig, polishPrompt, signal)
      const model = parseModelScript(raw)
      if (model?.beats?.length === count) {
        plan = mergeModelScript(plan, model, analysis, params, selected)
        polishOk = true
        break
      }
      lastError = '模型打磨返回的镜头数与要求不一致'
    } catch (e) {
      lastError = e instanceof Error ? e.message : '外接模型打磨请求失败'
    }
  }
  if (!polishOk) throw new Error(`外接模型剧本打磨失败：${lastError}（请检查模型额度或超时设置）`)

  onStage?.('正在复核剧本规则与画面可行性')
  await new Promise<void>(resolve => setTimeout(resolve, 260))
  // 本地规则仅作最终安全校验，不再替代外接模型重写剧本
  return polishScriptPlan(plan, analysis, params, selected, category.label)
}
