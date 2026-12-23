import { basename } from 'node:path';
import { cli, count, cut, expand, list, readText, report, round, two, wholeNumber } from './adapt-common.js';

const USAGE = `L5 单集剧本质检器 v5.1（前制编导 & 空间站位锁 & 电影感官外化 & 单镜单形态版）：
通用门禁（A1–A12）：
  - 角色名规范、去 AI 腔（说明书独白 / 复述 / 捧哏，中英文通用）、潜台词直译比例、回钩与集尾强钩子格式；
  - [v5.0 A9] 物理子空间独立分场检查（❌ 拦截复合子空间场标）+ 每场 \`**开场站位**\` 锚点核验；
  - [v5.0 A10] “静音可读”因果检查（无外部触发源突兀躺回/装昏提示、未交代物理出处凭空掏关键道具提示）；
  - [v5.1 新增 A11] 隐形感官外化检查（拦截无物理媒介的“原地闭目闻香/闭眼感应”谜语动作，提示改用手指刮水渍/捻香灰等可见媒介）；
  - [v5.1 新增 A12] 单镜单物理形态检查（拦截单行 △ 同时写“悬空闭网/麻袋包裹”与“散开露人形”的跨态硬渐变，提示借水花/遮挡拆两拍）；
  - 确定性双轨时长测算（中文 3.8 字/秒、英文 2.5 词/秒 + 横屏 3.2s/动作节拍、竖屏 2.5s/动作节拍）。

用法：
  node scripts/script-lint.js <剧本文件或目录>... [选项]
  --mode overseas|cn                             默认 overseas
  --aspect auto|9:16|16:9|2.39:1                 画幅规格（auto 自动读取剧本头部的 **画幅**）
  --genre action|revenge|romance|suspense|family 题材（选用 genre-gates.md 对应的题材门禁）
  --words 220       120s 基准对白+V.O.上限（中文模式默认至少 300 字，按声明时长线性伸缩）
  --seconds 120     默认基准时长（会被剧本头部的 **时长**：XXX 秒/分钟 自动覆盖）
  --max-scenes 5    120s 基准最大场数（长集与横屏电影模式自动按比例放宽）
  --seg-words 28    （分镜层，仅剧本标了 Mxx 时用）单段 15 秒对白上限
  --strict-staging  将缺少 **开场站位**/GEO 从 ⚠ 提升为 ❌ 硬门禁
  --allow-native-bgm 允许剧本动作行出现原生 BGM 指令`;

const INTERIOR = ['心想', '心里', '内心', '心中', '暗想', '回忆起', '想起', '意识到', '感到', '觉得', '不由得', '心头', '暗暗决定'];
const SIMILE = /像[^，。、]{0,14}|仿佛|好像|似的/;
const CHAINS = ['随即', '然后', '顺势', '接着', '紧接着', '同时', '并且', '一边', '随后'];
const MASS_CROWD = ['数万', '上万', '成千上万', '数百名', '三千', '千军万马', '万人广场'];

// v5.0 A9: 复合子空间场标检测（防止把两个独立子空间合并在一场戏里导致下游复用同一张场景参考图）
const SUBSPACE = '(?:女囚室|男囚室|囚室|木牢|石牢|地牢|走廊|甬道|长廊|过道|隔壁[^·\\s]{1,6}|窄道|赌桌|前厅|正厅|后院|偏厅|卧房|内室|外间|书房|柴房|厨房|门外|门内|洞口|山径|楼梯间|电梯厅|车内|天台|走廊拐角)';
const COMPOSITE_SLUG = new RegExp(`${SUBSPACE}[^·\\n]{0,6}[与和及兼/+][^·\\n]{0,8}${SUBSPACE}`);
const SPATIAL_ANCHOR = /(?:画左|画右|居中|前景|远景|背景|内侧|外侧|门内|门外|栏内|栏外|栅栏内|栅栏外|桌旁|桌前|桌后|床沿|窗边|墙角|石壁|为界|相对|背对|面朝|left|right|inside|outside)/i;

// v5.0 A10: 静音可读（姿态突变触发源 & 道具物理出处）
const POSTURE_SLEEP = /(?:躺回|歪回|倒回|装昏|装睡|假寐|合眼歪回)/;
const EXTERNAL_TRIGGER = /(?:火光|灯火|灯影|火把|油灯|脚步|门响|锁响|开门|说话声|喝骂|咳嗽|逼近|晃来|传来)/;
const PROP_DRAW = /(?:掏出|摸出|拔出|抽出|亮出|摸走|顺走)[^，。；\n]{0,12}(?:匕首|短刀|长剑|钥匙|铜钥|碎碗|瓷片|毒针|暗器|手枪|令牌|密信|骨笛|竹哨|短斧)/;
const PROP_SOURCE = /(?:怀里|怀中|腰间|腰带|袖中|袖里|靴筒|包袱|衣襟|口袋|兜里|抽屉|桌底|枕下|草堆下|尸身|身上|皮坎肩)/;

// v5.1 A11: 隐形感官闭眼谜语人检测（闭目/闭眼闻香、听风却无手上物理媒介）
const EYES_CLOSED_SENSE = /(?:闭目|闭眼|合眼|阖目|闭着眼)[^。；\n]{0,20}(?:嗅|闻|辨|听|感应|感受)|(?:嗅|闻|辨)[^。；\n]{0,14}(?:闭目|闭眼|合眼|阖目)/;
const PHYSICAL_SCENT_CARRIER = /(?:指尖|二指|手指|指腹|刮|沾|捻|抹|凑近|鼻端|鼻尖|水渍|黑水|油水|香灰|香丸|碎屑|帕子|衣角)/;

// v5.1 A12: 单镜跨拓扑形态硬渐变检测（同一行 △ 既悬空兜网/麻袋包裹又散开露出人形）
const NET_SUSPENDED = /(?:悬空|半空|吊起|吊越|悬在)[^。；\n]{0,18}(?:大网|麻网|渔网|麻袋|裹尸)/;
const NET_OPEN_BODY = /(?:散开|摊开|打开|崩开)[^。；\n]{0,16}(?:露出|显出|躺着)[^。；\n]{0,16}(?:人|男子|女子|阿奴|囚徒|尸)/;

const AI_EN = [
  [new RegExp("\\bmy (?:body|hands?|legs?|arms?|heart|blood|power|eyes?)\\b[^.?!]{0,25}\\b(?:won't|can't|isn't|is|are|keeps?)\\b[^.?!]{0,15}\\b(?:move|stop|listen|obey|respond|burn\\w*|glow\\w*|shak\\w*|changing)\\b"
    + "|\\bit'?s (?:obeying|answering|responding to|listening to|controlling) me\\b|\\bwhat(?:'s| is) happening to me\\b|\\bthis (?:power|fire|energy|feeling|strength)\\b[^.?!]{0,20}\\b(?:is|it's)\\b"
    + '|\\bI can feel (?:it|the power|my)\\b', 'i'),
  '疑似「说明书式自言自语」（对空气解说自己的状态）→ 改用沉默、眼神和直接的物理动作'],
  [/\b(?:as you (?:all )?know|as we (?:all )?know|you (?:already )?know (?:that|how) (?:I|we|he|she)|like I (?:said|told you)|remember (?:when|how) (?:you|we|I)|(?:last night|yesterday),? (?:you|he|she|we|they) [^.?!]{3,40},? (?:so|and then|which is why)\b)/i,
    '疑似「新闻播报式复述」（向在场的人复述大家都知道的事）→ 删掉，或改成只有观众不知道的那一半'],
  [new RegExp('\\bwhat (?:kind of )?(?:monster|demon|power|strength)\\b[^.?!]{0,12}\\b(?:is|was|does) (?:he|she|this|that)\\b|\\bhow is (?:this|that) (?:even )?possible\\b|\\b(?:impossible|that\'s impossible)[!?]'
    + '|\\bwho (?:the hell )?is (?:he|she|this guy|this woman)\\?!|\\bin (?:one|a single) (?:punch|blow|hit|strike)\\b', 'i'),
  '疑似「捧哏惊叹」（替主角喊“怎么可能”）→ 改成后退、手抖、换弹匣等失态动作，或一句实际的命令'],
];
const AI_CN = [
  [/我的(?:身体|手|腿|心脏|血|力量)[^。！？]{0,8}(?:不受控制|动不了|在燃烧|在发光|在颤抖)|这股力量|它在(?:听我的|回应我)|我感觉到了[^。！？]{0,6}力量|我这是怎么了/,
    '疑似「说明书式自言自语」→ 改用沉默、眼神和动作'],
  [/你也知道|大家都知道|我早就说过|还记得(?:吗|那天|昨晚)|昨晚你[^。！？]{2,20}所以/,
    '疑似「复述腔」→ 在场的人都知道的事不要用嘴复盘'],
  [/怎么可能[！?？!]|这不可能|他(?:到底)?是什么(?:怪物|人)[！?？!]|一拳就|竟然[^。！？]{0,10}[！!]|(?:胡说八道|死人才不会多嘴|休要血口喷人|臭丫头)/,
    '疑似「捧哏惊叹/脸谱反派台词」→ 改成失态动作或克制台词'],
];
const PERIOD_CUE_CN = /(?:大明|明代|大晏|大唐|唐代|大宋|宋代|清代|古装|朝廷|锦衣卫|千户|百户|市舶司|银两|银子|铜钱|少爷|老爷|夫人|小姐|当家|掌柜|客栈|镖局|王爷|陛下|殿下|大人|衙役|仙门|宗门|福船|海寇|死囚)/;
const MODERN_SLANG_CN = /(?:稳了|搞定了?|拿捏了|躺赢|破防|给力|拉满|掉线|开挂|打脸|格局打开|主打一个|妥妥的|没毛病|绝绝子|杠杠的|心态崩了|到位了|靠谱)/;
const INTENT = /其实|故意|试探|逼|借机|掩饰|假装|装作|心里|真正|不敢|不想让|偏要|暗示|提醒|警告|讨好|拖延|拿捏|算计|激他|激她|威胁|示好|撒娇|嘴硬|台阶|赌|怕|想让|想要|要他|要她|别想|潜意|言外|——/;

// 汉字也算「词」的一部分，所以不能用只认 ASCII 的 \b
const SEG_TAG = /(?<![\p{L}\p{N}_])(M(?:0[1-9]|1[0-9]|20))(?![\p{L}\p{N}_])/u;
const HEADER_DUR = /(?:\*\*(?:单集|本集)?时长\*\*[:：]|预计时长[:：]?)\s*(\d+)\s*(秒|分钟|分|s|min)/;
const HEADER_ASPECT = /(?:\*\*画幅\*\*[:：]\s*|[（(·\s])(16:9|2\.39:1|9:16)/;
const HEADER_SEGS = /(\d+)\s*段\s*[×xX*]\s*15\s*秒/;
const SPEAKER = /^\*\*([^*【]+?)\*\*\s*$/;
const META_PREFIXES = ['#', '**出场', '**核心', '**造型', '**开场站位', '**场景站位', '- **GEO', '**GEO', '- **跨段', '- **入画'];
const EN_NAME = /^[A-Za-z][A-Za-z0-9 .'\-]*(\s*\((V\.O\.|O\.S\.|O\.C\.)\))?$/;
const QUOTE_LINE = /^\s*[“"](.+)[”"]\s*$/;
const END_LINE = /^\*\*【(?:Episode\s+\d+|第\s*\d+\s*集)\s*完\s*·\s*集尾钩子[:：]\s*(.+?)】\*\*\s*$/;
const EN_WORD = /[A-Za-z]+(?:['’][A-Za-z]+)?/g;
const CJK = /[一-鿿]/g;

// v6.4 A14-A18: GEO purity, 3-tier seam markers, empty-open/boot-scan, emotion-only parens, no native BGM
const GEO_LINE = /^(?:-\s*)?\*\*GEO[^*]*\*\*[:：]\s*(.+)$/i;
const GEO_ACTION_CN = /(?:拔刀|抽刀|拔剑|冲向|扑向|掐住|抓起|转身走向|大步走进|掏出|挥斧|挥刀|低语|喝令|怒吼|跑进)/;
const SEAM_MARKER = /(?:PREV_TAIL|两级景别|景别跳切|跨段连戏|转场桥|冷暖色温|门槛|Match\s*Cut|物理遮挡|闪电白闪|器物.{0,4}声桥|声音桥|动量匹配)/i;
const EMPTY_OPEN = /(?:先拍\s*\d+\s*秒(?:无人|空)|无人(?:的)?空(?:船|舱|房间|甲板)静止|纯空景静止|从(?:靴子|鞋底|脚尖)往上扫|缓缓扫过全套穿搭)/;
const EMOTION_ONLY_PAREN = /^[（(]\s*(?:震惊|愤怒|悲伤|恐惧|得意|害怕|开心|难过|委屈|惊讶|慌张|绝望|感动|生气|冷漠|吃惊)\s*[）)]$/;
const NATIVE_BGM = /(?:背景音乐(?:响起|渐强|骤起)|(?:悲伤|紧张|激昂|抒情|史诗)(?:的)?(?:BGM|配乐)(?:响起|渐强|进入)|配乐(?:响起|渐强|骤然响起))/i;
// Ablation-derived mechanical lints (A19-A21): unshootable drugging labels, comic SFX bursts, interior/exterior breach
const DRUG_LABEL = /被(?:下药|迷药|迷晕|毒晕)/;
const DRUG_VISUAL_CUE = /(?:药渍|药碗|药渣|药瓶|白沫|唇色发紫|乌青|青紫|残液)/;
const COMIC_ONOMA = /(?:轰|咚|砰|哐|咔嚓)[！!—]{2,}/;
const EXTERIOR_HULL_VISUAL = /(?:铁钩|官船)[^。；\n]{0,10}(?:砸穿|勾住|钩穿)[^。；\n]{0,6}船舷/;
const WIDE = ['大远景', '远景', '俯瞰', '俯视', '航拍', '俯降', 'Crane Down'];

/** 根据剧本头部声明的弹性时长与画幅动态计算对白预算与场次上限，不设死限。 */
function episodeBudget(head, options) {
  const duration = head.match(HEADER_DUR);
  const segments = head.match(HEADER_SEGS);
  let seconds = options.seconds;
  if (duration) seconds = Number(duration[1]) * (['分钟', '分', 'min'].includes(duration[2]) ? 60 : 1);
  else if (segments) seconds = Number(segments[1]) * 15;
  const aspect = options.aspect !== 'auto' ? options.aspect : head.match(HEADER_ASPECT)?.[1] ?? '9:16';
  const widescreen = aspect !== '9:16';
  const baseWords = options.mode === 'overseas' ? options.words : Math.max(options.words, 300);
  return {
    seconds, aspect, widescreen,
    words: round(baseWords * Math.max(0.5, seconds / 120)),
    // v5.0 鼓励物理子空间独立拆场，放宽场数软上限以免误罚精细分场
    maxScenes: Math.max(options.maxScenes, Math.ceil(seconds / 18), widescreen ? Math.ceil(seconds / 15) : 0),
  };
}

/** 去掉 HTML 注释、空行和分隔线 */
function contentLines(path) {
  let inComment = false;
  return readText(path).split('\n').filter((line) => {
    const s = line.trim();
    if (s.startsWith('<!--')) inComment = true;
    const keep = !inComment && s && s !== '---';
    if (s.endsWith('-->')) inComment = false;
    return keep;
  }).map((line) => line.trim());
}

function lint(path, options) {
  const [errors, warnings] = [[], []];
  const warn = (message) => warnings.push(message);
  const content = contentLines(path);
  const chinese = options.mode === 'cn';
  const text = content.join('\n');
  const head = content.slice(0, 12).join('\n');
  const intro = content.slice(0, 20).join('\n');

  if (!/^#\s*(?:《[^》]+》\s*)?(?:Episode|第)\s*\d+/.test(content[0] ?? '')) {
    errors.push('第一行应是 `# Episode NNN: 标题`、`# 第 NNN 集：标题` 或 `# 《剧名》第 N 集：标题`');
  }
  const budget = episodeBudget(head, options);
  const period = chinese && PERIOD_CUE_CN.test(text);
  if (!head.includes('集尾钩子')) warn('开头信息区缺「集尾钩子」说明');
  const episode = Number(content[0]?.match(/\d+/)?.[0] ?? 0);
  if (episode > 1 && !head.includes('开场回钩') && !head.includes('开场建置')) warn('开头信息区缺「开场回钩」（怎么接住上一集钩子）');

  const scenes = content.filter((s) => /^#{2,6}\s*场\s*\d+/.test(s));
  for (const s of scenes) {
    if (!/^###\s*场\s*\d+/.test(s)) errors.push(`场次标题要用三个井号：${cut(s, 30)}`);
    const composite = s.match(COMPOSITE_SLUG);
    if (composite) {
      errors.push(`[A9 子空间混场] 场标「${s}」合并了多个物理子空间（${composite[0]}）→ `
        + '必须按子空间拆成独立的 `### 场 NN.` 并写出跨场过渡动作，否则下游会共用同一张场景图导致人物原地刷出');
    }
  }
  if (!scenes.length) errors.push('没有场次标题 `### 场 01. …`');
  else if (scenes.length > budget.maxScenes) {
    warn(`${scenes.length} 场，当前时长（${budget.seconds}s · ${budget.aspect}）建议 ≤${budget.maxScenes} 场（若系子空间精细拆场可调高头部声明时长）`);
  }

  let [dialogueWords, voiceOverWords, actions, subtexts, literalSubtexts] = [0, 0, 0, 0, 0];
  let [speaker, segment, scene, interior, previous] = [null, null, 0, false, ''];
  let [screenLines, inScreen, lastDialogue] = [0, false, -1];
  const [staging, segmentWords, segmentScenes] = [new Map(), new Map(), new Map()];
  const sceneOrder = [];
  const openingActions = [];

  const checkDialogue = (quote, i) => {
    const words = count(chinese ? CJK : EN_WORD, quote);
    if (/[(（]V\.O\.[)）]$/.test(speaker)) voiceOverWords += words;
    else dialogueWords += words;
    if (segment) segmentWords.set(segment, (segmentWords.get(segment) ?? 0) + words);
    lastDialogue = i;
    for (const [pattern, hint] of chinese ? AI_CN : AI_EN) {
      if (pattern.test(quote)) warn(`${speaker}: "${cut(quote, 42)}" → ${hint}`);
    }
    const slang = period && quote.match(MODERN_SLANG_CN);
    if (slang) warn(`[A13 古装现代词出戏] ${speaker}: "${cut(quote, 42)}" 含现代口语「${slang[0]}」→ 请改为符合朝代语境的古风口语（如“有着落了/妥当了/成了”）`);
    const subtextLine = content.slice(i + 1, i + 3).find((c) => c.includes('中文潜台词'));
    if (subtextLine) {
      const subtext = subtextLine.replace(/^（?中文潜台词[:：]\s*|）$/g, '');
      subtexts++;
      if (!INTENT.test(subtext) && count(CJK, subtext) <= 2.4 * Math.max(words, 1) + 6) literalSubtexts++;
    }
    if (!chinese) {
      if (count(CJK, quote)) warn(`${speaker} 的英文台词里有中文：${cut(quote, 30)}`);
      if (!subtextLine) warn(`${speaker}: "${cut(quote, 30)}…" 后缺（中文潜台词：…）`);
    }
  };

  const checkAction = (line) => {
    actions++;
    if (segment === 'M01' || (segment === null && actions <= 3)) openingActions.push(line);
    const act = line.replace(/^△\s*(（[^）]*）)?/, '');
    const here = `场 ${two(scene)}`;
    const found = (pattern) => act.match(pattern)?.[0];
    /** 本行或上一行 △ 里有 */
    const near = (pattern) => pattern.test(act) || pattern.test(previous);
    const has = (words) => words.filter((w) => act.includes(w)).join('/');

    const inner = has(INTERIOR);
    if (inner) warn(`动作行写了心理（${inner}）→ 外化成动作/道具/屏幕：${cut(act, 30)}`);
    const crowd = has(MASS_CROWD);
    if (crowd) warn(`动作行含 AI 视频高危宏大群演词（${crowd}）→ 建议降维为 2-3 人前景特写+局部背景：${cut(act, 30)}`);
    const simile = found(SIMILE);
    if (simile && !act.startsWith('（想象')) warn(`动作行有比喻「${cut(simile, 14)}」→ 镜头拍不出来，换成能拍的动作或删掉（v2 规范）：${cut(act, 30)}`);
    const chain = CHAINS.reduce((sum, w) => sum + act.split(w).length - 1, 0);
    const length = count(CJK, act);
    if (chain >= 2) warn(`一行里动作太多（${chain} 个连接词）→ 拆成多行，一行一个动作：${cut(act, 30)}`);
    else if (length > (budget.widescreen ? 88 : 72)) warn(`动作行过长（${length} 字）→ 拆行：${cut(act, 30)}`);

    // v5.0 A10: 静音可读 — 躺回/装昏前需有可见触发源
    if (found(POSTURE_SLEEP) && !near(EXTERNAL_TRIGGER)) {
      warn(`[A10 静音可读] ${here} 动作行写「${found(POSTURE_SLEEP)}」，但本行与上一行 △ 均未见外部触发源（火光/脚步/开门声）→ 静音观看易误判为无故昏倒：${cut(act, 32)}`);
    }
    // v5.0 A10: 道具来源守恒 — 掏出武器/钥匙需指明物理位置
    if (found(PROP_DRAW) && !near(PROP_SOURCE)) {
      warn(`[A10 道具守恒] ${here} 动作行写「${found(PROP_DRAW)}」，未指明从何处取出（如腰间/怀里/袖中/桌底）→ 下游易拍成凭空变出道具：${cut(act, 32)}`);
    }
    // v5.1 A11: 隐形感官外化 — 禁无物理媒介原地闭目闻香/听风
    if (found(EYES_CLOSED_SENSE) && !near(PHYSICAL_SCENT_CARRIER)) {
      warn(`[A11 感官外化] ${here} 动作行用闭眼表现闻香/听风但缺可见物理媒介 → 观众易误以为角色犯困发呆，请改为睁眼警觉+手指刮缆绳水渍/捻香灰凑鼻等可见动作：${cut(act, 34)}`);
    }
    // v5.1 A12: 单镜单物理形态 — 禁同一行 △ 让悬空闭兜网直接散开露人形
    if (found(NET_SUSPENDED) && found(NET_OPEN_BODY)) {
      warn(`[A12 单镜单形态] ${here} 同一行 △ 既悬吊网兜/包裹又直接散开露人形 → AI 极易在半空长出双腿变形，请拆成「闭合网兜砸积水水花遮挡切」+「下一拍甲板摊开态铁钩挑网揭示」两行：${cut(act, 34)}`);
    }
    if (actions <= 2 && found(EMPTY_OPEN)) warn(`[A16 感官钩子直入] 开场前两拍出现静态空景报幕或穿搭扫镜「${found(EMPTY_OPEN)}」→ 第 1 秒直接切入触觉/听觉/悬念活体动作`);
    if (!options.allowNativeBgm && found(NATIVE_BGM)) warn(`[A18 禁原生BGM] 动作行出现原生配乐指令「${found(NATIVE_BGM)}」→ 生成阶段只写现场环境声底与材质 SFX，BGM 留后期统一铺设`);
    if (found(DRUG_LABEL) && !near(DRUG_VISUAL_CUE)) warn(`[A19 不可拍标签] ${here} 写了旁白式状态「${found(DRUG_LABEL)}」但无可见证据（药渍/翻倒药碗/青紫唇色）→ 改为可拍视觉线索`);
    if (found(COMIC_ONOMA)) warn(`[A20 漫画拟声词] ${here} 动作行含夸张拟声标点「${found(COMIC_ONOMA)}」→ 改写具体物理撞击声效描写`);
    if (interior && found(EXTERIOR_HULL_VISUAL) && !/(?:舱外|头顶|传来|巨响|震动|木屑震落)/.test(act)) {
      warn(`[A21 内景穿外景] 内景${here} 直接描写了外部画面「${found(EXTERIOR_HULL_VISUAL)}」→ 改由舱内巨响、震落木屑或切外景拍`);
    }
    previous = act;
  };

  content.forEach((s, i) => {
    const heading = s.match(/^###\s*场\s*(\d+)/);
    if (heading) {
      scene = Number(heading[1]);
      interior = /[·\s]内(?:[·\s]|$)/.test(s);
      sceneOrder.push(scene);
      speaker = null;
      previous = '';
      return;
    }
    const geo = s.match(GEO_LINE);
    if (geo || /^\*\*(?:开场|场景)站位\*\*/.test(s)) {
      speaker = null;
      if (!scene) return;
      const value = (geo ? geo[1] : s.replace(/^\*\*(?:开场|场景)站位\*\*[:：]\s*/, '')).trim();
      staging.set(scene, value);
      if (!SPATIAL_ANCHOR.test(value)) warn(`[A9 站位锁] 场 ${two(scene)} 的空间/GEO 行缺少空间锚点词（画左/画右/居中/180°/主光/栅栏内外等）：${cut(value, 36)}`);
      const action = geo && value.match(GEO_ACTION_CN);
      if (action) errors.push(`[A14 GEO纯地标] 场 ${two(scene)} 的 GEO 地图混入了人物动作「${action[0]}」→ GEO 只写静态地标、180°轴线与主光方向`);
      return;
    }
    if (speaker && EMOTION_ONLY_PAREN.test(s)) {
      warn(`[A17 活表演] ${speaker} 的表演提示「${s}」仅写了空洞情绪形容词 → 改写可见肌肉/呼吸/停手微动作（如咬肌一紧、喉结滚动、手指骤停）`);
      return;
    }
    if (META_PREFIXES.some((p) => s.startsWith(p))) { speaker = null; return; }

    const tag = s.match(SEG_TAG)?.[1];
    if (tag) {
      segment = tag;
      if (!segmentWords.has(tag)) segmentWords.set(tag, 0);
      if (scene) segmentScenes.set(tag, (segmentScenes.get(tag) ?? new Set()).add(scene));
    }
    const name = !END_LINE.test(s) && s.match(SPEAKER)?.[1].trim();
    if (name) {
      speaker = name;
      if (!chinese && !EN_NAME.test(name)) errors.push(`说话人应为英文名：**${name}**`);
      return;
    }
    const quote = speaker && s.match(QUOTE_LINE)?.[1];
    if (quote) { checkDialogue(quote, i); return; }
    if (s.startsWith('【屏幕')) { [inScreen, screenLines, speaker] = [true, 0, null]; return; }
    if (inScreen && s.startsWith('>')) {
      if (++screenLines === 5) warn(`屏幕文字块超过 4 行（第 ${i + 1} 行附近），拆成两块或删减`);
      return;
    }
    inScreen = false;
    if (s.startsWith('△')) { speaker = null; checkAction(s); }
  });

  // v5.0 A9: 检查每场是否声明了 **开场站位**
  const unstaged = sceneOrder.filter((n) => !staging.get(n));
  if (unstaged.length) {
    (options.strictStaging ? errors : warnings).push(`[A9 站位锁] 场 ${unstaged.map(two).join(', ')} 缺少 \`**开场站位**：…\`（写明隔断/锚点物、人物内外与画左/画右朝向，防下游空间错位）`);
  }
  if (episode === 1 && openingActions.length) {
    if (options.genre === 'action' && ![...WIDE, '全景'].some((k) => openingActions.join(' ').includes(k))) {
      warn('[G1 action] EP001 开头缺定场镜头（大远景 / 俯降），观众没有空间和尺度的锚点');
    }
    if (options.genre === 'romance' && !budget.widescreen && WIDE.some((k) => openingActions.slice(0, 2).join(' ').includes(k))) {
      warn('[G1 romance·9:16] 竖屏言情 EP001 开头用了大远景定场：竖屏言情直接进尴尬或心动事件更快（横屏电影模式除外）');
    }
  }
  if (subtexts >= 8 && literalSubtexts / subtexts > 0.7) warn(`[A4] 中文潜台词 ${literalSubtexts}/${subtexts} 句像台词直译 → 至少把关键几句写成没说出口的话`);
  for (const [name, set] of [...segmentScenes].sort()) {
    if (set.size > 1) warn(`[分镜层] ${name} 横跨场次 ${list([...set].sort((a, b) => a - b))}：剧本可以不切段，交给分镜按一段一空间切`);
  }
  for (const [name, words] of [...segmentWords].sort()) {
    if (words > options.segWords) warn(`[分镜层] ${name} 对白 ${words} 词 > ${options.segWords}：剧本可以不切段，交给分镜拆`);
  }
  // v6.4 A15: 多场剧本需包含显式三阶跨段衔接标记
  if (scenes.length >= 2 && !SEAM_MARKER.test(text)) {
    warn('[A15 三阶跨段衔接] 多场剧本未显式标定跨段衔接模式（PREV_TAIL / 两级景别跳切 / 四大转场桥：冷暖门槛、Match Cut、物理遮挡、器物声桥）');
  }

  const end = content.findLastIndex((s) => END_LINE.test(s));
  if (end < 0) errors.push('最后缺 `**【Episode NNN 完 · 集尾钩子：type】**` 或 `**【第 N 集完 · 集尾钩子：……】**`');
  else {
    if (end !== content.length - 1) errors.push('结束标记之后还有内容');
    if (lastDialogue > end) errors.push('结束标记之后还有台词');
    if (!content.slice(Math.max(0, end - 3), end).some((s) => s.startsWith('△')) && lastDialogue < end - 4) {
      warn('集尾最后几行没有画面（△），钩子要落在可拍的画面或台词上');
    }
  }

  const overlays = count(/后期叠字/g, text);
  if (overlays > 4) warn(`后期叠字 ${overlays} 处（建议 ≤2 处）`);
  if (intro.includes('本集一句话')) {
    if (!intro.includes('上集观众记得什么')) warn('v2 信息区缺「上集观众记得什么」');
    const tables = count(/^\|\s*拍\s*\|/gm, text);
    if (tables < scenes.length) warn(`v2：每场要有一张拍表，现在 ${tables} 张、${scenes.length} 场`);
    if (!text.includes('✔ |')) warn('v2：拍表里没有任何「必保 ✔」的拍');
  }

  const total = dialogueWords + voiceOverWords;
  if (total > budget.words) errors.push(`对白 ${dialogueWords} + V.O. ${voiceOverWords} = ${total} 词/字，超过本集时长（${budget.seconds}s）预算上限 ${budget.words}`);
  if (total >= 60 && voiceOverWords > dialogueWords * 0.25) warn(`V.O. ${voiceOverWords} 词/字，超过对白的 25%，能外化的尽量外化`);
  const speech = total / (chinese ? 3.8 : 2.5);
  const beat = budget.widescreen ? 3.2 : 2.5;
  const estimate = speech + actions * beat;
  if (estimate > budget.seconds * 1.25) {
    warn(`确定性估算时长 ${round(estimate)} 秒（对白 ${round(speech)}s + 动作节拍 ${actions}×${beat}s），高于头部声明时长 ${budget.seconds} 秒 → 建议调高头部 \`**时长**\` 给足动作呼吸，切勿下游强压碎切`);
  }
  const slices = segmentWords.size ? `切片 ${segmentWords.size}段(${budget.seconds}s)` : `${budget.aspect} 声明 ${budget.seconds}s`;
  const stats = `场 ${scenes.length} · ${slices} · 对白 ${dialogueWords} · V.O. ${voiceOverWords} · 动作行 ${actions} · 真实估时 ${round(estimate)}s`;
  return { errors, warnings, stats };
}

const { values, positionals } = cli(USAGE, {
  mode: { type: 'string', default: 'overseas' }, aspect: { type: 'string', default: 'auto' }, genre: { type: 'string' },
  words: { type: 'string', default: '220' }, seconds: { type: 'string', default: '120' },
  'max-scenes': { type: 'string', default: '5' }, 'seg-words': { type: 'string', default: '28' },
  'strict-staging': { type: 'boolean' }, 'allow-native-bgm': { type: 'boolean' },
}, {
  choices: {
    mode: ['overseas', 'cn'], aspect: ['auto', '9:16', '16:9', '2.39:1'],
    genre: ['action', 'revenge', 'romance', 'suspense', 'family'],
  },
});
const options = {
  mode: values.mode, aspect: values.aspect, genre: values.genre,
  words: wholeNumber('words', values.words), seconds: wholeNumber('seconds', values.seconds),
  maxScenes: wholeNumber('max-scenes', values['max-scenes']), segWords: wholeNumber('seg-words', values['seg-words']),
  strictStaging: values['strict-staging'], allowNativeBgm: values['allow-native-bgm'],
};
const files = positionals.flatMap((path) => {
  const found = expand(path, /^ep?.*\.md$/i).filter((f) => f === path || !/\.before-polish|\.polish-report/.test(basename(f)));
  const numbered = found.filter((f) => /^ep/i.test(basename(f)));
  return numbered.length ? numbered : found;
});
if (!files.length) {
  console.error('没找到剧本文件');
  process.exit(1);
}
let failed = 0;
for (const file of files) {
  const { errors, warnings, stats } = lint(file, options);
  if (errors.length) failed++;
  console.log(`${errors.length ? '❌' : warnings.length ? '⚠ ' : '✅'} ${basename(file)}　${stats}`);
  report(errors, warnings, '   ');
}
console.log(`\n${files.length} 集，${failed} 集有 ❌`);
process.exit(failed ? 1 : 0);
