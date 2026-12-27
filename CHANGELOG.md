## 2026-12-28
- v1.291.10 修复启用出站代理后，创作助手生图可能报 401 或无法保存到历史记录的问题。感谢 @zhenyumi 提交 #51。
- v1.291.9 创作助手与 Roll 页面共用画师池、偏好、屏蔽和生成队列。补图按指定候选执行，存串保留原图配方与独立封面。连续 Roll 可在页面停止，额度不足或无法核实、费用上涨、切换 Key 或关页时停止。修复 Android 共用网关的引用。
- v1.291.8 Roll 串和创作助手按候选 ID 识别最早的原图，改过模板或 Seed 后也能找到，兼容旧助手标记。共用补图范围、样张可用性和角色分区的处理规则。
- v1.291.7 Roll 串按钮显示本轮实际张数，设置可查看可用与固定画师数、剩余组合和不能开始的原因。大词库在后台抽取。手机横图预留操作空间，进度与画师标签不再互相遮挡。
- v1.291.6 Roll 串按实际剩余组合抽取，收藏倍率高或接近抽完时也能凑足可用张数。统一处理画师名的括号、下划线与全半角差异，自动清理后保留近两轮降权依据，并加快大画师库抽取。
- v1.291.5 Roll 串确认费用后才保存新轮，整批成功并刷新历史后再清理未保留的旧候选。存图、删候选和改名保留下一轮设置。屏蔽名单或所需样张读取失败时暂停抽取，可在设置里重试。
- v1.291.4 Roll 串的进度、预览和重试跟随实际提交的候选，补图保留原轮次，多选点卡片只勾选。新轮排在前面，轮内按生成顺序展示，搜索或预览时仍能从顶栏停止。待生成配方送往实验室时保留独立角色。
- v1.291.3 实验室和风格串预览只有一张图也显示底部缩略图。风格串可直接从封面开始创作，历史图设为封面或从 Roll 串保存后能接着原图继续，重开不会重复显示。找不到原图的封面沿用风格串已保存的配方。
- v1.291.2 五种语言的 README 新增 Windows、macOS 和 Android 本机构建指南，每种格式都附有可直接复制的 AI Agent 指令和手动构建命令。
- v1.291.1 五种语言的快速上手指南均推荐直接运行源码版，补充日常启动、更新和切换版本前的备份说明。
- v1.291.0 新增面向 Apple Silicon 的 macOS 桌面测试版，支持系统菜单、⌘ 快捷键、程序坞生成进度和本地备份。关闭窗口后手机仍可访问工坊，按 ⌘Q 退出。感谢 @kcgoofee-jpg 在 [PR #2](https://github.com/HelloQun54321/nai-atelier/pull/2) 中提供初版适配和真机测试。[测试版安装说明](./docs/MACOS_DESKTOP.md)
- 补齐 Windows 和 macOS 安装包中的语言、收集器、漫画修补和本地服务模块。上传中途断开后，未完成的请求不再长时间阻止安装更新。

## 2026-12-27
- v1.290.14 支持在 NAS 和 Linux 服务器上用 Docker Compose 部署工坊。作品、缓存和一键备份分别保存在宿主机的 `local-data/`、`local-cache/` 和 `backups/`，重建容器后仍可使用。感谢 @zhenyumi 提交 #50。
- v1.290.13 实验室、风格串、Roll 串和漫画工坊可从生成按钮旁的下拉箭头打开选项。Roll 和漫画支持单独选择本页密钥。角色和提示词的封面设置可从详情或多选菜单打开，保存配置不会出图。图片悬浮层保持原样。
- v1.290.12 打开风格串后，四种生成模式都能从顶栏进入「轨迹」，查看分支、对比图片或从选中的版本继续。每条风格串单独记录本次会话的生成起点，浏览和对比不改草稿。
- v1.290.11 手机端移除创作助手悬浮球。普通页面点底栏「助手」，在实验室和编辑器点生成栏最右侧的星光，漫画工坊从底栏右侧打开漫画家助手。「全局设置」移到右上角「⋮」菜单末尾，未读更新提示随入口一起移动。
- v1.290.10 手机实验室的编辑分区改用小图标和短名称，只给当前项加上主题色高亮。提示词的权重操作保持一排，窄栏自动缩短按钮文字，切换括号和数值时位置不变。
- v1.290.9 手机实验室在「生成」上方新增一排历史缩略图，横滑回看，点图直接放大。软键盘弹起时收起缩略图。左侧显示额度或「按次」，右侧显示生成张数并打开选项，切换渠道时「生成」保持居中。
- v1.290.8 漫画工坊的宽屏竖页向屏幕中线靠拢，顶部工具随画纸对齐。窄窗口和小屏手机优先显示完整工具图标。「适应屏幕」按实际可用空间显示整页，放大后可平移查看纸边。
- v1.290.7 生成历史的图片详情中，「导入到实验室」和「轨迹」铺满一行，与上下控件对齐。极窄时「轨迹」收为图标，长风格串名称不再溢出按钮。
- v1.290.6 在轨迹里浏览旧图后，从历史页完整导入另一张，画布会自动定位到导入的版本。只取用部分词或参数仍保留浏览位置。
- v1.290.5 创作轨迹中等量增删词直接显示「替换」，手机浏览其他节点时也能看见生成起点的版本号，撤销新起点的按钮改用短文案。
- v1.290.4 创作轨迹卡片直接显示加减词数、画师权重、角色、CFG、步数和模型等变化。同组图数移到缩略图角落，保留摘要空间。统一新旧预设与生成尺寸的分组判断，单独生成样张不再改变草稿起点。
- v1.290.3 创作轨迹区分正在浏览的图片和生成起点，成图后自动定位，对比时不打断。可保留草稿另起路线，也可断开整组或接回原分支，图片和后续版本都保留。
- v1.290.2 实验室无需打开创作轨迹就能记录改词、换角色和调参的过程。草稿重开和历史导入保留来源，排队与多把 Key 的结果各归其位，换种子、改名或上锁仍归入同一组。
- v1.290.1 生成历史多选两图即可对比，支持跨页选择。单图详情与对比窗口可直接定位到实验室的创作轨迹，浏览不改草稿。
- v1.290.0 实验室顶栏新增「创作轨迹」。在点阵画布查看分支，同配方图片归组，选两张图对比提示词、权重与生成参数。点「从这里继续」再载入编辑区，保留锁定内容。手机画布与编辑区共用一条生成栏，底部不再重复显示。
- v1.289.154 实验室在手机和平板上共用底部生成栏，补齐 768 至 1023 像素宽度下四种模式的生成、数量与费用入口。
- v1.289.153 实验室新生成的图片随历史保存创作来源，区分同配方抽卡、改词和换底图。已有历史和图片保持原样。
- v1.289.151 漫画工坊桌面端的工作台和生成按钮移到左侧，页面缩略图移到画布右侧。漫画家助手仍在最右侧，手机布局不变。
- v1.289.150 满页叠框强化连续主画面引导，小窗保留纸色隔离带并去掉额外粗黑带。
- v1.289.149 普通白底多格页将生成引导移向纸边，细化框线并减少修边裁切，成品保留原分镜。
- v1.289.148 漫画整页不再因画格多自动拆页。仅在有效定位点超过 12 个且有完整格缝时分次生成。
- v1.289.147 漫画单格重绘按原坐标回贴，避免连续重绘越贴越大。普通白底重画改用细框引导。
- v1.289.146 漫画气泡快捷栏随尾巴方向换位，贴边、旋转或缩放时避开尾尖和旋转柄。
- v1.289.145 漫画设定新增黑白、彩色、自动，整页、单格重绘和破格前景使用同一偏好。旧作品默认自动。
  - 漫画家助手在已有会话也能随选格更新快捷建议，中等宽度下优先与工作台并排。手机后期选择气泡、文字或取色后直接回到画布，重新打开保留页签。
- v1.289.144 单格重绘后可按住对比、单独撤回底图，保留后来添加的嵌字和前景。
  - 角色旁可直接添加破格前景，可选重绘底格时排除对应角色。临时隐藏前景不影响导出。删除和重新生成前可预览范围，嵌字低频选项收进「更多外观」。
- v1.289.143 漫画整页需要分次生成时，按钮提前显示实际次数。重绘强度按格记忆，从 0.98 起显示「重画」。
  - 套用分镜模板前可选择在副本应用或替换本页。角色和气泡的默认定位会自动错开，保留手动位置。空白嵌字列表可直接选气泡或文字。

## 2026-12-26
- v1.289.142 漫画页的创作助手自动切换为「漫画家助手」，按作品找回会话，根据画布给出三个快捷动作，点击只填入草稿。窄屏打开助手时给画布留出更多空间。
  - V5 先生成整页，有整页底图后才显示「重绘第 N 格」。移除画格里的上传、历史填图和格内移图操作，保留整页底图菜单。悬停或触摸可预览生成范围。
  - 放下气泡直接输入，洗气泡可找回分镜原台词，点空白气泡自动居中嵌字。首次录入与放置或洗字可一起撤销。统一横竖排版与导出，空白台词不带示例字。
  - 修复首次点选后格号互换。切格、吸附、避让和出血增加画布反馈，选中破格前景可看见所属格与破出方向。
- v1.289.141 图生图更换底图后保留当前草稿，只有实际带入词参才提示成功。参考图改名按 Esc 可放弃修改，漫画画风参考里的大图预览、目录和归档确认可逐层返回。
  - 补齐 392 条界面文案的繁中、英语、日语和韩语翻译。接口返回数字或布尔值时，优先显示可读的错误原因。
- v1.289.140 漫画画格可拖到纸边自动吸附，也可在分镜属性或右键菜单单独开关四边出血。新增上下斜切、满页叠框和单侧无框三套模板。
  - 支持从本话角色生成 V5 透明破格前景，在画布直接拖动、缩放、旋转，按方向破出，默认只在格外加白边。选中前景时主按钮只重生成该前景。删格后可在「待分配」把前景放回其他画格，免去重新生成。
- v1.289.139 漫画新画格默认 2px。按框线出图会逐格清理多余内框，保留斜切、无框和黑底回忆效果。单格重绘沿用原页清晰度，增加强度滑杆（默认 0.88），保护邻格与叠框。
  - 精准参考仅在 AI 自由排版中提供全局画风。本话角色仍可一键加入分镜，移除角色图绑定和助手装配入口。AI 气泡保留手动换行，去掉台词外层双引号。
- v1.289.138 补齐漫画「出场角色表」与创作助手「漫画家」模式整本编排、落盘及受控整页生图闭环（`services/comic/comicTypes.ts`、`comicBookshelf.ts`、`comicStoryboardApply.ts`、`worker/routes/comicBookshelfRoutes.ts`、`scripts/agent-ui-bridge.mjs`、`scripts/prompt-agent.mjs`、`scripts/agent-tools-library.mjs`、`components/comic/ComicBookSpecModal.tsx`、`ComicInspector.tsx`、`ComicInspectorStyleTab.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicStudio.tsx`、`locales/messages.json`、`docs/PRODUCT_DECISIONS.md`）：
  - **书架路由与助手页级闭环**：新增 `POST /api/comic-books` 建书路由（含重复 ID 409 守卫），修复助手 `create_book` 405 与 `update_book` 局部合并更新；清理已下线命令白名单，挂载页级管理（`add_comic_page` / `duplicate_comic_page` / `reorder_comic_pages` / `delete_comic_page`）与统一画布规划原子落盘（`apply_comic_storyboard`，直接承接 `plan_storyboard` 输出转格内局部定位点并支持一步撤销）。
  - **轻量「本话出场角色」与按需精准参考装配**：`ComicBookSpec` 新增可选 `castMembers`（角色名、角色词、来源角色 ID 与可选精准参考资产快照），在作品规格弹窗维护，在设定页支持一键按需装配/清空精准参考（新建页仍不静默继承收费参考），在分镜页支持一键放置本话角色定位点；助手同步开放 `list_comic_cast` / `update_comic_cast` / `apply_comic_cast_references` 及 `add_comic_anchor` 的 `castId` 自动补全。
  - **受控整页生图触发**：`AgentUiBridge` 与 `runClientCommand` 支持按调用指定长超时（漫画生图 5 分钟），挂载 `generate_comic_page` 命令并支持 `requestId` 幂等防重；严格沿用只读拦截、标准模式按预计 Anlas/分区数确认（单张免费 Opus 直行、取消返回 `cancelled` 回执）与完全访问直行三档权限。
- v1.289.137 漫画「AI 自由排版」模式强化主题强调色参考分区视觉反馈与框线控件联动（`components/comic/ComicCanvasArtwork.tsx`、`ComicCanvas.tsx`、`ComicPageStrip.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicCanvasContextMenu.tsx`、`docs/PRODUCT_DECISIONS.md`）：
  - **画布与缩略图参考分区化**：开启「AI 自由排版」且未出图时，主画布与全部页缩略图（左侧页栏、顶栏页切换、书架卡片）同步改为随 `--nai-accent` 主题强调色联动的轻透参考填充与清晰虚线框（选中态同步保持虚线高亮、悬停实时提亮），隐藏格心「等待填图」占位图标与单格黑白网点，格号徽章弱化为虚线轻量区号牌；成图后维持非选中隐藏，避免与 AI 自画分镜线重叠。
  - **隐藏仅硬锁框生效的控件**：自由排版下，右侧分镜单格 `⋮` 菜单隐藏「无边框 / 边框粗细 / 边框色 / 底色」，画布右键菜单同步隐藏「无边框」，保留叠框、定位点、画面词、旋转与单格重绘等有效操作。

## 2026-12-25
- v1.289.136 漫画工坊全链路实测回归修复与体验打磨（`services/comic/comicLayoutTemplateRenderer.ts`、`comicPageEngine.ts`、`comicPromptShared.ts`、`comicInpaintEngine.ts`、`comicPromptBuilder.ts`、`comicBookshelfService.ts`、`comicStorage.ts`、`comicBubbleCleaner.ts`、`components/comic/ComicCanvas.tsx`、`ComicStudio.tsx`、`ComicBookshelfModal.tsx`、`ComicBookSpecModal.tsx`、`ComicInsertPageModal.tsx`、`ComicPageStrip.tsx`、`ComicInspector.tsx`、`ComicInspectorStyleTab.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicInspectorShared.tsx`、`components/ToolbarPopover.tsx`、`components/themeDetails.css`、`components/PromptLibraryUnifiedNavigation.tsx`、`locales/messages.json`）：
  - **Variant C+ 消除双层黑框 & 双区拼合精度修正**：默认 14px 格缝遵循「接缝零露白铁律」（`maskExpandPx=2`、`covThreshold=0.30`）并在 1/8 量化后对落入有框画格内沿的 `mask=0` 像素加硬黑封边，配合 trim 阶段按格清边与外缘护城河擦除，彻底消除矩形/斜切/叠框内侧的双重平行黑框；双区拼合改用原区比例 clip 裁缝，消除接缝错位与无格缝白带。
  - **AI 出气泡去小头像**：气泡定位点槽位统一注入非人物引导与去重的人物/头像负面抑制词，空泡与带字泡均不再被模型塞入多余角色小头像。
  - **「智能消」（LaMa）连续拖拽与实时预览修复**：`ComicCanvas` `lama-erase` 改由 `activeDragRef` 同步采集多点轨迹、`pointerdown` 阻止原生拖图并过滤 `pointercancel` 误提交，拖拽中实时渲染洋红白边连续笔迹，单点轻点亦保证最小实心掩码半径。
  - **单标签新建页 409 根治 & 状态同步加固**：新增/插入/复制/删除页合并离页草稿为单次保存并跳过冗余自动保存，`comicBookshelfService` 写队列自动衔接同客户端递增 revision（外部 409 仍如实抛出）；新增按书变更序号与删除标记防止过期响应回滚或复活已删作品，跨书切换基于 `hasUnsavedEditsRef` 保障离页落盘不丢失；恢复首次生成原图校验同源防假恢复并实时同步页缩略图；全部漫画助手命令（含 `edit_comic_panel`/`apply_comic_layout`/`style_comic_bubbles`/`layout_comic_bubbles`/`inspect_comic_canvas`）统一读最新草稿 ref 并兼容省略 `pageId`。
  - **弹窗层级、阅读序角标与心智细节**：书架/作品规格改走 `ImagePreviewPortal` 脱离左侧栏遮挡且保留安全模式保护、补齐书架 `Esc` 顶层守卫；新建页样式下拉改为 Portal 渲染；导入插页内历史选图提至 `zIndex=1700`（单调阶梯 `1500 < 1600 < 1650 < 1700`）；深色液态玻璃浮层菜单提高底色对比度；画布格号角标改用阅读序（与分镜 Tab 1:1 对齐）并迁至气泡层下方且切入后期/嵌字工具自动隐藏；底部缩放浮条预留安全下边距；自由排版模式提供柔和虚线参考框；新建页不再静默继承收费精准参考；改写/清空正面词自动解绑旧风格串卡片；定位点超 12 槽改为非打断内联提醒（>24 槽红字 + 底部可见原因）；角色库增加区分副标；后台未激活提示词库不再在窄屏串出移动端文件夹抽屉。
- v1.289.135 漫画「设定」页将「严格按画布框线出图」单开关改为与「气泡方式」同款的「分镜方式」双选项分段切换（`按框线出图` ｜ `AI 自由排版`），使两种整页出图意图直观成对呈现（`components/comic/ComicInspectorStyleTab.tsx`、`locales/messages.json`、`docs/PRODUCT_DECISIONS.md`）。
- v1.289.134 漫画后期升级为「去字遮字」三档工具：纯前端 0 模型魔棒洗气泡 + 自动内接嵌字、按需本地 LaMa 智能消除笔与纯色涂抹兜底（`services/comic/comicBubbleCleaner.ts`、`services/comicInpaintModels.mjs`、`services/comicInpaintService.ts`、`scripts/lama-inpaint.mjs`、`scripts/media-gateway.mjs`、`components/comic/ComicInspectorLayersTab.tsx`、`ComicInspector.tsx`、`ComicCanvas.tsx`、`ComicStudio.tsx`）：
  - **洗气泡（0 模型毫秒级魔棒 + 拉框洗字）**：直接点击整页底图中 AI 生成的浅色气泡即可自动沿内壁洗白乱码/错字并严格保护黑边框，支持按最大内接矩形自动在泡内原位新建居中可编辑文字框（与洗白合并为单步 `Ctrl+Z` 撤销）；遇到边框有缺口的气泡支持拉框洗字并保护框内闭合黑边与触边线稿。
  - **智能消（按需本地 `lama_fp32.onnx` 背景修复）**：复用现有 `onnxruntime-node` + `sharp` 与断点续传/SHA-256 校验体系，后期页原地提供约 208 MB 的 LaMa 修复模型按需下载、暂停/继续与删除清理；划抹压在彩色画面或网点上的文字后松手自动调用 `/api/comic-inpaint/erase`（同步 `REFLECT_101` 镜像补边 + 区域最大值下采样 + 仅回写蒙版像素），不脑补新乱码、零生图额度消耗，并复用 LAN Cookie 与 HTTPS 来源守卫。
  - **R2 短 URL 持久化与撤销保护**：魔棒洗白、LaMa 消除及本地上传整页底图优先走 `/api/upload` 落盘 R2 获取短 URL（游客/离线自动等比压缩回退），彻底避免大体积 PNG base64 触发书架保存 413，同时保留首次生成原图留底与撤销栈 `blob:` 引用保护。
- v1.289.133 漫画工坊统一回归「只做整页」V5 Infill Variant C+ 锁框直出与单格逆向像素锁局部重绘（`services/comic/comicPageEngine.ts`、`comicInpaintEngine.ts`、`comicLayoutTemplateRenderer.ts`、`comicReferences.ts`、`comicExporter.ts`、`comicBookshelf.ts`、`components/comic/ComicStudio.tsx`、`ComicCanvas.tsx`、`ComicPageStrip.tsx`、`ComicInspector.tsx`、`ComicInspectorStyleTab.tsx`、`ComicInspectorManualPanelTab.tsx`）：
  - **画布格子统一为整页模具**：彻底移除逐格单独文生图与逐格抗裂压制词，`page.panels` 直接作为唯一数据源编译 Variant C+ 底图引导边、1/8 严格二值块掩码与出图矢量修边；点击底部「生成整页 / 重新生成整页」一次性汇总全页画面词与定位点（自动换算为整页坐标）出整页成图，超 5 格或 12 个定位点且存在干净自然格缝时静默自动拆双区并无缝拼合。
  - **V5 精准参考与自由构图无缝衔接**：设定页新增「严格按画布框线出图」单开关（默认开 = Variant C+ 锁框，关 = 纯文生图自由排版）；当开启锁框且启用了 V5 精准参考而当前官方局部重绘暂不支持精准参考时，自动切换实测通过的 V5 图生图锁框底图以保留精准参考（未来官方开放局部重绘精准参考后自动切回 Variant C+），同时保留氛围参考接口占位。
  - **单格逆向像素锁局部重绘与整页底图管理**：整页出图后，分镜顶栏与分镜操作菜单提供「重绘本格」（Focused 局部重绘 + 1/8 二值掩码 + 选区外 100% 逆向像素锁，并按画布 cover 视口对齐非等比例底图）；分镜顶栏新增「整页底图」菜单支持上传整页图、历史选图、恢复首次生成原图与清空整页图，画布/缩略图/导出均优先消费整页成图并向后兼容旧逐格草稿。
- v1.289.132 漫画工坊默认选中首格、去除底部黄色提示字并恢复右侧操作台四边圆角（`components/comic/ComicStudio.tsx`、`ComicInspector.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicInspectorShared.tsx`、`components/themeDetails.css`）：
  - **多格默认选首格**：初始化、切页、套用模板及删除当前格时默认选中首格，画布清空选区或切到后期嵌字时右侧分镜栏与费用估算自动回退至本页上一选中格或首格，移除「请点选画格或顶部格号条」多格空白态（仅真正 0 格时显示新建空态）。
  - **去除底部黄色提示字**：`ComicGenerateBar` 移除生成按钮上方的琥珀色提示行，保留禁用按钮 `title` 悬浮说明与按钮内 Anlas 费用徽标，对齐实验室底栏观感。
  - **恢复右侧面板圆角**：移除 `themeDetails.css` 桌面端强行清零 `.comic-inspector` 圆角/描边/阴影的覆写，使右侧操作台在圆角与玻璃/磨砂主题下与左侧 `页面` 栏对称呈现四边圆角（拖拽把手同步避开圆角段，移动端抽屉内仍保持无双层边框）。

## 2026-12-24
- v1.289.131 修复漫画后期「涂抹遮字」色块与漫画区取色框在深色/玻璃主题下看不清边框、选中圈被吞的问题（`components/themeDetails.css`、`components/comic/ComicInspectorShared.tsx`、`ComicInspectorLayersTab.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicSettingsPopover.tsx`、`ComicBookSpecModal.tsx`）：在玻璃/填充/降透明度/高对比及强制色规则中为 `data-swatch="true"` 增加豁免，恢复纯白/纯黑色块与选中 `--nai-accent` 描边高亮圈；统一全漫画区色块与取色框的高对比描边，并在涂抹色块与吸管/橡皮工具间加细竖线分隔。
- v1.289.130 去除漫画工坊桌面顶栏工具条的外层灰胶囊，改为适度舒展与语义短竖线分组（`components/comic/ComicToolRail.tsx`、`ComicToolbar.tsx`）：桌面端移除顶栏中区工具的灰色外框与胶囊包裹，直接平铺于顶栏平面并保持画布居中对齐，适度放宽间距与横向热区，用与右侧一致的 `ToolbarDivider` 短竖线分为「选择｜模板 加格 切格｜气泡 文字」三组；工具按钮补齐 `data-control-size="compact"` 并改用跟随主题强调色的内描边激活态，手机端底部悬浮工具坞保持不变。
- v1.289.129 修复漫画工坊分镜顶条与紧凑控件在外观细节/窄屏主题下的几何变形，并合并精简重复的「第 X 格」标题行（`components/themeDetails.css`、`index.css`、`components/comic/ComicInspector.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicInspectorShared.tsx`、`ComicInspectorLayersTab.tsx`、`ComicInspectorFontLibrary.tsx`、`ComicBookshelfModal.tsx`、`ComicInsertPageModal.tsx`）：
  - **紧凑控件尺寸豁免**：为漫画检查器及书架弹窗的紧凑按钮、格号索引、迷你图标、色块与自定义比例卡片接入 `data-control-size="compact" | "custom"` 豁免，不再被液态玻璃/外观细节主题的 `--nai-control-height`、大圆角或窄屏 44px 底线拉伸成竖椭圆或压扁卡片。
  - **分镜顶条合并去重**：移除重复的「第 X 格」标题行，将当前格的「上传本地图片 / 历史选图 / 更多操作」并入 36px 单行顶条右侧（`格 1 2 3 4  + | ↑ 🖼 ⋮`，未选格隐藏、0 格不展示空顶条）；当前格有配图时在滚动区顶部展示对称缩放条，无图时直接进入「画面」，并修复无内容分节的上下留白对称性。
- v1.289.128 隔离漫画「AI 出气泡」模式下的历史手工气泡（`components/comic/ComicCanvas.tsx`、`ComicInspectorLayersTab.tsx`、`ComicInspector.tsx`、`ComicInspectorStyleTab.tsx`、`ComicStudio.tsx`、`ComicPageStrip.tsx`、`services/comic/comicBubbleMode.ts`、`comicExporter.ts`、`locales/messages.json`）：
  - **忽略隔离**：选「AI 出气泡」后历史手工气泡不再显示在画布上，也不可拖动或改字；导出成图与页面缩略图同样不绘制，避免与 AI 气泡重复。
  - **保留与手动转换**：后期页嵌字列表保留被忽略的手工气泡并淡化标注「AI 出气泡模式忽略」，仅保留「转为气泡定位」与删除；支持「全部转为气泡定位」一键批量。原手工气泡数据完整保留，切回「后期加气泡」原样恢复。
  - **切换提示**：从「后期加气泡」切到「AI 出气泡」且存在未转手工气泡时提示一次，可选「全部转为气泡定位」或「仅忽略」，不自动转换。
- v1.289.127 修复 Windows 11 默认终端（Windows Terminal `1.25+`）双击桌面快捷方式或 `NaiPromptManager.bat` 时窗口一闪而过、无法启动服务的竞态问题（`NaiPromptManager.bat`、`tests/scripts/desktop-launcher.test.mjs`）：将 `wt.exe` 重开新窗改为 `start "" /wait` 同步等待交接完成再退出原窗，并在 `wt.exe` 异常返回时自动回退至当前控制台直接启动服务。
- v1.289.126 修复漫画右侧操作台展开/收起折叠区时垂直滚动条撑出导致的水平抖动（`index.css`、`components/comic/ComicInspectorStyleTab.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicInspectorLayersTab.tsx`、`ComicPageStrip.tsx`）：为漫画三页操作台与左侧页面列表统一接入 `.comic-scroll-area`（`scrollbar-gutter: stable` + 6px 无箭头透明轨道细滚动条），展开卡片时内容宽度恒定不跳动。
- v1.289.125 精简分镜气泡定位点卡片，移除 12 款样式选择器与后期转换器（`components/comic/ComicInspectorManualPanelTab.tsx`、`ComicInspectorShared.tsx`、`ComicInspector.tsx`、`ComicStudio.tsx`、`locales/messages.json`）：
  - **回归定位 + 提示词定位**：气泡定位点卡片仅保留名称、台词（留空 = AI 画空泡 / 填词 = AI 直出文字）与补充提示词，彻底移除 12 款矢量样式选择器与「转为后期文字 / 转为可编辑气泡」转换器，12 款矢量气泡样式仅归属后期页。
  - **中性气泡默认词**：新建气泡定位点不再写死 `soft` 形状，默认走中性黑描边白底对白泡（不与手写补充形状词冲突），旧草稿已有 `bubbleShape` 继续兼容读取。
- v1.289.124 统一漫画分镜定位点为点状坐标锚点，移除气泡虚线预演框、「+ 场景」入口与死图例（`components/comic/ComicCanvas.tsx`、`ComicCanvasFloatingToolbars.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicInspectorShared.tsx`、`ComicStudio.tsx`、`scripts/agent-tools-library.mjs`、`services/comic/comicStoryboardAgent.mjs`）：
  - **统一点状坐标锚点**：气泡定位点不再以可缩放的虚线椭圆「气泡预演」或独立悬浮条展示，与角色统一为「颜色 + 类型图标 + 与右侧 1:1 对应序号 + 短名/台词胶囊」点状标记；支持画格旋转换算、偏移防跳变拖拽、空格平移保护、单步撤销恢复与点击同步展开右侧卡片。
  - **入口与图例收敛**：分镜区标题收敛为「定位点」，移除「+ 场景」新增入口与失效的 `● 叠框` 图例（整格环境统一写进「画面」描述，Agent `add_comic_anchor` 同步收敛为 `character | bubble`）；旧草稿中的 `scene` / `inset` 锚点保持展示、编辑、删除与生图兼容。
  - **后期模式干净隔离**：「后期加气泡」模式下画布不再渲染生图已忽略的旧气泡锚点，右侧保留淡化展示与「后期模式忽略」标识，支持一键转为可编辑气泡或删除。
- v1.289.123 全面重构漫画右侧操作台 UI 布局与视觉体系，对齐全站主题材质与设计语言（`components/themeDetails.css`、`TagAutocompleteTextarea.tsx`、`components/comic/ComicInspector*.tsx`、`ComicReferenceField.tsx`、`ComicCanvasFloatingToolbars.tsx`、`ComicStudio.tsx`、`ComicBookSpecModal.tsx`、`ComicBookshelfModal.tsx`、`ComicTemplateManagerModal.tsx`）：
  - **全站设计语言统一**：右侧操作台接入 `.comic-inspector` 贴边直板与主题材质契约（玻璃去盒、统一 `data-appearance="control"` 尺度与圆角、`--nai-accent` 激活态与滑块），清理硬编码靛蓝，并为漫画弹窗补齐 `operation-dialog`；顶栏 `SegmentedControl size="md"` 与内部 `size="sm"` 拉开主次，统一 `ChevronRight` 折叠语法。
  - **设定与分镜减噪**：漫画窄栏提示词翻译区默认折叠为单行摘要（含非画风词警示），展开后多行单层顺滑滚动，消除三层滚轮互吞；分镜页格号条降为 `h-8` 轻编号行并固定末尾 `+` 按钮，移除 112px 迷你舞台并将角色/场景/气泡锚点合并为原地展开手风琴，负面词默认折叠。
  - **后期页与悬浮条协同**：涂抹遮字、气泡/文字控件统一 `h-7` 与 `SegmentedControl`，气泡形状固定 4 列不跳变，补齐独立文字复制与未选中态嵌字列表；字体管理收敛为「管理字体」标准模态弹窗（支持移动端顶层显示与 `Esc` 隔离）；画布气泡悬浮条精简为高频微操条（横/竖、`A-/A+` 统一 12–56、复制/删除）。
- v1.289.122 移除漫画工坊顶栏左右两个多余面板折叠按钮，桌面端页条与右侧操作台保持常驻展开，手机端保留底栏抽屉与面包屑切页（`components/comic/ComicToolbar.tsx`、`ComicStudio.tsx`）。
- v1.289.121 修复创作助手重启首次打开误报“模型不可用”及漫画工坊视图上下文错认 V4.5 问题（`components/PromptAgentPanel.tsx`、`components/comic/ComicStudio.tsx`、`services/comicAgentContext.ts`、`services/promptAgentCoordinator.ts`、`scripts/prompt-agent.mjs`、`scripts/agent-tools-system.mjs`、`scripts/agent-tools-creative.mjs`）：
  - **消除启动竞态误报**：`PromptAgentPanel` 仅在当前会话已解析就绪后再校验已选模型是否可用，重启首次打开时不再因模型列表先于会话返回而误弹「模型不可用，请重新选择」。
  - **完整对接漫画工坊 V5 上下文**：新增漫画实时快照通道，同步作品/页码/画布/分镜/选中格/`dialogueMode` 与真实 `v5Model` 到创作助手和 `ui_context`；服务端与知识/文档工具按视图分治，在漫画视图与漫画家模式下彻底隔离后台实验室 V4.5 草稿。
- v1.289.120 细化 AI 出气泡模式禁用联动，重构创作助手漫画家模式入口为斜杠命令与状态行轻提示（`components/comic/ComicToolRail.tsx`、`ComicCanvas.tsx`、`ComicCanvasContextMenu.tsx`、`ComicCanvasFloatingToolbars.tsx`、`ComicInspector*.tsx`、`ComicStudio.tsx`、`components/PromptAgentPanel.tsx`）：
  - **AI 出气泡严格互斥**：选「AI 出气泡」时禁用顶栏「气泡 (B)」与快捷键、隐藏右键「添加气泡」与后期页气泡贴图/外观编辑区（历史气泡仍可查看文字与删除），气泡定位点一键转为后期独立文字；后期专注涂抹遮字、文字与字体库。
  - **助手漫画家入口**：移除底部输入栏胶囊，改为 `/漫画家`（`/comic`、`/普通`、`/退出漫画家`）斜杠命令，并在识别到漫画工坊时于顶部「已读取：漫画工坊」状态行右侧提供轻量进入/退出提示。
- v1.289.119 漫画模式工作台瘦身、统一分格画布与气泡/后期能力升级（`components/comic/ComicStudio.tsx`、`ComicCanvas.tsx`、`ComicInspector*.tsx`、`services/comic/comicPromptBuilder.ts`、`comicPromptShared.ts`、`comicStoryboardAgent.mjs`、`components/PromptAgentPanel.tsx`）：
  - **统一分格画布**：分镜统一为单一格子画布（多格分镜 / 单满页格），历史 AI 整页草稿自动迁移，移除 AI 整页模式、后端素材库与独立贴纸/图片图层入口。
  - **工作台瘦身**：右侧收敛为「设定 / 分镜 / 后期」，取消选格悬浮条，底部统一为实验室同款单生成按钮。
  - **2 档气泡方式与实测配方**：气泡方式简化为「后期加气泡（默认）/ AI 出气泡」，新建作品可选；AI 出气泡支持 12 款黑描边白底框形、画格上半区坐标约束、抗裂格配方与按说话角色自动定向尾巴，直出文字走 `Text:` 末尾协议。
  - **后期极简涂抹遮字与吸色**：提供白/黑涂抹笔刷、橡皮与画布吸管取色（`Alt` 点击）；单个气泡可本地选图压缩为自定义底图，无需后端素材库。
  - **创作助手「漫画家」模式**：新增漫画家模式切换，聚焦漫画工坊并自动启用漫画工具组。

## 2026-12-23
- v1.289.118 修复漫画操作台底部圆角与间距（`components/comic/ComicInspector.tsx`、`ComicInspectorShared.tsx`、`components/themeDetails.css`）：
  - **底部圆角**：操作台根节点裁切到面板圆角，底部生成栏改为透明继承面板材质，不再用不透明矩形盖住底部圆角。
  - **底部间距**：桌面端漫画工作区在所有材质下统一保留底部外间距，右侧操作台与左侧漫画预览列表底边对齐。
- v1.289.117 统一漫画操作台三页底部固定生成栏（`components/comic/ComicInspector.tsx`、`ComicInspectorShared.tsx`、`ComicInspectorStyleTab.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicInspectorAiPageTab.tsx`、`ComicStudio.tsx`）：
  - **三页共用同一底栏**：设定、分镜、后期页共用固定两行底栏；设定页不再只有“下一步：分镜”引导按钮，三页均可按当前创作模式直接生成（后期页已有成图时显示“重新生成…”）。
  - **紧凑信息行**：状态摘要（逐格 / AI 整页 · 模型 · 黑白/全彩）与小字引导（下一步：分镜 / 下一步：后期 / 回到分镜）同行；警告直接替换摘要，不再额外占行，切页高度稳定。
  - **按钮与费用**：逐格多格时保留紧凑的“生成剩余 N 格 / 全部重新生成”次按钮；选中定位点时当前格费用与格号保持一致。
- v1.289.116 修复风格串工作台同步、共享收藏刷新、提示词库编辑与旧多人组合展示的回归（`App.tsx`、`components/ChainEditor.tsx`、`ChainList.tsx`、`PromptLibraryBrowser.tsx`、`PromptCombinationComposerDialog.tsx`、`tests/components/ChainEditor.workspace.test.tsx`、`tests/components/TagLibraries.test.tsx`、`tests/components/PromptLibraryBrowser.test.tsx`、`tests/integration/App.externalChain.test.tsx` 等）：
  - **风格串工作台同步**：缺省 `labActive` 不再被误判为后台标签而吞掉 props 更新；外部底图导入沿用当前编辑模式的提示词与参数，不再借用目标模式旧草稿；保存完成后不再被同一份旧 props 回滚本地草稿。
  - **语言与共享收藏刷新**：风格串卡片随语言切换刷新；共享收藏已加载时，同窗口收藏变更只同步内存快照，不再强制重读整库覆盖刚保存的收藏。
  - **提示词库编辑**：原文条目详情恢复「编辑」入口；旧多人组合的编辑弹窗按角色名展示全部成分，与详情页保持一致。
  - **测试契约同步**：按现行界面迁移画廊、生成历史、画师/角色库、提示词库、风格串工作台与资源工具栏的相关测试；保留行为与数据边界断言，不改动业务契约。
- v1.289.115 将页面级临时错误与警告横条统一改为一次性确认弹窗，保留弹窗内重试与恢复动作（`components/ConfirmDialog.tsx`、`components/AitagGallery.tsx`、`components/ArtistLibrary.tsx`、`components/ChainEditorPreview.tsx`、`components/ChainList.tsx`、`components/CreationFootprint.tsx`、`components/DanbooruGallery.tsx`、`components/GenHistory.tsx`、`components/GlobalSettings.tsx`、`components/InspirationGallery.tsx`、`components/MobileLabDock.tsx`、`components/PixivGallery.tsx`、`components/PromptAgentPanel.tsx`、`components/PromptAgentSettings.tsx`、`components/RecycleBinPanel.tsx`、`components/footprint/FootprintWorkshop.tsx`、`components/comic/ComicConflictDialog.tsx`、`components/comic/ComicInspectorManualPanelTab.tsx`、`components/comic/ComicInspectorAiPageTab.tsx`、`components/comic/ComicStudio.tsx`）：
  - **弹窗替代横条**：同一错误文案不重复打断；错误消失或重试动作触发后可再次提示；提示不再突然挤出页面或底栏，布局保持稳定。
  - **覆盖入口**：图库与灵感页、画师库、风格串列表与预览生成错误、生成历史、回收站、创作足迹、全局设置与助手配置/会话、移动端实验室底栏，以及漫画工作台版本冲突（加载最新 / 覆盖保存 / 另存为副本）与定位点数量提醒。
- v1.289.114 重构漫画工作台右侧三页为「设定 / 分镜 / 后期」，统一用户界面术语并补齐生成后流程闭环（`components/comic/ComicBookSpecModal.tsx`、`ComicBubbleCandidatePanel.tsx`、`ComicCanvas*.tsx`、`ComicInspector*.tsx`、`ComicSettingsPopover.tsx`、`ComicStudio.tsx`、`services/comic/comicAiPageEngine.ts`、`locales/messages.json`、`tests/components/ComicBookSpecModal.test.tsx`、`tests/components/ComicInspectorStyleTab.test.tsx`、`tests/components/ComicStudio.test.tsx`）：
  - **三页与术语统一**：右侧页签改名为「设定 / 分镜 / 后期」；设定页拆为「生成方式」与「页面与气泡」，页面底色统一为「白底 / 黑底」；全站将锚点、引导格、锁框、双区、叠加画框、出血格、预埋速度线、效果文字、正看原图等改为定位点、分镜格、按框线出图、分半页、画中画、超出页边、先画集中线、独立文字、取消对比；气泡定位转可编辑气泡等入口同步更名。
  - **气泡方式与新建作品**：设定页与作品规格的「对白与气泡策略」改为「气泡方式」，选项为「不画气泡，我后期加 / AI 画空泡，我填台词 / AI 直接画气泡和短台词」；新建作品弹窗可直接选择（默认不画气泡）。
  - **流程闭环与防错**：分镜生成出图后出现「下一步：后期」；后期页新增「识别空白气泡」入口（无画面时禁用并提示先生成画面）；内容为空时生成按钮禁用并直接提示缺项；「清成图」增加确认弹窗并说明清理范围；AI 整页出图设置移除重复页面底色，仅保留按框线出图与光照等；状态摘要以可点样式跳回设定页。
  - **可发现性与降歧义**：定位点列表增加颜色图例与「已用 / 建议」数量提示；镜头设置两个输入框补固定标签；局部重绘面板移除裸坐标、按钮统一为「局部重绘」并默认对齐当前选中的分镜格；气泡与文字排版按钮改为「改为横排 / 改为竖排」；分半页操作改为「上半页 / 下半页（或左半页 / 右半页）」与「拼回整页」；素材卡片操作触屏常显、字体缓存移除文案更明确；同步补充四语翻译。
- v1.289.113 为漫画模式补齐顶栏可见保存按钮与 `Ctrl+S` / `Cmd+S` 立即保存当前页（`components/comic/ComicToolbar.tsx`、`ComicStudio.tsx`、`ComicCanvas.tsx`、`locales/messages.json`、`tests/components/ComicStudio.test.tsx`）：
  - **顶栏保存按钮**：位于撤销/重做与导出之间，桌面显示「保存」文字、手机显示图标，点击立即落盘并依次反馈「保存中…」「已保存」（约 2 秒后恢复）；悬停标题与 `aria-keyshortcuts` 标明 `Ctrl+S`。
  - **`Ctrl/Cmd+S` 全局保存**：拦截浏览器保存网页默认行为，输入框聚焦时同样生效；画布内联编辑台词/文字时先提交当前输入再保存最新内容；版本冲突时交由顶部冲突横幅处理，不静默覆盖。
- v1.289.112 修复漫画左侧页条、顶栏页面弹层与书架的页面缩略图丢失气泡台词、文字、贴纸、叠框与 AI 叠加层的问题（`components/comic/ComicPageStrip.tsx`、`components/comic/ComicBookshelfModal.tsx`、`tests/components/ComicPageThumbVisual.test.tsx`）：
  - **整页缩略图完整复刻图层内容**：`ComicPageThumbVisual` 改为按真实 `layerStack` 顺序、显隐、不透明度与混合模式渲染分格（含旋转/图内缩放偏移/叠框 zIndex 排序与橙色描边）、手绘、图片层、矢量/自定义图片气泡与自动换行台词、独立文字和贴纸，不再在 AI 整页出图后退化为单张 `<img>`；同步补齐 AI 引导格（含叠框白外边、网点与速度线）、破格前景块、AI 气泡锚点及双区半成品图。
  - **页条/顶栏/书架统一复用**：书架 `PageThumbnail` 与顶栏「页面与作品」弹层共用同一整页缩略图，书架页卡保留已出图格数进度徽标。
- v1.289.111 精简漫画内置分镜模板至 12 个实用骨架，取消快捷分类标签并升级统一的「分镜模板管理」系统（`services/comic/comicLayoutTemplates.ts`、`comicCustomTemplates.ts`、`worker/routes/comicBookshelfRoutes.ts`、`components/comic/ComicTemplateManagerModal.tsx`、`comicTemplateLibraryView.ts`、`ComicTemplatePreview.tsx`、`ComicToolRail.tsx`、`ComicStudio.tsx`、`tests/services/comicStudioCore.test.ts`、`tests/components/ComicStudio.test.tsx`、`tests/worker/routes/comicBookshelfRoutes.test.ts`）：
  - **内置模板精简与快捷弹层去标签**：内置模板由 45 个收敛为 12 个响应格缝、对 AI 出图友好的纯矩形实用版式（以日漫右起 `hero-right` 替代 `hero-left`，移除写死坐标的 `med-*` 花哨斜切、镜像重复与过碎多格）；快捷弹层移除 5 个分类胶囊，按「置顶 → 自定义 → 未隐藏内置」直接平铺，原「大图浏览」升级为「模板管理」入口。
  - **统一「分镜模板管理」与双端持久化**：新增 `ComicTemplateManagerModal` 统一管理自带与自定义模板，支持一键套用、搜索、置顶/取消置顶、隐藏/恢复显示（含一键「全部显示」）、复制任意模板为自定义副本、保存当前页为新模板、行内重命名、用当前页覆盖更新、删除及 JSON 导入/导出（自定义模板上限提升至 100 条并完整保留无框/底色/速度线属性）；新增复用 D1 既有 `settings` 表的 `GET/PUT /api/comic-templates` 持久化同步与单飞防乱序推送，清缓存或跨端访问不丢失。
- v1.289.110 收敛漫画画格自动避让为凸多边形单边整退并彻底修复切格“剑气”与跨多格连续切（`services/comic/comicSnapping.ts`、`comicLayoutTemplateRenderer.ts`、`comicStorage.ts`、`comicTypes.ts`、`components/comic/ComicCanvas.tsx`、`ComicStudio.tsx`、`tests/services/comicStudioCore.test.ts`、`tests/components/ComicStudio.test.tsx`）：
  - **画格自动避让重构为单边整退（修复适应时整格消失）**：移除脆弱的手写凹多边形布尔差集/边界缝合引擎，加格或拖格压入旧格时改为沿外扩格缝的候选单半平面整边退让并保留面积最大的单一凸多边形（彻底消除 L 形微台阶导致整格蒸发，大格缺一角场景继续使用叠框，兼容历史凹多边形草稿与 AI 整页出血裁切标记 `bleedCarved`），同步修复共线点清理、矩形防误折成三角形、共享格缝推拉约束冲突及 React StrictMode 下撤销/重做栈同步。
  - **彻底消除切格无限延长“剑气”并支持跨多格连续切**：建立预览与执行同源的严格有限线段贯穿判定（`evaluateSegmentCutOnPolygon` / `evaluateSegmentSliceAcrossPanels`），未画完整贯穿两侧边界的短线、仅碰单边或远处未触及的画格均绝不误切；取消起点单格锁死，一条完整切线可同时连续切开所有被贯穿的画格并一步撤销（覆盖逐格与 AI 整页双模式），预览仅高亮真正可切的画格并在有效贯穿段显示切缝。

## 2026-12-22
- v1.289.109 完善漫画对角切角点吸附、L 形拖边拉平变口、已有画格变更自动避让开关与真实页边距磁吸（`services/comic/comicSnapping.ts`、`comicTypes.ts`、`comicPreferences.ts`、`components/comic/ComicCanvas.tsx`、`ComicStudio.tsx`、`ComicSettingsPopover.tsx`、`locales/messages.json`、`tests/services/comicStudioCore.test.ts`、`tests/components/ComicStudio.test.tsx`）：
  - **对角切与角点优先磁吸**：`snapCutPointToPanels` 改为顶点优先吸附（`isVertex` 标记 + 画布角点双环高亮），解除切格终点 `crossedEnd` 首次穿边锁死，并在两点直切遇近角/凹角内缩失败时自动回退半平面偏移裁剪，确保角到角与近角对角切稳定生效。
  - **L 形/台阶边拖平变回矩形**：`moveNormalizedPolygonEdge` / `moveNormalizedPolygonVertex` 增加零长边塌缩与共线顶点合并，拖动凹台阶外边与内凹边平齐时自动吸合并塌缩多余顶点（6 顶点 L 形丝滑变回 4 顶点矩形 `口`）。
  - **全链路自动避让与设置开关**：在「画布与版式设置 → 画布辅助」新增「自动避让重叠画格」开关（默认开启，补齐多语翻译）；将避让从「加格」扩展到「移动画格 / 拖边 / 拉角与顶点」（覆盖逐格与 AI 整页，支持任意多边形与斜切梯形精确轮廓避让），松手后统一避让并将整次拖拽与避让压为单条撤销记录（与「共享格缝联动推拉」互补）。
  - **真实页边距磁吸参考线**：`snapComicPanelDrag` 与 `snapSmartNewPanelPoint` 改用 `resolvedMargins.bounds` 替代硬编码 4% 磁吸线，关闭「页边距边界锁」后靠近真实页边距虚线仍可柔和磁吸、离远自由出血；同步对齐 AI 引导格的页边距边界约束。
- v1.289.108 修复漫画「加格」一次拖框生成两个画格的冒泡 Bug，并实现基于全局格间距的原有画格自动收缩与自适应变形避让（`components/comic/ComicCanvas.tsx`、`ComicStudio.tsx`、`services/comic/comicSnapping.ts`、`tests/services/comicStudioCore.test.ts`、`tests/components/ComicStudio.test.tsx`）：
  - **根治加格双触发**：移除 `stageRef` 到外层 `scrollRef` 的 `pointerup`/`pointercancel` 冒泡双提交，并在 `finishDrag` 入口加同步 `activeDragRef` 守卫（覆盖拖框加格、单击空白填白与 AI 整页引导格），同步修齐 AI 整页模式下吸附/填白对叠加框的过滤。
  - **画格自动避让与变形引擎**：新增 `subtractRectFromNormalizedPolygon` 与 `carvePanelsForNewRect`，新增普通画格时按作品全局 `gutterX / gutterY` 自动外扩避让区：完全覆盖的旧格直接消失、局部重叠自动沿格缝收缩或自适应变形为 L 形/凹多边形、自动吸收贴边细刺且不误伤已有凹槽空白，保留被收缩旧格的原有提示词与画面（跳过叠加框与锁定格），整次避让与加格合并为一步撤销并同步覆盖逐格与 AI 整页模式。
- v1.289.107 极简化漫画新建弹窗、顶栏画布工具条与切格交互，取消独立浮动图层抽屉并在「嵌字」补齐极简上下层移动（`components/comic/ComicBookSpecModal.tsx`、`ComicToolRail.tsx`、`ComicCanvas.tsx`、`ComicInspectorLayersTab.tsx`、`ComicInspector.tsx`、`ComicStudio.tsx`、`tests/components/ComicBookSpecModal.test.tsx`、`tests/components/ComicStudio.test.tsx`，并移除已废弃的 `ComicToolOptionsBar.tsx` 与 `ComicLayersPanel.tsx`）：
  - **新建漫画作品弹窗瘦身**：仅保留「作品名称」与「纸张画幅（4 档预设 + 宽高）」，移除新建态的创作模式、色彩模式、初始画风与默认版式小字摘要（建书后在右侧「画风」页随时调节并由后续新增页继承），「作品规格」编辑态保持完整。
  - **顶栏收敛为 6 颗核心工具且零浮动条**：只保留「选择 / 模板 / 加格 / 切格 / 气泡 / 文字」，移除 `...` 二级菜单、画笔/橡皮/前景色/抓手/缩放/移图/贴纸顶栏入口、所有画布顶部浮动选项条与模板底部的跨页切换按钮（保留画布空格/中键平移、滚轮与右下缩放胶囊、画格悬浮条移图与 `Alt+拖`）。
  - **切格回归纯划线与边角辅助**：移除正交/斜切切换、横2/竖2/横3 等分预设与格间距滑块，改为自由划线 + 端点自动吸格边/角点 + 偏离水平/垂直 5° 内自动轻吸附（`Shift` 强锁 15°、`Alt` 临时关闭轻吸附）。
  - **取消右上浮动图层抽屉，嵌字列表补齐上下层移动**：右侧第三页继续叫「嵌字」，保留「气泡 / 文字 / 贴纸 / 图片」添加入口与属性编辑，将底部「页面嵌字与叠图」列表升级为按真实 `layerStack` 前后顺序展示并提供每行「上移一层 / 下移一层」（支持撤销）与删除，保持老作品手绘/图层数据导出兼容。
- v1.289.106 精简漫画顶栏左上角作品/页面入口并移除多余页标题控件（`components/comic/ComicToolbar.tsx`、`ComicStudio.tsx`、`tests/components/ComicStudio.test.tsx`）：顶栏左上角按钮收齐为 `h-9`，改为「亮色半粗体作品名 + 轻胶囊页码徽章 `n/total` + 下拉箭头」，移除冗余的 `BookOpen` 图标、`/ 第 N 页` 双斜杠与主次倒置样式；同步清理「页面与作品」弹层内的漫画页标题输入框及缩略图下的页标题文字，仅保留清晰两位页码（与左侧页条一致）。
- v1.289.105 修复本地网关启动时 `st-chatu8` / `st-baibai` 桥接历史同步误报「需要局域网访问密码」的回归（`scripts/media-gateway.mjs`、`tests/integration/media-gateway.test.mjs`）：为本进程构造的 `internalWorkerRequest` 增加模块私有 `Symbol` 标识与显式回环 `Host: localhost:3000`（并修复 `readNaiGatewayUrl` 内部展开覆盖请求头），在严格保持 PR #49 对外部缺失/非回环 `Host` 拦截（仍回退 `invalid.local`）的前提下恢复内部桥接直连本地 Worker 放行，并补齐端到端回归测试。
- v1.289.104 校准漫画顶栏画布工具条与漫画页共轴居中，并将「创作模式」收归「画风 → 生图规格」（`components/comic/ComicToolbar.tsx`、`ComicInspector.tsx`、`ComicInspectorStyleTab.tsx`、`ComicInspectorShared.tsx`、`ComicStudio.tsx`、`tests/components/ComicStudio.test.tsx`、`tests/components/ComicInspectorStyleTab.test.tsx`）：
  - **画布中轴共轴与防撞夹紧**：顶栏中区工具条改为按画布容器（`canvasWrapRef`）真实中心轴实时计算 `translateX` 对齐，随左页条开合、右栏开合与拖拽调宽即时跟手，并按左右剩余空隙夹紧，宽屏与漫画纸张严格共轴、窄桌面不压左右按钮。
  - **消除右栏顶部双层胶囊**：移除右栏顶部的独立模式切换栏，恢复单层「画风 / 分镜 / 嵌字」步骤栏；将「创作模式（逐格 / AI 整页）」归入「画风 → 生图规格」首项，画风页内切换模式留在当前页签不再强跳「分镜」，并在底栏规格摘要同步回显模式（如 `逐格 · V5 High · 全彩`）。
- v1.289.103 桌面端将漫画画布工具条并入顶栏中区、创作模式移至右侧栏顶部并释放画布底部高度（`components/comic/ComicToolRail.tsx`、`ComicToolOptionsBar.tsx`、`ComicToolbar.tsx`、`ComicInspector.tsx`、`ComicStudio.tsx`、`ComicCanvas.tsx`、`index.css`、`tests/components/ComicStudio.test.tsx`）：
  - **顶栏承载画布工具与向下弹层**：桌面端（`≥768px`）将「选择 / 模板 / 加格 / 切格 / 气泡 / 文字 / 更多」内嵌至顶栏弹性中区，容器宽度足够时显示图标与短字、窄桌面自动折为纯图标防重叠；`模板` 浮层、`更多` 菜单及气泡框形弹层在顶部模式统一切为向下展开。
  - **释放底部画布空间与选项条顶部内浮**：桌面端清空画布底部工具坞（仅保留右下角缩放胶囊），将画布内层底边距收窄为 `md:py-6`、自动缩放扣减由 `116px` 降至 `56px`；动态工具子选项条改为画布顶部悬浮不顶动布局。手机端（`<768px`）维持底部悬浮工具条与「编辑」抽屉入口并补齐底部安全区补偿。
  - **创作模式统一收归右侧栏顶部**：「逐格 / AI 整页」直切按钮全断点统一置于右侧检查器顶部（紧贴「画风 / 分镜 / 嵌字」页签上方），同步清理原顶栏偏移锚点样式 `.comic-status-anchor` / `--comic-status-offset`。
- v1.289.102 修复提示词翻译区批量隐藏单元导致顺序交错错乱的问题（`services/tagTranslations.ts`、`components/TagAutocompleteTextarea.tsx`、`tests/services/tagTranslations.test.ts`、`tests/components/TagAutocompleteTextarea.test.ts`）：将屏蔽锚点重算、槽位解析与恢复逻辑抽成共用纯函数，批量或分步隐藏时基于删除前的统一视觉序列更新所有隐藏项锚点并统一 `originalIndex` 为删除后可见列表插槽下标，消除连续隐藏块与后续正常词 1 对 1 交错、末尾批量恢复倒序以及重复词锚点错配，同时支持局部恢复中间隐藏项与删除可见词后自动重锚定。
- v1.289.101 合入漫画工坊气泡视觉智能排版、批量样式与助手画布命令，并整合画师库索引提速与长会话摘要优化（合并 PR #47 by @283Gawin；`services/comic/comicAgentLayout.ts`、`comicBubbleLayout.ts`、`comicBookshelfService.ts`、`components/comic/ComicStudio.tsx`、`ComicPageStrip.tsx`、`scripts/agent-tools-library.mjs`、`prompt-agent.mjs`、`agent-ui-bridge.mjs`、`media-gateway.mjs`、`artist-samples.mjs`、`agent-compaction.mjs`、`components/ArtistLibrary.tsx`、`SmartImage.tsx`、`locales/messages.json`、`PROJECT_AGENT.md` 及对应单测）：
  - **漫画气泡智能排版与批量样式**：新增统一批写与气泡排版服务（规避隐藏/空障碍物与非法字号），创作助手通过 `manage_comic_studio(action="canvas_command")` 新增读取页面、切页、视觉看底图（`inspect_comic_canvas`）、画格编辑、AI 分镜编排（支持客户端断连取消与自定义素材传递）、批量调整气泡填色/描边/字色/字号/宽高/形状、按人脸避让区与说话者方位自动排版及一次生成嵌字；保持原子批更新、整批撤销与只读边界，保留原有画布命令向后兼容。
  - **页条交互与书架写入保护**：为漫画页条缩略图补齐语义按钮与四语无障碍标签，切页时同步刷新 `booksRef`、清理残留气泡候选框并在普通编辑态即时落盘离开页；漫画书架的保存与删除接入串行写队列，与多标签页 revision 同步协同工作。
  - **画师库、图片加载与长会话摘要优化**：画师图包建库改用 4 字节字宽快路径与 V5 Full 单趟校验索引、单图按偏移直接读取；`ArtistLibrary` 稳定目录切片引用，`SmartImage` 避免首次测宽前重复拉取小档位缩略图；提高大模型长会话摘要输出预算并区分「输出截断」与「误返工具调用」报错提示。
- v1.289.100 修复通过 Cloudflare Tunnel 等本机反向代理访问时局域网密码认证失效并统一加固回环鉴权（合并 PR #49 by @zhenyumi；`scripts/media-gateway.mjs`、`tests/integration/media-gateway.test.mjs` 等）：`handleLanUnlock`、`hasValidLanCookie`、`isPixivConnectionMutationAllowed` 与本地 SillyTavern 桥接接口统一校验回环 IP + 严格解析的回环 Host，避免反代流量被误判为本机直连而跳过 Cookie 签发或绕过受保护接口；同步修复缺失 Host 转发回退并按反代客户端 IP 隔离密码错误限流计数。
- v1.289.99 重构漫画「新建作品 / 作品规格」、工作台右上角实时版式设置与「漫画书架」界面（`services/comic/comicBookshelf.ts`、`components/comic/ComicBookSpecModal.tsx`、`ComicSettingsPopover.tsx`、`ComicToolbar.tsx`、`ComicStudio.tsx`、`ComicBookshelfModal.tsx`、`locales/messages.json`、`tests/services/comicStudioCore.test.ts`、`tests/components/ComicBookSpecModal.test.tsx`、`tests/components/ComicBookshelfModal.test.tsx`、`tests/components/ComicStudio.test.tsx`）：
  - **极简新建与按画幅匹配默认值**：新建漫画作品弹窗移除盲调版式滑块，仅保留作品名、画幅（撑满两列对齐的宽高输入）、等宽两列创作/色彩模式、初始画风与一行实时默认版式摘要；按 4 种画幅自动套用默认边距、格距、框线与读写方向（同步修复方形画幅 `square-page` ID 错配导致的默认方向失效）。编辑态「作品规格」修齐 2 列滑块、描边联动开关、展开隐藏重复摘要与底栏分割线。
  - **工作台右上角现有设置接管实时版式**：复用顶栏右上角现有 `Settings2` 按钮升级为无遮罩「画布与版式设置」浮层，上区提供实时驱动当前画布与作品规格的页边距、格间距、阅读方向（含同步重排格号）、默认气泡文字、默认框线及「纸张画幅与作品名…」入口，下区保留原有 5 项画布辅助开关。
  - **漫画书架层级与降噪重构**：顶栏仅保留工程导入/导出，连续阅读与打包导出 ZIP 归入当前作品栏，主按钮聚焦「+ 新增一页」并在页卡网格末尾增加虚线新增尾卡；统一「作品 / 逐格」术语；左侧作品列表补齐首帧封面缩略图；页卡去除刷屏 `手动逐格` 与压图 `当前编辑` 蓝胶囊（改为例外模式角标 + 底栏小蓝点），底栏操作桌面悬停显现、区分边界禁用态与删除危险悬停态。
- v1.289.98 优化共用「选择风格串」弹窗与风格串选择字段视觉（`components/StyleChainPickerDialog.tsx`、`tests/components/StyleChainPickerDialog.test.tsx`）：
  - **弹窗默认收起文件夹栏**：打开「选择风格串」弹窗时桌面端与手机端均默认收起左侧文件夹侧栏，点击左上角文件夹按钮按需展开，为瀑布流留出更多展示空间。
  - **待实测改为小眼睛徽章**：弹窗紧凑卡片上的「待实测」标签改为仅显示 `EyeOff` 图标的琥珀色圆角胶囊（悬停保留「待实测」提示），消除窄卡文字折行并与 `V5 Full` 模型胶囊等高同行。
  - **风格串大缩略图对齐参考卡片**：`StyleChainPickerField` 已选状态升级为 `h-12 w-9` 竖向缩略图（与「精准参考」卡片尺寸比例统一）并附克制的模型短标签，未选状态保持紧凑单行。
- v1.289.97 去掉漫画画风页 V5 模型档位 `High (23步)` 中的固定步数后缀（`components/comic/ComicInspectorShared.tsx`、`tests/components/ComicInspectorStyleTab.test.tsx`）：High 档步数可在高级生图参数中自由调节，改为简洁的 `High`，仅实际锁定 14 步的 `Medium (14步)` 保留步数提示。
- v1.289.96 为命令行启动台新增自定义主题实时切换快捷键并解除 Windows Terminal 配色覆盖（`scripts/launcher-tui.mjs`、`scripts/launcher-shell.mjs`、`scripts/local-server.mjs`、`tests/scripts/launcher-tui.test.mjs`）：
  - **解除标签页强覆色**：移除 WT fragment 中硬写的 `colorScheme: "NAI Atelier Obsidian"` 与 `tabColor: "#101724"`，让 `NAI Atelier` 标签页自然继承用户自己的 Windows Terminal 主题。
  - **单主色派生调色板与 `[5] 主题` 快捷键**：内置 6 套精选主色预设（默认蓝 / 暖橙 / 琥珀金 / 绯红 / 翠绿 / 紫罗兰）并兼容任意 `#RRGGBB` 自定义色值，按单主色自动派生顶边框、标题渐变、访问密码底色与按键帽配色；底部新增 `[5] 主题`（支持 `5`/`５`/`T`/`Ctrl+T`，五语均严格 76 列对齐），按下即时重绘预览并原子保存至 `local-data/launcher-theme.json`（同时支持 `NAI_LAUNCHER_THEME` 环境变量覆盖）。
- v1.289.95 修复启动后台 TUI 完成勾号在 Windows 11 终端中显示为紫色的问题（`scripts/launcher-tui.mjs`）：将易被 Segoe UI Emoji 劫持成彩色紫色 Emoji 的 `✔`（U+2714）与同类错误符号 `✖`（U+2716）分别替换为纯文本单宽符号 `✓`（U+2713）与 `✕`（U+2715），恢复受 `#34D399` 绿色与 `#F87171` 红色 ANSI 前景色控制。
- v1.289.94 重排漫画工坊「画风」页签层级、补齐正面词方案 A 智能折叠与精准参考缩略图预览（`components/comic/ComicInspectorStyleTab.tsx`、`ComicInspector.tsx`、`ComicInspectorShared.tsx`、`ComicReferenceField.tsx`、`locales/messages.json`、`tests/components/ComicInspectorStyleTab.test.tsx`、`tests/components/ComicStudio.test.tsx`）：
  - **高频前移与对称折叠**：按「风格与精准参考 → 生图规格 → 正面词 → 负面词 → 高级生图参数」重排；负面词改为默认折叠，正面词拆为独立可折叠区块并按方案 A 自动决定初始态（空白草稿或命中非画风防呆标红时自动展开，已选风格串且无告警时默认折叠，编辑中保持展开不打断输入），标题栏汇总词条数与防呆警示角标，高级参数摘要补充 `Variety+` 标记。
  - **同会话切页签保持状态**：画风页三项折叠态抬升至 `ComicInspector` 内存态维护（不落盘），在「画风 / 分镜 / 嵌字」间切换不再重置，切换漫画页时自动恢复方案 A 判断。
  - **精准参考缩略图与去冗余**：V5 仅含单一参考能力时移除多余的「参考选择」小标题；已选参考图时在卡片内渲染可点击的竖向缩略图条（最多展示 5 张、超出显示 `+N`，单张并排展示名称与类型，停用态置灰降透明并附「已停用」徽章，加载失败回退占位图标）。

## 2026-12-21
- v1.289.93 统一液态玻璃主题的蓝色激活按钮/分段/标签质感，对齐侧栏左上角 `NAI Atelier` 图标徽章风格（`components/themeDetails.css`、`components/workspaceTabBar.css`）：移除原有 26%→13% 垂直渐变与顶沿白高光边，改为平透 15% 强调底 + 22% 细强调描边 + 轻投影与柔和强调蓝字色（同步覆盖分段选中态、`data-glass-active` 胶囊、`workspace-mode-tabs` 与深色激活标签页，并修复降透明回退块遗留语法）。
- v1.289.92 重构漫画工坊顶栏与生成设置分层，并补齐黑白/黑底模式的画布实时视觉反馈（`components/comic/ComicToolbar.tsx`、`ComicSettingsPopover.tsx`、`ComicStudio.tsx`、`ComicInspector.tsx`、`ComicInspectorStyleTab.tsx`、`ComicInspectorAiPageTab.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicInspectorShared.tsx`、`ComicCanvas.tsx`、`ComicPageStrip.tsx`、`components/themeDetails.css`、`locales/messages.json`、`tests/components/ComicStudio.test.tsx`）：
  - **顶栏减负与模式直切**：移除顶栏中区重型「生成与模式设置」胶囊弹窗，改为纯 `[ 逐格 | AI 整页 ]` 直接分段切换；移动端（`<sm`）在检查器底部抽屉顶部同步补齐切换入口。
  - **画风与 AI 整页就近归位**：右栏「画风」在负面词与高级生图参数之间新增「生图规格」（V5 模型档位、色彩模式、页面底色、对白与气泡策略），紧贴受 Medium 锁定的高级参数；AI 整页编排模型与破限盾牌零增高嵌入「本页剧情」标题行右侧，锁框/底色/环境光照/草图与拟声词融画收为「生成整页」上方单行折叠条；分镜底部生成栏回显当前模型与色彩摘要并支持一键跳回画风页。
  - **黑白/黑底画布可见反馈**：白底常规 / 黑底回忆杀统一双向同步 `draft.backgroundColor` 与 `draft.aiPage.gutterStyle`，逐格与 AI 整页单页切换黑底均即时体现在画布与页条缩略图；切换「黑白网点漫」时未出图分镜格、未生成引导格与缩略图实时叠加非破坏性 SVG 网点纸纹理与墨灰描边，不篡改已出图原像素与导出结果。
- v1.289.91 对齐漫画画风页「高级生图参数」与实验室生图参数面板（`components/comic/ComicInspectorStyleTab.tsx`、`ComicInspector.tsx`、`ComicStudio.tsx`）：按图一顺序重排为质量预设｜负面预设 → 采样器｜噪声调度 → 生成步数｜种子（含强制置空）→ 引导控制 + Variety+ → CFG Scale｜CFG Rescale，窄右栏保持两列与分隔线；移除种子下方的「锁上次 Seed」按钮。
- v1.289.90 修正漫画高级参数区的分组（`components/comic/ComicInspectorStyleTab.tsx`、`tests/components/ComicStudio.test.tsx`）：「引导控制」整组保持一体，标题与 Variety+（多样性）同行，CFG Scale / CFG Rescale 紧接其下；生成步数与种子分别独占整行（种子行含强制置空开关与输入），不再拆开引导控制组。
- v1.289.89 修正漫画「高级生图参数」位置并接入实验室同款「强制置空」（`App.tsx`、`components/comic/ComicStudio.tsx`、`ComicInspector.tsx`、`ComicInspectorStyleTab.tsx`、`tests/components/ComicStudio.test.tsx`）：
  - 参数区作为「负面词」下方的普通可折叠区块，默认折叠、向下展开，不再固定依附在底部；窄右栏保持同高对齐：生成步数 ｜ Variety+（多样性）对换到原种子位置并与左侧输入控件同顶底；种子回到引导控制右侧并与标题同基线。
  - 移除种子旁自造的「随机」按钮，改为与实验室相同的全局 `forceEmptySeed`「强制置空」开关（复用 `appearancePreferences.forceEmptySeed` 与 App 的 `handleForceEmptySeedChange`）；开启时禁用种子输入与「锁上次 Seed」，占位「已强制置空 (随机)」，所有漫画生图描述符直接使用全局 `forceEmptySeed`，不再被草稿残留 seed 短路。
- v1.289.88 将「高级生图参数」从顶栏「生成与模式设置」移回漫画画风页底部（`components/comic/ComicInspectorStyleTab.tsx`、`ComicSettingsPopover.tsx`、`ComicToolbar.tsx`、`ComicStudio.tsx`、`tests/components/ComicStudio.test.tsx`）：固定在「下一步：分镜」上方始终可见，默认折叠（内容限高内部滚动）；设置弹层只保留创作模式、模型档位、色彩模式、对白策略与 AI 整页设置，不再重复展示高级生图参数。
  - 字段与排序对齐现有「参数设置」面板：质量预设、负面预设 → 采样器、噪声调度 → 生成步数、种子（随机 / 锁上次 Seed）→ 引导控制 + Variety+（多样性）→ CFG Scale、CFG Rescale；窄右栏按两列排列，无横向溢出。模型档位/色彩/画幅/倍率/强制免费仍由漫画模式设置、作品规格与生成费用栏负责，不在参数区重复。
- v1.289.87 漫画画风页在选风格串下方新增「参考选择」（`components/comic/ComicReferenceField.tsx`、`ComicInspectorStyleTab.tsx`、`ComicInspector.tsx`、`components/reference/ReferenceWorkspace.tsx`、`services/comic/comicReferences.ts`、`comicTypes.ts`、`comicStorage.ts`、`comicPromptBuilder.ts`、`comicAiPageEngine.ts`、`comicInpaintEngine.ts`、`ComicStudio.tsx`、`locales/messages.json`、`tests/services/comicStudioCore.test.ts`、`tests/components/ComicStudio.test.tsx`）：
  - **参考选择**：画风页按当前模型能力列出「精准参考」，点击打开参考选择弹窗（复用精准参考工作台的上传/粘贴/搜索/选槽），字段显示已选张数/未选择状态并可清除；选择结果写入草稿，应用风格串与新建页会继承精准参考。
  - **生成接入**：手动分镜与 AI 整页自由构图编译参数会带入精准参考并参与费用估算；V5 当前局部重绘／锁框整页不支持精准参考时自动跳过并提示。
  - **氛围参考预留**：V5 系列未开放氛围参考时界面与请求自动隐藏跳过（当前只有精准参考）；数据字段、弹窗页签与请求编译分支保留，能力开放后可直接启用。
- v1.289.86 精简漫画画风页并校正正面提示词标记位置（`components/comic/ComicInspectorStyleTab.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicInspector.tsx`、`locales/messages.json`、`tests/components/ComicStudio.test.tsx`）：移除画风页「风格」标题行的提示词库/复制/更多操作按钮，负面提示词框不再渲染提示词库/复制/清空等工具栏按钮，仅保留提示词编辑；正面提示词标记改为选风格串下方独立「正面词」标题行（含非空圆点），与「负面词」一致，手动分镜「画面」同步调整并补齐「正面词」多语言词条。
- v1.289.85 修复漫画权重工具条数值模式下输入框被主题全局控件高度撑高裁切的问题（`components/TagAutocompleteTextarea.tsx`）：为紧凑版与普通版数值权重 `<input>` 增加 `data-composite-input="true"`，跳过主题输入框的固定高度与圆角覆盖，恢复与 `−` / `+` 同高 28px 的垂直对齐。
- v1.289.84 优化漫画画风页权重工具条与提示词区交互（`components/TagAutocompleteTextarea.tsx`、`components/themeDetails.css`、`components/comic/ComicInspectorStyleTab.tsx`、`ComicInspectorShared.tsx`、`ComicInspectorManualPanelTab.tsx`、`tests/components/ComicStudio.test.tsx`、`tests/components/TagAutocompleteTextarea.test.ts`）：
  - 修复填充主题下矮分段控件子按钮高度溢出容器造成的「括号 / 数值」垂直错位与裁切，权重工具条按钮统一垂直居中且不收缩，窄栏自动换行不截断文字。
  - 漫画提示词文本框与 Tag 翻译区支持右下角拖拽改高，拖拽后锁定手动高度不被自动量高覆盖；拖拽翻译区右下角不再误触插入提示词。
  - 正面提示词有内容时显示与负面一致的标题圆点，手动分镜「画面」同步补齐；画风页与手动分镜的负面词默认展开。
- v1.289.83 统一漫画顶栏左右侧栏开关样式（`components/comic/ComicToolbar.tsx`）：两侧开关都只用 ghost 悬停反馈，去掉属性面板展开时的蓝底常亮与玻璃激活标记，同时为两侧补齐 `aria-pressed` 状态。
- v1.289.82 固定漫画页条开关位置并将新建/导入收进页条标题行（`components/comic/ComicToolbar.tsx`、`components/comic/ComicPageStrip.tsx`、`components/comic/ComicStudio.tsx`、`tests/components/ComicStudio.test.tsx`）：页条收起/展开按钮常驻顶栏左侧同一位置不再跳动；移除页条底部操作栏，新建页与导入插页改为页条标题行右侧的紧凑图标按钮，缩略图列表不再被底栏遮挡。
- v1.289.81 修复漫画分镜选中后四条边中点只显示十字移动光标、没有对应方向缩放光标的问题（`services/comic/comicGeometry.ts`、`components/comic/ComicCanvas.tsx`、`tests/components/ComicStudio.test.tsx`、`tests/services/comicStudioCore.test.ts`）：新增按边法线与页面像素纵横比映射缩放光标的 `resolvePanelEdgeResizeCursor`，手动画格与 AI 引导格的上下水平边显示 `↑↓`、左右垂直边显示 `←→`，斜边与旋转分镜取最近方向的斜向缩放光标。
- v1.289.80 修复漫画工坊页序调整后默认页码标题错位，并将右侧属性面板改为可拖拽调宽（`services/comic/comicGeometry.ts`、`components/comic/ComicStudio.tsx`、`components/comic/ComicToolbar.tsx`、`index.css`、`locales/messages.json`、`tests/components/ComicStudio.test.tsx`、`tests/services/comicStudioCore.test.ts`）：
  - **默认页标题跟随页序**：新增/删除/复制/重排/插页/导入与加载书架时，仅把仍是默认「第 N 页」的页标题同步到实际页序，自定义标题原样保留；顶栏面包屑在初始帧也按真实页序显示，消除「第 3 页 2/3」却选中缩略图 02 的错位。
  - **右栏可拖拽调宽**：属性面板左缘新增拖拽把手，宽度可在 300–560px（受画布最小 320px 约束）间调整并写入本地偏好，双击恢复响应式默认宽度；顶栏居中状态胶囊偏移改由 CSS 变量随栏宽实时联动，始终与画布中轴对齐。
- v1.289.79 漫画工坊嵌字页选中编辑区上移至叠加物列表之上（`components/comic/ComicInspectorLayersTab.tsx`）：点选气泡/文字/贴纸/图片后编辑区紧跟添加区下方展开，不再被列表推到屏外需手动下滚；页面叠加物列表下移至编辑区之后，素材库与字体库仍在页尾折叠。
- v1.289.78 调低液态玻璃深色蓝色高亮亮度并校准漫画顶栏状态胶囊与画布中轴对齐（`components/themeDetails.css`、`components/workspaceTabBar.css`、`components/comic/ComicToolbar.tsx`）：移除激活胶囊外蓝光晕、将半透渐变收至克制的 26%→13% 与柔和细边（不抢画布和主按钮焦点）；漫画顶栏居中胶囊按左右侧栏真实展开宽度动态偏移，与漫画页及底部操作菜单严格共轴。
- v1.289.77 优化漫画顶栏三段布局、底部画布工具居中与缩放右下角定位，并升级液态玻璃深色蓝色高亮通透质感（`components/themeDetails.css`、`components/workspaceTabBar.css`、`components/comic/ComicToolbar.tsx`、`ComicToolRail.tsx`、`ComicStudio.tsx`）：
  - **顶栏三段与底部模板归位**：漫画顶栏左区仅留作品/页面面包屑，「逐格 · V5 High · 全彩」状态芯片移至顶栏正中并补齐细玻璃描边胶囊；「分镜模板」移入底部画布操作条紧邻「选择 / 加格 / 切格」，点击向上弹出模板库。
  - **底部精准对齐**：操作菜单与工具选项条严格相对漫画页中轴居中，缩放胶囊拆出并固定至画布空白区右下角。
  - **液态玻璃通透蓝高亮**：移除液态玻璃深色模式下激活标签、分段选中块与工具激活态的高比例不透明灰底混色，统一改为纯强调色半透垂直玻璃渐变 + 顶部冰白镜面细高光边 + 亮蓝内描边与柔和微辉光（同步补齐 `prefers-reduced-transparency` 与 `prefers-contrast: more` 可达性回退）。
- v1.289.76 修复漫画「新建/编辑作品规格」弹窗横向撑破布局并收口多余的作品规格入口（`components/comic/ComicBookSpecModal.tsx`、`ComicSettingsPopover.tsx`、`ComicToolbar.tsx`、`tests/components/ComicStudio.test.tsx`）：将自定义宽高输入框包裹在独立 `w-24` 容器内避免与 `SETTINGS_INPUT_CLASS` 的 `w-full` 冲突导致主体横向溢出，并优化创作/色彩模式列宽比例；移除「画布辅助」底部与「分镜模板」底栏的重复作品规格入口，编辑页仅保留顶栏面包屑（作品菜单）一处与书架弹窗管理入口。
- v1.289.75 优化本地启动窗口 TUI 快捷键免切输入法体验并隔离 Wrangler 子进程输入（`scripts/launcher-tui.mjs`、`scripts/local-server.mjs`、`tests/scripts/launcher-tui.test.mjs`）：底部主快捷键改为数字键 `1 打开页面 / 2 重启 / 3 日志 / 4 退出`（同步支持全角 `１２３４`、`Ctrl+O/R/L/Q`、`Esc` 与原 `O/R/L/Q` 兼容），中文输入法下按键不再触发拼音候选框或需要切回英文；TUI 启用时隔离 Wrangler 回退子进程的 `stdin` 避免干扰原始终端模式。
- v1.289.74 精简漫画画布底部缩放胶囊并与工具胶囊齐平，将「边缘与网格吸附」收进右上角「画布辅助」浮层（`components/comic/ComicCanvasZoomBar.tsx`、`ComicSettingsPopover.tsx`、`ComicToolbar.tsx`、`ComicStudio.tsx`、`tests/components/ComicStudio.test.tsx`）：移除与点击百分比重复的 `适应屏幕` 图标按钮、统一底部缩放胶囊高度至 44px 与左侧工具条齐平，并将磁吸开关归并至顶栏右上角「画布辅助」。
- v1.289.73 重构漫画工坊原稿规格与顶栏浮层分层，把新建作品即可定型的规格从高频编辑顶栏剥离（`services/comic/comicTypes.ts`、`comicBookshelf.ts`、`comicGeometry.ts`、`components/comic/ComicBookSpecModal.tsx`、`ComicBookshelfModal.tsx`、`ComicSettingsPopover.tsx`、`ComicToolbar.tsx`、`ComicInspectorLayersTab.tsx`、`ComicPageStrip.tsx`、`ComicStudio.tsx`、`tests/components/ComicStudio.test.tsx`）：
  - **新建/编辑作品规格弹窗**：新增 `ComicBookSpecModal` 承载作品级 `ComicBookSpec`（纸张画幅与自定义尺寸、创作模式、色彩模式、可选初始画风串，以及折叠的页边距、横竖格间距、阅读方向、默认框线、页面底色、默认气泡文字方向与对白策略），新建选画幅预设自动联动阅读/文字方向，支持从书架、顶栏面包屑与画布辅助入口随时回改并实时同步当前页。
  - **顶栏弹层去重与职责归位**：拆分原三栏共用的 `ComicSettingsPopover`——状态胶囊独立打开「生成与模式设置」（保留创作模式、V5 档位、色彩模式、对白策略及折叠的高级生图/AI 整页参数），右上角设置图标独立打开「画布辅助」（仅留 4 项编辑辅助开关与原稿规格跳转）；原 `832×1216` 按钮更名为「分镜模板」并专注模板套用与单页跨页切换；「导出」改为弹层统一收纳 `1×/2×` 倍率、`PNG/WebP` 格式、导出当前页与整话 ZIP。
  - **字体库归位与快捷新建页**：字体库管理以默认折叠区归位至右侧「嵌字」栏；左侧页条「+ 新建页」新增轻量样式展开菜单（经典四格 / 满框底格 / 空白画布 / 跨页横版），移除原设置中反直觉的新建页默认骨架/画幅下拉。

## 2026-12-20
- v1.289.72 精简漫画工坊右栏「画风 / 分镜 / 嵌字」三大主面板，并将低频项收纳进右上角「漫画工坊设置」三栏浮层（`components/comic/ComicSettingsPopover.tsx`、`ComicToolbar.tsx`、`ComicInspector.tsx`、`ComicInspectorStyleTab.tsx`、`ComicInspectorManualPanelTab.tsx`、`ComicInspectorAiPageTab.tsx`、`ComicInspectorLayersTab.tsx`、`ComicInspectorFontLibrary.tsx`、`ComicStudio.tsx`）：
  - **顶栏状态条职责分离**：将原「画幅与模板」按钮拆分为可点击的 `逐格 · V5 High · 全彩` 状态按钮（点击直达设置框「生成」栏）与独立的 `832×1216` 画幅模板按钮。
  - **设置浮层三栏化**：在保留右上角 384px 贴边设置框（不遮挡画布实时预览）的前提下拆为 **版式 / 生成 / 字体** 三栏；「生成」栏常显创作模式、V5 模型档位、色彩模式与对白策略，并将 `高级生图参数`（Seed/步数/CFG/采样器/调度/重缩放）与 `AI 整页设置`（AI 编排模型/破限、锁框、白底/黑底回忆杀、光照词、草图/拟声词引导）默认折叠；「字体」栏内嵌开源字体库管理并改用轻量中性描边下载按钮。
  - **三大主面板瘦身**：「画风」仅留风格串与全页正/负面词；「分镜」逐格模式移除模式双切换使格号条独享整行，单格 `画格样式`（旋转/边框/边框色/底色）收进当前格右上角 `⋮` 菜单（加宽至 264px）；AI 整页模式移除 AI 模型条与底层策略，仅在有双区或破格前景时显示「区域与前景」；「嵌字」移出字体库管理，保留可直插画布的默认折叠素材库。
- v1.289.71 漫画工坊新增右上角低频设置浮层，并全面重构智能画格、正交切格与页边距边界锁（`services/comic/comicPreferences.ts`、`comicTypes.ts`、`comicGeometry.ts`、`comicSnapping.ts`、`comicStorage.ts`、`comicExporter.ts`、`components/comic/ComicSettingsPopover.tsx`、`ComicToolbar.tsx`、`ComicToolOptionsBar.tsx`、`ComicToolRail.tsx`、`ComicCanvas.tsx`、`ComicStudio.tsx`）：
  - **右上角「漫画工坊设置」**：新增页边距（左右/上下默认联动可拆分，实时重排非出血格）、格间距（横缝/竖缝默认联动可拆分）、阅读方向（默认日漫从右到左 RTL，可切从左到右并一键重排格号）、默认框线粗细/颜色与白黑底色、新建页初始骨架（经典四格 / 满框底格 / 空白画布）与画幅、智能辅助开关、默认气泡文字方向及 `1×/2×` PNG/WebP 导出偏好，本地持久化自动记住。
  - **智能画格、切格与边界约束**：画布新增可开关的页边距安全框虚线辅助线，普通格拖移/缩放/画新格默认硬约束在页边距内（出血格与叠框豁免）；矩形格拖四角默认保持规整矩形缩放且隐藏易误触的顶部旋转把手（自由变形收进设置开关）；拖共享格缝自动联动推拉相邻格保持等宽不重叠；「切格」默认正交直切并自动磁吸 `1/2` / `1/3` / `2/3` 等分线与兄弟格缝、按横竖方向套用对应格缝，底部工具选项条新增「正交直切 / 自由斜切」（按住 `Alt` 临时斜切）与「横2 / 竖2 / 横3」一键等分；「加格」自动避让相邻格缝且支持单击空白区一键填白。
- v1.289.70 修复漫画工坊在液态玻璃主题下的左右/底部边距对齐与顶栏合体，并统一画风面板分段控件（`App.tsx`、`components/comic/ComicStudio.tsx`、`components/comic/ComicInspectorStyleTab.tsx`、`components/themeDetails.css`）：漫画顶栏接入 `WorkspaceChrome` 并与标签栏无缝合体，三栏主体补齐 `--nai-chrome-inset` 左右及底部边距，使左侧页条、右侧检查器与顶栏/侧栏四边精确对齐；同步将画风面板中的「V5 模型档位」与「色彩模式」统一改为 `SegmentedControl`。
- v1.289.69 优化漫画工坊入场体验，并全站重构分段切换控件的槽位贴合度与明暗对比度（`App.tsx`、`components/comic/ComicStudio.tsx`、`components/comic/ComicToolbar.tsx`、`components/comic/ComicInspectorManualPanelTab.tsx`、`components/DesignSystem.tsx`、`components/themeDetails.css`、`index.css` 及全站分段控件）：
  - **漫画顶栏与默认选态**：移除漫画模式顶栏多余的「返回实验室」箭头按钮；进入漫画模式或切换页面/模式时默认不选中第 1 格，保持画布干净无遮挡，主动点击画格、格号条或新增锚点时再进入选中态。
  - **全站分段控件统一重构**：修复 `SegmentedControl` 与 `ContentLibraryPage` 将 `.appearance-segmented` 误挂到内层按钮、以及 `data-appearance="control"` 强制撑高和 `filled` 深色模式下外槽比选中态更亮的缺陷；全站统一为 `2px` 贴合内距、同心圆角与紧凑高度，深色采用深凹槽配微透强调色高亮凸起选中态、浅色采用柔和凹槽配纯白凸起选中态，并同步收口提示词库、设置页、增强弹窗、保存风格串、角色/片段/复制弹窗、风格串复制格式、Tag 权重切换等十余处手写分段控件（移除 `VibeManager` 分裂工具组误挂类名）。
- v1.289.68 全面优化角色库 Tag 提取、名称清洗、变体聚类与单字检索（`scripts/update-tag-dictionary.mjs`、`services/tagDictionary.ts`、`services/characterDisplayName.ts`、`services/characterVariants.ts`、`components/CharacterLibrary.tsx`、`components/CharacterDetailPanel.tsx`、`components/CharacterCopyEditorDialog.tsx`、`locales/messages.json`）：
  - **词库源头与检索升级**：词库构建不再丢弃暂无中文译名的角色与画师（`category IN (1, 4)` 保留英文原名，manifest 升至 v8），构建与前端运行时双端清洗译名中的原始下划线与括号冗余空格（无需重下词库即刻生效）；单字中文角色搜索改为走全量轻量角色清单匹配，不再遗漏非开头命中的单字角色。
  - **名称拆分与变体聚类补强**：拆分干净的角色短名与作品名（完整保留性别、服装、形态等限定词），卡片保持「英文小字 + 干净短名」极简底栏，详情页新增可一键筛选同作品角色的「作品胶囊」，新建副本默认采用干净短名；变体聚类新增安全的「单括号形态/服装变体」（覆盖初音、东方、魔法少女小圆、Hololive 等）与严格护栏下的唯一母体跨作品联动归组，避免不同作品同名角色误合并。
- v1.289.67 精简角色库右侧详情页重复按钮与冗余浮层，全面对齐提示词库详情页（`components/CharacterDetailPanel.tsx`）：移除封面左上角重复且会向左溢出的 `...` 浮层菜单（封面管理统一收进顶栏 `⋮` 溢出菜单）、移除封面右上角重复生图按钮（改为统一 `ImageShareOverlay` 悬停复制/下载/收藏与进度覆盖层），并去掉顶栏 `⋮` 中多余的「封面生成设置」、正文重复的「复制」「编辑成分」按钮及 0 副本时的「暂无副本」空框。
- v1.289.66 统一 AITag 与生成历史筛选浮层为点击「应用筛选」后生效，并精简冗余标签文案（`components/AitagGallery.tsx`、`components/HistoryBrowseControls.tsx`、`locales/messages.json`）：
  - **去掉换行废话**：AITag 筛选中 `模型版本（已加载条目）` 精简为 `模型版本`，消除三列下拉网格因标签换行导致的错位不齐。
  - **统一草稿提交**：AITag 筛选浮层内全部下拉框、开关与输入框统一走草稿态，点击「应用筛选」（或输入框回车）后一次性生效并按需触发一次检索，不再在未点应用前提前改动列表或连发请求；同步修复生成历史筛选浮层中「只看收藏 / 隐藏已收藏」「快捷日期」「排序」绕过草稿直接刷新列表的同类问题。
- v1.289.65 优化外部图床慢网容错与手动重试穿透（`scripts/media-gateway.mjs`、`worker/routes/aitagRoutes.ts`、`components/SmartImage.tsx`、`components/AitagGallery.tsx`）：将超时拆分为「首字节响应超时（AITag 15 秒 / 其他 20 秒 / Pixiv 90 秒）」与「下载中无字节空闲超时（20 秒）」，慢网下大图不再被总时长半路掐断；单图失败冷却缩短至 60 秒，点击卡片「重试」自动携带 `retry` 参数绕过网关冷却立即重拉。
- v1.289.64 加固外部图床超时隔离与本地服务防崩兜底，避免 AITag 图床波动拖卡或拖断整站（`scripts/media-gateway.mjs`、`scripts/miniflare-worker.mjs`、`scripts/local-server.mjs`、`worker/routes/aitagRoutes.ts`）。
  - **超时止损与两级熔断**：`requestRemoteBuffer` 遇到 `TimeoutError` 立即返回不再重试，AITag 图床超时收紧至 10 秒并支持客户端断连中止；新增两级熔断（单坏图 URL 独立冷却 5 分钟 0ms 跳过且不误伤同域正常图片；同一图床主机连续失败 5 次进入 15 秒冷却、到期放行单探针自动恢复），避免慢图占满本地 HTTP/1.1 并发连接槽拖卡其他页面。
  - **Worker 协同与防崩兜底**：`aitagRoutes` 后台抓图补齐 15 秒超时，识别本地网关 `x-nai-circuit` 头区分单图跳过与整域熔断；直驱 Miniflare 的 `outboundService` 捕获出站网络/超时异常转 `502`/`504` 响应；`local-server.mjs` 新增进程级未捕获异常兜底（网络瞬断忽略不退，致命错误落盘 `.wrangler-logs/last-crash.log`）。
- v1.289.63 漫画工坊界面 P3：画布去噪、书架弹窗与手机端重构（`components/comic/ComicCanvas.tsx`、`ComicCanvasFloatingToolbars.tsx`、`ComicCanvasContextMenu.tsx`、`ComicBookshelfModal.tsx`、`ComicStudio.tsx`、`ComicToolbar.tsx`、`ComicToolRail.tsx`）。
  - **画布去噪**：格子编号统一收敛到每格左上角单枚数字徽标（导出 PNG 零污染），移除居中大字与多余角标，空格子改为轻量图标占位；选区描边与控制点按等屏宽缩放；整页引导格与缩略图描边改用主题强调色；底色与点阵网格对齐 `--nai-canvas`。
  - **悬浮条定位**：选格悬浮条改为右对齐选区上方 8px 并按底边锚定，结合画布可视留白动态避让，避免窄屏/缩放下误翻遮挡邻格或溢出裁切，投影收轻对齐全站。
  - **书架弹窗**：改为实色背景与中性次按钮，仅保留「整话打包导出 ZIP」为主色块，页码迁入卡片底栏与页条统一。
  - **手机端**：右栏改用全站 `MobileBottomSheet`（标题「编辑」，支持返回键关闭与焦点锁定，层级完整覆盖悬浮助手球）；移除浮动圆钮并在底部工具条最右侧提供固定编辑入口；隐藏手机端多余侧栏开关与缩放条，工具条支持单行横向滚动。
- v1.289.62 漫画工坊界面 P2：顶栏、页条和底部工具区（`components/comic/ComicToolbar.tsx`、`ComicPageStrip.tsx`、`ComicToolRail.tsx`、`ComicToolOptionsBar.tsx`、`ComicCanvasZoomBar.tsx`、`ComicStudio.tsx`）。
  - **顶栏静止**：改用全站 `WorkspaceToolbar`，左侧是「作品 / 页」面包屑（点开可以改标题、切页、打开书架）和规格按钮，右侧是撤销/重做、导出和右栏开关；切换工具时顶栏不再变化。
  - **工具选项条**：画笔、气泡、贴纸、切格等工具的选项移到画布底部工具条上方的悬浮条里，只在当前工具有选项时出现。工具条和缩放条并排居中；窄屏时自动收成图标按钮，不会折行。
  - **页条**：缩略图卡片按纸张比例显示，页码只标一次，操作按钮悬停时才出现；去掉重复的作品名和渐变遮罩；底部是「新建页」和导入插页按钮。
  - **自适应**：窗口或侧栏尺寸变化时画布自动重新适配；手动缩放后不再自动适配，点「适配」恢复。两侧栏按断点收窄。
- v1.289.61 漫画工坊界面 P1：重做右栏检查器（`components/comic/ComicInspector*.tsx`）。
  - **结构**：顶部用「画风 / 分镜 / 嵌字」分段切换；分镜步骤下面是格子切换条和「逐格 / AI 整页」切换，原来散在各处的格子编号统一收到这一处。各页统一使用轻量分区（标题行 + 迷你操作按钮 + 可折叠），低频设置默认收起。
  - **逐格**：格名可以直接点击编辑，上传、选图和更多操作收到标题行；提示词区只保留常用操作，其余收进 `⋮`；Tag 单元区只在有内容时显示；锚点改成紧凑列表，选中的锚点就地展开编辑。
  - **底部生成栏**：逐格和整页共用。主按钮是唯一的实心按钮，费用显示在按钮里；次按钮显示「余下 N 格 / 全部重生」，生成中切换为停止；只有超出免费规格时才出现一行提示。
  - **嵌字、素材、字体**：顶部是添加瓦片，没有叠加物时不显示空列表；素材库和字体库默认折叠。
- v1.289.60 漫画工坊界面 P0：视觉语言对齐全站设计系统（`components/comic/*`）。
  - **控件统一**：右栏步骤切换、生图方式、资源分类、阅读布局、适应模式等手写分段改用 `SegmentedControl`；按钮、输入框、下拉框、折叠区改用共用的 `IconButton` / `ToolbarButton` / `SETTINGS_*` / `SettingsDisclosure`；手写弹层改用 `AnchoredToolbarPopover`，层级纳入全站规范。
  - **主题跟随**：`text-[9–12px]` 统一换成主题字号，可随字号偏好缩放；去掉 `slate-*` 和非类别用途的蓝/紫色；选中态改为浅底加强调色，不再用实心药丸；补齐 `data-appearance`，材质、圆角、密度预设对漫画页同样生效。
  - **生成按钮**：逐格和整页的生成按钮改用实验室同款 `generation-action-button`，费用显示在按钮内；同时修正多处 `InlineSpinner` 尺寸错位。
- v1.289.59 漫画工坊高兼容重构与可靠性全面修复（`services/comic/*`、`components/comic/*`、`worker/routes/comicBookshelfRoutes.ts`、`worker/routes/comicAssetRoutes.ts`、`services/promptAgent.ts`、`scripts/prompt-agent.mjs`、`scripts/agent-tools-library.mjs`）：
  - **多标签页/多窗口防覆盖同步**：书架保存新增乐观修订锁（`409 revision_conflict`）与同机 `BroadcastChannel` + `storage` 实时通知，干净页自动静默同步，存在未保存改动时暂停自动保存并展示冲突处理条（支持加载最新 / 覆盖保存 / 另存为副本）；自定义模板与素材跨标签页防覆盖同步，并跳过无实质改动的冗余落盘。
  - **V5 提示词统一、自定义素材 AI 识别与前向兼容**：抽取共用模块 `comicPromptShared.ts`，修复局部重绘 `Text:` 末尾隔离顺序问题，补齐全部 12 款内置气泡 V5 提示词映射；自定义素材新增 `aiPromptTags`/`aiDescription`/`tags`/`meta` 并在素材库提供紧凑编辑入口，全面打通手动/整页/局部重绘、AI 分镜导演、锁框底图渲染与创作助手 `manage_comic_studio`（同步修复 `update_asset` 请求方法）；规范化与校验层完整保留未知扩展字段与 `meta` 以兼容后续大幅改造。
  - **AI 锁版分镜与图形导出加固**：修复分镜编排保留现有布局时丢失斜切顶点/叠框/无框/出血/速度线的问题；空白气泡检测新增形态学闭运算支持日漫开口/断线气泡；导出引擎复用离屏手绘画布并显式释放内存，修复贴纸与图层不透明度叠加耦合；已删但被旧漫画引用的 R2 素材纳入延迟清理队列并在解除引用后安全回收。
- v1.289.58 精简角色库新建弹窗与卡片底栏信息密度（`components/CharacterCopyEditorDialog.tsx`、`components/CharacterLibrary.tsx`、`locales/messages.json`）：
  - **新建/编辑角色弹窗极简重构**：移除多余的「归属到母角色」下拉行、「组合」切换与动作/互动/场景/氛围/镜头等无关用途，仅聚焦「外貌 / 服饰」片段（兼容显式用途与目录继承用途）；右侧已选成分默认收拢为紧凑积木行（点编辑才就地展开输入框），将备注与负面提示词并排收进底部轻量折叠入口。
  - **角色库卡片底栏与提示词库全面对齐**：移除 Danbooru 词库卡片上的「作品数」、冗余 `Danbooru`/`自定义` 来源徽章与匹配标签，统一调整为「上行英文名/摘要小字 + 下行加粗名称」（仅展开的子副本保留极简 `副本` 标识）。
- v1.289.56 重构角色库：新增母角色与自定义角色副本体系、提示词库拼装新建弹窗、全站统一右侧详情侧栏与封面生图悬浮套件（`services/characterCopies.ts`、`services/promptLibraryCoverTemplate.ts`、`components/CharacterCopyEditorDialog.tsx`、`components/CharacterDetailPanel.tsx`、`components/CharacterLibrary.tsx`、`components/chain/CharacterLibraryPickerDialog.tsx`、`services/agentCharacterMentions.ts`、`App.tsx`、`locales/messages.json`）：
  - **母角色 + 自定义子副本**：支持围绕任意 Danbooru 词库角色或原创 OC 创建多个自定义副本，记录引用的提示词库成分与母角色基底词；母卡底部带独立展开条，原地展开时优先展示自定义副本（带归属标识）再展示官方变体，同时在「自定义」分页、搜索、实验室取用与创作助手 `@` 引用中完整可见。
  - **提示词库拼装新建/编辑弹窗**：替代跳转重型风格串工作台的老流程，双栏直接选用提示词库片段/组合并实时编辑排序与预览，保存后自动展开母卡并在右侧打开详情。
  - **统一详情侧栏与封面生图套件**：点卡片直接打开全站统一紧凑右侧详情（含母卡副本列表/新建入口、子卡归属跳转与成分/逐词翻译、封面生图/本地上传/删除菜单）；批量操作收进顶栏「多选」模式（支持批量生封面）；卡片补齐悬浮生图按钮、流式生图状态覆盖层、2:3 无图英文正文卡及「封面生成设置」（角色生封面直接以角色本人为主体，不套用默认演员）。

## 2026-12-19
- v1.289.54 彻底清理「提示词库 ↔ 角色库」历史角色投影残留与保存暗门（`App.tsx`、`services/promptLibraryEntries.ts`、`services/promptLibraryCategoryTree.ts`、`services/promptLibraryCoverTemplate.ts`、`services/promptLibraryMaintenance.ts`、`components/PromptLibraryBrowser.tsx`、`components/PromptLibraryCombinationDetail.tsx`、`components/PromptLibraryCategoryNavigation.tsx`、`components/PromptLibraryUnifiedNavigation.tsx`、`locales/messages.json`）：关闭随机搭配保存组合时文件夹含「角色」会自动落成自定义角色的暗门（保存组合一律稳定写入提示词库），并移除已弃用的角色投影、回写、只读「角色」根常量及全部死分支，保持提示词库与角色库边界彻底清晰独立。
- v1.289.53 对齐实验室分栏模式与随机搭配中的提示词库配套弹窗（`components/PromptLibraryAccess.tsx`、`components/ContentRollWorkspace.tsx`、`locales/messages.json`）：收录弹窗移除已废弃的「原文」选项（负面框收录统一保存为负面片段），从分栏点击收录时自动预选对应默认文件夹；组合筛选与保存组合弹窗的文件夹文案与输入框全面统一为「全部文件夹 / 文件夹」。
- v1.289.52 提示词库顶栏「更多」菜单补齐「查找重复项」与「导入 / 导出提示词包」（`services/promptLibraryMaintenance.ts`、`components/PromptLibraryMaintenanceDialogs.tsx`、`components/ContentLibraryPage.tsx`、`components/PromptLibraryBrowser.tsx`、`App.tsx`、`locales/messages.json`）：支持按片段/组合检测完全相同与高相似条目、优先推荐保留带封面条目并批量清理；支持按全部/仅片段/仅组合导出 JSON 分享包与导入时自动检测并跳过已存在重复项，还原目录、用途与中文双语备注。
- v1.289.51 新建/编辑组合弹窗新增一行「7 类用途随机组合」抽选条与单段重抽（`components/PromptCombinationComposerDialog.tsx`、`locales/messages.json`）：仅在组合模式显示，支持按 7 类机器用途点亮范围（缺片段自动置灰）、点击「抽一次」实时生成组合成分与完整预览（不自动保存，满意后再点保存组合），且每段支持单独点「换一条」微调；同步修复默认空数组引用引发的潜在重渲染循环。
- v1.289.50 修正提示词库无图卡片正反位置：上方 `2:3` 画幅区固定显示纯英文 Tag 原文，下方底栏与有图卡片完全一致显示中文备注与标题（`components/PromptLibraryCard.tsx`）。
- v1.289.49 统一提示词库无图卡片为 `2:3` 英文正文排版卡并修复封面生成全局设置未生效问题（`components/PromptLibraryCard.tsx`、`components/PromptLibraryCoverSettingsDialog.tsx`、`components/usePromptLibraryCoverActions.tsx`、`services/appearancePreferences.ts`）：无图卡与有图卡采用一致的 `2:3` 画幅与底栏结构（画幅区优雅展示英文提示词正文，底栏展示中文备注、标题与文件夹胶囊，彻底消除生成中状态与右上角按钮重叠）；封面生成严格遵循全局「流式预览」开关，封面设置弹窗双向接入全局「强制清空种子」与「限制免费分辨率」开关。
- v1.289.48 精简提示词库卡片悬浮操作并补齐详情页本地上传封面（`components/PromptLibraryCard.tsx`、`components/PromptLibrary.tsx`、`components/PromptLibraryBrowser.tsx`、`services/promptLibraryCoverTemplate.ts`、`locales/messages.json`）：有图卡片左上角仅保留删除整条（防双垃圾桶误触）、右上角保持克制 4 钮；片段与组合详情页统一封面管理 4 件套（生成/重新生成、上传本地图片、从历史选图、清除封面），支持直接上传 PNG/JPEG/WebP 本地图片转存为封面。
- v1.289.47 提示词库封面生成支持按用途自动适配底板、原生多角色默认演员与搭档配置、从人物片段/角色库一键载入及场景纯空镜/带主角切换（`services/promptLibraryCoverTemplate.ts`、`services/promptLibraryCoverGeneration.ts`、`worker/routes/promptLibraryCoverRoutes.ts`、`components/PromptLibraryCoverActorsEditor.tsx`、`components/PromptLibraryCoverSettingsDialog.tsx`、`components/usePromptLibraryCoverActions.tsx`、`locales/messages.json`）。
- v1.289.46 为漫画工坊补齐 `get_comic_studio_state`/`list_comic_templates`/`apply_comic_template`/`apply_comic_storyboard` 结构化画布命令（支持上/下半页范围与免弹窗套用模板），补全后端 `manage_comic_studio` 参数 Schema、只读折叠白名单与未挂载引导，并在 `PROJECT_AGENT.md` 补充漫画分镜工作流规则（`components/comic/ComicStudio.tsx`、`services/comic/comicGeometry.ts`、`scripts/agent-tools-library.mjs`、`scripts/prompt-agent.mjs`、`PROJECT_AGENT.md`）。
- v1.289.45 解除创作助手输入框 8000 字硬限制，粘贴或发送超长文本自动转为 `.md` 附件，并同步放宽后端用户消息上限至 800,000 字符（支持完整传递长剧本与多附件，修复运行中粘贴长文本被拦截的问题）（`components/PromptAgentPanel.tsx`、`services/promptAgentCoordinator.ts`、`scripts/prompt-agent.mjs`、`locales/messages.json`）。
- v1.289.44 修复风格串选择弹窗触底自动续载并恢复原弹窗尺寸（`components/StyleChainPickerDialog.tsx`）：
  - 恢复弹窗宽度为原本的 `max-w-4xl` 与 `h-[min(86dvh,780px)]`（左侧抽屉 `md:w-56`），不再私自放大弹窗。
  - 参照 `StyleRollArtistDialog` 在滚动容器上直接挂 `onScroll` 距底 `< 600px` 续载（叠加首屏不足滚动自动补齐），不再单一依赖 `IntersectionObserver` 导致卡在「加载更多」。
- v1.289.43 修复风格串选择弹窗打开时无法自动加载、瀑布流测宽错位与左侧计数被截断（`components/StyleChainPickerDialog.tsx`）：
  - 将弹窗内容拆为仅在 `open` 时挂载的子组件，确保 `useGalleryLoadMore`、`useMasonryColumnCount` 与 `ShortestColumnMasonry` 首帧即绑定真实滚动容器（彻底修复自动加载与列尾/虚拟窗口错位）。
  - 弹窗宽度扩展为 `max-w-[min(96vw,1440px)]` 并按真实容器宽度拟合全局列数设置；左侧文件夹抽屉加宽至 `md:w-64` 并添加 `!mt-0` 防止继承外层顶栏避让高度或截断 4 位计数。
- v1.289.42 统一风格串选择弹窗改用左侧折叠文件夹抽屉 + 全局瀑布流与磨砂图卡（`components/StyleChainPickerDialog.tsx`）：
  - 移除顶部横向文件夹滚条，改用与风格串主页一致的左侧 `DirectoryTreeNavigation` 折叠抽屉及顶栏文件夹按钮。
  - 列表完全对齐全局 `ShortestColumnMasonry` 瀑布流 / 网格偏好、按批加载与 `.gallery-image-card` / `.gallery-card-visual` / `.gallery-card-caption` 结构，自动适配全局磨砂底栏叠加与真实图片宽高比。
- v1.289.41 新增全站统一「选择风格串」弹窗（完整筛选搜索 + 缩略图网格），并打通提示词库封面/画师例图/Roll 模板与全站 5 处选择入口（`components/StyleChainPickerDialog.tsx`、`components/GenerationTemplateEditor.tsx`、`components/HistoryLinkChainDialog.tsx`、`components/LabSaveToStyleDialog.tsx`、`components/comic/ComicInspectorStyleTab.tsx`、`components/ContentRollWorkspace.tsx`、`components/PromptLibraryBundleDialog.tsx`）：
  - **统一弹窗选择器**：支持按名称/标签/备注/正负面提示词搜索、真实风格串文件夹筛选（含全部/未归类与计数）、收藏/待实测/含氛围参考/含角色参考、封面（全部/有/无）、模型、多选自定义标签（带搜索）与 7 种排序（含随机），配 `2:3` 封面缩略图网格与收藏/选中徽标。
  - **打通模板与全站入口**：`GenerationTemplateEditor` 新增「从风格串载入」（自动保留 `{content}` / `{style}` 占位符与角色槽），一次让提示词库封面、画师例图、Roll 串均能直接选风格串；同步替换历史/实验室归并弹窗、实验室保存弹窗、漫画工作台风格串下拉、一键搭配与批量生成原生 `<select>`。
- v1.289.40 补齐全站其余 4 处空态图标与侧栏导航一致（`components/CharacterLibrary.tsx`、`components/InspirationGallery.tsx`、`components/ChainList.tsx`、`components/roll/StyleRollGallery.tsx`）：
  - 角色库改用 `CircleUserRound`、收藏库改用 `Heart`、风格串改用 `EmptyState` + `Layers`、Roll 候选空态补上 `Dice5`，与 `components/Layout.tsx` 侧栏图标逐一对齐。
- v1.289.39 简化全站 `EmptyState` 为透明无底框图标，并修正提示词库空态图标与侧栏一致（`components/DesignSystem.tsx`、`components/PromptLibraryBrowser.tsx`）：
  - `EmptyState` 移除图标圆角背景框与边框，改为纯透明居中的 `40×40` 线条图标；提示词库空态图标由误用的 `BookOpen` 改为与侧栏一致的 `Library`。
- v1.289.38 扁平化 7 项用途 Tag 选择器并重做全站 `EmptyState` 居中与视觉（`components/PromptPurposePicker.tsx`、`components/DesignSystem.tsx`、`components/PromptLibraryBrowser.tsx`、`components/PromptCombinationComposerDialog.tsx`、`components/PromptCaptureDialog.tsx`、`components/PromptLibraryGenerateDialog.tsx`、`components/ChainList.tsx`、`components/InspirationGallery.tsx`）：
  - **用途 Tag 平铺去冗余**：仅有 7 项用途不再按「人物 / 画面与场景」分组或二次折叠，全站各弹窗与筛选浮层统一直接平铺一排；外层折叠标题已展示标签时通过 `hideLabel` 去掉重复标题。
  - **全站空态居中与去双层框**：`WorkspacePageState` 移除会导致抽屉展开时空态偏左的横向 `translateX` 偏移，改为在当前内容区内真正居中；`EmptyState` 去掉笨重的双层 `.appearance-group` 方块外壳，统一规范所有传入图标的尺寸（`28×28` 居中）并收紧图文间距；顺手统一 `ChainList` 与 `InspirationGallery` 的空态样式。
- v1.289.37 全面统一提示词库「片段」与「组合」交互并移除只读「角色」根（`components/PromptLibraryCombinationDetail.tsx`、`components/PromptLibraryBrowser.tsx`、`components/PromptCombinationComposerDialog.tsx`、`components/PromptLibraryGenerateDialog.tsx`、`components/ContentLibraryPage.tsx`、`components/PromptLibraryUnifiedNavigation.tsx`、`components/PromptLibraryCategoryNavigation.tsx`、`components/PromptLibraryAccess.tsx`、`services/promptLibraryCategoryTree.ts`、`worker/routes/promptLibraryCategoryTreeRoutes.ts`、`App.tsx`）：
  - **组合详情全面拉齐片段**：改为就地可编辑（顶栏统一为 `[实验室] [复制] [保存] [⋮]`，拼装成分编辑收进 `⋮` 及成分区 `编辑成分`）；提示词区统一命名为 `提示词`、去掉重复复制按钮、接入 `tagAssistEnabled`；补齐 `+ 负面提示词` / `+ 备注` 折叠区及同款 `TagAutocompleteTextarea`；标题下文件夹浮层改用 `DirectoryTreeChecklist` 树形勾选。
  - **新建 / AI 生成 / 文案统一**：新建弹窗 `片段` 与 `组合` 两边均提供同款 `+ 负面提示词`（`TagAutocompleteTextarea`）；`AI 生成组合` 隐藏片段专用目录与用途，改为选择组合文件夹；筛选标题统一为 `筛选片段 / 筛选组合`，空状态统一为 `没有匹配的片段 / 没有匹配的组合`。
  - **移除组合区只读「角色」根**：前后端不再强制注入或保护只读「角色」根文件夹，也不再将角色库自定义角色投影进提示词库组合区（角色库本身不受影响）。
- v1.289.36 统一新建弹窗 `片段` 与 `组合` 的 AI 辅助工具栏，支持 `AI 生成组合` 直接落库（`components/PromptCombinationComposerDialog.tsx`、`components/PromptLibraryGenerateDialog.tsx`、`components/ContentLibraryPage.tsx`、`components/PromptLibraryBrowser.tsx`）：
  - `片段` 与 `组合`（整段输入态）提示词标题行完全一致，统一显示 `AI 生成`、`AI 提取`、`图片反推` 与清空图标（`+ 从片段拼装` 移至输入框下方与 `+ 负面提示词` 并排，切换页签不再增减或跳动）。
  - `PromptLibraryGenerateDialog` 新增 `target` 支持：从 `组合` 打开时标题为「AI 生成组合」，保存时按整段组合写入组合库并保留当前组合文件夹。
- v1.289.35 提示词库统一新建弹窗改为固定窄单栏（不再切标签跳宽变形），去掉顶栏第二组开关与多余空白橡皮擦行（`components/PromptCombinationComposerDialog.tsx`、`components/PromptCaptureDialog.tsx`）：
  - 弹窗全程固定 `max-w-xl` 单栏宽度，顶栏新建时仅保留一组 `片段 | 组合` 切换；片段与组合上下字段顺序严格对齐（提示词 → 名称 → 折叠文件夹选择 → 片段用途），组合默认进入单栏提示词输入并可在输入框栏内点击 `+ 从片段拼装` 就地展开单栏片段库挑选，不再默认带出只读「角色」夹；提示词输入框通过 `clearActionSlotRef` 将清空图标收入标题行，消除输入框上方空行。
- v1.289.34 以「片段」为标尺全面统一提示词库新建入口、组合筛选、批量设夹与组合详情排版，并移除「保存并继续」（`components/ContentLibraryPage.tsx`、`components/PromptCombinationComposerDialog.tsx`、`components/PromptCaptureDialog.tsx`、`components/PromptLibraryCombinationDetail.tsx`、`components/PromptLibraryBrowser.tsx`、`App.tsx`、`docs/PRODUCT_DECISIONS.md`）：
  - **统一单一「+ 新建」与新建弹窗**：顶栏右上角固定为单一 `+ 新建` 按钮（不再随切盘变脸），点开同一新建弹窗顶部直切 `片段 | 组合`（默认跟随当前盘）；片段正文改用与详情同款的 `TagAutocompleteTextarea`（自动补全与默认收起逐词翻译），彻底移除多余的 `保存并继续` 绿底按钮，底栏只留 `取消` 与单一主保存按钮。
  - **组合交互与细节拉齐片段标准**：组合筛选浮层移除重复的旧「文件夹」块，改为按「类型（全部 / 片段拼装 / 整段摘录）」筛选；组合多选批量操作由手敲「编辑标签」改为与片段同款的「设置文件夹」树形勾选弹窗；组合详情封面统一为 `4:3` 模糊底图舞台、`⋮` 菜单补齐「从历史选图」、标题下文件夹浮层去除「标签」黑话统一按文件夹勾选。
- v1.289.33 极简化提示词库右侧顶栏与溢出菜单，将 AI 生成/提取/图片反推收纳进新建弹窗内（`components/ContentLibraryPage.tsx`、`components/PromptCaptureDialog.tsx`、`components/PromptCombinationComposerDialog.tsx`、`components/PromptLibraryBrowser.tsx`、`App.tsx`、`docs/PRODUCT_DECISIONS.md`）：
  - **顶栏大扫除**：移除提示词库顶栏的 `🎲 搭配` 按钮（保留实验室抽词与外部触发弹窗）；主按钮统一按当前盘显示 `+ 新建片段` / `+ 新建组合`（空状态同步为「新建片段」）；桌面端 `⋮` 溢出菜单仅保留 `封面生成设置`（手机端外加 `多选`）。
  - **新建辅助入口归位**：将 `AI 生成`、`AI 提取`、`图片反推` 移入「新建片段」弹窗内（组合弹窗整段模式同样提供 `图片反推`），其中 `图片反推` 改为把识别结果直接填入输入框供检查、选片段或组合后再保存，不再盲目直建「反推 Tag」条目。
- v1.289.32 重构提示词库「组合」详情页排版（完整提示词 + 有序成分清单与原片段跳转），并新增手动片段拼装/编辑弹窗与收录直选片段/组合（`components/PromptLibraryCombinationDetail.tsx`、`components/PromptCombinationComposerDialog.tsx`、`components/PromptCaptureDialog.tsx`、`components/PromptLibraryBrowser.tsx`、`components/ContentLibraryPage.tsx`、`services/promptLibraryEntries.ts`、`App.tsx`、`docs/PRODUCT_DECISIONS.md`）：
  - **组合详情重排与成分可追溯**：新增 `PromptLibraryCombinationDetail` 对齐片段详情规范（原地改名、标题下 `📁 文件夹` 浮层胶囊与类型徽标，移除正文旧标签大框）；第一视点展示「完整提示词」及默认收起的逐词翻译 / AI 翻译，片段拼装组合在下方展示紧凑「组合成分」清单（5px 用途色点 + 栏位/目录路径 + 可点击直跳原片段的来源芯片，已删片段保留正文并温和标注，手动补充单独标记），整段摘录组合不显示空成分区。
  - **手动拼装 / 编辑组合与用户显式收录**：新增 `PromptCombinationComposerDialog` 支持「片段拼装」（左侧搜索/按夹勾选片段、右侧排序/微调/手动补充并实时预览完整提示词）与「整段提示词」双模式新建和原位编辑；`PromptCaptureDialog` 接入 `allowCombination` 由用户显式选择存为「片段」或「组合」（绝不自动猜测拆分），浏览组合大区时顶栏主按钮自动切为「新建组合」。
- v1.289.31 提示词库文件夹抽屉改为顶部固定「片段 | 组合」双盘切换栏，不再把组合堆在片段目录底部（`components/PromptLibraryUnifiedNavigation.tsx`、`components/PromptLibraryBrowser.tsx`、`docs/PRODUCT_DECISIONS.md`）：
  - 抽屉与手机底部面板最顶部固定等宽双盘选项卡（无顶栏分段胶囊、不套圆角控件挤压样式、不随文件夹列表滚动），下方表头与滚动树仅渲染当前激活盘的文件夹并各自记忆上次所选目录，防止片段建多文件夹后把组合顶出屏幕。
- v1.289.30 提示词库合并为左侧统一双盘文件夹抽屉（「片段」「组合」），移除顶栏分段切换与手机端范围下拉（`components/PromptLibraryUnifiedNavigation.tsx`、`components/PromptLibraryBrowser.tsx`、`docs/PRODUCT_DECISIONS.md`）：
  - **统一双盘抽屉**：新增 `PromptLibraryUnifiedNavigation`（复用 `DirectoryTreeNavigation` 外壳与 240ms 开合动画），单滚动容器内上下分隔展示「片段」「组合」两盘，各自支持折叠记忆、独立分支状态、独立 `[+]`/`[✎]`/`[🗑]` 管理（片段未选具体文件夹时保留 `[↺]` 恢复默认）、独立拖放 MIME（防跨盘误拖）与卡片拖入归类，保护内置「角色」根并同步手机端底部双分组选择器。
  - **精简顶栏与跨盘原子切换**：移除顶栏 `SegmentedControl`（`提示词库分区`）及筛选弹窗内的手机端 `提示词库范围` 下拉，顶栏文件夹按钮同步展示当前盘或叶文件夹名；跨盘切换原子保存滚动位置、退出多选、清空旧选中并尊重未保存详情确认。
- v1.289.29 统一提示词库「片段」「组合」文件夹抽屉、动画与表头操作，恢复自定义组合文件夹增删改移动与拖拽归类（`App.tsx`、`components/DirectoryTreeNavigation.tsx`、`components/PromptLibraryDirectoryNavigation.tsx`、`components/PromptLibraryCategoryNavigation.tsx`、`components/PromptLibraryBrowser.tsx`、`services/promptLibraryCategoryTree.ts`、`worker/routes/promptLibraryCategoryTreeRoutes.ts`、`locales/messages.json`）：
  - **顶栏、开合动画与表头统一**：文件夹开关在全选/回退时统一为 `全部` 并为按钮、`SegmentedControl` 及图标加 `shrink-0`；`PromptLibraryDirectoryNavigation` 常驻挂载 `workspace-category-drawer` 动画壳、恢复默认宽度 `md:w-52` 并移除 `collapseHeaderActions`（恢复全站统一的 `[+]`/`[↺]` 与选中原位 `[✎]`/`[🗑]`）；`PromptLibraryBrowser` 将 `items` / `saved` 展开态合并为共享 `foldersExpanded`。
  - **恢复自定义组合文件夹 CRUD 与拖拽**：前后端解除对自定义组合文件夹 `create / update / delete / memberships` 的拦截，仅保护内置「角色」根（不可删除、改名、移位或重复覆盖，且 `DirectoryTreeNavigation` 尊重 `draggable={false}` 阻止拖拽）；支持新建/编辑弹窗（含嵌套）、删除确认、拖卡片入夹归类；以 `stored.nodes` 为事实源保留自定义层级，防止删夹后幽灵复生；修复片段删夹后漏刷新状态与新建/编辑保存竞态，并自动清理已删 ID 选中态。
  - **多语与测试同步**：`locales/messages.json` 补齐 2 条删除确认文案与 6 条组合目录后端错误提示的四语译文；同步 `tests/integration/App.externalChain.test.tsx` 5 处旧只读/`更多操作` 断言，补充组合文件夹 CRUD、保护与防幽灵回归用例。
- v1.289.28 提示词库详情面板将「文件夹 + 用途」改为标题下双胶囊浮层并常驻 AI 翻译按钮（`components/DetailPanel.tsx`、`components/PromptLibrary.tsx`、`components/TagAutocompleteTextarea.tsx`、`locales/messages.json`）：
  - **标题下双胶囊浮层**：`DetailSidePanel` 头部改为自适应 `min-h-14` 且 `subInfo` 外层改用 `<div>` 合法容纳交互胶囊；`PromptLibrary` 侧栏模式彻底移除正文中的文件夹与用途按钮墙（弹窗模式保留原控件），在标题正下方展示「文件夹」与「用途」两枚可点击小胶囊，分别弹出 `AnchoredToolbarPopover`（`allowMobile`）支持树形多选文件夹与按来源显示/恢复默认的平铺用途选择，切条目自动收起并清理死代码。
  - **翻译按钮常驻可见**：`TagAutocompleteTextarea` 开启 `collapsibleTranslations` 且存在非中日韩英文词条时，折叠条右侧始终显示翻译入口；缺失项或 AI 模式下可重译自由译文时主题色高亮可点，其余全部已译情况以淡灰禁用态常驻 `AI 翻译` 并提示「全部词条已有译文」，非折叠模式零变化。
  - **多语补译**：`locales/messages.json` 补齐 `AI 翻译`、`全部词条已有译文`、`已单独指定：{0}`、`跟随文件夹：{0}` 四语译文。
- v1.289.27 提示词库详情面板逐词翻译芯片默认收起，并在折叠条旁直达内置/AI 翻译入口（`components/TagAutocompleteTextarea.tsx`、`components/PromptLibrary.tsx`、`locales/messages.json`）：
  - **可选折叠模式**：`TagAutocompleteTextarea` 新增向后兼容 `collapsibleTranslations?: boolean`（默认 `false`，实验室等既有调用方零变化）；开启后空提示词不渲染空条，有词时默认收起逐词芯片并在顶部极轻单行头部展示 `Tag 翻译 · N` 折叠按钮，右侧直接放置翻译缺失项/AI 重译按钮与错误详情（底部工具栏不重复渲染），点击翻译或进入插改词状态自动展开。
  - **提示词库接入**：`PromptLibrary.tsx` 正面与负面提示词两处启用 `collapsibleTranslations` 并恢复开启 `allowAiTranslation`；补齐 `Tag 翻译` 四语译文。
- v1.289.26 移除提示词库详情面板中重复的「中英对照」输入框并紧凑化清空按钮布局（`components/PromptLibrary.tsx`）：
  - **移除重复「中英对照」框**：`panel` 与 `dialog` 两种模式不再渲染 `legacyBilingualSection` 折叠区与输入框，同时清理 `LibraryDraft` / `draftDirty` 中的 `bilingual` 及死代码；保存时仍通过 `...libraryMeta(base)` 无损保留历史 `_promptLibrary.bilingual`。
  - **清空按钮并入标题行**：为「提示词」与「负面提示词」区块挂载 `clearActionSlotRef`，将 `TagAutocompleteTextarea` 清空按钮并入标题同一行，省去多余空白行。
- v1.289.25 修复提示词库侧栏详情面板封面图与多文件夹列表展示（`components/PromptLibrary.tsx`）：
  - **封面图渲染修复**：详情封面 `coverStage` 的背景与前景 `<SmartImage>` 补齐 `eager`，前景容器改为 `absolute inset-0 z-[1] h-full w-full overflow-hidden`，消除 `aspect-[4/3]` 按钮内前景高度塌陷显示空白底色的问题。
  - **多文件夹紧凑展示**：侧栏文件夹数 `≤ 8` 时保持平铺一步切换；`> 8` 时默认单行仅展示已选文件夹胶囊（点击或点 `×` 取消，空选显示「未归类」）与「选择文件夹」展开按钮，展开后无重复展示全部文件夹且可随时收起。
- v1.289.24 提示词库「片段」与「组合 / 角色投影」详情面板精简重排，对齐全站 `IconButton tone="ghost"` 顶栏与零空占位规范（`components/DetailPanel.tsx`、`components/PromptLibrary.tsx`、`components/PromptLibraryBrowser.tsx`、`components/PromptLibraryUsage.tsx`、`App.tsx`、`locales/messages.json`）：
  - **片段详情精简重排**：`DetailSidePanel` 新增可选 `titleNode`，支持标题旁铅笔按钮原地改名（`Esc` 取消还原，保留安全模式）；顶栏统一为 `ghost` 图标钮（送到实验室 / 复制 / 保存）与溢出菜单（生成或重新生成封面 / 从历史选图 / 清除封面 / 删除）；移除重复的名称块、复制按钮与封面下按钮，无封面与空生成记录（`PromptLibraryUsageSection` 新增可选 `hideWhenEmpty`）不占位；文件夹胶囊与用途芯片直接平铺可点，负面提示词与备注合并为轻触发按钮，中英对照与参考图仅老条目有值时折叠兼容保留。
  - **组合 / 角色投影详情与契约打通**：`renderEntryEditor` 新增透传 `onUse` 打通片段「送到实验室」入口；组合/角色投影顶栏统一为 `ghost` 图标钮（送到实验室 / 编辑 / 复制提示词）与溢出菜单（生成或重新生成封面 / 清除封面 / 另存为新组合 / 删除，`key={selected.chain.id}` 切换自动收起）；删除确认后真正移除条目时立即清空选中态，取消或失败保留原详情；无封面移除占位横条，只读空标签不占白行。
  - **多语补译**：`locales/messages.json` 补齐 `编辑名称`、`跟随文件夹`、`收起负面提示词`、`收起备注`、`已清空参考图` 四语译文。
- v1.289.23 提示词库重构为「7 类（2 组）核心用途 + 平铺 6 短名默认文件夹」并彻底移除 `style` 用途，保持旧数据无损读取兼容（`services/promptPurposes.mjs`、`services/promptLibraryTree.mjs`、`services/promptLibraryEntries.ts`、`components/PromptLibrary*.tsx`、`components/chain/LabCategoryMode.tsx`、`components/ContentRollWorkspace.tsx`、`services/labSections.ts`、`services/labPromptLayout.ts`、`services/contentRoll.ts`、`services/agentLabSync.mjs`、`services/promptExtraction.mjs`、`scripts/prompt-agent.mjs`、`locales/messages.json`、`docs/PRODUCT_DECISIONS.md`）：
  - **7 类 2 组与移除 `style`**：收敛为「人物」（`appearance` 外貌与设定、`clothing` 服饰穿搭、`pose` 动作与神态、`interaction` 多人互动）与「画面与场景」（`place` 场景地点、`atmosphere` 光影与氛围、`camera` 镜头与构图），移除 `special` 大组、`expression`、`format` 及 `style`/`artist`/`texture`/`quality`（导出 `REMOVED_PROMPT_PURPOSE_IDS` 静默忽略旧值，旧 `expression`→`pose`、`format`→`camera`）；AI 提取、分类与助手指令同步改为忽略画师/画风/质感/质量词。
  - **平铺 6 默认文件夹与界面适配**：默认目录树改为单层 6 个短名夹（`人物 / 服饰 / 动作 / 场景 / 镜头 / 常用`），更新「恢复默认文件夹？」确认文案；目录弹窗、筛选记忆、收录/提取/搭配弹窗及访问组件对旧 `style`/`expression`/`format` 均平滑归一化或回退；实验室分栏全局画风栏移除提示词库按钮，随机搭配保留历史旧用途只读展示。
  - **多语补译**：`locales/messages.json` 补齐 `画面与场景`、7 类用途名称与说明、`常用`、恢复默认 6 夹确认正文及 3 条只读旧标签，并将 `动作`/`镜头` 繁中统一为 `動作`/`鏡頭`（`promptLibraryLocale.test.ts` 全绿）。
- v1.289.22 修复提示词库 P0 瀑布流列数压扁、筛选浮层新增「用途 / 抽取状态」、去重与多语补译（`components/PromptLibraryBrowser.tsx`、`App.tsx`、`locales/messages.json`）：移除 `PromptLibraryBrowser` 上与 `fitColumns` 冲突的 `freezeColumns={Boolean(selected)}` 彻底解决目录树与详情同开时卡片被压成单字宽的问题；筛选浮层新增「抽取状态」单选（全部 / 可抽取 / 未标记 / 混合）与按 3 组平铺的「用途」多选（AND 语义、含目录继承计数、纳入筛选计数/重置/书签/本地记忆）；移除筛选页脚重复的「封面生成设置」与手机端重复的「AI 提取分类」；桌面端（含中等宽度）统一使用 `SegmentedControl` 分区切换；空库补齐 `BookOpen` 图标与「粘贴收录」主操作；卡片透传 `purposeStatus` 异常微点并在选中具体文件夹时省略同名徽章；补齐 22 条提示词库相关四语译文并统一「选择文件夹」繁中为「選擇資料夾」。
- v1.289.21 统一提示词库卡片徽章、文字卡悬浮圆钮/微影与用途异常微点（`components/PromptLibraryCard.tsx`、`services/promptLibraryEntries.ts`、`index.css`）：删除实色 `BADGE_CLASS` 与死掉的 `purpose` 徽章样式，统一走全站 `data-badge-tone` 中性胶囊 + 5px 语义彩点（覆盖磨砂、非磨砂及文字卡明暗双主题）；`getPromptCardBadges` 支持 `omitDirectoryIds` 省略当前已选文件夹同名徽章；文字卡悬浮操作改为复用 `ImageCardActions` 右侧竖排圆钮（零 `backdrop-filter`）、补齐与图卡同级明暗贴地微影、移除重复图标块并以左侧细强调边区分组合卡，英文正文保留等宽而中英对照改用常规无衬线降灰；卡片新增可选 `purposeStatus?: 'unmarked' | 'mixed'` 极小状态微点提示未标记/混合用途。
- v1.289.20 提示词库目录树改回单行纯净样式并统一「文件夹」术语（`components/DirectoryTreeNavigation.tsx`、`components/PromptLibraryDirectoryNavigation.tsx`、`components/PromptLibraryCategoryNavigation.tsx`、`components/PromptLibraryDirectoryDialog.tsx`）：移除节点下方两层用途胶囊（改由节点悬停 `title` 保留默认/继承用途说明）与每行常驻编辑按钮；`DirectoryTreeNavigation` 新增可选 `collapseHeaderActions` 将编辑/删除/恢复默认收入表头 `⋯` 溢出菜单（手机底部面板保留直达管理入口，其余 6 处调用方零变化）；统一「提示词文件夹导航 / 组合文件夹导航 / 文件夹 / 新建文件夹 / 编辑文件夹 / 删除文件夹 / 恢复默认文件夹 / 文件夹目标范围」等术语并精简恢复默认确认文案。
- v1.289.19 提示词库详情面板重设计、旧版死代码清理与显式列宽保护（`components/PromptLibrary.tsx`、`components/PromptPurposePicker.tsx`、`components/PromptLibraryDirectoryPicker.tsx`、`components/TagAutocompleteTextarea.tsx`、`components/ShortestColumnMasonry.tsx`、`docs/PRODUCT_DECISIONS.md`）：移除无引用的 `PromptLibraryHub` / `LegacyPromptLibraryHub` / `DirectoryPromptLibraryHub` 及列表态死代码；统一详情折叠区样式并移除说教括号文案；10 类用途芯片按 3 组平铺不再二次折叠；提示词库详情态下权重栏仅选中 Tag 时显示、未翻译普通 Tag 不再显示「待翻译」占位；封面区改用 `aspect-[4/3]` 模糊底图垫底、保存按钮未修改时改为中性禁用态；`PromptLibraryDirectoryPicker` 文案统一为「选择文件夹 / 全部文件夹」；`useMasonryColumnCount` 确保开启 `fitExplicitColumns` 时不受 `freezeContainerWidth` 锁死旧列数；同步修订产品决策记录为 10 类（3 组）固定用途。
- 彻底修复全站虚拟瀑布流向上滚动时各列各自上下跳动 ±105px～±138px 的问题（`index.css`）：`.media-card` 的 `content-visibility: auto; contain-intrinsic-size: auto 320px` 会使虚拟瀑布流在顶部缓冲区重新挂载离屏卡片时退回 `320px` 假高度（与真实 `padTop` 差出 `±138px` / `±105px`，滚动逼近后再突然弹回真实高度）；现已统一为 `.chain-masonry .media-card` 与 `.chain-masonry-column > *` 设置 `content-visibility: visible; contain-intrinsic-size: none`，实测全列来回滚动跳动归零。
- 补齐「所长法典」书目完整 `contributors[]` 协作者署名与来源链接展示（`services/codexService.ts`、`components/CodexGallery.tsx`）：解析并安全校验 `source`、`contributors[]`（含角色与可选外链）及 `links[]`（兼容旧版离线缓存），在书目选择器内支持按协作者搜索并在底部展示当前书目完整署名，详情面板底部新增「来源与署名」块完整呈现全部贡献者角色与源站/许可链接（多人合集自动折叠可一键展开）。
- 修复所长法典及全站非 AITag 瀑布流列表向上滚动时发生反向回弹与数百像素瞬移大跳的问题（`index.css`）：此前仅 AITag 手动设置了 `overflow-anchor: none`，其余所有 `.workspace-scroll-viewport` 与 `.chain-masonry` 仍开启浏览器原生滚动锚定，向上滚动挂载顶部虚拟卡片或回填实测高度时会触发浏览器反向改写 `scrollTop` 并与虚拟切块互搏；现已统一在公共样式为全站图库滚动容器与瀑布流关闭 `overflow-anchor`。
- 彻底根治开/关详情页后鼠标中键自动滚动被拉扯抽搐及快速滚动闪黑的问题（`components/useGallerySelectionAnchor.ts`、`components/useKeepAliveScrollRestore.ts`、`components/ShortestColumnMasonry.tsx`、`components/themeDetails.css`）：选中锚点改为仅补偿卡片自身的纯布局重排位移（`layoutShift`），绝不拿滞后视口偏移反向调用 `scrollTo` 与中键自动滚动拔河；保活滚动恢复在 `skipRestore` 解除且已有非零位置或收到用户主动滚动时立即停止 50ms 追赶；恢复开/关详情绘制前同步宽度投影并将虚拟缓冲区 `MIN_OVERSCAN_PX` 提升至 `1600px` 消除高速自动滚动闪黑；移除液态玻璃顶栏滚动启停折射切换闪跳。
- 修复中键自动滚动时瀑布流列表抽搐与短暂横向偏移的问题（`services/scrollActivity.ts`、`components/SmartImage.tsx`、`components/ShortestColumnMasonry.tsx`、`components/AitagGallery.tsx`、`components/DanbooruGallery.tsx`、`components/PixivGallery.tsx`）：滚动状态新增速度判定区分常规/自动滚动与高速甩屏（`> 2600px/s` 才延迟激活图片，空闲防抖调至 `260ms`），自动滚动恢复屏外 0 延迟预加载；瀑布流滚动进行中禁止搬列重平衡、尾部重平衡读取实时 `scrollTop` 并在翻页追加后及时同步虚拟切片；`AitagGallery` 估高函数改用 `ref` 读取比例与详情不再每 150ms 重建，三大外站图库主滚动容器补齐 `overflow-x-hidden`。
- 历史多月日期分组接入视口窗口化卸载与回收站行级内容隔离（`components/GenHistory.tsx`、`components/RecycleBinPanel.tsx`、`index.css`）：跨月翻阅数千张历史时，离屏日期组通过共享 `IntersectionObserver`（`1600px` 预热边距）缓存实测高度后卸载内部瀑布流实例，保持常数级 DOM 与滚动监听并自动钉住灯箱、返回焦点与书签跳转目标组；回收站列表行补齐 `content-visibility: auto`。
- 大列表接口全面接入覆盖索引级 ETag/304 条件缓存与风格串客户端增量更新（`worker/routes/aitagRoutes.ts`、`worker/routes/settingsRoutes.ts`、`worker/routes/historyRoutes.ts`、`worker/routes/promptLibraryLinkRoutes.ts`、`services/api.ts`、`services/dbService.ts`、`services/collectionFavorites.ts`、`App.tsx`）：`/api/chains`、`/api/inspirations` 与 `/api/aitag/favorites` 未变化时走覆盖索引毫秒级返回 `304 Not Modified`（跳过 17 MB/4.9 MB/28.6 MB 传输与解析）；AITag 收藏去重后仅单次解析 `detail_json`；历史分页收窄查询列；前端新增 `api.getWithEtag` 内存缓存（401 自动清空），风格串新建/派生/修改/移动/批量更新/换封面均改为就地增量合并，不再每次触发全表重拉。
- 重构本地缩略图缓存索引为 O(1) LRU `Map` + 追加日志模式（`scripts/gateway-thumbnail-cache.mjs`）：彻底消除定时同步序列化重写近 10 MB `index.json` 与超 1 GB 时的全量排序卡顿；访问/写入 O(1) 移至队尾、淘汰 O(k) 从队头按序清理并加并发命中校验；日常变更异步追加 `index.journal.ndjson`（崩溃截断行安全跳过），仅超阈值或磁盘对账时后台原子压缩写回兼容格式 `index.json`。
- 修复全站列表页失效的卡片 `React.memo`、新增 `useDeferredValue` 搜索防卡与隐藏保活页静默（`components/ChainList.tsx`、`components/CharacterLibrary.tsx`、`components/ArtistLibrary.tsx`、`components/PromptLibraryBrowser.tsx`、`components/PromptLibraryCard.tsx`、`components/InspirationGallery.tsx`、`components/inspiration/CollectionCard.tsx`、`components/CodexGallery.tsx`、`components/DirectoryTreeNavigation.tsx`、`components/CatalogGroups.tsx`、`components/GenHistory.tsx`）：各画廊卡片改用 ref 稳定回调与 `useMemo` 预计算避免勾选/收藏触发整页重绘、接入 `useDeferredValue` 与单遍/WeakMap 搜索索引及预编译高亮正则、`GenHistory` 隐藏保活页挂起订阅并改用响应式缩略图、关闭态导入/导出/底部面板改为按需挂载，消除目录树每次渲染的 `JSON.stringify/parse` 与重复计数。
- 画师样张查询升级为微批合并、内存缓存与视口外提前预取（`scripts/artist-samples.mjs`、`scripts/media-gateway.mjs`、`services/artistSamples.ts`、`components/ArtistSampleCover.tsx`）：网关新增 `POST /api/artist-samples/lookup-batch`（单次最多 100 标签、自动去重与原型安全）；前端新增 1,500 条 LRU 内存缓存、16ms/60 标签自动合批器（404 兼容降级单查、独立中止隔离与 revision 自动失效）；`ArtistSampleCover` 提前 360px 预取并在保活切页时保留缓存命中结果。
- 新增图片视口优先调度、按需缩略图尺寸与详情/灯箱 0ms 秒开及前后预载（`services/imagePreload.ts`、`components/SmartImage.tsx`、`components/HistoryImageViewer.tsx`、`components/ImageLightbox.tsx`、`components/HistoryImagePicker.tsx`、`services/localHistory.ts`、`components/DanbooruGallery.tsx`、`components/PixivGallery.tsx`、`components/AitagGallery.tsx`）：快速甩滚轮时延迟激活并自动撤销尚未加载完成的离屏请求（已缓存图 0ms 直出、隐藏保活页自动释放移动端 ObjectURL）；历史选择器与 Danbooru 小格图按列宽与 DPR 选合适尺寸；历史/灯箱/Danbooru/Pixiv/AITag 详情首帧复用列表已解码缩略图消除白闪，并新增悬停/按下预取及灯箱前后 ±1 张预载。
- 解耦瀑布流高度估算重算并消除卡片与加载更多监听器泛滥（`components/ShortestColumnMasonry.tsx`、`components/useImageRatios.ts`、`components/ImageCardActions.tsx`、`components/useGalleryLoadMore.ts`）：`useImageRatios` 新增稳定 `getRatio` 与 `ratiosRef`；瀑布流将 `estimateItemHeight` 移出结构重算与滚动/卡片监听依赖，可见卡片改为增量 DOM 差异绑定并缓存 `containerOffsetTop`，移除 `useMemo` 与原始滚动中的强制布局读取且完整保持 `stableColumns` 尾部重排不变；`ImageCardActions` 移除每卡子树 `MutationObserver` 并将尺寸监听收敛至单帧容器；`useGalleryLoadMore` 移除整棵滚动根子树 `MutationObserver`。
- 清理卡片悬浮圆钮违规毛玻璃、滚动期间液态玻璃顶栏暂退纯模糊并限流历史预热（`services/scrollActivity.ts`、`index.tsx`、`components/themeDetails.css`、`index.css`、`components/SmartImage.tsx`、`components/GenHistory.tsx`、`components/ChainList.tsx`、`components/inspiration/CollectionCard.tsx`、`components/roll/StyleRollGallery.tsx`、`components/CharacterLibrary.tsx`、`components/DanbooruGallery.tsx`）：移除卡片角标 `backdrop-blur` 对齐千级节点禁用模糊约定、新增零布局读取滚动状态以在滚动期间暂停 SVG 折射滤镜、去掉加载占位嵌套双动画与多余 `will-change`、历史预热改用 2 并发共享队列并在滚动期间暂停、修复 `GenHistory` 预估双倍 gap 与补齐 `CharacterLibrary` 列宽冻结。
- 消除列表弹窗空转重绘、生图进度全站穿透与封面同步写盘卡顿（`components/ToolbarPopover.tsx`、`App.tsx`、`components/StyleRollPage.tsx`、`services/danbooruService.ts`、`services/mobileImageCache.ts`、`components/DanbooruCover.tsx`、`components/ArtistSampleCover.tsx`）：关闭态 `ToolbarPopover` 不再提前执行 `children` 渲染树；`App` 生图标签集合值未变时跳过重绘并稳定编辑器回调引用；`StyleRollPage` 后台非激活时跳过流式预览重绘；Danbooru 封面缓存与移动端缩略图统计改为防抖落盘（`pagehide`/隐藏时冲刷）；移除封面图批量 `fetchPriority="high"` 踩踏并收敛 `DanbooruCover` 重复预热请求。
- 优化后端大列表压缩、缩略图网关取消/编码与 D1 核心索引（`scripts/media-gateway.mjs`、`scripts/gateway-thumbnail-cache.mjs`、`worker/routes/aitagRoutes.ts`、`worker/routes/historyRoutes.ts`、`worker/routes/settingsRoutes.ts`、`worker/routes/vibeRoutes.ts`、`services/collectionFavorites.ts`）：全量 `GET`/`POST` 大 JSON（`>= 4 KB`、含无 `Content-Length` 流式响应）自动启用 gzip 压缩；`/api/media` 支持客户端断连中止排队与上游下载（多调用方引用计数防误杀）及弱/多值 `If-None-Match` 304 匹配；冷缓存实时 WebP 编码 `effort` 由 `4` 降至 `2` 并将超限 `prune()` 移出并发槽改为后台防抖；补齐 AITag 收藏部分索引与风格串/收藏/历史/Vibe 排序复合索引；AITag 收藏缓存键由全量 `JSON.stringify` 改为零分配内容哈希。
- 统一主题透明度默认值、解耦单参数编辑与强制磨砂切换、优化追光层并升级外观细节编辑器（`services/themePalette.ts`、`services/themeDetails.ts`、`services/appearancePresets.ts`、`components/AppearanceDetailEditor.tsx`、`components/AppearancePresetPreview.tsx`、`public/themes/cupertino-liquid-glass.json`、`docs/THEMES.md`）：抽离 `DEFAULT_SURFACE_OPACITIES` 消除多处默认值不一致；未显式选择材质时不再自动切入 `frosted` 并派发 `nai-theme-change` 事件；`initThemeLight` 纳入 `.workspace-tabbar` 修复接缝光斑截断并缓存 `matchMedia` 与目标布局减少每帧读取；编辑器小数项改为 `0–100%` 滑杆并显示继承占位值，清理液态玻璃预设与导出中已废弃的 `galleryPointerTilt`（保留旧数据导入兼容）、失效单测与文档 `toolbarHeight` 漂移。
- 修复液态玻璃合体顶栏折射被特异性覆盖失效、无障碍 `@layer` `!important` 反转、静态纯色背景无效模糊及冷启动闪白（`components/themeDetails.css`、`index.css`、`index.html`、`index.tsx`）：补齐 `.workspace-tabbar` 与清除 7 处死选择器及 `.gallery-card-footer`、去除侧栏/实验室卡片/非毛玻璃标题栏多余模糊以恢复 Windows ClearType 并补齐 `-webkit-backdrop-filter` 与手机头尾磨砂联动、高光滑杆改用平滑渐近曲线、浮层同心圆角内边距移入 `@layer components` 不再覆写显式 `p-1`/`p-3`/`p-4`、`frosted` 模式清除侧栏默认光斑、`surfaces='solid'` 改为真实不透明、默认主题单调项不再误触字号/圆角切换，并在 `index.html` 新增首帧防闪白脚本与移除 `index.tsx` 重复系统暗色监听。
- 修复液态玻璃边缘折射的几何计算、宽屏清晰度与拖拽性能，并补齐标签栏与实验室顶栏折射（`components/useGlassRefraction.ts`、`components/DesignSystem.tsx`、`components/WorkspaceTabBar.tsx`、`components/chain/ChainEditorHeader.tsx`、`components/PromptAgentPanel.tsx`）：支持四角圆角与合体接缝开放边（`bottom`/`top` 接缝无扭曲）、贴图改为按面积封顶并改用朝内凸面采样、新增 32 项全局共享 LRU 缓存、停止监听无关 `root.style`（改为订阅 `nai-theme-change` 并在侧栏/创作助手拖拽期间暂停重绘与清理残留监听）。

## 2026-12-18
- 全局统一原生 `<select>` 下拉菜单视觉风格，对齐「文生图」自绘菜单的圆角浮层质感（`index.css`、`components/themeDetails.css`、`docs/PRODUCT_DECISIONS.md`）：基于 `@supports (appearance: base-select)` + `::picker(select)` 渐进增强，全站 40 个组件约 100 处表单下拉一次性升级为圆角卡片、柔和阴影、明暗与液态玻璃/磨砂自适应底色、主题强调色选中态与右侧细线对勾，同时为无自定义箭头的下拉统一细线旋转箭头并完整保留高对比度/强制色模式与旧版浏览器原生回退。
- 修复「生成选项」浮层内「使用密钥」与「随机浮动」下拉框长名称未提前省略、文字与右侧下三角重叠的问题（`components/GenerationCountControl.tsx`）：改为 `appearance-none + truncate + pr-8` 搭配独立 `<ChevronDown>` 图标并统一右列宽度 `w-40` 对齐，长密钥名在箭头前自动以 `…` 截断且悬停可看全称。
- 修复「生成选项」浮层打开时默认高亮首个密钥下拉框的蓝色焦点环，以及主生成按钮双行密钥小字在 `leading-none + truncate` 下底部截断的问题（`components/GenerationCountControl.tsx`、`components/ToolbarPopover.tsx`、`components/useModalA11y.ts`）。
- 优化多标签页手动切 Key 时的生成按钮视觉层级（`components/GenerationCountControl.tsx`）：将当前标签页手动指定密钥的名称从右侧 `▾` 按钮移入主「生成」按钮内部底部居中第二行小字（桌面端微增至 `50px`，手机底栏紧凑双行），右侧 `▾` 按钮恢复原本的素色小方钮，保持按钮区居中对称与主操作唯一强调色焦点。
- 修复标签页「生成选项」中手动切到按次渠道密钥时，生成按钮误按全局非按次模式显示点数费用（如 `30 Anlas`）的问题（`services/anlasBudget.ts`、`components/ChainEditor.tsx`、`components/EnhanceImageModal.tsx`、`components/MobileLabDock.tsx`、`components/MobileGenerationResources.tsx`）：`formatGenerationCostLabel` 与 `useAnlasBudget` 支持显式接收本页覆盖密钥与按次状态，文生图、图生图/重绘/扩图、一键增强弹窗及手机底栏均双向同步遵循当前标签页所选密钥的计费模式。
- 支持多标签页独立手动切 Key 生成与 Key 池可开关「多标签页自动避忙并发」（`components/GenerationCountControl.tsx`、`components/ChainEditor.tsx`、`components/GlobalSettings.tsx`、`services/naiKeyPool.ts`、`services/generationSeries.ts`、`services/naiUsage.ts`、`worker/routes/naiKeyVaultRoutes.ts`）：
  - **生成选项就地切 Key 并外露短名**：多把密钥时在生成按钮右侧 `▾`「生成选项」面板顶部新增「使用密钥」选择器（展示每把 Key 的名称、忙碌状态、Opus 余额或按次标记），手动指定后自动在 `▾` 按钮上亮出钥匙图标与短名，仅对当前标签页生效且完整覆盖文生图/图生图/局部重绘/扩图四模式（单 Key 用户不显示、零打扰）；切换后本页费用估算、队列暂停与生成间隔同步跟随该密钥。
  - **Key 池自动避忙并发（可开关）**：在「全局设置 → NovelAI → Key 池自动轮询」内新增「多标签页自动避忙并发」开关（默认开启，可随时关闭）；开启后若其他标签页正占用某把 Key 生图，新发起的标签页会自动挑选池内空闲密钥并行出图且不改写全局活动 Key；独立密钥与并发会话不再因全局切 Key 被误杀，仅在清空或删除对应密钥时安全停止。
- 移除跨页面全局右下角生成队列浮条 `CloudQueueStatus`（`components/Layout.tsx`、`components/CloudQueueStatus.tsx`）：跨页生成状态已由顶部标签页直观呈现，不再在其他页面右下角叠加遮挡内容的浮条，保留实验室页内就地排队按钮与状态展示。
- 重构「所长法典」的书目选择与目录导航：复用统一文件夹目录树并按四卷分组展示书目（`components/CodexGallery.tsx`、`components/DirectoryTreeNavigation.tsx`、`services/codexService.ts`）：
  - **复用左侧可折叠多级目录树**：将原本无折叠、无计数、按拼音打乱顺序的扁平目录弹窗升级为复用 `DirectoryTreeNavigation` 的可折叠左侧目录树（桌面常驻可收起并适配液态玻璃样式，手机直达底部面板）；严格按原书词条首次出现顺序建树并显示每级节点实时条数，大书默认折叠一级分支并内置目录搜索（匹配时自动展开祖先链路）；「全部书目」模式下自动以书名为一级父节点挂载各自目录，「共创广场」模式下同一侧栏无缝切换为广场分类树。
  - **四卷分组书目选择器**：将「共创广场」与「全部书目」独立置于顶栏来源面板上方快捷区，下方 15 本书按「法典 / 画师／画风 / 构图／服装／场景 / 精选图包」四卷清晰分组并统计每卷书数与总条数，直接展示作者、`含原图` 与 `NSFW` 徽标。
- 修复本地启动器 TUI 日志将 `esbuild` 正常构建汇总误报为红点告警，以及 `⚡` 等 BMP 区宽 Emoji 导致日志卡片右边框偏移 1 列的问题（`scripts/local-server.mjs`、`scripts/launcher-tui.mjs`）：按内容区分构建 `stderr` 中的真实错误/告警与普通进度，补齐 BMP 区 Emoji 宽字符宽度计算，并对连续重复日志行自动去重。
- 升级本地终端启动器为晴空蓝真彩毛玻璃仪表盘，新增手机扫码直连、热键控制与五语系统语言适配（`NaiPromptManager.bat`、`scripts/launcher-tui.mjs`、`scripts/launcher-shell.mjs`、`scripts/local-server.mjs`、`scripts/build-desktop.mjs`）：
  - **Windows 终端外壳美化**：通过 Windows Terminal 官方 JSON Fragment 自动注册隐藏专属配置（不修改用户 `settings.json`），采用项目默认主题强调色晴空蓝 `#0d8bf2` 与暗色底 `#0d0f14`、84% 亚克力毛玻璃、融合标签与 `Cascadia Mono` 字体，默认收紧窗口尺寸贴合卡片；未安装 Windows Terminal 时异步通过 Win32 DWM 兜底深色沉浸标题栏与轻微半透明。
  - **零依赖真彩 TUI 仪表盘与手机扫码**：启用备用屏幕缓冲区 + 同步输出原地覆写（消除滚屏重复历史帧）并按窗口宽高实时双向居中；内建标准 QR Code 编码器以高对比白底半块字符渲染手机局域网扫码，同屏精简展示电脑/手机入口、访问密码、出站代理、真实数据目录与 Tag 词库就绪状态（移除内部 `:3002` 与常规引擎噪音行，后台出现告警/错误时在底栏亮出计数徽标），支持 `[O]` 打开页面、`[R]` 原地重启、`[L]` 切换实时日志、`[Q]` 退出；打包版、CI 与非交互输出自动退回纯文本日志。
  - **五语系统语言自动适配**：完整支持 `zh-CN / zh-TW / en / ja / ko`，按 `NAI_LANG` 环境变量、Windows 首选显示语言（与代理检测并行核对）、Unix `LANG` 与 `Intl` 区域格式自动匹配并按当前语种动态对齐左栏标签列宽。

## 2026-12-17
- 修复从角色库详情页或多选栏点击「导入实验室」时覆盖全局画风提示词与生成参数的问题（`components/CharacterLibrary.tsx`、`components/ChainEditor.tsx`、`services/labModeTools.ts`）：统一改为走 `append-character` 独立角色槽通道，优先写入未锁定的空白角色槽并在模型上限内自动新增，完整带入角色名、正负面提示词及分类模式分栏结构，同时保留当前全局画风、参数与已有/已锁定角色（同步支持文生图与图生图/局部重绘/扩图）。
- 修复整段编辑模式及图片编辑模式下角色槽「从角色库取用」错开提示词组合弹窗的问题（`components/chain/CharacterLibraryPickerDialog.tsx`、`components/chain/ChainEditorCharacters.tsx`、`components/chain/LabCategoryMode.tsx`）：抽离整段与分类模式共用的角色库取用弹窗，直接列出并搜索角色库中的自定义角色、一键填入角色名与正负提示词（含空角色态直接从角色库新建槽位），并在整段模式角色栏独立保留「用组合填充角色」入口。
- 彻底重构创作助手为「纯后端无头领域服务 + 30 个内聚域工具 + 极薄状态桥」架构，完全移除 DOM 模拟点击与逐轮页面扫描层（`scripts/agent-headless-engines.mjs`、`scripts/agent-tools-creative.mjs`、`scripts/agent-tools-library.mjs`、`scripts/agent-tools-system.mjs`、`scripts/prompt-agent.mjs`、`scripts/agent-ui-bridge.mjs`、`scripts/agent-runtime.mjs`、`scripts/media-gateway.mjs`、`services/agentCommands.ts`、`services/promptAgentCoordinator.ts`、`components/PromptAgentPanel.tsx`、`App.tsx`、`PROJECT_AGENT.md`，移除 `scripts/agent-page-tools.mjs`、`scripts/agent-tools-extended.mjs`、`services/agentWorkspace.ts`、`services/agentTransfer.ts`）：
  - **第一阶段（后端直连替换 UI 旁路 + 拔除 DOM 点击器）**：将图片后处理（导演工具 / 独立 2× 放大并自动入历史）、画师偏好收藏、本机文件直导（`.naia` / `.json` / `.naiv4vibe` / `.naiv4vibebundle` / 图片）与项目直出下沉至后端服务直接调用 Worker 与网关接口；彻底删除 `read_current_page`、`operate_current_page`、`inspect_current_page_image`、`attach_local_files`、`save_page_export_to_folder` 及前端整树 DOM 扫描与 `<input type="file">` / Blob 下载劫持链路；
  - **第二阶段（创作引擎全面无头化）**：Style Roll 抽卡、补齐待生图候选、保存候选到风格串与后台连续 Roll（内置 Opus 百分比 / 点数 / 最大轮数 / 遇错即停护栏）、画师样张生成及一键内容 Roll 全部改由后端无头引擎（`HeadlessStyleRollEngine` 等）独立执行，不再劫持或跳转用户当前浏览页面；
  - **第三阶段（工具内聚与全站 UI 解耦）**：将原 122 个碎片工具收拢为 30 个内聚域级工具（创作与无头生图 14 个、资料库 7 个、系统与交互 9 个），工具 Schema Token 占用下降约 2/3 并补齐混合读写工具的只读折叠与上下文余量保护；批量清除 51 个前端组件中过时的 `data-agent-*` DOM 自动化属性，并将桥接层收敛为仅负责草稿实时同步、像素/漫画画布结构化指令与可选页面导航的极薄状态桥（同步更新桌面端与 Android 打包清单及测试）。

## 2026-12-15
- 规范本地导出目录结构：默认按内容大类自动分文件夹归档，并支持随时切回平铺模式（`services/exportOrganization.ts`、`services/exportLocation.ts`、`services/batchImageDownload.ts`、`scripts/export-locations.mjs`、`desktop/main.mjs`、`components/StorageLocationManager.tsx` 等）：
  - **4 个清晰顶层大类目录**：导出到本地文件夹时默认自动按类型归入 `图片/`（下分 `生成/`、`收藏/`、`Roll/`、`后处理/`、`封面与素材/`）、`漫画/`、`参考与预设/`（`.naia`、Vibe、外观预设）、`备份与日志/`（Agent 日志、创作足迹 CSV、酒馆桥接包）；历史批量导出勾选按日期时自然叠加为 `图片/生成/YYYY-MM-DD/`，导完点击「打开文件夹」直达对应大类目录；
  - **全站导出入口与时间戳对齐**：统一接入单图下载、收藏/历史/Roll 批量导出、导演工具、2× 放大、回收站蒙版、漫画导出、预设/Vibe 包、Agent 日志与创作足迹 CSV（不再绕过导出目录设置），并将漫画与导演工具的文件名时间戳统一为本地时区；
  - **存储位置开关**：在「设置 → 存储位置 → 默认导出位置」新增「导出归档方式」选择（默认「按类型分文件夹」，可切回「平铺到根目录」）。
- 重构瘦身创作助手草稿同步链路：改为工具调用实时直写当前编辑区，并移除冗余审核弹窗与开关（`scripts/prompt-agent.mjs`、`components/PromptAgentPanel.tsx`、`components/ChainEditor.tsx`、`components/AgentChatPreferences.tsx`、`services/agentDisplayPreferences.ts`，移除 `components/AgentDraftReview.tsx`）：
  - **工具调用实时直写当前编辑区**：`update_prompts` / `set_characters` / `set_generation_params` / `set_prompt_modules` / `set_vibes` / `set_character_references` / `reuse_generation_history` 发出修改事件时即刻附带最新草稿并实时同步至当前前景编辑器（标记未保存，不自动保存风格串），消除“后端憋完一整轮才刷新页面、生图时输入框仍是旧词”的割裂感，同时精简工具回执与系统提示词；
  - **保留一键撤回/重做，移除冗余弹窗与开关**：完整保留本轮开始前的版本快照及聊天内联 `AgentPromptDiff` 对比与一键撤回/重做能力，删除冗余的 `AgentDraftReview` 弹窗和「自动应用提示词与参数」开关。
- 修复多标签页下创作助手绑错后台草稿的问题，并严禁修改当前风格串后自动落盘保存（`services/agentHostRegistry.ts`、`components/chain/PresetSourceBadges.tsx`、`App.tsx`、`components/ChainEditor.tsx`、`components/chain/ChainEditorHeader.tsx`、`services/agentWorkspace.ts`、`scripts/prompt-agent.mjs`、`PROJECT_AGENT.md`）：
  - **创作助手全局单活宿主跟随当前前景页**：将原本分散挂载在各个 KeepAlive `ChainEditor` 中的 Portal 面板收归至 `App.tsx` 顶层唯一的 `GlobalPromptAgentHost`，实时自动绑定当前 `labActive === true` 的风格串或实验室编辑器，彻底根治切换标签页后助手仍读到后台默认 `V4.5 Full / 832×1216` 草稿或面板重叠的问题；
  - **严禁助手修改后自动保存风格串**：`update_chain` 拦截对当前打开编辑中 `chainId` 的隐式落盘（仅用户明确要求保存并传 `saveOpenChain: true` 才放行），页面工具 `operate_current_page` 禁止点击编辑器保存按钮，草稿应用后仅填入输入框并标记未保存状态，由用户自行决定是否保存。
- 调整创作助手三档权限边界并修复只读子命令误拦（`scripts/prompt-agent.mjs`、`scripts/agent-tools-extended.mjs`、`components/AgentPermissionSelect.tsx`、`components/PromptAgentPanel.tsx`、`components/ChainEditor.tsx`、`App.tsx`）：
  - **默认「标准」档（`standard`）**：常规资料读写与 `0 Anlas` 免费单张文生图/图片编辑直接免确认执行；扣费生图、超预算、连续多张/排队、导演工具/独立放大、写入本地目录、Vibe 编码及删除/清空等高危操作继续弹窗确认；
  - **「完全访问」档（`full`）**：彻底放开所有确认限制——生图及费用、导演工具/独立放大、Vibe 编码、本地目录读写以及删除/归档/清空回收站/批量维护操作均免弹窗自动执行，并同步更新权限菜单文案与系统提示词；
  - **「只读」档（`read_only`）**：拆分 `list_artist_favorites` 与 `read_content_roll_state` 为独立 `readOnly: true` 前端命令，修复只读模式下查询画师收藏与一键内容 Roll 状态被误拦的问题，同时拦截所有写操作与图片后处理。
- 全面补齐创作助手对 Atelier 全站功能的注册与核心工具漂移修复（`scripts/agent-tools-extended.mjs`、`scripts/prompt-agent.mjs`、`scripts/agent-directories.mjs`、`scripts/agent-page-tools.mjs`、`scripts/agent-runtime.mjs`、`scripts/media-gateway.mjs`、`scripts/build-desktop.mjs`、`scripts/build-android.mjs`、`App.tsx`、`components/ChainEditor.tsx`、`components/PromptAgentPanel.tsx`、`components/ContentRollWorkspace.tsx`、`types.ts`）：
  - **严守 128 工具上限的全量域级注册（总计 121 个工具）**：拆出独立扩展模块注册 12 个域级聚合工具，完整覆盖导演工具/独立 2× 放大/5 档一键增强（`run_image_postprocess`）、漫画工坊书架/素材/字体/AI 分镜编排（`manage_comic_studio`）、创作足迹与用量/画师统计（`query_creation_footprint`）、Danbooru/Pixiv/所长法典外部素材站（`browse_external_galleries`）、一键内容 Roll 与提示词库封面/历史关联/标签/原文组合（`manage_content_roll`）、画师词库检索/收藏/屏蔽/样张包与 Roll 预设（`manage_artists_and_roll`）、历史完整详情/标星/来源绑定与回收站清空（`manage_history_actions`）、风格串批量/查重/多源封面/`.naia` 导入导出/角色覆写与收藏批量管理（`manage_chains_and_inspirations`）、Vibe 导入导出/引用查询/编码删除与精准参考多模式归属（`manage_reference_assets`）、酒馆插图8/柏宝绘同步（`manage_sillytavern_sync`）、共享外观预设与 AI 分类/整理/提取/词库生成（`manage_appearance_and_presets`），以及系统备份/缓存/超时/反推模型/样张包与**只读脱敏 Key 池摘要**（`manage_system_maintenance`）；所有高危与计费动作均挂接权限确认门禁，只读模式放行全部只读查询并拦截写操作；
  - **修复核心工具漂移与实验室 4 模式扩展**：修复 V5 精准参考 `strength` 被截断至 `2.0` 的问题并补齐 `delta` 与 `preferSameOutfit`；放开尺寸上限至 `4096` 并补齐 `alphaMode`、角色 `locked`/`autoNamed`、图生图/局部重绘/扩图全套参数、板块锁、强制免费/强制空种子、底图载入与多实验室标签页控制；扩展目录树接入 `character-reference` 与 `vibe` 参考目录；扩展历史检索接入分页与 `/api/local-history/browse` 全量筛选；补齐提示词库 `pure`/`polarity`/`references` 与收藏库无 `historyId` 新建；修复 `navigate_view`/`operate_current_page` 漏掉 `'comic'` 等页面、`open_settings` 漏掉 5 个新分区以及 `request_delete_project_item(artist)` 坏链。
- 移除创作助手与漫画自定义破限规则的 20,000 字符上限，并为创作助手侧边栏补齐丝滑推拉动效（`scripts/prompt-agent.mjs`、`scripts/media-gateway.mjs`、`components/chain/PresetSourceBadges.tsx`、`components/PromptAgentPanel.tsx`、`index.css`）：
  - **取消破限规则字数上限**：移除 `AGENT_UNRESTRICTED_RULES_LIMIT` 对创作助手自定义破限正文、破限规则库预设及漫画专用破限规则的 2 万字拦截，并将网关对应配置/测试接口的请求体上限放宽至 `16 MB` / `32 MB`，超长自定义规则可完整保存并原样注入；
  - **创作助手侧栏丝滑弹出与收起**：首次打开后保持面板挂载并先以收起态绘制首帧，移除覆盖 `transform`/`opacity` 的 `transition-[width,height,border-radius]` 冲突类，使首次打开、二次打开与关闭均走统一 `220ms cubic-bezier(.2, .8, .2, 1)` 滑入/滑出动效，并与左侧工作区 `margin-right` 推拉及 `sidebarTransition` 瀑布流稳定锁同步联动（手动拖拽调宽时自动关闭过渡避免滞后，尊重减少/关闭动效设置）。
- 全面升级提示词输入框与翻译单元区的自由输入、隐藏删除、拖拽重排与液态玻璃视觉（`components/TagAutocompleteTextarea.tsx`、`services/tagTranslations.ts`、`services/promptTags.mjs`、`components/themeDetails.css`、`index.css`、`locales/messages.json`）：
  - **中文逗号自动转英文**：开启 Tag 辅助时，文本框与单元区输入自动将中文逗号 `，` 替换为英文 `,`（保护双引号内的画面台词文本及输入法组字过程，不偏移光标）；
  - **单元区自由连续输入与显性插入缝**：空提示词下常驻轻量单行单元入口；键入顶层逗号或按回车自动补齐 `, ` 并保持光标连续输入（空回车 / `Esc` 收起），空草稿按 `Backspace` 回删前词、左右方向键移动插入点，双击删空回车即删除；补齐权重组开头与结尾插入缝，并在悬停/聚焦/拖拽时显露细竖线光标；
  - **隐藏（屏蔽）项可点选删除与恢复**：屏蔽胶囊改为单击选中（双击仍可快捷恢复），底部按钮自动切换为 `Eye`（恢复隐藏项）且支持点击 `Trash2` 或按 `Delete`/`Backspace` 彻底删除，屏蔽/恢复/删除统一纳入单条撤销历史，并根治旧版 `value.includes` 子串碰撞导致短词/重复词屏蔽后凭空消失的问题；
  - **单元区桌面拖拽排序同步原文**：支持普通词、整组权重、多选批量拖动以及权重组内成员调序/拖出/拖入另一权重组，实时改写文本区且单次拖动支持 `Ctrl+Z` 一键撤销（触屏保持原生滚动不冲突）；
  - **解析容错与液态玻璃视觉修复**：修复液态玻璃/磨砂主题下 `.appearance-group` 剥离所有 Tag 胶囊边框与底色的问题，恢复清晰轻边框与悬停强调色；对称清理前导残缺 `::` 并防止中间未闭合数值权重吞掉下一组权重。
- 实验室参数「分辨率倍率」新增与种子「强制置空」同级的「强制免费」开关（`services/aspectRatio.ts`、`services/appearancePreferences.ts`、`components/ChainEditorParams.tsx`、`components/ChainEditor.tsx`、`components/StyleRollPage.tsx`、`components/GlobalSettings.tsx`、`App.tsx`、`locales/messages.json`）：开启后全局生效，不改写风格串保存的原始尺寸，在展示、费用估算、Roll 串与实际提交生图时自动将超限分辨率等比收敛至 `1.00×` 免费基准（同时锁定倍率快捷钮、数值框与滑块，画幅比例仍可自由切换；关闭即恢复原尺寸），并同步接入「全局设置 → 生成行为」。
- 重构侧栏「Opus 额度」为展开细进度条 / 折叠圆环的卷尺式切线收卷动效，并移除实验室参数卡首行多余横线（`components/OpusUsageBar.tsx`、`components/ChainEditorParams.tsx`）：展开态改为「上行 `Opus 额度` + 百分比 / 中间 `3.2px` 细进度条 / 下行左张数右回满时间」与上方 `Anlas` 对齐同频，折叠时右端水平回抽并沿左轴切线顺时针卷合成居中 `2.2px` 细环（零旋转、水平尾段全程不倾斜、尊重减少/关闭动效设置）；同时去除「参数设置」中质量/负面预设下方的孤立 `border-b` 分隔线。
- 对齐液态玻璃模式下桌面目录侧栏与上方标签栏/顶栏的左边缘（`components/themeDetails.css`）：为 `.workspace-category-navigation` 补齐 `margin-left: var(--nai-chrome-inset, 8px)`，消除 8px 左缘阶梯错位并为折叠导航的 `>` 展开按钮保留充足呼吸空间，收起时随 `margin 200ms` 顺滑归零不留空缝。
- 修复液态玻璃/磨砂主题下「氛围参考」顶栏 `追加 ▾` 下拉与 `导入` 按钮边缘重叠错位的问题（`components/VibeManager.tsx`、`components/themeDetails.css`）：将组合按钮外框纳入 `appearance-segmented` 并为内嵌 `<select>` 加上 `data-composite-input="true"` 豁免主题控件强制高度与内盒样式，使两部分与左侧「上传 / 粘贴」按钮严丝合缝等高对齐。
- 实验室「参考」面板（精准参考与氛围参考）新增就地每行列数切换（`components/reference/ReferenceStudioShared.tsx`、`components/CharacterReferenceManager.tsx`、`components/reference/referenceStudio.css`、`locales/messages.json`）：在筛选条右侧新增紧凑列数按钮，支持在 `自动 / 2 / 3 / 4 / 5 / 6` 列间即时切换并持久化共享（放开原 `168px` 卡宽与 `4` 列上限，5–6 列自动收紧卡片底栏与间距，手机窄屏按比例封顶防挤压）。
- 收敛实验室与设置页多处非必要的常驻琥珀黄着色（`components/ImageEditControls.tsx`、`components/chain/ChainEditorHeader.tsx`、`components/SettingsUI.tsx`、`components/GlobalSettings.tsx`）：局部重绘的「聚焦重绘」勾选框、「最小上下文」滑块/数值框与「重新框选区域」按钮统一回主题强调色；顶栏右上角提示词校对图标不再常驻亮黄（校对中走强调色旋转、校对完成仍绿标提示）；设置页开关补充说明与本机密钥常驻说明改用柔和中性灰，「当前外观已修改」改用强调色，仅保留扣费、过期、缺编码等真正警示项为琥珀黄。
- 优化自定义/拼车网关调用官方扩展接口（导演工具 `/ai/augment-image`、独立放大 `/ai/upscale`、Vibe 编码 `/ai/encode-vibe`）时的错误提示（`scripts/media-gateway.mjs`、`tests/scripts/gateway-augment.test.mjs`）：当自定义网关返回 `404 / 405 / 501`（未开放对应路由）时转为明确的中文说明与切换官方直连提示，同时自动解包上游 JSON 报错体，避免弹窗直接露出原始 `{"error":"not found."}`。
- 实验室编辑三模式（图生图 / 局部重绘 / 扩图）底图快捷入口由「文生图最新」升级为「当前预览」（`components/ChainEditor.tsx`、`components/ImageEditPanel.tsx`、`components/ImageEditControls.tsx`、`locales/messages.json`）：优先直接取用右侧预览区当前正在显示的图片（支持底部胶片条任意历史图、独立封面及刚生成的图生图/重绘/扩图结果连续二改，并精准绑定该图的原图词参与历史来源）；右侧预览为空时自动回退到文生图当前预览、最新历史或风格串封面，既所见即所得又不中断刚切模式的一键取图链路。
- 图片参数面板与大图预览新增「画师样张」实时解析查看（services/promptArtists.ts、components/PromptArtistSamples.tsx、components/ParamsViewer.tsx、components/ImageLightbox.tsx、locales/messages.json）：按图片实际正向提示词（含启用的角色正向）解析画师与多重权重，就地切换 V4.5 / V5 Full 对比本机画师样张图包并支持一键复制 Tag；全屏大图灯箱左上角新增「查看画师」入口，按 Escape 优先收起画师面板、切图自动清旧，仅在展开时按需加载（吸收自 PR #38 并适配当前主线多图灯箱与去重内嵌排布）。
- 支持 Pixiv 64 MB 大原图取用与主动导入（services/imageLimits.mjs、scripts/media-gateway.mjs、services/pixivService.ts、worker/routes/settingsRoutes.ts、scripts/build-desktop.mjs）：将 Pixiv 图片代理、本地 R2 缩略图读取与主动图片上传上限统一放宽至 4 MB，Pixiv 原图代理超时延长至 90s（前端 @s），超限明确返回 !3 并修复旧足迹重复包装代理地址的问题（吸收自 PR #39）。
- 修复宽屏桌面端（≥1280px）打开「历史 → 回收站」时顶栏按钮文字相互重叠的问题（index.css、components/RecycleBinPanel.tsx）：收窄桌面顶栏正方形图标钮尺寸锁死规则以排除响应式 *:w-auto 按钮，并让回收站顶栏按钮在中屏自动保持 ×34 纯图标方块、宽屏按内容自由展开显示完整文字，彻底消除文字溢出叠字。
- 根治本机访问偶发永久卡死在「正在连接电脑端…」的问题（components/LanAccessGate.tsx、scripts/media-gateway.mjs）：前端 /api/lan/status（6s）与 /api/lan/unlock（10s）补齐超时取消与自动静默重试 1 次（卸载/重入时中止在途请求，超时后明确切出可点击「重新连接」错误态）；网关 proxyRequest 补齐上游首字节响应头超时销毁返回 (4（收到响应头即解除，不干扰大文件与长流）及幂等读请求/封面流在客户端断连时的上游套接字回收。
## 2026-12-14
- 修复复合带后缀数值输入框在液态玻璃/暗色模式下出现“盒中盒”双层底框的问题（`components/ChainEditorParams.tsx`、`components/GlobalSettings.tsx`、`components/themeDetails.css`、`index.css`）：为实验室分辨率倍率（`1.00×`）与全局设置生图超时（`分钟`）统一接入 `.composite-input-field` 与 `data-composite-input="true"`，由外层容器统一承担下沉槽底色、圆角与焦点环，内层 `<input>` 彻底透明无边框，并将倍率输入框与左侧快捷倍率分段条对齐为精确 `32px` 等高。
- 重写液态玻璃黑夜模式为中性烟熏黑曜石材质（`public/themes/cupertino-liquid-glass.json`、`components/themeDetails.css`、`services/appearancePreferences.ts`）：用低饱和度中性炭黑与烟熏石墨灰（画布 `#0b0d12` / 侧栏与顶栏 `#161a23` / 面板 `#1c212c` / 边框 `#525b6d`）全面替换旧版偏蓝发闷的深海蓝暗色，收敛夜间玻璃顶沿内高光与底沿暗部收边、去掉满屏塑料白线框感，并恢复实验室输入框的半透明纯黑下沉槽与右侧预览区柔和烟熏底幕（白昼液态玻璃保持不变，本地已保存的旧版内置液态玻璃暗色自动平滑升级，不覆盖用户自定义配色）。
- 为全站桌面目录 / 分类侧栏补齐丝滑推拉动效并消除过渡期瀑布流洗牌跳滚（`components/DirectoryTreeNavigation.tsx`、`components/InspirationGallery.tsx`、`components/StyleRollPage.tsx`、`components/ShortestColumnMasonry.tsx`、`components/ChainList.tsx`、`components/roll/StyleRollGallery.tsx`、`components/PixivGallery.tsx`、`components/GenHistory.tsx`、`index.css`）：风格串、角色库、画师库、提示词库、收藏库与 Roll 串的左侧目录侧栏由 0ms 硬切改为 `200ms` 宽度推拉 + 定宽内层轻滑淡入淡出（文字不折行挤压），接入 `sidebarTransition` 过渡护航；同步补齐风格串/Roll/Pixiv/历史瀑布流的 `stableColumns` 并在动画结束时按当前屏幕真实卡片坐标精准锚定滚动位置，彻底消除换列闪烁与二次跳滚。
- 清理顶栏两处视觉干扰项（`components/DesignSystem.tsx`、`components/ListJumpButton.tsx`、`components/LabEditorTabs.tsx`、`components/themeDetails.css`、`index.css`、`App.tsx`）：
  - **移除顶栏正中 `^` 收起小箭头**：去除压在搜索框与玻璃接缝正中的冗余折叠把手及残留样式，整条顶栏更干净连贯；
  - **优化分页跳页按钮视觉**：AITag、Danbooru 与历史记录的跳页入口移除易误解为标签符号的 `#`，改为更自明的 `第 X / Y 页 ▾`（窄屏显示紧凑 `PX ▾`）；
  - **收紧液态玻璃桌面顶栏高度**：将液态玻璃内置预设的 `toolbarHeight` 从 `52px` 压至 `44px`（与 `32px` 标签栏形成 `32:44` 比例，老配置自动平滑迁移，手机端维持 `52px` 触控底线）。
- 全面优化多开工作区标签页的切换流畅度与响应速度（`App.tsx`、`components/ChainEditor.tsx`、`components/WorkspaceTabBar.tsx`、`components/themeDetails.css`、`components/DesignSystem.tsx`、`index.css`）：
  - **冻结后台隐藏态编辑器**：`ChainEditor` 接入 `React.memo` 自定义门禁并稳定外部回调引用，多开多个风格串编辑/实验室标签时，后台隐藏页在切页时零陪跑重渲染，切回前台自动按最新 props 完整刷新；
  - **用 `content-visibility: hidden` + `inert` 替换 `display: none`**：隐藏保活标签页跳过绘制但保留已算好的布局树与滚动位置，切回图库/编辑页不再整页重建布局或引爆 `ResizeObserver` 风暴，同时严密隔离焦点、点击与页内搜索；
  - **移除液态玻璃深层 `:has()` 全树扫描**：改为 `data-chrome-joined` `O(1)` 状态属性控制两栏合体；
  - **按下即切 + 延后落盘**：桌面标签栏支持左键按下瞬间切换（对齐 Chrome 原生手感），并延后 `180ms`（配 `pagehide` 兜底）将标签栏顺序写入 `localStorage`，不阻塞切换首帧。
- 统一液态玻璃与磨砂主题下顶部标签栏与页面顶栏的视觉融合（`components/themeDetails.css`、`components/workspaceTabBar.css`、`components/DesignSystem.tsx`、`index.css`）：
  - **画面贯通整块玻璃背后，彻底消除“上白下暗”与 5px 漏图缝隙**：将 `.workspace-tabbar` 纳入液态玻璃与磨砂材质体系；液态玻璃下主工作区延伸至窗口顶边，标签栏与顶栏合体悬浮于画面之上并统一光学模糊与高光，滚动瀑布流光影连续穿过整块双层玻璃背后（各页首屏、编辑区、目录与漫画页自动避让总高度）；
  - **收起顶栏 / 无顶栏页自动独立成丸 & 激活标签随强调色高亮**：点 `^` 收起顶栏或切到无顶栏页面（如漫画）时，标签栏自动补全四角圆角独立悬浮；透图玻璃下的激活标签改用跟随全局强调色（`--nai-accent`）的柔和着色胶囊，无论底图明暗都能一眼辨认当前页；停靠创作助手顶边同步适配液态玻璃标签栏高度。
- 合并实验室与风格串编辑器的桌面顶栏导航为清爽单行（`components/GenerationModeNav.tsx`、`components/ChainEditorModeHeader.tsx`、`components/chain/ChainEditorHeader.tsx`、`components/LabEditorTabs.tsx`、`index.css`、`components/themeDetails.css`）：
  - **四模式收进定宽中性下拉胶囊**：桌面端将低频切换的「文生图 / 图生图 / 局部重绘 / 扩图」收合为统一中性描边下拉菜单（带模式图标，按当前语言最长模式名锁定宽度切换零抖动，生成中禁用），消除双排胶囊叠罗汉；
  - **编辑分区内联进主顶栏左半区对称居中**：顶栏保持与下方编辑/预览一致的 `50% / 50%` 左右分栏，左半区右端配等宽镜像留白让 `全局 / 角色 / 参考 / 参数`（及编辑三模式 `底图`）严格居中落在左半区正中（窄屏优先收窄镜像留白防截断），移除第二行浮条释放约 42px 高度；窄屏、手机端或顶栏收起时自动回落为独立分区行并保留独立滚动记忆。
- 修复桌面顶部标签栏两处交互与对齐细节（`components/WorkspaceTabBar.tsx`、`components/workspaceTabBar.css`、`components/themeDetails.css`）：
  - **修复新建按钮（`+`）垂直偏移**：解除 `themeDetails.css` 对 `[role='tablist'] > button` 的 `34px` 高度覆盖，填充/液态玻璃主题下标签与 `+` 钮统一 `26px` 精准居中对齐；
  - **改为 Chrome 式弹性压缩**：解除原 `min-width: 96px` 硬上限并统一常规标签基准宽 `156px`（悬停只做 `×` 透明度渐显、零宽度抖动），多开标签时平滑压缩至紧凑/纯图标态（`36px`），激活标签保持标题与 `×` 可读，不再开十来个就把前面标签顶出视口。
- 精修图库卡片语义徽章视觉为「轻巧 11px 炭黑玻璃胶囊 + 5px 语义彩点 + 纯净白字」（`index.css`、`components/AitagGallery.tsx`、`components/ChainList.tsx`）：收紧胶囊高度并与 `V5 Full` 模型标同级，以冰青（`精准`）、薰衣草紫（`氛围`）、珊瑚红（`无词`）、淡银灰（`无画师`）小圆点区分语义，悬停卡片时顺滑泛出对应柔光，彻底消除深色底发闷与满屏抢戏感。
- 增强图库卡片参考徽章辨识度，并为 AITag 卡片新增点开前可见的「无提示词 / 无画师串」提示标（`index.css`、`components/AitagGallery.tsx`、`components/ChainList.tsx`）：
  - **参考徽章常驻高对比 + 悬停提亮**：磨砂底栏下「精准参考」（青色）与「氛围参考」（紫色）徽章改用常驻深半透底 + 亮语义色字与边框，悬停卡片时再提亮一档（常规底栏同步提亮），覆盖 AITag 与风格串两页；
  - **AITag 卡片提前标注缺失项**：元数据已就绪但无提示词的作品标出「无提示词」（玫红警示），有提示词但既无 `artist:` 也未命中画师词库的作品在词库加载后标出「无画师串」（琥珀提示）；元数据尚未补齐时不误标，结果按文本内存缓存零滚动开销。
- 优化瀑布流图库页开/关右侧详情栏时的滚动过渡手感（`components/ShortestColumnMasonry.tsx`、`components/useGallerySelectionAnchor.ts`）：
  - **绘制前同步宽度投影握手**：在 `useLayoutEffect` 中直接检测并完成虚拟瀑布流的宽度重算与 `scrollTop` 投影，待新宽度落位后再启动单次平滑居中（对刚改写过 `scrollHeight` 的同帧 `smooth` 顺延一帧 16ms 避免被 Chromium 合成器吞掉），彻底消除开窗首帧滞后、二次打断与延迟反向跳滚；
  - **统一卡片中心锚点与关窗共享目标**：瀑布流与选中定位统一以卡片中心对齐，并通过滚动容器共享当前选中/待关闭作品 ID，关闭详情导致 `aria-pressed` 消失后仍精准锁死同一张卡在原屏幕高度（误差 `< 1px`）。
- 根治瀑布流图库页（AITag / Pixiv / Danbooru / 法典 / 收藏库 / 提示词库）开/关右侧详情面板时整屏闪现「加载中…」与锚点偶发跟丢的问题（`components/ShortestColumnMasonry.tsx`、`components/SmartImage.tsx`、`components/useGallerySelectionAnchor.ts`）：
  - **虚拟瀑布流宽度变化同帧锚点投影**：开启虚拟切片的长列表在宽度变化时同步更新虚拟高度表，按新旧宽度真实估高比值缩放已知实测高度（不再清空高度表，精准适配磨砂底栏与常规信息栏），并在算新切片前同帧把 `scrollTop` 投影到同一锚点的新坐标，同时处理 `scroll` 先于 `ResizeObserver` 触发与卡片实测竞态——开/关右侧详情栏时眼前卡片零卸载重挂、零留白、平滑缩放不跳屏；
  - **`SmartImage` 缓存命中首帧直出**：已加载过的图片记住其清晰度档位与地址，即使滚出很远再重新挂载也首帧直接呈现 `opacity-100`，不再闪现灰色「加载中…」；
  - **选中锚点防误杀与防双倍偏移**：`useGallerySelectionAnchor` 识别瀑布流内部程序化坐标投影滚动，关闭详情保位期不再误清锚点，平滑居中动画期同步扣除瀑布流已施加位移避免二次跳屏。
- 收紧桌面端顶部标签栏与页面工具栏高度，减少双层顶栏垂直占用（`components/workspaceTabBar.css`、`index.css`、`components/themeDetails.css`、`components/PixivGallery.css`、`components/DesignSystem.tsx`）：
  - 桌面端标签栏由 `36px` 收紧至 `32px`（停靠创作助手顶边同步贴齐），标准密度工具栏由 `56px` 收紧至 `46px`（舒适 `50px` / 紧凑 `42px`），栏内控件统一按 `34px`（`32–36px`）对齐；
  - 同步收紧液态玻璃悬浮工具栏上下外边距与首行列表顶距，释放约 30px 垂直图库与画布视野；手机端（`<768px`）保持原触控友好高度不变。
- 修复 AITag 详情面板在占位预览态点击「保存到风格串」或「导入实验室」误报「没有可导入的图片元数据」的问题（`components/AitagGallery.tsx`）：为 `getDetail` 补上在途请求去重，并在单图保存/导入缺元数据时自动等待并复用当前正在拉取的完整详情（已有元数据时仍保持同步直通）。

## 2026-12-13
- 优化 AITag 切后台/切标签页时的元数据补齐体验（`components/AitagGallery.tsx`）：手上已拉出的待补齐元数据在切到其他标签页或最小化窗口时不再被强制中止，继续读完并同步回列表（自动往后翻页与下一页预取仍仅在前台可见时触发，零额外外网请求）。
- 为 5 个本地积累列表页新增统一「阅读书签」功能（`services/readingBookmarks.ts`、`components/useReadingBookmarkTracker.ts`、`components/ReadingBookmarkButton.tsx`）：
  - **覆盖页面**：风格串、生成历史、收藏库、提示词库（片段/组合）与 Roll 串；
  - **自动记住「上次看到」+ 多条手动书签**：浏览停顿或点开作品时静默记录「上次看到」（首页顶部加载不覆写旧进度），顶栏书签浮层支持一键标记当前位置、查看缩略图与筛选摘要、原地重命名与删除，并在多标签/多窗口间通过 `storage` 实时同步；
  - **卡片悬停精准打标**：5 个页面卡片悬停操作区新增书签开关（已打标卡片常亮琥珀色实心书签图标）；
  - **精准恢复筛选与定位**：按「筛选快照 + 稳定条目 ID」恢复（生成历史自动反算精确页码、风格串随机排序改用确定性种子可 100% 复现、支持虚拟瀑布流离屏坐标直达与短时脉冲高亮）。
- 修复共享代理节点下应用更新检查触发 GitHub API `HTTP 403` 限流的问题（`services/appReleases.mjs`、`services/appUpdateNotifier.ts`、`scripts/media-gateway.mjs`、`worker/index.ts`）：
  - 手动点击「检查更新」时继续保留 `If-None-Match` ETag 条件请求（无新发布时命中 `304` 不扣每小时 60 次匿名配额）；
  - 新增本地/Worker 只读代理 `GET /api/app-updates/releases.atom`（5 分钟内存缓存、零认证凭据），源码版遇 GitHub REST API 403/429 限流时自动无感回退解析官方公开 `releases.atom` 获取最新版本与更新说明；
  - 兜底也不可用时将生硬的 `HTTP 403` 转为带恢复分钟数的人话限流提示。
- 修复风格串「当前封面」被剥离出预览队列与操作受限的问题（`components/ChainEditor.tsx`）：
  - 点击「设为封面」保存已在历史列表中的图片时不再强行踢出历史选中态；
  - 独立封面纳入右侧胶片条与左右翻页/灯箱队列，生成新图后仍可随时点选切回封面；
  - 「当前封面」与历史成图享有同等操作入口（悬停完整开放设为图生图底图、增强、导演工具与反推 Tag），且图生图/重绘/扩图的「文生图最新」在无历史记录时自动兜底取当前封面。
- 图生图画板全面去 PS 化重构为「内嵌双层即时轻画板 + 悬浮胶囊全屏」（`components/Img2ImgInlineCanvas.tsx`、`services/img2imgCanvasEngine.ts`，移除原三栏重型 `Img2ImgPaintModal.tsx`）：
  - **免弹窗拿笔即画**：直接嵌在图生图左侧「底图」区，底层原底图与顶层透明涂鸦层天然分离（橡皮与「清涂鸦」绝不破坏原底图，按住眼睛图标瞬看原图），每笔结束实时合成同步到生成画布，画完直接点右侧「生成」；
  - **悬浮胶囊极简全屏**：点击画布右上角放大图标无缝展开为纯画布 + 顶部/底部圆角磨砂悬浮胶囊（保留画笔/硬柔边、橡皮、吸管、`Alt` 临时取色、油漆桶容差、原地 8 向裁剪与 64px 贴合、30 步撤销重做），彻底去除三栏 PS 骨架与低频修图工具，切换全屏零像素丢失；
  - **轻量新建空白画布**：点击「新建画布」弹出紧凑小卡片选常用比例/自定义宽高与白/灰/透明底，直接落入内嵌画布起稿。
- 图生图底图区新增「发往局部重绘」与「读入原图词参」快捷联动（`ImageEditControls.tsx`、`ImageEditPanel.tsx`、`ChainEditor.tsx`）：画板涂鸦或调整底图后可一键将合成底图连同非空词参送入局部重绘继续精修；换底图仍默认不覆盖提示词，同时静默保留底图原元数据（画板涂鸦或旋转后不丢失），按需点击底图信息行右侧「读入原图词参」即可在遵守板块锁的前提下填回原图词参。
- 图生图全链路升级与官方能力全面对齐（新增多图层沉浸画板、官方 Director Tools、一键 Enhance、迭代工作流与底层协议修复）：
  - **沉浸式多图层图生图画板（`services/img2imgCanvasEngine.ts`、`components/Img2ImgPaintModal.tsx`）**：支持「新建空白画布」（5 组常用尺寸 + 自定义宽高 + 白/灰/透明底）与「画板编辑」，通过顶层 `ImagePreviewPortal` 全屏无遮挡展开；内置画笔（圆/柔/方笔尖、压感支持）、橡皮擦、吸管（`Alt` 临时取色）、油漆桶（可调容差与按合成边界采样）、模糊、仿制图章、形状（直线/矩形/椭圆）、矩形/套索选区（移动、缩放、`Delete` 清空）、自由裁剪（8 向控点 + 常用比例锁 + 一键贴合 64px 合法尺寸）、旋转/翻转、30 步撤销重做、按住对比原图与多图层管理（会话内保存回底图不压平图层）；
  - **官方导演工具 Director Tools 全链路（`scripts/media-gateway.mjs`、`services/naiAugment.ts`、`components/DirectorToolsModal.tsx`）**：网关新增 `POST /api/nai/augment` 转发 `/ai/augment-image` 并支持 `bg-removal` 多图 ZIP 全量解包；前端提供去除背景（3 变体切换 + 棋盘格透底对比）、提取线稿、生成草图、智能上色（提示词 + Defry）、表情转换（24 种官方情绪 + Defry + 补充词）与清理杂物，支持实时费用提示、付费确认、链式继续处理、导出下载与一键设为图生图底图；
  - **一键增强 Enhance（`services/naiEnhance.ts`、`components/EnhanceImageModal.tsx`）**：在实验室右侧预览栏与灯箱新增增强入口，内置官方 5 档力度预设、可展开手动微调（Strength/Noise/色彩校正）、`1× / 1.5×` 缩放（64px 自动对齐与像素封顶保护）与实时 Opus/Anlas 费用估算，直接走现有图生图生成队列与胶片条对比；
  - **高频迭代与底图控制增强（`ImageEditControls.tsx`、`ImagePreviewActions.tsx`、`ChainEditor.tsx`）**：右侧预览栏与灯箱新增「设为图生图底图」一键迭代入口（保持图生图草稿词参不被覆盖）；底图卡片新增左右 90° 旋转、水平/垂直翻转与独立「清空底图」按钮；自定义输出尺寸新增 5 组常用比例预设、宽高互换与锁定底图比例；开放图生图 `color_correct`（色彩校正）开关；
  - **底层协议与边界 Bug 修复（`services/imageEdit.ts`、`services/naiPayload.ts`、`services/naiService.ts`、`worker/generationJobs.mjs`）**：修复 V5 透明背景开启时 `prepareImageEdit` 误把透明底图重新刷白的问题；修复固定或随机 `seed = 0` 时 `extra_noise_seed` 溢出为 `-1` 的问题。
- 全栈前端加载、切页与传输性能优化（首屏主包体积缩减 66%，零新增依赖，构建零警告）：
  - **多语翻译构建期按语种自动拆包（`vite.config.ts`、`locales/languages.mjs`、`services/localeLoader.ts`、`services/i18n.ts`）**：唯一事实源仍为 `locales/messages.json`，构建期自动切出 4 份单语异步分包；简体中文用户首屏实现 **0 KB 翻译包与 0 正则编译**，非简中仅按需加载当前单语，同时拆分 `vendor-react` / `vendor-icons` / `vendor-png` 并懒加载内容库/词库/随机搭配组件，主包由 `3,026 KB`（gzip `999 KB`）骤降至 `1,035 KB`（gzip `326 KB`），并清零全部 Vite 分包警告；
  - **网关静态内存 LRU 缓存与实时 gzip 压缩（`scripts/media-gateway.mjs`）**：对不可变哈希静态产物启用 24 MB 内存缓存（含预压缩 gzip 字节），并对静态文本/词库分片及大 JSON 接口（`/api/chains`、`/api/local-history/browse` 等）自动流式 gzip 压缩，大幅降低手机 Wi-Fi 与电脑端加载传输量；
  - **侧栏悬停与首屏空闲分包预取（`App.tsx`、`components/Layout.tsx`）**：鼠标悬停/聚焦侧栏导航项、创作助手或全局设置时提前静默拉取分包，首屏空闲后自动预热实验室与生成历史，切页零转圈；
  - **多标签后台休眠与出图无闪屏切换（`FootprintOverview.tsx`、`index.css`、`SmartImage.tsx`、`ChainEditorPreview.tsx`）**：隐藏保活标签通过 `content-visibility: hidden` 彻底跳过布局绘制并暂停后台足迹轮播；实验室 `OriginalImage` 切图支持 `retainWhileLoading` 后台预解码后再原子换帧，消除出图落盘与胶片条切图闪白。
- 优化 Windows 传统控制台启动窗口尺寸（`NaiPromptManager.bat`）：在非 Windows Terminal 环境下自动收紧为 `64 × 28` 紧凑窗口，刚好贴合启动日志显示区（保留原有英文头与完整中文状态输出）。
- 修复直驱 Miniflare 5 秒空闲连接竞态与缩略图后台对账潜在卡顿：
  - `scripts/miniflare-worker.mjs` 在 `ensureLoopbackKeepAlivePatch()` 中补齐 `Module.syncBuiltinESMExports()`，确保 ESM 导入的 Miniflare 内部回环服务器正确应用 `keepAliveTimeout = 0`，避免与网关 15 秒连接池在 5 秒空闲临界点碰撞引发偶发图片加载超时；
  - `scripts/gateway-thumbnail-cache.mjs` 将 `reconcileDisk()` 孤儿清理优化为纯 `O(N)` 集合比对并按 64 个文件分片 `setImmediate` 让出事件循环，杜绝大缓存目录下清理阻塞主线程。
- 进一步压缩冷启动后端初始化耗时（按需加载创作助手 + 延迟缩略图磁盘对账）：
  - `scripts/media-gateway.mjs` 改为按需动态加载 `scripts/prompt-agent.mjs`（避开启动期静态解析 `pi-agent-core` / `pi-ai` 约 370ms），并在服务就绪 3 秒后后台静默预热，兼顾秒启与首次点开无延迟；
  - `scripts/gateway-thumbnail-cache.mjs` 新增 `deferReconcile` 模式与 `reconcileDisk()`：启动期仅读 `index.json` 立即就绪，将大缓存目录的磁盘孤儿与 `.tmp` 对账清理推迟至就绪 8 秒后后台执行；同时为 `scripts/miniflare-worker.mjs` 显式指定 `modulesRoot`，确保数据目录迁移至项目外其他路径时直驱 Miniflare 同样正常启动。
- 全面提速本地部署冷启动与热唤起体验（零新增依赖、不改变 `wrangler.toml` 与 `./local-data/` 存储结构，别人 `git pull` 后直接生效）：
  - **同进程直驱 Miniflare（`scripts/miniflare-worker.mjs`）**：从 `wrangler.toml` 动态读取 D1/R2 绑定并以 100% 一致的 `./local-data/v3` 路径直接挂载 `dist/_worker.js`，彻底跳过 Wrangler CLI 启动与每次启动二次 esbuild 打包，同时保留回环连接池补丁、`ASSETS` 静态兜底，以及 `NAI_WORKER_ENGINE=wrangler` / 异常自动回退 `wrangler pages dev` 保险丝；
  - **全链路并发启动（`scripts/local-server.mjs`、`scripts/media-gateway.mjs`）**：异步并行加载运行时模块与 Windows 代理探测，核心 Worker 与图片网关（缓存、Agent、Pixiv、双酒馆桥接内部同样并发初始化）同时起跑；将桌面快捷方式检查与旧日志清理移至打开浏览器之后后台执行；
  - **代码未变热唤起秒开（`scripts/local-server-runtime.mjs`）**：启动占位服务新增代码与产物签名校验；服务已运行且代码未变时再次双击启动器直接秒开浏览器（`<100ms`），拉取新代码或传入 `--restart` 时照常自动重启构建；
  - **跳过 `npm` 中转（`NaiPromptManager.bat`）**：改为直接读取 `.git/HEAD` 校验分支并直调 `node scripts\local-server.mjs`，省去每次启动拉起 `git` 与 `npm` CLI 的额外开销。
- 优化本地启动器终端日志：过滤 wrangler 因启动期防卡死假代理触发的无害 `Proxy environment variables detected` 黄色警告（`NAI_WRANGLER_LOG=all` 仍完整透传），并将重启提示文案调整为「正在准备启动最新版本」，避免与随后的「代码未变化，跳过构建」自相矛盾。
- 修复 Cloudflare Workers（workerd）本地启动报 `Disallowed operation called within global scope` 导致服务异常退出的问题：将 `services/workspaceSync.ts` 的 `originWindowId` 改为首次收发时惰性初始化，避免模块顶层全局作用域调用 `createUuid()`，并补充防回归单测。

## 2026-12-12
- 全站清理高/中优先级过度解释性说明文字并同步自明化交互（覆盖 69 个组件文件，保留费用、删除与密钥安全提示）：
  - **全局设置、回收站与状态栏**：移除开关下方大量复述标题与操作教学型 `description`，按次渠道下直接隐藏空壳点数预算卡，精简回收站与存储路径文案，移除额度栏多余不等式与常驻科普，修正 `OpusUsageBar` 重复提示；
  - **创作助手与图片反推**：模型无思考强度档位时点开直达模型列表、精简助手输入框占位词、合并上下文环重复提示并修正「标记」为 `tokens`；图片反推缺模型时改为直接提供「下载模型」按钮，移除重复模型副标题与冗长空态；
  - **漫画工坊与风格抽卡**：清空切格/移图/抓手/缩放/文字工具的顶栏常驻操作教程与无选项空栏，移除模板卡两行描述与书架内部 `D1` 术语，精简插页弹窗、属性面板与画布占位文字，移除风格抽卡两处空态副文案；
  - **核心实验室、参考、词库与图库**：精简连续生成/预算确认、参考归档科普、扩图无余量对齐行直接隐藏、批量导入顶底去重，「使用提示词」长括号改为紧凑标签，移除词库/历史/灵感/外部图库空态教程并补齐历史筛选空态「清除筛选」按钮，同步补齐 72 条四语翻译。
- 新增三端分流自动更新通知与左下角 `NEW` 提醒（`1.276.0`，启动延迟 8 秒静默检查 + 每 12 小时自动检查）：
  - **三端严格分流（`services/appReleases.mjs`）**：按运行时自动识别「源码版 / 桌面安装版（`.exe`）/ Android 独立版（`.apk` 预留渠道）」，各渠道仅接收属于自己的 GitHub Release（源码版支持纯更新说明 Release，安装版仍严格校验 `.exe` 附件，APK 仅认 `.apk` 附件），并支持 `ETag` 条件请求（304 不扣 GitHub API 限流配额）；
  - **左下角 `NEW` 提醒与更新说明展示（`services/appUpdateNotifier.ts` / `Layout.tsx` / `GlobalSettings.tsx` / `AppUpdateManager.tsx`）**：发现更高版本且未读时，桌面端左下角「全局设置」（含折叠态角标）、手机端底部「设置」与「关于与系统」同步亮起 `NEW` 徽标，点开「关于与系统」即可直接阅读完整更新内容并自动消红点，直至下一个更高版本发布再提醒。
- 补齐应用内多标签与多个 `localhost:3000` 浏览器窗口的跨页实时同步（`services/workspaceSync.ts`）：
  - 基于 `BroadcastChannel`（附 `storage` 事件兜底）打通风格串、文件夹、提示词库目录、收藏与红心、精准参考、氛围参考/组合、画师样张与屏蔽画师在同窗口多标签及多浏览器窗口间的实时刷新；
  - 补全 `localHistory` 移除风格串归属（`unlink`）事件广播与 `ChainEditor` 全量历史变更同步（含删除、回收站、恢复、跨窗口新增与移除归属），后台已打开且无未保存修改的风格串标签支持自动同步外部更新，并修复 `useReferenceFolders` 监听更新未按资料库类型过滤的问题。
- 新增实验室与风格串预览区底部「最近生成」横向胶片条（`PreviewFilmstrip`，覆盖文生图、图生图、局部重绘与扩图四模式），并优化桌面端顶部标签栏与右侧创作助手的衔接：
  - 胶片条位于主图与「生成」按钮之间（不与右侧创作助手抽屉和图上悬浮操作栏冲突），当前草稿/风格串达到 2 张及以上时自动出现；按真实宽高比呈现缩略图、支持滚轮横向滚动，当前预览大图对应项自动平滑居中并放大伴随强调色描边高亮；
  - 顶部全局标签栏提升为工作区右侧列的通栏顶条（贯通至窗口最右侧并覆盖创作助手顶部），桌面端创作助手抽屉紧贴标签栏正下方展开。
- 新增桌面端全局顶部多标签工作台、实验室多草稿档位与草稿带图转正能力（`1.275.0`，桌面 `md+` 专属，手机端保持原有导航不变）：
  - **桌面端顶部标签栏（`WorkspaceTabBar`）**：类似浏览器/Figma/PS 的 `36px` 顶栏标签条，支持滚轮横滚、拖放排序、中键关闭、右键批量关闭（关闭其他/关闭右侧）、未保存修改圆点、后台出图动态指示点与刷新自动恢复；单实例页面（列表、历史、Roll、各资源库、足迹等）按页复用保活，风格串卡片点击自动以独立标签打开且切换时不触发离开拦截（仅关闭脏标签时确认）；
  - **实验室多草稿档位**：顶栏右侧 `+` 一键新建独立实验室草稿（双击可重命名），每个草稿按独立 `playground:<id>` 隔离提示词、参数、参考图、编辑画布资产与本草稿试跑图列表；关闭草稿仅清理草稿状态，已生成的原图仍完整保留在生成历史中；
  - **草稿「存为风格串」带图转正与归入已有串（`LabSaveToStyleDialog`）**：支持「存为新风格串」时可选勾选本草稿试跑图（全选/仅当前图/不带图）一次性归入新串并原地将标签转正为该风格串，亦支持直接「归入已有风格串」（含可选覆盖配方参数），解决实验室试跑多张图后无法随串打包带走或重复建串的问题。
- 全面重构「精准参考」与「氛围参考」为实验室左半屏一体化参考工作台（覆盖文生图、图生图、局部重绘、扩图与风格串编辑页）：
  - **彻底取消弹窗遮挡**：将精准参考与氛围参考合并进实验室左侧「参考」标签页（顶部互斥双页签 + 搜索/上传/粘贴/导入/锁定同行排布），全程保留右半屏成图预览与「生成」按钮可见，删去所有重复生图费用与冗余说明文案；
  - **精准参考分模式资源池与跨模式互通之门**：新增「全部 / 角色 / 画风 / 服装 / 角色+画风」分模式分区（多模式归属向后兼容持久保存），单模式下上传或点选自动按该模式归类与上槽，并支持一键推开「互通」之门跨模式借图、就地归类或槽位副本跨模式叠加；槽位参数改用 4 枚模式胶囊（含 V5 同款服装与 V4.5 模型跳过标示）与紧凑直调滑轨；
  - **氛围参考直调混音台与拼贴组合视图**：取消参数折叠，强度滑轨直接外露并支持归一化双层权重色带；「组合」视图升级为多图拼贴卡片网格，支持整区拖放与剪贴板粘贴入库；
  - **全站同构画廊与左半屏内联详情**：列表全面接入全站同构瀑布流/网格卡片（`ShortestColumnMasonry` + `press-reveal-surface` 悬停显露详情），点选详情只在左半屏内部滑出检查器，顶栏就地编辑名称并收拢归档/导出图标钮、右侧统一白底卡片支持默认参数滑轨即时保存（按当前模型显隐默认保真度）与目录入口，完整保留编码变体管理、追加提取量付费确认与归档引用保护。
- 全面重构「创作足迹」页面，改为顶栏四分页与作品驱动的宽屏画廊体验：
  - **顶栏四分页与宽屏铺开**：在顶栏划分「概览 / 日历 / 配方 / 工坊」四个分页并联动「周 / 月 / 年」及具体周期选择，容器放宽至 `1920px` 12 栏网格并在中屏（`1024px+`）自动启用多栏，消除长页堆叠与大屏留白；
  - **后端图片画廊聚合接口**：新增只读接口 `/api/local-history/footprint-gallery`，返回收藏优先的精选作品、每日/每月封面、最高产的一天、7×24 小时创作时钟、配方/画师/角色/标签封面、按时间轴跨天分散的收藏精选与「那年今日」（不含提示词，兼容 Android 系统 SQLite）；
  - **概览、日历、配方与工坊视觉升级**：概览以 7 格杂志拼贴精选墙（主图慢速轮换）、单调平滑趋势曲线、最高产的一天、按时间轴展出的「收藏精选」长廊（直达收藏历史、杜绝卡整数张数露出废稿）呈现，并修正半透明主题下顶栏分段控件内边距；日历采用「每周产量条形图 + 全年 53 周纯色阶热力图 1:1 同列联动 + 竖版月度画册」与右侧「当日暗房展台」一体化左右布局（零横滚、零裁剪、悬停预览当日作品），并将创作时钟升级为真正的 24 小时环形表盘与星期节律条；配方页 Top 1–10 风格串全部以全图海报卡片呈现（无历史封面时兜底风格串封面），画师排行配圆形头像、角色配竖卡、标签用字号加权云；工坊集中展示 Key 用量、模型环形图、真实比例画幅框、创作方式与工坊资产，全页动效遵循全局动效偏好并补齐五语词典。
- 强化「界面自明、少字无说教」设计约束并精简部分页面冗余说明文案：
  - 在 `VIBER_INTENT.md`、`docs/PRODUCT_DECISIONS.md` 与 `AGENTS.md` 中明确禁写操作教学、复述下方内容的卡片副标题、实现机制自述及页面重复周期标签；
  - 精简全局设置生图超时说明、提示词库系统提示词预览说明、漫画叠图空态与自定义素材库空态的冗余操作文案。
- 媒体网关、缩略图缓存与 Worker 接口加速（降低首屏与高频翻页延迟）：
  - 为媒体网关缩略图缓存新增 96MB / 2048 张热内存 LRU（热点缩略图免读磁盘毫秒级返回）、O(1) 增量字节与固定封面容量统计（消除每次未命中时的全量索引扫描），并将 `index.json` 写盘防抖拉长至 2.5s（上限 10s 并在停服时自动落盘）；
  - 媒体网关回环转发至本地 Worker 改用 `keep-alive` 连接池（替代逐请求 `agent: false` 反复建连/拆连），停服时自动销毁空闲句柄；
  - Worker 按 D1 实例缓存启动表结构检查、旧清理标记与 `getLocalOwner`（免去每次 `/api/*` 请求前的 6 次重复 SQL），为 `/api/local-history/browse` 的 `models`/`sources` 聚合元数据增加 30s 缓存并在任意历史写入/归并/回收站操作后即时失效，同时移除 `GET /api/chains` 冗余的 `base_prompt` 重复字段。
- 瀑布流引擎升级为虚拟窗口渲染并接入客户端比例缓存（大幅提升千张以上长列表浏览帧率）：
  - `ShortestColumnMasonry` 全面引入列内 `paddingTop`/`paddingBottom` 虚拟窗口与离屏分组自动卸载（含生成历史多日期段），长列表仅挂载可视区及上下缓冲区的数十张卡片，同时保持原有列宽连续缩放、悬停浮起与视觉风格零变化；
  - 虚拟窗口滚动期间改用纯 JS 前缀高度二分追踪已浏览游标，仅在切片边界真正变化时触发一次 React 更新，并以共享 `ResizeObserver` 懒实测已挂载卡片真实高度，同步扩展 `useGalleryLoadMore`、`useRestoreListAnchor` 与 `useGallerySelectionAnchor` 支持虚拟化签名与离屏坐标跳转；
  - 新增客户端图片自然宽高比 LRU 缓存（`services/imageRatioCache.ts`，2000 条内存 + 防抖本地持久化），接入风格串、历史、收藏、画师库、角色库、法典与 Roll 画风，重访列表首帧即按真实比例落位；同时为图卡补充安全的 `contain: layout style` 隔离单卡排版开销。
- 列表卡片基础设施瘦身与全站页面重渲染治理（大幅降低长列表滑动与切页卡顿）：
  - 新增全站共享观察器与事件池（`services/sharedObservers.ts`），将数百张卡片各自的 `IntersectionObserver`、`ResizeObserver`、`window` 监听与 `matchMedia` 监听收敛为按滚动容器复用的单例；
  - 将 `ImageCardActions` 挂载与变更测排改为单帧统一读后写，消除批量挂载卡片时的同步回流风暴；`SmartImage` 补上会话级已加载缩略图秒开缓存与 GPU 合成层微光占位，并收敛预取窗口避免拥堵本地连接池；
  - 修复 `PressRevealSurface` 挂载二次渲染及鼠标划过重渲染、`ImageShareActions` 收藏变更全页广播、`useGallerySelectionAnchor` 未选中时常驻全列表 DOM 监听、`useImageViewport` 滚轮监听每帧重绑；
  - 将 `App.tsx` 12 个保活页拆分为独立窄依赖 memo 避免切页触发隐藏画廊重渲染；下沉 `StyleRollPage` 10Hz 秒表至单个生成中卡片叶子节点；为 `PromptLibraryBrowser` 滚动记忆加防抖并修复 `ChainList` / `StyleRollGallery` / `PromptLibraryBrowser` / `GenHistory` 等多页 O(N²) 与高频比例重排问题。
- 修复桌面侧边栏展开/折叠动画卡顿与液态玻璃折射掉帧问题：
  - 侧边栏过渡期间暂停液态玻璃顶栏的逐帧 SVG 位移贴图 PNG 编码及卡片逐帧尺寸观测，停稳后统一补算一次；
  - 修复 `useMasonryColumnCount` 在宽度每像素变化时触发全页重渲染的问题（现仅在最终列数确实改变时更新，且侧栏动画中途不再跨阈值搬列重挂载）；
  - 统一侧栏展开/折叠态图标横向锚点，取消导航项内边距/最大宽度逐帧布局过渡，文字改为纯合成层淡隐并平滑过渡 Anlas 栏高度。
- 修复画师库／角色库多选底部浮动操作栏在切换页面后仍跨页面残留显示的问题：离开对应保活页面时自动隐藏浮动条，切回原页面时保留已选计数并恢复显示。
- 生成历史清理与实验室归并风格串体验升级：
  - **历史筛选支持「隐藏已收藏」**：在历史筛选面板中提供「只看收藏 / 隐藏已收藏」互斥切换；多选模式下卡片右上角常驻已收藏红心角标；取消手动多选移入回收站及回收站批量操作的 500 张上限，并在历史多选菜单补充「全选全部筛选结果」。
  - **支持把实验室与历史图片手动添加到已有风格串**：新增「添加到风格串」共用选择器，可在历史多选、历史大图详情及实验室四模式预览/大图中直接将零散图片归并到指定风格串历史图组（自动保护 Roll 原图、画师样张与提示词库封面）；实验室顶栏保存按钮在宽屏显示「存为风格串」文字标签。
- 全站资源库详情页与按钮布局统一：
  - **共用详情壳与明显视觉修复**：修复详情侧栏移动端安全区、内容层叠与助手停靠态双返回钮问题；修复收藏详情「取消收藏」按钮贴边错位；修复历史大图「导入到实验室」错用软盘图标；修复回收站手机端大图默认展开详情遮屏、缺删除图标及抽屉收起箭头方向。
  - **外站图库与收藏库统一**：AITag / Pixiv / 法典统一在提示词框上方提供紧凑的「收录提示词 + 复制提示词」标题栏，AITag 与法典补齐多图灯箱左右翻页；收藏详情底部按钮与底图模式菜单统一使用共用按钮规范。
  - **提示词库、Roll 串、角色库与参考库统一**：提示词库组合详情将多枚操作钮从顶栏移至图片下方操作条，修正 AI 生成弹窗取消钮顺序；Roll 串桌面详情与角色库全端详情统一接入右侧 460px 详情栏（角色库电脑端现在也可直接编辑、复制与送实验室）；Vibe 与角色参考库详情统一区块顺序、支持点击放大原图，全站弹窗与详情页全面收口至统一关闭钮与按钮样式。

## 2026-12-09
- 修复 AITag 叠加多筛选条件时列表容易滑到底才触发加载以及全站多处列表页的同类自动加载缺陷：
  - **AITag 叠加筛选与指定画师自动加载优化**：本地筛选与指定画师态统一扩大预加载触发距离至 `2400px`、修复指定画师批拉在第 1 页提前跳出的问题、单批凑齐目标提至 20 条；空首屏正在自动追拉后续页时居中显示「正在加载更多…」而非误报「没有匹配结果」；元数据积压期间禁用无效的「加载更多」点击，并在后端连续多轮零推进时自动放行积压锁恢复自动加载。
  - **全站共用瀑布流与分页哨兵补齐**：区分瀑布流「首帧未测宽」与「筛选后真正空列表」（空列表自动回退底部哨兵继续拉下一页，避免画师库／角色库筛选首页 0 命中时卡死）；`useGalleryLoadMore` 支持哨兵延迟挂载自动补绑与保活切页恢复激活重检；同步修复 Danbooru 本地筛选追加状态与空态提示、画师库／角色库／风格串加载中状态漏判，以及 Roll 风格串画师选择弹窗统一接入 `useGalleryLoadMore`。

## 2026-12-08
- 完善同步模式全视图多选体验并移除意外跳转：
  - **三视图全面支持多选与批量操作**：在「挑选」「待同步」「记录」三个视图中均支持直接点击卡片勾选、面板内「全选 / 反选 / 清空」，以及批量「加入待同步」「移出已选」「重试已选」「重新加入已选」；
  - **彻底移除强制跳转**：同步模式下点击卡片绝不再跳进风格串编辑器，提交加入／移出／重新加入后始终停留在当前视图不弹走；
  - **酒馆扩展写入成功状态清晰化**：柏宝绘写入配置并全部确认后，状态徽章改为「请刷新」（替代易误解为失败的「待确认／需处理」）。
- 修复酒馆同步柏宝绘 Vibe 时报「Vibe 文件的编码哈希不匹配」导致整次同步失败的问题：
  - 修复酒馆扩展（`sillytavern-extension/npm-bridge/index.js`）打包柏宝绘 Vibe 时将带原图条目误标为 `type: 'encoding'`、纯编码条目未以首条编码文本计算 `id` 哈希的问题；
  - 后端柏宝绘桥接（`scripts/st-baibai-bridge.mjs`）同步入库前自动兼容归一旧版已安装扩展发来的错标 `type`/`id`，并保留原有 Vibe 分组关联。
- 优化风格串页面的「智绘姬 / 柏宝绘」同步 UI，并全站统一改名为「智绘姬」：
  - **收进单顶栏、不再占第二顶栏**：效仿「多选模式」改为顶栏紧凑胶囊触发器 + 玻璃浮层（手机端底部面板），目标切换、视图切页（挑选 / 待同步 / 记录）与记录状态筛选统一接入 `SegmentedControl`，同步开启时自动降级主顶栏「新建风格串」权重并在「更多」菜单标注开启状态。
  - **修复磨砂标题模式下卡片底部发黑破版**：将 `.gallery-card-visual` 收束为仅包裹封面与标题层，使同步操作条与封面黑色渐变彻底隔离；同时在挑选态统一左上角圆圈勾选与不可选状态角标，在待同步／记录态升级彩色状态胶囊与带边框操作按钮，并修复切换目标时瀑布流不重排问题。
  - **全站统一称呼**：将页面、设置、国际化词表与酒馆同步扩展文案中的「智慧姬」统一更名为「智绘姬」。
- 修复源码版在较新 `@types/react` 下跑全量构建报类型错及更新 Tag 词库触发冗余前端重建的问题：
  - 将批量导入文件夹与酒馆扩展导出两处非标准属性／实验性 API 从脆弱的 `@ts-expect-error` 改为跨类型库版本兼容写法，避免 `@types/react` 或 DOM 类型库升级后 `tsc -b` 报 `TS2578`／`TS2322`。
  - 源码版与安装版统一由本地网关直接读取当前词库目录，更新／导入 Tag 词库不再触发 `npm run build`，且本地服务启动增量构建判断自动忽略 `public/tag-data` 变动，避免无代码改动时触发重编。

## 2026-12-07
- 优化图库与作品列表卡片的桌面悬停跟手感与合成层性能：
  - 为图库卡片补充常态极轻静态贴地微影（悬停不做阴影重绘），悬停整卡微胀 `1.024`、轻抬 `-2px` 并配合 `step-end` 延迟降层防闪穿，封面同频微放 `1.025`，统一收敛为「170ms 轻弹到位 / 110ms 利落归位」纯 GPU 合成过渡；
  - 卡片左右两侧悬浮圆钮在完整动效模式下新增对称向内轻滑、轻缩放及 `12ms` 极速错峰入场（150ms 进 / 85ms 0 延迟齐收），并为单颗圆钮补充悬停／按压轻触微弹；
  - 将历史卡片悬停暗罩改为纯合成层 `opacity` 过渡，并清理已废弃且无引用的 `pointerTilt` 代码及全局 `pointermove` 监听。

## 2026-12-06
- 下载／导出／复制 PNG 支持内嵌氛围参考与精准参考信息（含压缩参考图），删除历史后用本地 PNG 导入实验室仍可恢复参考配置：
  - **压缩 `AtelierMeta` 块与去重 `atRf` 参考图块**：未开启「隐私与分享」元数据清洗时，下载、批量导出与复制的 PNG 自动写入压缩 `iTXt` 块（氛围参考附带编码向量，超 3 MiB 自动降级仅保留索引哈希；精准参考保留资产 ID 与原图哈希）及二进制 `atRf` 块（将精准参考图按 NAI 规格上限缩放为高质 WebP 并按资产去重内嵌，单张 ≤ 1.5 MiB、总计 ≤ 8 MiB）；开启清洗（含「仅提示词」模式）时自动彻底剥离，不外泄原信息与参考图。
  - **不依赖面板挂载的导入还原与 JSON 导出修补**：将 PNG 拖入或粘贴进实验室时（无论参考面板是否展开或是否处于编辑模式），自动按哈希／编码向量零费用还原氛围参考，并优先按原图哈希匹配本地无损精准参考图、本地缺失时自动解包内嵌参考图新建入库；同步修复导出 `.json` 生成信息丢失 D1 参考配置的问题。
- 历史回收站新增「清空回收站」一键永久清理并优化批量跳过提示：
  - 新增 `POST /api/local-history/recycle-bin/purge-all` 分批清理接口及回收站顶栏／手机菜单「清空回收站」入口（保持独立不可逆二次确认，不继承当日免确认，自动释放无其他引用的 R2 原图与蒙版）。
  - 批量移入回收站或清理跳过条目超过 5 条时改为按原因聚合计数加代表示例，避免长串 ID 撑爆确认弹窗。
- 修复文生图历史被错误标记为「图生图」及详情展示异常编辑区块的问题：
  - 在历史入库与返回边界、实验室草稿归一化、板块锁定合并、创作助手参数清洗及风格串／角色保存链路全面剥离仅属于历史记录的 `_local_edit` 与耗时临时字段，既有被污染的本地草稿加载即自动恢复正常。
- 修复漫画工坊导出图片文字歪斜与单列偏移问题：
  - 修复单列竖排计算宽度时的居中偏移（导出不再向右偏移），补齐竖排括号、破折号、省略号与英文数字顺时针 90° 旋转、顿号句号右上偏置及自定义字体 `actualBoundingBox` 视觉居中；
  - 导出前按本页字体显式触发加载并扩大 `FontFace` 字重范围匹配，同时对齐预览与导出的换行及气泡文字裁剪范围。
- 升级 `wrangler` 至 `4.171.0`（同步 `workerd` 至 `1.20261201.1`），解决旧版 `workerd 2026-04-09` 在部分 Windows 环境启动即崩溃的问题；同步刷新桌面分发依赖锁并补齐缺失的运行脚本清单。

## 2026-12-05
- 实验室顶栏「导入」浮层升级并修复剪贴板普通文本误覆盖全局提示词的问题：
  - **新增「粘贴导入框」支持系统剪贴板历史自选粘贴**：在「选择文件」与「从剪贴板导入」下方新增紧凑粘贴输入框，点击后可直接按 `Win+V` / `Ctrl+V`（或手机输入法剪贴板历史）自选任意历史图片或 JSON，粘贴即自动导入并遵循当前板块／角色锁定保护。
  - **新增工坊内「最近复制」快捷列表**：每次通过实验室顶栏「复制提示词与配置」复制时，自动在本地保存最近 6 条结构化配置摘要（显示范围标签、来源名、内容预览与时间，支持一键回导与清空），跨风格串搬运角色或参数不再受系统剪贴板被普通文本覆盖的影响。
  - **拦截剪贴板普通文本防误覆盖**：修复通过「从剪贴板导入」读到普通提示词文本（如 `Win+V` 粘贴其他文本后切到当前剪贴板的纯词串）时被当作旧版完整元数据直接覆盖全局正面与角色的问题，现对非 JSON 且不含 `Steps:` 元数据标记的纯文本直接报错拦截。

## 2026-12-04
- 提示词补全弹窗新增顶部吸顶分类筛选栏与 `Tab` 快捷键切类：
  - **按 Danbooru 原生大类真检索过滤**：提供 `全部 / 我的词库 / 普通 / 角色 / 画师 / 作品 / 元数据` 分类切换，切到单类后直接把分类条件传给底层词库检索（最多返回 20 条，避免高频普通词挤掉画师／作品／角色），并在单字符英文限定画师或角色时同步纳入热门画师／角色清单。
  - **快捷键与前缀自动定位**：浮层打开时支持 `Tab` / `Shift+Tab` 循环切换分类而不误补全、不丢输入框焦点；输入 `@名称` 自动定位「我的词库」，输入 `artist:` 自动锁定「画师」分类；空分类保持浮层展开并给出切类或续输提示，浮层关闭后自动重置回「全部」，右侧分类徽章同步区分颜色。
- 修复漫画工坊在使用创作助手添加角色或切换角色锚点时容易反复找不到按钮、在锚点 1 和 2 之间打转的问题：
  - **补齐原生可交互切换控件与清晰语义标签**：将 AI 整页与手动分镜锚点卡片的切换区从不可检索的 `<div>` 改为原生 `<button>`（带 `aria-expanded` / `aria-pressed` 与带序号标签），为「添加角色 / 场景或道具 / 气泡点」及角色选择器补齐明确无障碍名称，并为手动分镜画布点补充 `onClick` 响应与选中同步。
  - **新增漫画工坊结构化页面命令**：在 `ComicStudio` 注册 `list_comic_anchors`、`add_comic_anchor` 与 `update_comic_anchor` 命令，并在页面视图映射补齐 `comic: '漫画工坊'`，让创作助手可直接按序号读写、新增、切换和编辑角色／场景／气泡锚点，同时通过同步引用避免连续调用读到旧闭包状态。
- 修复提示词中输入 `@ @`（`@_@` 蚊香眼）及 `^_^`、`>_<`、`...`、`!?`、`:)` 等纯符号 Danbooru Tag 在翻译区消失的问题：`services/promptTags.mjs` 放宽有效 Tag 判定，保留纯符号颜文字与标点类真实 Tag，同时继续过滤键入中孤立的 `@`（避免误触提示词库引用）以及空括号／孤立权重符 `::`。
- 实验室新增「板块与逐角色独立上锁」保护机制：
  - **四模式各自独立并跨重启记住**：文生图、图生图、局部重绘、扩图各自维护一套独立的锁状态，支持在板块卡片标题栏就地锁定「全局正面 / 全局负面 / 参考 / 生成参数」，并在每个角色卡片头部独立锁定单个角色（同步阻止误删已锁角色）；分区 Tab、角色切换网格及顶栏「导入」按钮／浮层实时显示锁定标记并提供「全部解锁」。
  - **统一保护全部导入与重置，不阻碍手动编辑**：从生成历史、风格串、Roll 串、AITag／法典／Pixiv／收藏库一键导入、本地拖图／选文件／剪贴板粘贴 JSON 以及点击「重置当前模式」时，均自动保留已锁定的板块与角色（未锁角色槽位正常替换或清空，锁定角色原位保留），不影响平时手动修改提示词或参数。
- 修复图生图／局部重绘／扩图历史记录以「文生图」模式导入时，全局正面提示词串成先前文生图提示词的问题：编辑模式提交历史时不再夹带文生图草稿的 `basePrompt`／`subjectPrompt`／`modules` 与无关分栏 `_promptSections`；历史导入与创作助手复用历史对已落库的编辑记录或结构化拆分与真实 `prompt` 不一致的旧记录自动回退使用真实 `prompt`；同时在非结构化导入文生图时同步清空残留的旧模块与分栏。

## 2026-12-01
- 提示词翻译区新增 `Shift + 点击`（及键盘 `Shift + Enter / Space`）范围连选：点击任一 Tag 或权重组作为起点后，按住 `Shift` 点击另一单元即可选中两者之间的全部单元，支持正反向连选、按住 `Shift` 反复改点终点实时收放范围、保留先前离散已选项，同时自动阻止 `Shift` 点击触发浏览器误选文本。
- 修复实验室及编辑器在点击 Tag 权重菜单加减权重时页面跳回上方文本输入框的问题：`TagAutocompleteTextarea` 的跟随内容自动高度重算（`fitInputHeight` / `fitTranslationHeight`）在临时将高度置为 `auto` 测量前锁住并同步恢复自身及全部滚动祖先的滚动位置（上方输入框超出视口且折行增减时顺带补偿高度差），避免同步回流把视口拉回顶部或重置翻译区滚动进度。
- 优化 Pixiv 作品列表卡片展示：主列表、足迹与相关推荐卡片统一移除作者名与点赞数，底部精简为单行「作品名 + 多页页数」左右排布（兼容磨砂与普通两种卡片外观），并在 AI 作品封面左上角显示紧凑 `AI` 角标。
- Pixiv 详情页新增「按需查询 AITag 原始提示词」：后端透传 Pixiv 官方 `illust_ai_type` 并结合常见 AI 标签兜底，仅对 AI 作品在图片操作行尾显示手动查询图标按钮（非 AI 作品界面保持零变化，不做后台自动查询）；点击后通过新增的纯只读元数据通道（`GET /api/aitag/work/:id?metadata_only=1`）优先读取本地 D1／R2 缓存、未命中时仅拉取单次作品 JSON 而不下载套图（未收录时仅轻提示、不留空框）；查到后在图片操作行与原站标签之间按当前页码自动匹配展开紧凑的「AITag 提示词」区块，支持提示词摘录、「保存到风格串」（优先复用当前 Pixiv 页图源作封面并遵循共用「保存后跳转」偏好）与「导入实验室」（完整恢复正负词、角色、模型、Seed 与参数进文生图）。
- AITag 新增画师展示与精准筛选：作品详情页副信息栏新增可点击的画师名，点按即可按画师数字 ID 查看该画师的全部作品；筛选面板新增「指定画师」输入框（支持输入画师名或数字 ID），在线检索时在服务端严格按画师字段二次过滤剔除标题／标签撞词杂项，本地离线缓存直接按画师 ID 或昵称精确查询，同时保持瀑布流卡片简洁不变。
- 修复本地服务长时间挂机约十余小时后出现 `JavaScript heap out of memory` 闪退及 `.wrangler-logs` 日志暴涨至数百 MB 的问题：默认将 Wrangler 内置但日常未使用的 `InspectorProxyWorker` 替换为静默空壳（保留 `NAI_WRANGLER_INSPECTOR=1` 给开发者按需开启），杜绝未接 DevTools 时 `runtimeMessageBuffer` 无限缓存响应体撑爆内存，并在启动时自动清理过期或超大的历史调试日志。
- 修复 AITag 点开超大作品（详情 JSON 超过 D1 单字段 1 MB 上限）时触发 `D1_ERROR: string or blob too big: SQLITE_TOOBIG` 导致详情打不开的问题：超限详情自动把完整 JSON 转存至 R2，并在 D1 保留去除大块 `ai_json` 的轻量索引，保持列表计数、缓存筛选、收藏与首图恢复全部兼容。
- 实验室顶栏新增「复制提示词与配置」统一选项浮层（位于「导入」旁，窄屏／手机自动收进更多菜单）：支持按需勾选并记住 `全局正面 / 全局负面 / 所有角色（仅已启用非空角色）/ 生成参数` 组合，提供「仅复制角色」快捷入口与 `可读文本 | JSON` 格式切换；导出的 JSON 兼容标准 NovelAI 元数据，并支持在实验室「从剪贴板导入」时按所选范围局部无损回导（如仅复刻全部角色与坐标而不覆盖目标风格串原有画风正负面与参数）。
- 所长法典详情页标题栏补齐常驻「批量保存风格串」（`SaveAll`）与「保存后跳转」（`SquareArrowOutUpRight`）开关，并与 AITag 实时共用同一「保存后跳转」偏好（保活页面即时同步）；同时将法典「查看原帖↗」外链统一移至标题副信息行，与 AITag 保持同构且避免与跳转图标撞图。
- 统一 AITag 详情页标题栏「批量保存风格串」与「保存后跳转」按钮图标为 Lucide 原生 `SaveAll` 与 `SquareArrowOutUpRight`（恢复标准 `16px` 尺寸与线宽），并为「保存后跳转」开启态补充浅色高亮底以区分动作与开关。

## 2026-11-30
- 修复「存储与备份 → 重要数据备份」在热备份大容量 `local-data` 时触发 `ENOENT`（`*.sqlite-shm` 在 SQLite checkpoint 后自动消失）导致整次备份失败回滚的问题：跳过纯临时文件（`*.sqlite-shm`、`*.tmp`），将 `*.sqlite` 主库延后至常规文件之后集中复制并实时紧邻配对复制当前存在的 `-wal` / `-journal`，同时对 Windows 短暂文件锁增加有界重试，并容忍备份途中已删除的源文件。
- 修复「存储与备份 → 重要数据备份」在 `local-data` 文件数较多时点击备份静默失败的问题：
  - **消除大目录扫描调用栈溢出**：将 `scripts/local-backup.mjs` 的 `collectFilesRecursive`、`scanDirStats` 以及同类遍历（`scripts/storage-locations.mjs`、`scripts/build-desktop.mjs`）改为显式栈迭代，彻底避免目录内文件超过约 12 万个时 `push(...sub)` 参数展开触发 `Maximum call stack size exceeded`；同时为源目录统计补充短 TTL 缓存与并发合并、复制阶段按目标目录去重 `mkdir`，避免空闲轮询反复全盘 `stat`。
  - **补齐备份失败展示与完成提示防重**：`DataBackupManager` 在后台任务进入 `error` 状态时直接在备份区展示失败原因并弹出错误通知，不再静默消失；同时修复首次完成漏报与完成态轮询重复弹窗问题，并在扫描阶段展示明确的扫描状态。
- 补齐全站图片悬浮按钮与触屏底栏的交互反馈：
  - **单图下载补齐成功提示与「打开文件夹」快捷入口**：点击图片悬浮「下载」按钮后按实际导出模式给出明确通知（浏览器下载提示已开始下载，本机目录落盘提示保存路径并附带 6 秒悬停暂停的「打开文件夹」按钮），同时为下载与复制按钮补齐短暂对勾反馈和全站悬浮圆钮按压态。
  - **补齐弹窗漏传提示与业务悬浮按钮状态**：为「查找相似」大图与「所长法典」画师样张大图补传全局通知回调；为生成历史收藏、画师偏好与删除样张补齐成功提示，并为画师偏好／屏蔽／删除样张、提示词库清除封面与 Roll 串存为风格串按钮补齐处理中转圈状态。
  - **修复触屏底部操作栏忙碌闪消失**：手机端详情与大图底栏（`TouchActionBar`）在执行下载、复制等异步操作期间保留对应按钮，同步展示禁用态、按压态与转圈／完成图标。

## 2026-11-29
- 为「风格串」页面筛选与排序浮层新增与历史页一致的「随机浏览 / 重新洗牌」功能：进入随机顺序后在排序下拉中显示「随机顺序」，支持与其他筛选条件、文件夹及编辑返回协同保持当前洗牌顺序；底层采用基于 `crypto.getRandomValues` 拒绝采样的无偏 Fisher–Yates 洗牌算法，消除取模与位置偏置。
- 改进「全局设置 → NovelAI 账户」密钥列表的订阅到期展示：无论密钥是否处于「使用中」或是否加入 Key 池，所有非按次密钥均直接显示订阅到期时间、剩余时长及临期／过期状态；到期快照按密钥 SHA-256 哈希持久化缓存于本端（距到期 > 24 小时每 24 小时自动重查一次、临期或已过期每 30 分钟重查一次，不存明文密钥），并在密钥保管箱标题栏提供手动刷新按钮。
- 对齐所长法典详情页与 AITag 详情页的视觉布局：图片舞台舒展至 `62vh` 基准，主正向提示词改为同款等宽白底直出卡片，补充参数徽章与模型摘要行，并统一目录芯片、次级折叠提示词、说明、画师样张与中文词义卡片样式。
- 将「法典」页面及侧栏、显示设置、收藏来源等入口统一改名为「所长法典」。
- 新增 Roll 串「防重复」三项抽取策略（新建记录默认开启，已有旧记录保持原行为不变，可在「设置 → 防重复」随时调整）：
  - **热门画师加权（`关闭 / 轻度 / 按次数`）**：从风格串提取画师时支持按 `1 + ln(count)` 轻度加权或关闭频次加权，避免热门画师与偏好倍率叠加后反复霸屏。
  - **避开近期画师（`关闭 / 本轮内 / 近 2 轮`）**：对本轮及近 2 轮刚抽到的画师自动软降权错开（小池自动退让不报错，固定画师不受影响）。
  - **不重复相同画师组合**：支持忽略细微权重差异按画师集合去重，全部槽位固定仅随权重时自动退回按权重区分。
- 修复法典书目两处词条展示缺陷：
  - **支持 `noteTemplates` 压缩说明解码**：按原站模板表还原整数下标与 `[下标, 参数]` 数组的完整说明文本（覆盖 V5 画师词典、社区精选图包、渡鸦构图鉴等 3 万余条词条），并自动刷新旧版本地浏览缓存。
  - **多页套图逐页提示词联动**：切换非封面页时自动采用该页独立的 `rawTag` 正向提示词并同步到展示、收藏与实验室导入，未带 `perImagePrompts` 核对标记的沿用负面词与角色词明确标注「（封面）」。
- 修复 AITag 列表卡片偶发短暂闪现「图片加载失败」后又自动恢复的问题：
  - **补齐媒体网关 AITag 图床容错**：`/api/media` 代理拉取 `ai-img.10118899.xyz` 图片遇到偶发 `403` 时自动回退 `curl` 浏览器指纹通道，遇到 `429 / 502 / 503 / 504` 或连接抖动自动短退避重试 1～2 次（正常 200 零额外开销、`404` 不重试）。
  - **消除猜测首图 404 期间的误报失败闪烁**：当列表按 `_p0.webp` 猜测的首图返回 404 且正在拉取作品详情解析真实首图文件名时，先保持加载态而非立刻展示「图片加载失败」，仅在确认无图或真实首图也加载失败时再展示重试占位。
- 实验室顶栏新增「校对变动明细浮层」与进入实验室自动校对／自动翻译设置项：
  - **恢复实验室顶栏校对变化展示**：点击实验室右上角「校对 Tag」完成校对后，直接锚定弹出改动明细浮层（手机端底部面板），逐条展示 `原词 → 新词`、字段来源与中文标点替换数，并附带一键「撤销校对」按钮（不挤动顶栏布局，继续编辑或撤回后自动收起）。
  - **新增进入实验室自动校对与自动翻译开关**：在「全局设置 → 生图与实验室」新增默认关闭的「进入实验室时自动校对可校对 Tag」与「进入实验室时自动翻译未翻译 Tag」两项开关；开启后在进入自由实验室、切回实验室、打开风格串／角色或从外部导入配置时自动执行一次（两项同开时按「先校对、再翻译」顺序运行，自动校对有改动时在顶栏校对图标亮角标供随时查看明细与一键撤销）。
- 漫画模式新增「自定义透明底漫画框」素材分类与「导入图片为插入页（交互式统一尺寸裁剪窗）」：
  - **自定义漫画框（支持透明底）**：自定义素材库在「气泡」「贴图」之外新增「漫画框」分类，支持批量导入透明底 `PNG / WebP / GIF / SVG` 装饰画框并持久存储到 R2，点击即可一键铺满整页叠于画面上方（透出底层漫画且可继续调尺寸、不透明度与混合模式）。
  - **导入图片为插入页 + 社交媒体头像式尺寸调整窗**：在左侧漫画页条与书架弹窗新增「导入插页」入口，支持选择多张本机图片（含透明底）或直接从工坊生成历史挑图；弹窗严格按当前话画幅比例提供拖拽平移、滚轮/滑块缩放、填满画幅／完整显示切换、90° 旋转、白／黑／透明留边底色以及「当前页后／首页封面／本话末尾」插入位置选择，确认后自动统一尺寸导出并生成可继续嵌字与叠框的无边框满页。
- 漫画模式「AI 整页」分镜编排 AI 与创作助手解耦，并新增按模型配置的破限能力：
  - **三种模型来源自由切换**：在漫画右侧栏「AI 编排分镜与锚点」上方新增模型与破限状态条，点击可打开独立配置弹窗，支持「继承创作助手」、「选择已保存 API（支持在弹窗内新建连接而不改动创作助手默认模型）」以及「独立配置（独立 API 地址、协议、本机加密保存 API Key、获取模型列表与纯文本连通测试，无需先配置创作助手）」。
  - **按模型配置破限模式（创作助手与漫画双端互通）**：在 API 连接的「模型能力」与漫画 AI 配置弹窗中均支持为单个模型设置「跟随全局 / 支持并开启 / 不支持（关闭）」，标记为不支持的模型在创作助手与漫画编排中均不会注入破限词；漫画模式还支持为允许破限的模型单独选用跟随助手规则、规则库预设或漫画专用自定义规则，并在注入时锁定 JSON 输出结构。
- 新增自定义「生图等待超时」设置，打通排队型中转／慢速 API 的 5 分钟全链路限制：在「全局设置 → 生图与实验室 → 生成行为」中支持一键切换 `5 / 10 / 15 / 30` 分钟快捷档或自定义 `1～60` 分钟（默认 5 分钟），持久化保存并同步作用于直连与流式生图、中转排队、公共队列等待、Vibe 编码、官方放大及独立 Android 端，同时放开本地 HTTP Server、`undici` 与后台任务回环连接的 300 秒默认头超时上限。

## 2026-11-28
- 修复提示词翻译区中多个多行权重组之间出现大块垂直空白的问题：将词间与权重组内的非末尾插入缝改为贴附于后续词块左缘的绝对定位热区（激活输入时再回到文档流），并同步适配触屏样式，彻底消除隐形插入缝在满宽权重组之间独占空行以及组内折行首行多余缩进的现象。
- 新增 NovelAI 订阅到期时间展示与 24 小时临期警告（官方直连与拼车网关通用）：网关透传 `/user/subscription` 的 `expiresAt` 字段，在「全局设置 → NovelAI 账户」的密钥列表中显示当前及 Key 池成员的订阅到期时间与剩余时长（手机端同步展示于底部账户资源详情），侧边栏常态保持清爽不额外展示日期，仅在距离到期不足 24 小时时于额度圆环右上角亮起琥珀色 `!` 警告角标并在悬停提示中显示精确倒计时。
- 修复打开带角色词的风格串未作任何改动即误判「有未保存的修改」：将角色空名、默认编号名（`角色 N`）及词库自动识别名（`autoNamed`）在变更指纹中统一视为可派生展示名，仅手动改名或改动内容才触发未保存提示。
- 修复实验室「氛围参考」与「精准参考」归档后难以彻底删除及报错提示被遮挡的问题：
  - **详情页直观展示引用来源并支持二次确认继续删除**：归档参考详情页自动列出全库与本端草稿的引用位置（如风格串、历史、回收站、收藏、组合、设置模板、实验室草稿与创作助手草稿），存在引用时在确认框中清晰列出原因，用户确认后即可强制永久删除（历史图片保留原图，共享文件按实际引用保留）。
  - **修复报错提示被弹窗遮挡与老库缺表隐患**：将全局 `toast` 移出 `<main>` 的 `isolate` 层叠上下文，确保在参考弹窗之上正常显示；同时在参考删除与引用检查入口补齐跨表 schema 初始化，避免老库升级后触发 `no such table`。

## 2026-11-27
- 移除工作区壁纸系统，并将内置第二套主题从 `Cupertino Liquid Glass` 更名为「液态玻璃」（内部预设 ID 保持兼容，旧存档与旧主题文件里的壁纸字段自动静默忽略）。
- 优化实验室右上角图标按钮高亮样式与智能状态提示：
  - **去实色底块、改为明快图标高亮**：导入、校对、翻译、保存、更多按钮统一保持中性底框，高亮时仅图标本身亮起清晰明快的语义色（保存翡翠绿、校对琥珀橙、翻译天青蓝、弹层打开主题强调色）；同时将顶栏及拖放层的「导入配置」图标从 `Download` 换为 `FileInput`，避免与下方预览图的下载按钮撞图。
  - **校对与翻译实时亮灯**：本地防抖检测当前模式全部提示词，存在可修正 Tag／中文标点时自动点亮校对图标，存在未翻译 Tag 时自动点亮翻译图标，处理完成后自动熄灭。
- 优化全站多选模式顶栏控件与弹出菜单视觉（风格串／Roll 串／提示词库／收藏库／生成历史共用）：
  - **紧凑合体分段胶囊**：将「已选 N ∨」与「×」合为单枚分段胶囊（`≡✓ N ▾ | ×`），并与全站 5 页常态「多选」按钮统一为等宽（`92px`），进出多选顶栏零位移；`0` 选中时改用柔和浅强调色，`≥1` 选中后再亮实心强调色。
  - **收紧弹层比例与顶栏呼吸间距**：弹层收窄至 `216px`、顶部展示完整选中计数并收紧行距，统一各页快捷选择按钮为单行「全选／反选／清空」（修复历史页「全选本页」折行），风格串多选将「导出」更名为「导出分享包」并换用 `Package` 图标，全站「设置文件夹／设置收藏夹」统一换用 `FolderCog` 图标，同时顶栏弹层改以顶栏容器下缘留足 `8px` 间距，不再紧贴顶栏边框。
- 实验室图片编辑（图生图／局部重绘／扩图）将「提示」分区拆分为与文生图一致的「全局」与「角色」两个独立分区（`底图／全局／角色／参考／参数`），角色页同步省略外层冗余折叠壳。
- 移除精准参考下拉菜单与助手工具中未公开的内部枚举项「变化 · 变化量（`delta`）」，仅保留官方公开的四种参考类型（角色／画风／服装／角色与画风），同时保持旧数据解析向后兼容。
- 统一实验室图片编辑（图生图／局部重绘／扩图）首个分区名称为「底图」，消除「底图／画板／画布」近义词切换不一致。
- 优化实验室图片编辑（图生图／局部重绘／扩图）提示词面板结构与参数输入手感：
  - **拆分正负提示词独立卡片并清理误导标签**：将编辑模式的「全局正面提示词」与「全局负面提示词」拆分为两张与文生图一致的独立卡片，移除正面卡内重复的「图生图／重绘／扩图提示词」套娃小标题及不可点击的「文生图提示词」静态状态标签。
  - **修复 `Strength` / `Noise` 数值框输入体验**：改为草稿态输入，清空或输入小数点过程中不再强制弹回 `0`，失焦或回车时自动规范化并生效。

## 2026-11-26
- 优化实验室「分辨率倍率」卡片交互与外部尺寸同步：
  - **清理视觉冗余与命名歧义**：将「尺寸清晰度放大（Scale）」更名为「分辨率倍率」（避免与下方 `CFG Scale` 重名），收敛重复的亮绿免费提示为 `1024×1024` + 轻徽标「免费 / 超出免费」，并统一全卡分辨率乘号与无逗号格式。
  - **64px 真实离散滑条、快捷档位与一体化输入框**：滑条改为按 64px 有效像素档位步进（每拖一格像素必变），右侧补齐 `1× / 1.25× / 1.5× / 最大` 快捷点按与支持自然编辑、失焦生效的一体化 `1.00×` 输入框，左下角支持点击一键复位回 `1.00×` 免费基准；同步修复撤销／载入历史／切换预设等外部尺寸变化时画幅下拉与滑条不同步的问题。
- 全站删除性能全面提速（大库删除从卡死／数秒优化至毫秒级，100% 保留原有防误删保护）：
  - **补齐本地 SQLite 媒体引用索引与触发器预过滤**：为 `chains.preview_image`、`local_generation_history.image_key`、`local_generation_recycle_bin.image_key` 与 `inspirations` 引用列自动补齐向后兼容 B-tree 索引，优化回收站防悬空引用触发器并排除画师统计写入，避免删除时锁死单线程本地 D1 并拖慢列表缩略图加载。
  - **资源清理、历史回收站与参考库引用核对提速**：为 `deleteR2File`、历史移入回收站、回收站永久删除以及氛围参考（Vibe）／精准参考图永久删除增加基于 RFC 8259 转义规则的子串预过滤与 `MATERIALIZED` 目标集，并新增批量 R2 引用核对 `deleteR2Files`（收藏库批删、画师删除、回收站批量永久删除与风格串批删共用）；同时将批量 R2 核对与 Vibe／精准参考引用校验全部改为无大 `UNION ALL` 结构，修复真实 Cloudflare D1 下触发 `too many terms in compound SELECT` 的问题。
  - **风格串／提示词库新增批量删除接口与本地直删**：新增 `POST /api/chains/bulk-delete` 并优化单删／批删后的前端状态更新，正常删除直接移除已确认条目，不再阻塞等待重拉全量风格串；网络异常或回执丢失时仍自动回读列表核对真实剩余项。
- 生成历史、收藏库与 Roll 串新增批量下载与历史原图批量导出文件夹：
  - **多选栏全站补齐「下载」并重构为顶栏弹出式多选菜单**：历史页（含跨页多选）、收藏库与 Roll 串统一新增批量「下载」（始终导出图片并遵循元数据清洗，不受单图悬浮按钮 JSON 开关牵连；电脑本机直接流式写入导出目录并在顶部提示条附带 6 秒悬停暂停的「打开文件夹」按钮，手机局域网／Android 与普通浏览器自动打包无压缩 `.zip` 且超 300 MiB 自动拆独立分卷）。同时将风格串、Roll 串、提示词库、收藏库与生成历史 5 个主图库的多选交互统一为顶栏「已选 N ▾ | ×」弹出式玻璃小菜单（手机端同款底部面板）：进入多选不替换原顶栏、选图过程零遮挡、彻底消除宽屏空白割裂，并统一 Roll 串卡片勾选圆圈至左上角、修复收藏库「设置收藏夹」文案与 Roll 串 `HeartOff` 图标。
  - **历史页新增「导出历史图片…」一键归档**：在历史页「更多操作」菜单中提供当前筛选结果或全部历史的一键批量导出，默认按日期（`YYYY-MM-DD/`）分文件夹并在本机目录模式下预检跳过已存在同名文件（支持增量续导），弹窗底栏常驻「打开文件夹」按钮，随时可直达导出目录上传网盘。
- 实验室提示词细分（分段模式）负词收敛与正向编排优化：
  - **负面输入框与 NovelAI 底层 1:1 对齐**：移除角色各分栏（外貌／服饰／动作／表情／补充）、场景各分栏与多人互动下重复挂接的十余个子栏 `负面（选填）`，统一收敛为全局分页 1 个「全局负面（选填）」与每个角色底部 1 个「角色负面提示词（选填）」，同时无损合并展示旧草稿及词库片段带入的分类负面，彻底消除分栏视觉冗余与「空正面写负面被静默忽略」的问题。
  - **固定正向用途栏编译顺序**：`purpose:*` 栏位统一按「外貌 → 服饰 → 动作 → 表情」与「场景地点 → 光影与氛围 → 镜头与构图 → 版式与特效 → 多人互动」固定顺序编译，不再因填写先后导致词序漂移。
  - **多人互动手动归属**：角色页「多人互动（选填）」在启用角色 ≥ 2 且有正文时，按需显示紧凑的施动／受动角色与单向（`source#`／`target#`）／双向（`mutual#`）快捷条，一键把互动归属写入对应角色动作栏并自动替换旧冲突前缀。
- NovelAI 官方常量同步全面抗脆弱与零打扰升级：
  - **解耦官方前端回调外壳并支持分项平滑沿用**：`billing` 提取器只绑定核心计费公式与单价，不再受官方 React 回调封装、负值保护写法或打包器压缩细节变动牵连；单项提取未命中时，进程内照常合并其他已成功项，未命中项平滑沿用上次完整快照。
  - **彻底消除同步假警报噪音**：不再在启动终端刷大段红框、不在侧栏 Opus 额度行亮琥珀圆点、不在移动端底栏标异常，也不再把实验室生成确认弹窗染红；同步状态低调收进悬浮提示与详情卡。
  - **接入生图后真实余额偏差轻提示**：每张成图完成后结合官方订阅返回的真实 Anlas 余额差值自动核对本地估算，仅在连续两次出现真实扣费偏差（或降级快照期间预期免费却实际扣费）时弹出一次 24 小时冷却的非阻塞轻提示，不干扰日常生图与拼车账号。
- 修复 NovelAI 官方计费常量（`billing`）自动同步失效：适配官方费用计算回调新增的超限负值保护写法（`y<0?y:y+f`），并同步更新 `live-sync` 联网核对与回归测试，消除启动时的官方同步失效告警。
- 提示词库浏览、目录管理与批量整理升级：
  - **片段与组合双分区精简浏览**：片段与收录原文并入「片段」分区统一检索，收藏筛选收进筛选浮层（「只看收藏」+ 封面状态筛选），顶栏收敛为「粘贴收录 / 搭配 / 更多操作（AI 生成片段、AI 提取分类、图片反推 Tag、封面生成设置）」。
  - **批量目录归属与标签整理**：新增多选批量移动目录、批量设置文件夹归属、批量编辑组合标签及批量生成封面；目录树与后端路由同步支持移动归属自动解析显式用途与旧角色槽映射。
- 内置免费 Tag 翻译与智能缓存升级：
  - **默认四线免费翻译自动回退与自定义路由**：词库缺失的英文 Tag 与自然语言短句默认使用内置免 Key 翻译池（`微软 Edge → 腾讯 TranSmart → B 站 Index-Translate → Google`）按序自动回退，无需配置大模型 API Key，桌面端与独立 Android 端共用一套纯 `fetch` 引擎；在「全局设置 → 生图与实验室」支持按需单独启停每条免费线路、上下调整回退优先级及一键恢复默认。
  - **设置切换与来源区分缓存**：在「全局设置 → 生图与实验室」提供「Tag 缺失项翻译（免费翻译 / 创作助手 AI）」切换；缓存区分免费机翻与 AI 来源，切到 AI 模式时支持一键「AI 重译」并覆盖旧机翻缓存（失败时无损保留旧译文）。
  - **NAI 特殊语法保护**：词库画师名与显式 `artist:` 前缀自动跳过机翻并标注「画师」，`source#`／`target#`／`mutual#` 互动前缀保留「发起／接收／互相」语义并优先复用主体译文。
- 实验室角色命名、拖拽重排与定位列表联动优化：
  - **角色默认名固化与自动识别更名**：新建与拖拽重排角色时默认名（如 `角色 9`）固定跟随角色本身不再随位置漂移；在角色提示词中输入词库内已收录的角色 Tag（如 `2b (nier:automata)`）时自动识别并改名为去括号英文名（如 `2b`），换词自动更新、删词退回默认名，手动改名后锁定不覆盖。
  - **定位画布列表展示角色名**：角色定位画布右侧选择器统一显示角色名（默认 `角色 N`，改名或换位时附带画布圆点序号如 `1 · 2b`、`3 · 角色 16`），不再以提示词原文或「尚未填写」替代。
  - **修复角色拖拽网格坐标与 FLIP 稳定性**：修正网格容器相对定位偏移、连续拖拽打断时的 FLIP 叠压问题，并改为淡虚线蓝框占位提示。

## 2026-11-25
- 实验室提示词输入、角色工作区与全站图标语义全面改版重构：
  - **结构降噪与统一纯图标尾组**：普通与提示词细分模式下统一空白输入框占位提示并去掉单卡冗余外层折叠壳；正负提示词框与细分栏末尾统一精简为纯图标「复制 + 清空」尾组，字符/画风负词改为同位左对齐折叠开关。
  - **全页 `SpellCheck` 校对与工作台撤销联动**：桌面顶栏翻译钮旁（及窄屏更多菜单内）新增一键全页「校对全部提示词 Tag」，覆盖全局正负词、全部角色与细分栏并整体接入工作区 `Ctrl+Z` 撤销栈。
  - **Tag 辅助空态自动隐藏与直删直屏蔽**：提示词与已屏蔽胶囊均为空且未在行内插词时自动隐藏 Tag 辅助区；取消繁琐的「屏蔽模式 / 删除模式」模态切换，点选 Tag 后直接点击屏蔽（`EyeOff`）或删除（`Trash2`，疑似待删词先预选提醒再删除），全部可一键撤销与恢复。
  - **统一角色头部与流畅拖拽重排**：普通模式与细分模式共用角色头部——首行固定「自动构图 | 手动定位」分段控制、`定位画布` 开关与右侧固定 `添加角色`（遵循模型真实角色上限，如 V5 32 个），≥ 2 个角色时才展开无内滚动条、无多余绿点的等宽切换网格，支持指针实时 FLIP 拖拽与 `Alt+方向键` 重排（淘汰 `↑ / ↓` 按钮）；角色卡头部整合平滑开关 Toggle、`从角色库取用`（`UserRoundSearch`）、`收录到角色库`（`BookmarkPlus`）与直达 `Trash2` 删除（支持删至 0 角色），完整保留 Atelier 原有角色定位画布。
  - **全站图标语义一义一图统一**：全面统一反推 Tag（`ScanSearch`）、提示词整理 / AI 生成（`WandSparkles`，淘汰 `Wand2`）、提示词库取用（`Library`）、角色库取用（`UserRoundSearch`）、个人库收录（`BookmarkPlus`）、撤销 / 重做（`Undo2` / `Redo2`，`RotateCcw` 专职重置）、清空（`Eraser`）与更多操作（`MoreVertical`）。
- 实验室全局 **撤回 / 重做（`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`）与粘贴导入（`Ctrl+V`）** 补齐盲区：
  - **补齐工作台级撤回与焦点断层**：关闭「Tag 辅助」后提示词框内仍可完整撤回/重做文字输入与按钮编辑；局部重绘 / 扩图画布在点击画笔工具或空白区失焦后依然响应 `Ctrl+Z` 撤回蒙版；新增实验室工作台级撤回/重做栈，兜底文生图导入覆盖、删错角色、调错参数与随机搭配，以及编辑三模式（图生图 / 局部重绘 / 扩图）的底图替换与参数草稿撤回。
  - **补齐 `Ctrl+V` 贴图两处盲区**：切入图生图 / 局部重绘 / 扩图后无需先点击编辑区，直接按 `Ctrl+V` 即可粘贴底图；光标停留在提示词输入框内时，若剪贴板为纯图片（不含纯文本）也会直接接住并导入配置或替换底图，粘贴纯文字或混排仍保留原生编辑行为。
- 实验室顶栏交互与配置导入体验优化：
  - **顶栏语义、菜单整理与基线变更判定**：桌面端顶栏精简并列排布 **「导入 / 翻译未翻译提示词 / 保存 / 更多操作」**（移除多余竖线分隔），「更多操作」内将提示词结构切换更名为 **「提示词细分（已开启 / 已关闭）」**，全局 **「随机搭配」** 移至其正下方并在关闭细分时置灰禁用；「重置当前模式」右侧明确标出当前所属模式（文生图 / 图生图 / 局部重绘 / 扩图）；将保存按钮的变更判定升级为**基于基线内容快照的真实比对**，开关提示词细分、修改后撤销或改回原样、增删空白角色槽或空布局、在编辑三模式取用片段不再误亮绿，同时保留已有风格串待补封面的绿色提示。
  - **多源配置导入与直接 `Ctrl+V` 支持**：顶栏导入按钮更换为方正的向下托盘图标（`Download`）并改为两行式精简导入菜单（**选择文件**支持 PNG / WebP / JPEG 含元数据原图与 JSON、**从剪贴板导入**直接读取图片或 JSON），同时支持在实验室页面直接按 `Ctrl+V` 或拖拽导入；侧边栏收起状态下导航按钮的高亮底框调整为与上下按钮对齐的正方形，并修复「素材浏览」选中态副标题在蓝底上的文字对比度；提示词权重栏去掉多余「权重类型」文字占位、修齐「括号 / 数值」同心圆角，右侧撤销 / 屏蔽 / 删除按钮统一为无垫底中性外观，并修复 Tag 翻译区空态点击插入时的行内输入框双层框线与左上裁切问题。
- 漫画创作模式新增 **自定义漫画气泡、透明底自定义图片素材库与字体导入增强**：
  - **可复用的自定义素材库（支持透明底 PNG / WebP / GIF / SVG）**：在后端新增 D1 + R2 持久化素材库（`/api/comic-assets`，自动净化 SVG 潜在脚本并隔离同源 CSP，删除素材时自动保留仍被书架漫画页引用的原图），支持按「自定义气泡 / 图片与贴纸」分类批量导入、棋盘格透明底预览、重命名与跨页一键取用。
  - **自定义气泡排版与工具栏集成**：嵌字页与画布气泡工具栏支持将任意透明底图片设为气泡底图（也支持仅替换当前气泡不入库），气泡底图可单独水平/垂直翻转且文字保持正向，并在「外观微调」提供文字安全区内边距与偏移滑块；SVG 预览与 PNG 导出 100% 同步对齐。
  - **透明底图片自由变换、拖拽与粘贴**：嵌字页新增「添加图片」快捷按钮，并支持直接拖放图片到画布或 `Ctrl+V` 粘贴透明图快速新建图层；图片图层升级为 8 方向自由缩放（四角默认锁定原图比例，按住 `Shift` 临时解锁）、顶部旋转手柄、水平/垂直翻转，并可在属性面板直接调节不透明度与 9 种 PS 混合模式。
  - **字体导入与预览增强**：气泡与文字字体选择器旁直达导入入口，支持批量导入 `.ttf / .otf / .woff2 / .woff` 字体，字体库列表展示实时字样预览，并新增自定义字体重命名与「设为默认漫画字体」功能，导出 PNG 前自动等待字体加载就绪。
- 修复源码本地更新脚本（`更新 NAI Atelier.bat` / `scripts/update-local.sh`）：改为直接跟随官方仓库 `main` 分支 fast-forward 更新，不再受限于 GitHub Release 滞后；放宽向后兼容 `schema.sql` 改动拦截，并在依赖未变化时跳过重复 `npm ci`。
- 收集模式悬浮窗全面适配 **法典（`novelai.quicktagcloud.com`）原图自动收集** 与 **WebP Alpha Stealth 隐写原图支持**：
  - **免点「查看原图」直接复制图片即收原图**：原生收集窗口现同步读取浏览器右键「复制图片」写入的 `HTML Format` 图片源地址，优先按源链接拉取原始图像（拉取受限再自动回退剪贴板位图），不再因浏览器重编码丢失生成参数。
  - **法典预览图与分享链接自动升级封面原图**：复制法典书目／共创广场预览图（`.jpg`）、右键图片或分享页链接（`/share/...`、`/strings.html?entry=...`）时，自动匹配并拉取对应封面 `.png`／`.webp` 原图及词条标题；无原图词条在风格串模式明确跳过、收藏库模式自动回退保存预览图。
  - **全站补齐 WebP Alpha Stealth 元数据解析**：收集模式悬浮窗、后端入库与前端浏览器导入现均支持读取带有 `NovelAI-Stealth` 隐写信息的 `.webp` 原图，完整还原画风提示词与生成参数并原样保留 `.webp` 封面。
- 全面适配 **NovelAI Diffusion V5 系列精准参考（Precise Reference）**：
  - **V5 模型全线支持**：`V5 Full`、`V5 Curated` 与 `V5 Full Medium` 现支持在文生图与图生图中使用精准参考（官方暂未对 V5 局部重绘／扩图开放精准参考，切换或提交时自动过滤并给出明确提示）。
  - **新增服装参考与「优先同款服装」**：在 V5 下开放「服装（Outfit）」参考类型，并在「角色」与「角色与画风」类型下提供 **「优先同款服装」** 开关（角色默认关闭、角色与画风默认开启）；切回 V4.5 时自动跳过服装参考并按实际发送数量计费，不占用额外点数。
  - **滑块范围与图像预处理同步官方**：V5 下隐藏不生效的保真度（Fidelity）滑块、将参考强度（Strength）上限扩展至 `5.0`，并在桌面网关与独立 Android 端对齐官方 97 档多比例分桶裁剪预处理。
  - **官方同步与计费自检同步升级**：更新 `novelai-webapp-sync` 能力提取器、内置创作助手知识库及 `live-sync` 联网核对，并同步官方最新的 Vibe 超额附加费按 `n_samples` 计价公式，确保前后两端与官方实时规则完全一致。

## 2026-11-24
- 漫画工作区三分页全面可视化与信息降噪重构，移除顶栏与画布上的重复干扰元素：
  - **画风设定（Tab 1）& 顶栏去重**：顶栏「画幅与模板」剥离重复的 V5 模型、色彩与对白策略控件；画风串下拉与选中状态显示封面缩略图，色彩模式加入彩色/黑白直观标识，低频的「全页公共负面词（选填）」与含对白策略的「生图参数微调」默认折叠，底部增加「下一步：分镜生图」流转按钮。
  - **分镜生图（Tab 2）& 画布防误触**：修复「AI 整页」画布仍误显手动格「上传 / 选图 / 叠框」悬浮条的问题；AI 整页去掉分区策略、槽位护栏、自动切齐等底层设置，将角色/场景添加合并为带头像缩略图的统一选择器并采用手风琴折叠定位卡，选中引导格时精准聚焦当前格镜头设置；手动逐格默认折叠「画格边框与样式」与「本格补充负面词」，仅在有图时显示一行「格内缩放」条。
  - **气泡嵌字（Tab 3）可视化工作台**：面板顶部固定「添加气泡 / 添加文字 / 添加贴纸」快捷栏；气泡精选 4 款常用框形并可展开全部 12 款，气泡与文字新增「白底黑字 / 黑底白字 / 白边描边」高频配色预设卡，旋转/描边收进「外观微调」；贴纸改为 8 款 SVG 图标网格直观挑选并同步大纲预览。
- 收拢漫画模式 AI 整页锁框控制并吸收 `@YILING0013/novelai_local_web`（GNU AGPL-3.0）的软分镜编排：
  - **单开关清晰控框 & 默认先出纯画面**：移除容易让新手迷茫的多余锁框模式切换，在「高级版式与锁框选项」内收拢为默认勾选的 **「严格按画布框线出图」** 单开关（附白话生效说明，旧版 `img2img` 草稿自动平滑迁入锁框；取消勾选时画布格与锚点仅作位置参考，交由 V5 纯文生图自由切格）；新建漫画页默认改用「无气泡纯画面 + 画布矢量气泡」，先出不挤人物肢体的纯画面再叠高精气泡。
  - **斜切零锯齿修边 & 不锁框软分镜编译**：开启框线锁定时，常规格缝自动加宽斜边掩码外扩至 `+3px`、`8px` 切齐框线与 `20px` 叠框白光环，消除斜切边缘微小白齿（窄缝 `<20px` 仍保零粘连）；关闭锁框时自动编译 `comic, multiple views`、`1.4::overlapping panels::` 与有序 `Panel N` 空间分区总词，并在格内锚点注入 `panel N` 前缀、剥离重复气泡引言。
  - **分镜编排护栏升级**：AI 分镜导演提示词新增双人动作关系语法（`source# / target# / mutual#`）与多机位景别提示；解析编排结果时自动将落入格缝或斜切多边形外的越界锚点投影拉回最近分镜格内部。
- 全面吸收 `@YILING0013/novelai_local_web`（GNU AGPL-3.0）的分镜交互几何并保持工坊轻量化三栏界面：
  - **折线拐弯切分与切后保图**：切分工具（`C`）支持靠近格边自动吸边、格内多次拐弯切出 L/斜折分镜（凹多边形自动安全定位内角标），也支持一刀划过多个画格及旋转格切分；切开有图片的画格时，两半自动延续原图位置与缩放不再清白；格间距滑块上限扩至 `48px`。
  - **统一手动格与 AI 引导格操作**：手动格与 AI 整页引导格现均支持 4 条整边中点推拉、斜角顶点自由拖拽（带自交退化拦截）、外飘旋转把手（15° 吸附）、双指触控旋转与平移手势，以及就手右键快捷菜单。
  - **Figma 级智能吸附与角度提醒**：拖动或拉边调整画格时自动显示紫色等距格缝测量线、平行四边形对称拐点、邻格斜边正交投影与画布居中参考线，旋转时实时浮现角度读数胶囊。
  - **上层叠加画框、直接填图与对开页半页模板**：支持 `R` / `Shift+R` 区分绘制普通画格与上层叠加画框、格上与右侧直接上传本地图片、图内缩放扩至 `50%–400%`、一键无边框切换、对开页中线与 `整页 / 左半页 / 右半页` 分区套用模板，以及顶栏「画幅与模板 → 大图浏览」多列宽屏模板库，更换已有构图页的画幅时自动锁定原格像素宽高不再拉伸。
- 漫画创作模式重磅升级为 **V5 Infill「精准锁框 + 硬锁空白气泡 + 单格逆向像素锁」**（全程保持 V5 免费档 0 Anlas）：
  - **三档锁框策略（默认「精准锁框」）**：在「AI 整页编排 → 高级版式与锁框选项」提供 `精准锁框`（默认）、`图生图` 与 `自由文生图` 切换；精准锁框基于 Variant C+（外扩平滑矢量护城河 + 严格 `1/8` 二值块掩码），可像素级稳锁任意斜切、圆弧、闪电折线、悬浮画中画、黑底回忆杀双框、无框出血与破格出框，并自动根据窄格缝收紧掩码边界、为全页大单格铺防腰斩微渐变。
  - **自动切齐框线 & 硬锁空白气泡**：开启「自动切齐框线」可在出图后秒级还原锐利纯白/纯黑格缝与框线（悬浮画中画自动置于常规框线顶层遮断穿透线）；开启「锁定空白气泡」后可将画布正式气泡与气泡锚点（含跨格与带尾气泡）物理锁死为 100% 纯白零乱码区域，并自动抑制模型额外生成废气泡，出图后可直接填中文对白。
  - **单格重绘逆向像素锁**：选择任意多边形引导格或手动矩形局部重绘时，自动按精确格框生成 `1/8` 二值块掩码并扣除跨界气泡，非重绘区域以零误差 `alpha=0` 原样贴回，连续多格返工不伤其余画格清晰度与色彩；跨页新建自动继承新版精准锁框与切齐设置。
- 升级漫画创作模式 AI 整页「图生图锁框引擎」与对白提示词编译：
  - **底图分区色阶对比 + 宽纯白格缝自动扩边**：将全页同色平灰格底升级为相邻格冷暖／明暗互异的低饱和渐变底色，并将内部切缝在锁框底图中自动保底扩宽至 ≥24px 安全净宽（不缩外页边距与出血边），同时将破格前景块默认底色与画中画／破格白边提高对比度，显著降低高重绘下的吞缝与合格问题。
  - **斜切力度与提示词冲突修正**：三角／大角度交叉斜切模板默认重绘强度自动收敛至 `0.80`，并在斜切、画中画、无框与含破格页面省略容易触发模型强行拉直的 `几-几 panel arrangement` 网格描述词；锚点与气泡避让孔统一优先匹配画中画小叠框；启用 `ai-text` 短字直出对白时自动剥离默认质量预设中自带的 `no text` 冲突词。
- 漫画创作模式内置竖版分镜模板从 7 款扩充至 **45 款去重精装预设**，并升级可视化分类选择器与无框／叠框锁框支持：
  - **五大分类 45 款竖版模板**：涵盖「常用叙事」（11 款）、「主次焦点」（9 款）、「动作斜切」（15 款）、「四格与多格」（6 款）与「无框与叠框」（4 款），包含日漫右起节奏、居中/双列四格漫、十字全斜切、中段四连冲刺、三角冲击、满版出血与无框淡出等经典布局（保留全部既有 7 款模板 ID 兼容）。
  - **可视化 3 列网格预览**：顶栏「画幅与模板」浮层按分类切换，每款预设直接展示含常规框、虚线无框与实底画中画叠框的微缩 SVG 分镜预览图与格子数，自定义模板同步展示预览缩略图并保留斜切顶点、无框、出血与叠框属性。
  - **无框／叠框全链路贯通**：新增「无框」标记在手动画布（未填图时淡虚线辅助框、成图后隐藏边框）、AI 整页引导覆盖层与 V5 `img2img` 硬锁底图渲染器中跳过黑边框描边，并在「主格 + 双特写叠框」自动启用 14px 白外边 + 5px 黑内框叠框锁定。
- 风格串「分享包导入」新增本地 `.zip` 画风包支持，并补齐全站 WebP／JPEG EXIF 元数据解析：
  - **流式解析本地 `.zip` 画风包**：导入弹窗现同时支持 `.naia` 分享包与含 NovelAI 生成信息的本地 `.zip` 图片包（兼容无压缩 `STORE` 与 `DEFLATE`，按目录偏移与 RIFF／PNG 块头跳读元数据，不把整包解压进内存；自动兼容 `manifest.json` 原帖来源链接，哈希文件名自动提取画师名作可读标题）。
  - **大包防误点与按模型筛选**：导入预览新增「按模型筛选」（V5／V4.5／V4／其他，带计数角标）并支持在搜索框直接检索画师与提示词；超过 200 条的大 ZIP 画风包默认不勾选，方便筛选后按需挑着导入。
  - **全站补齐 WebP／JPEG EXIF 元数据读取**：新增 RIFF WebP 与 JPEG APP1 EXIF 解析（支持 IFD0 与 ExifIFD 子表的 `UTF-16 BE／LE` 及 `ASCII` 编码 `UserComment`），实验室、收集导入等入口均可直接读取此类 WebP 样张的完整提示词与参数。
- 全站统一 9 个浏览页及 Roll 画师弹窗的「筛选」浮层视觉规范：
  - 在 `ToolbarPopover` 中抽取共用筛选原语（`TOOLBAR_LABEL_CLASS`、`FilterToggleButton`、`FilterPanelFooter`），统一所有筛选浮层的字段标题（12px 灰字）、下拉框形态、面板宽度档位（标准 `320px`／复杂 `360px`／AITag `480px`）与块间距。
  - 统一全站布尔筛选开关为同款圆角切换芯片（`只看收藏`、`只看待实测`、`有氛围／精准参考`、`只看有样张`、`仅单人 (solo)`、`排除氛围／精准参考`、`本地已收藏`），底栏统一左下「重置筛选」与右下辅助／应用按钮。
- 修复四处社区集中反馈的使用体验问题：
  - **提示词库「收录提示词」统一并入片段并展示旧原文**：「收录提示词」与「粘贴收录」默认保存为「片段」；此前已存成「原文」的条目现直接在提示词库「片段（全部／未归类）」中可见，可点开详情编辑或送到实验室。
  - **角色正面提示词补齐「整理」与「校对 Tag」**：为实验室／图片编辑的角色正面提示词框接入与全局正面框同款的整理与词库校对工具。
  - **历史页「只看收藏」提到筛选首位并统一按钮样式**：将历史「筛选」浮层内的只看收藏从底部复选框升级为顶部位 `❤️ 只看收藏` 切换按钮，与全站其他资源库一致。
  - **精简官方放大确认弹窗文案**：移除冗长的防御性说明并补齐 `Anlas` 计费单位（复用同一正文函数）。

## 2026-11-23
- 将各资源库的「收藏」入口从左侧文件夹树统一迁入顶栏「筛选」面板首位，支持文件夹与收藏正交叠加：
  - **风格串、画师库（含 Roll 画师弹窗）、角色库与提示词库（片段／组合／管理）**：左侧目录树移除虚拟「收藏」文件夹，统一在「筛选」浮层第一位提供 `❤️ 只看收藏` 开关并计入筛选角标与「重置筛选」，打开任意文件夹／分组后均可直接叠加只看该目录内的收藏项。
  - **旧状态平滑兼容**：此前本端记住的旧 `#favorites` 目录选择自动回退为「全部」，不影响已有收藏数据。
- 补齐左侧 Roll 列表原地批量清理并消除「设置」浮层横向滚动条：
  - **左侧 Roll 列表批量清理**：在左栏头部新增「批量清理记录」入口（记录 ≥2 条时显示），进入原地多选模式后提供 **`空记录`**、**`7 天前`**、**`留最近 10 条`** 三个一键快捷勾选，可自由增减勾选后一次二次确认批量删除（自动锁定跳过正在生成的记录，生成历史原图与已保存风格串保留）。
  - **消除「设置」浮层横向滚动条**：为设置浮层滚动容器补齐 `overflow-x-hidden`，保持首行焦点框完整与上下齐平的同时不再出现多余横向滑条。
- 为「Roll 串」新增「旧轮清理」（自动档位＋手动一键清理）并修复「设置」浮层排版细节：
  - **再 Roll 自动清理与手动一键清理**：在右上角「设置」浮层新增默认折叠的「旧轮清理」区，支持 `关闭`（默认）／`清上一轮`／`留最近 2 轮`／`留最近 3 轮` 四个档位（本端持久化），仅在手动点「再 Roll 一轮」且收藏与历史就绪时自动清理超出保留轮数的废稿，**永久保护已收藏 ❤️ 与已存为风格串 ✓ 的候选**且助手连续 Roll 自动跳过；同区提供「立即清理未保留项（N）」手动一键清理按钮（二次确认，历史原图与已存串保留）。
  - **修复「设置」浮层视觉细节**：补齐浮层滚动容器缓冲边距，解决首行「本轮张数」顶部蓝色聚焦框被裁切问题；统一上中下三段控件左右对齐基准线。
- 优化「Roll 串」记录命名与顶栏入口辨识度：
  - **短小不撞号的自动命名**：新建 Roll 默认改用 `Roll N`（按已有最大编号 + 1 自增，兼容历史 `画风记录 N` 彻底根治删除后撞号）；从画师库或详情固定画师新建时直接带首位画师主名（如 `dino`、`dino 等 5 位`，重名自动递增后缀）。
  - **顶栏左侧按钮换侧栏开关图标**：将左侧列表开关图标由文件夹改为侧栏图标 `PanelLeft`（空态显示「Roll 列表」），左栏搜索框同步精简为「搜索 Roll」，避免与右侧「再 Roll 一轮」按钮混淆。
- 升级「Roll 串」卡片交互、计时展示与默认满行张数：
  - **合并「暂停／取消」为单颗居中圆形 Icon 按钮**：生成中卡片正中改为单颗圆形 `⏹` 停止按钮（外圈细强调色旋转环、悬停变红提示停止，点击直接结束本批并释放队列、不锁全站 Key）；中断待继续时仅队头卡使用实心强调色圆形 `▶` 按钮一键恢复剩余队列，其余排队空卡使用低存在感浅灰圆形 `▶`（仅生此张），保证同屏始终只有 1 张强调色焦点卡。
  - **实时跳表与永久留存生成耗时**：生成中按 `0.1s` 实时跳表紧贴正中状态文案旁（流式预览同步显示）；出图完成后在卡片底栏画师标签正下方居左永久保留真实生成耗时（刷新页面后仍从历史读取保留，不挤画师名也不挡画面上沿）。
  - **默认本轮张数自适应满一行**：默认不再写死 6 张，改为自动匹配当前 Roll 页列数设置（桌面 5 列默认 5 张、7 列默认 7 张、自动 4 列默认 4 张、手机 2 列默认 2 张），并在外观列数变更时自动同步；手动在「设置 → 本轮张数」调整后遵循手动值。
- 优化「Roll 串」中断恢复、生成状态语义与生成中卡片视觉反馈：
  - **消灭顶栏临时冒出按钮并支持卡片内唤醒整批队列**：彻底移除中断后突然出现在顶栏的「补齐剩余 N 张」按钮（顶栏始终保持固定控件）；当本轮剩余多张未出图时，队头占位卡直接提供「继续生成剩余 N 张」（失败时为「重试并继续（N 张）」）一键唤醒整个未完成队列，同时提供轻量「仅生此张」（其余空卡提供「仅生此张」）。
  - **生成状态语义与实验室完全对齐**：抽取实验室与 Roll 共用的生成状态解析逻辑，中转／拼车代理不再误报「中转排队」，统一按「生成中…」展示，仅真实多人公共队列等待时显示「云端排队 · 第 N 位」，并同步支持「采样 X / Y」「准备中…」「等待下一张…」「正在停止…」等完整阶段语义。
  - **生成中卡片绕边强调色流光**：当前正在生成的候选卡外沿新增随全局强调色动态流转的圆角绕边光效（减少／关闭动效时自动降级为静态强调色边框）。
- 优化「Roll 串」生成过程视觉一致性：彻底移除未出图／排队中卡片左上角的 `#编号 / R轮次` 角标（避免与卡内排队序号重复及出图前后割裂）；同时在 Roll 页隐藏全局右下角公共队列蓝色浮条。
- 统一全站强调色归属「通用显示偏好」：所有主题预设（含内置与自定义、无论白天或深色模式）不再各自携带或按明暗覆盖强调色，全局统一遵循外观设置里的强调色选项（出厂默认第一个晴空蓝 `#0D8BF2`）；切换主题预设保留当前强调色，移除高级细节中的「版本强调色」覆盖项，并将「强调色」移入「通用显示偏好」区。
- 调整出厂默认外观为「NAI Atelier 默认」浅色透光配置：默认主题预设切换为 `NAI Atelier 默认`（白天浅色模式）、晴空蓝强调色（`#0D8BF2`）、透光表面材质、标准界面密度／圆角语言／字号、完整动效，并默认开启「选中作品聚焦模式」「全图磨砂卡片」与「卡片悬停浮动」（已有本端已保存外观不会被覆盖，点击「恢复出厂默认外观」可一键重置到此配置）。
- 精简重构「Roll 串」弹出窗口与记录导航结构，消除多处重复配置与浮层截断：
  - **单一配置入口**：「提示词与生成设置」大弹窗移除冗余的「抽取设置」标签页与通栏改名输入框，右下角保存按钮统一回主题蓝；「管理画师与偏好」弹窗移除重复的「抽取设置」浮层，将「手动添加固定 Tag」直接收进画师栏内展开。
  - **右上角「设置」浮层分层瘦身**：顶部直调张数、人数与权重，低频的「偏好与画师范围」「生成间隔」默认折叠并在标题行显示当前摘要，底部三个配置入口改用无重边框紧凑菜单行，默认一屏装完不再截断，同时修正勾选框文字偏灰问题。
  - **记录栏瘦身并移除冗余「筛选」入口**：左侧画风记录栏点击 `+ 新建` 直接建好记录并切换，头部精简为总数与新建按钮（移除重复标题与手动刷新图标），搜索与「最近／创建」排序合为一行；移除顶栏冗余的「筛选」浮层（画风记录、搜索框与「多选」内的已收藏／未收藏快捷项已覆盖日常分卷、查找与批量挑图）。
- 净化「Roll 串」候选卡片视觉：已出图卡片移除左上角常驻的 `#编号 / R轮次` 黑底块（鼠标悬停直接显示删除按钮，编号与轮次留在右侧详情页查看；未出图占位卡仍保留编号方便辨识进度），同时移除底部 4px 彩色权重条及画师名前的随机色点，让卡片画面与底栏和其他图库页保持一致。
- 全面瘦身全站界面中的冗余说明文字与重复免责声明（覆盖 42 个页面与弹窗）：
  - **提示词高频弹窗**：清理「生成样张」「整理提示词」「AI 提取分类」与「提示词库生成」等弹窗内的大段说明与重复复读，只保留真正涉及费用或关键边界的简短一行提示；
  - **全局设置**：精简外观、生图记忆、密钥与渠道、破限模式、搜索 API、酒馆同步、存储导出与反推 HTTPS 入口等处的长段说明与相邻重复提示；
  - **创作工作区**：精简漫画工作台右侧栏与顶栏操作提示、创作足迹各卡片冗余副标题与用量脚注、实验室参考图与随机搭配、历史清理弹窗、Roll 串配置以及创作助手侧栏的冗长文案，并同步补齐五语翻译词典。
- 修复前端重新打包后切换页面偶发 `Failed to fetch dynamically imported module` 白屏报错：
  - 新增旧分包失效自动恢复机制（监听 `vite:preloadError` 并在 `ErrorBoundary` 兜底）：切页命中已失效的旧哈希分包时，带 15 秒防死循环冷却自动静默刷新一次，并记住用户正要进入的目标页面直接落回，不再弹出「界面遇到了意外错误」；
  - 网关对缺失的 `/assets/*` 静态构建文件直接返回不缓存的 `404`，避免回落返回网页 HTML 混淆浏览器。
- 全面优化「Roll 串」页面的界面细节、随时可调的抽样流程与挑图效率：
  - **界面与全站一致性修复**：修复全站搜索框聚焦蓝框切穿右侧总数的问题；修正画风记录内联重命名误用垃圾桶／铅笔图标为取消（`×`）与确认（`✓`），并将桌面行操作改为悬停浮层避免日期被过早截断；补齐打开右侧候选详情时的网格自动减列；卡片底栏改为按权重优先展示前 2 位主画师＋`+N` 提升可读性；对齐「生成间隔」输入框与筛选底栏留白，移除画师弹窗内重复计数并收紧已屏蔽画师卡片标签防重叠，列表为空时禁用「多选」。
  - **Roll 过程随时调整体验**：将「只抽取收藏画师 / 偏好抽中倍率 / 偏好保底人数 / 只抽有样张画师」前置到顶栏「设置」浮层与画师弹窗双向同步；对已有记录打开「提示词与生成设置」时默认直达「生成配置」标签；「从风格串提取」的已选画师列表补齐搜索框；区分「空白记录」与「筛选无结果」空态，分别提供一键「开始第一轮」和「重置筛选」。
  - **挑图与调教新能力**：候选详情页展示轮次、模型、尺寸与 Seed 元信息，并在每位画师行上新增「固定到下一轮」和「屏蔽」快捷按钮；筛选器补齐「已保存」筛选项。

## 2026-11-22
- Roll 串候选详情顶栏新增「复制画风」按钮，可直接复制当前候选的画师标签与权重。
- 收藏库左侧来源筛选新增「法典」入口，统一归集法典书目与共创广场收藏。
- 修复创作助手未保存工坊出站代理配置导致自定义 API 读取模型列表不走代理的问题。
- Danbooru 首次加载或切换筛选失败时提供原查询重试按钮，并隐藏误导性的「已全部加载」状态。
- 分享包预览更换 `.naia` 文件时默认新建独立文件夹，当前文件的分批导入与失败重试继续沿用原目标。
- 修复 Danbooru 详情预览、放大及复制／下载因跨域跳转而失败（经本机网关返回图片字节并避开旧跳转缓存）。
- 开源协议自 `v1.227.13` 起由 MIT 切换为 **GNU AGPL-3.0（AGPL-3.0-only）**：
  - 根目录 `LICENSE` 更新为标准 GNU AGPL-3.0 全文，新增 `NOTICE` 完整保留上游 `kirafishy/NaiPromptManager` 与早期贡献者的原 MIT 版权及许可声明；
  - 同步更新 `package.json`、桌面端打包清单（`scripts/build-desktop.mjs` 一并打包 `NOTICE`）以及五语 README 协议徽章与说明。
- 修复拼车成员网关侧栏 Anlas 与 Opus 额度偶发退回「本地预算 / 余额」双数字与 1/4 满圈的问题：
  - `media-gateway` 在 `/api/me/quota` 偶发超时、限流或 5xx 时不再用 `null` 覆盖已有的托管钱包与个人车位上限缓存，改为安全沿用上次有效配额快照；
  - 为 `/api/me/quota` 补齐同 Key 并发去重、放宽超时至 10 秒，并让内置助手余额工具共用同一探测缓存。
- 统一全站各工作区画布底色与明暗层级：
  - 将默认主题的 `--nai-canvas` 与所有页面 `.workspace-canvas` 统一为与实验室一致的银灰白画布（白天 `#eef1f7`）与深曜石画布（暗色 `#0d0f14`），告别其他页面几乎纯白或深浅不统一的底色割裂（自定义色板、液态玻璃／磨砂材质与壁纸模式继续按各自规则生效）；
  - 同步优化暗色模式下的卡片抬升层级，将通用 `MediaCardShell`、角色库、Aitag 图库与创作足迹卡片统一为清晰的浮起卡片面（`dark:bg-gray-850`），并将风格串空态与漫画画风面板对齐至同一画布变量。
- 精修左侧全局侧边栏比例、行高与 Windows 渲染清晰度：
  - 修复 `themeDetails.css` 中 `@media (any-pointer: coarse)` 误伤带触屏／手写板的 Windows 电脑以及 Tailwind v4 `space-y-1`（`margin-block-end`）与 `row-gap` 叠加导致侧栏行距多撑 ~44px、出现竖向滚动条并裁切「创作足迹」的问题（改为只对窄屏或主输入为触控的设备启用 `44px` 底线，并清零子项 `margin-block` 让行高与间距精准跟随密度）；
  - 将侧栏主导航统一为展开态 `13px` ＋ `16px` 图标（折叠态纯图标自动升至 `18px`、`font-medium`/`font-bold`），底部「创作助手」「Anlas」「安全模式」「全局设置」保留原尺寸，优化 `Opus 额度` 行高与内边距以缓解窄栏截断；非玻璃材质侧栏取消无意义的 `backdrop-filter`，恢复 Windows ClearType 锐利字形。
- 精修漫画模式右侧栏窄容器排版与视觉层次：
  - 给漫画侧栏内的提示词原文框与翻译区设置合理高度上限（`128px`／紧凑框 `96px`），避免长风格串撑爆整屏及出现三重滚动条，确保垃圾桶角标在首屏可见；
  - `TagAutocompleteTextarea` 新增窄栏紧凑双行工具条（`compactToolbar`），将原松散三行权重与操作栏压实为紧凑两行，消除孤立底行；
  - 统一「画风设定」为浅灰画布底＋纯白圆角卡片，风格串选择器改用下拉箭头并将清空按钮内嵌框内；默认折叠低频「生图参数微调」（摘要直显当前步数与 CFG，步数与 CFG 滑条改为满宽纵排），并将顶栏「导出 PNG」降噪为中性描边按钮避免与底部主按钮抢视觉重心。
- 漫画模式载入风格串新增纯本地角色/主体词标红提醒与一键清理（零 AI 消耗）：
  - 载入风格串时自动剔除独立角色槽并给出数量提示；
  - 结合本地 Danbooru 词库（角色名／作品名分类）与内置人物人数、外貌、服饰、表情动作规则检测混入的角色/主体词（画师与画风词不误伤）；
  - 与提示词工具栏自带的「删除模式」无缝合一：平时浏览态不打扰、不标红胶囊，仅在删除垃圾桶按钮右上角显示红色角标数量；点入删除模式后自动标红并预选全部疑似待删词（可逐项取消误标后点击「删除 N 个 Tag」，并直接复用自带「撤销」按钮恢复）。
- 轻量化重构「漫画创作模式」整体布局，告别 PS 重型工作台并全面复用 Atelier 公共组件：
  - **左侧作品组漫画竖向滚动条**：移除紧贴全局侧栏的 11 按钮 PS 竖工具栏，替换为可一键收起的作品组漫画页缩略图胶片条（直接切换、复制、新建一页，移出本组仅隐藏于当前作品、绝不删除生成历史原图），卡片悬停复用 Atelier 的 `ImageCardActions` 悬浮操作与 `ImageLightbox` 大图查看器。
  - **画布底部极简悬浮工具胶囊**：仅常驻「选择 / 加格 / 切格 / 气泡 / 文字」5 枚高频工具，移图、贴纸、画笔、橡皮擦、前景色与「图层与叠图」浮层全部收进 `···` 更多菜单，不再占用主视图空间。
  - **右侧顺次三步导航（`① 画风设定` → `② 分镜生图` → `③ 气泡嵌字`）**：按真实创作顺序重组右侧栏并去掉独立「图层」主标签；「分镜生图」顶部同时保留「手动逐格 / AI 整页」双模式切换，并将分区策略、硬锁版式强度、黑底回忆杀、破格前景块等工程参数收入默认折叠的「高级版式与锁框选项」。
  - **全面复用 Atelier 提示词体系**：全页公共画风/负面、单格正负面、单格/整页空间锚点及局部重绘提示词全部接入 `TagAutocompleteTextarea` 与框外菜单（提示词库取用/保存、整理提示词/校对 Tag、橡皮擦清空/撤销、复制及常驻翻译权重栏）。
- 统一各处提示词输入框的 Tag 翻译与权重操作栏显示策略：开启 Tag 辅助时，实验室全局正面提示词、分类编辑各栏及漫画工作台提示词在空白状态下也与全局负面、角色、图生图／重绘／扩图一致常驻显示翻译与权重栏，方便直接从翻译区插词与调权。
- 优化全站滚动条与范围滑条的明暗主题贴合度：滚动条改用基于当前主题明暗正文色低透明混出的柔和滑块与透明轨道，彻底消除白天模式下的刺眼黑条；范围滑条显式跟随主题 `color-scheme` 与强调色。
- 修复「NAI Atelier 默认」在开启「透光」表面材质时实验室卡片层次、右侧预览画框与分段导航高亮未生效的问题，并将折叠态侧栏「创作助手」恢复为与展开态等高的 `1:1` 方块。
- 修复折叠侧边栏密度适配并将基础显示选项与主题预设解耦：
  - 折叠态侧边栏「创作助手」按钮固定居中为 1:1 正方形、所有折叠图标精准居中，避免紧凑密度下被拉扁或偏心；侧边栏导航项高度与间距真正跟随「舒展 / 标准 / 紧凑」密度缩放（紧凑态更紧密，触屏继续保留 44px 底线）。
  - 将明暗模式、界面密度、圆角语言、字号、动效与图库三开关升级为通用显示偏好：切换主题预设只切换配色、强调色与表面／玻璃材质，不再覆盖你的通用选项，也不会被预设自带的高级圆角突然变圆润（仅点击「恢复出厂默认外观」时一并重置）。
- 精修经典实色模式下「生图实验室」整体视觉层次与控件一致性（结构保持不变）：
  - 移除第二栏编辑分区间的竖线分隔，改为与上排模式条一致的柔和海蓝浅底选中胶囊，并为连体导航条补齐柔和底缘轮廓。
  - 统一左右两栏底色为画布浅灰，为左侧编辑模块恢复纯白卡片面、细腻描边与轻投影，为右侧预览区补齐圆角画框边界，拉出清晰的三层景深。
  - 将经典实色下的主「生成」按钮提升为实心强调色＋白字，统一提示词框上方工具图标尺寸与对比度、消除空来源行留白，并去掉权重工具栏未激活时的冗余蓝框。
- 修复浅色模式下「NAI Atelier 默认」等预设的图库文字与蓝色强调色可读性问题：
  - 修复全图磨砂卡片在白天模式下列表标题显示为黑色的问题（正常浏览与安全模式临时揭示均为清晰白字，安全模式遮挡标题时仍正常显示隐藏条）。
  - 将「NAI Atelier 默认」预设与「晴空」快捷色块更新为更清爽明亮的清风海蓝（`#0d8bf2`），放轻白天主按钮混黑深度并恢复悬停层次，沿用旧默认晴空蓝（`#0ea5e9`）的本地配置自动平滑同步。
  - 优化强调色前景色阈值，解决蓝色按钮及悬停态出现黑字的问题，统一保持清晰白字。
- 将「漫画创作模式」PS 图层面板收回右侧统一四标签工作台，彻底释放画布横向空间：
  - 移除画布右侧独立外挂的「图层」竖侧栏，改为右侧单一面板顶部的平铺四标签导航（`分镜生图 / AI 整页编排` | `画风设定` | `嵌字` | `图层`），画布恢复最大显示宽度，同时每个标签页（包括完整 PS 图层栈）均独享 100% 满高空间。
  - 在「图层」标签内采用单行紧凑混合模式与不透明度控制栏，点选图层或导入图片图层时保持停留在「图层」标签，方便连续整理层次、调整混合模式与拖拽排序。
- 精修「漫画创作模式」PS 右侧双停靠列布局并修复多项画布交互与视觉细节：
  - **PS 经典右侧双停靠列**：桌面宽屏（`≥1024px`）将「图层」面板升级为画布与属性栏之间的独立满高停靠列（支持一键折叠成 36px PS 竖向图标窄条），属性编辑区与图层列表同步获得 100% 满屏纵向高度，彻底解决 1280×800 屏下上下分栏两头逼仄的问题；图层底栏 6 枚动作按钮对齐为统一尺寸图标组。
  - **修复画布双击气泡原地改字与悬浮条缺陷**：消除 `pointerdown` 指针捕获吞掉双击事件的问题（并加入双击判定兜底），在浏览器中双击正式气泡、气泡点或自由文字均可稳定弹出所见即所得原地输入框；切换「手动逐格 / AI 整页」模式时自动清理跨模式选中态防止悬浮条悬空残留；悬浮气泡条补齐禁止折行与 `-34px` 顶部避让距离，不再压住旋转把手或画格顶点。
  - **顶栏、画布留白与对比度打磨**：气泡工具顶栏 12 款框形改用紧凑微缩弹层防裁切，精简并按模式区分顶栏选择提示；漫画模式 Toast 提示自动下移避开顶栏规格按钮；画布初始适配缩放与底边距给悬浮缩放胶囊留出安全空间；提升左侧前景色块双环对比度、12 款气泡微缩图深色可见性、气泡点占位字、`+ 破格前景块` 按钮与画布角标可读性，并将锁框强度数值贴紧滑块、为引导格摘要输入框补齐可见边框。
- 升级「漫画创作模式（AI 整页模式）」为 **V5 图生图（`img2img`）硬锁分镜引擎**（0 Anlas 像素级锁死任意斜切/多边形分镜）：
  - **纯前端硬锁分镜底图渲染引擎**：新增 `comicLayoutTemplateRenderer`，基于实测验证的黄金配方（纯白/黑底回忆杀格缝 + 粗黑/白边框 + 格内中性浅灰 `#b6b9c0` 与确定性选择性轻颗粒 `±13`，严格跳过纯白 `>246` 与纯黑 `<24`）按单区/双区分辨率渲染底图，直接复用现有 `image-to-image` 管线与 Opus 免费档（默认全彩 `0.85/0.05`、黑白 `0.82/0.04`、含破格 `0.86`，`color_correct=false`、`add_original_image=true`，同时保留一键切回纯文生图开关）。
  - **斜切分镜、黑底回忆杀、出血/画中画/速度线与破格前景块**：在 AI 整页画布全面开放「两点一刀切（`C`）」斜切引导格；右侧新增「白底常规 / 黑底回忆杀」切换、引导格快捷属性（出血格 / 画中画双白黑框 / 预埋放射速度线 / 可选氛围底色）、可选「气泡区自动留白（向格内安全内缩 ≥3% 防贴边）」「手绘草图引导」「拟声词融画」，以及可画布拖拽缩放的「破格前景块」（自动生成带 `out of frame, breaking panel border` 的主体锚点并叠印圆角白外边）。
  - **双区一致性、跨页连载与 V5 `Text:` 语法加固**：双区拆分自动共享一致临时 Seed 并为未写背景的格主锚点注入全页统一环境光照词（`sceneAtmosphere`），杜绝上下半页背景光照割裂；书架「新增一页」同步继承出场角色 DNA（`castCharacterIds`）、格缝风格、锁框模式、统一光照词与可选锁定 Seed；所有含 `Text:` 的提示词统一经 `splitNaiTextPrompt` / `joinNaiTextPrompt` 组装，彻底杜绝后续 Tag（如 `monochrome`）被 V5 误印成画面文字。
- 重构「漫画创作模式」气泡直编与图层系统，全面对齐 **Photoshop 所见即所得操作体验**：
  - **画布直显气泡 + PS 自由变换框 + 原地输入台词**：废除盲猜式的橙色圆点气泡锚点，无论是正式矢量气泡还是手动/AI 空间锚点中的「气泡点」，均直接在漫画画布上实时渲染 FramePlanner2 真实日漫气泡；单击弹出 8 方向自由变换控制点、顶部旋转把手、尾巴指向拖点与上下文悬浮快捷工具条（12 款框形微缩选择弹层、横/竖排切换、尾巴开关、字号 `A-/A+`、一键转正式矢量气泡、复制与删除），双击直接在气泡内部按同字体、同排向所见即所得编辑台词；锚点属性卡同步升级为 12 款形状微缩图格。
  - **常驻仿 Photoshop 完整图层栈系统**：右侧工作台改为 PS 经典上下分栏（可拖拽分隔条调高、一键折叠），下半区常驻完整图层面板，彻底替换旧版 4 大硬编码分类行；支持分镜底图、多张独立手绘图层、导入外部图片图层（网点/特效/叠加图）、每个独立气泡/文字/贴纸与图层组文件夹，配备实时视觉缩略图、拖拽排序（上/下/拖入组）、每层独立不透明度（0–100%）与 9 种 PS 混合模式（正常 / 正片叠底 / 滤色 / 叠加 / 变暗 / 变亮 / 柔光 / 强光 / 差值）、组属性级联、双击改名、复制/向下合并/删除；画布实时渲染与 PNG 导出 100% 严格按图层栈顺序与混合模式合成，自动无缝迁移旧草稿并补齐五语翻译。
- 将「漫画创作模式」气泡与字体系统整体替换为**开源专业日漫气泡引擎（FramePlanner2 [MIT]）+ 开源漫画字体本地缓存库**：
  - **12 款 FramePlanner2 专业日漫气泡完整替换**：完整移植开源项目 `jonigata/FramePlanner2`（MIT）的几何算法（零重型外部依赖、SVG 画布预览与导出 PNG 像素级一致），覆盖蓬松对白（默认）、标准椭圆、圆角方框、旁白方框、爆裂吼叫、尖刺震惊、思考云朵（4 颗渐小云朵尾泡）、椭圆独白、锐角多边、意识放射渐变线、手绘延伸单线与心理双线，顶栏与右侧属性栏均升级为真实 SVG 形状微缩预览格（向后兼容旧草稿）。
  - **5 款 SIL OFL 1.1 开源免费商用漫画字体 + 本机字体导入**：本机网关新增 `/api/comic-fonts/*` 接口，在「嵌字·图层」内置 **霞鹜漫黑、得意黑、源暎アンチック（FramePlanner 同款）、霞鹜文楷 Lite、小赖字体** 按需一键下载并缓存至 `local-cache/comic-fonts/`（自动解压 ZIP 发布包、永久离线生效、不膨胀仓库）；同时支持直接导入电脑里的 `.ttf / .otf / .woff2` 漫画字体（即时通过 `FontFace` API 生效于画布与 PNG 导出）。
- 全面升级**「漫画创作模式」六大核心体验与工坊深度融合**：
  - **AI 整页编排三大闭环补齐**：画布参考分镜格支持直接拖拽移动与拉角缩放，AI 编排默认将当前画布参考框位置传给大模型并严格锁定坐标不覆盖；为每格新增英文镜头/景别/光影词（`visualNote`）并在生图时自动注入对应锚点（无锚点格自动补全中点场景锚点）；双区模式支持「单区精修（仅画/重画区 1、区 2、重新拼合）」，每区成图立即保存不因后续取消或失败丢失。
  - **智能气泡识别与可视化校对流程**：重写白泡识别算法——黑白网点漫按墨线闭合边界占比过滤人物白衣/反光/背景留白误检，彩漫放宽米白与带阴影气泡容差；识别后先在画布与右侧弹出可勾选、可改台词的候选校对列表（支持全选 / 仅选有词 / 全不选），点击「确认嵌字」后才正式写入画布。
  - **手绘漫画质感气泡、字体排版与贴纸**：新增 5 套漫画字体预设与长台词自动缩小适配（告别截断）；补齐气泡底色（含一键透明嵌字）、字色、边框色、边框粗细与旋转调节；重绘有机非对称吼叫尖刺、蓬松思考云朵、无接缝弧形弯曲尾巴以及 8 款 G 笔触漫画贴纸（画布预览与 PNG 导出一致）。
  - **高频手动、调参、词库角色与工程复用能力**：手动模式新增「整页生成 / 余下 N 格」一键顺序生图（付费统一一次确认、随时停止保留成果）；画风设定补齐 Seed（支持一键锁上次 Seed）、Steps、CFG Scale、Sampler、Noise Schedule 与 CFG Rescale 微调；出场角色与锚点角色选择器同步接入全量 Danbooru 词库角色检索；新增「个人自定义分镜模板」保存/套用/删除与书架 `.comic.json` 可编辑工程包导出/导入。
  - **工坊液态玻璃、防窥安全模式、五语与移动端适配**：工作台顶栏、竖工具栏、右侧面板与书架弹窗全面接入 `.appearance-panel` 液态玻璃与壁纸透视；全局防窥安全模式正式覆盖漫画画布 SVG 成图与书架/阅读器图片（点击临时揭示、`Esc` 恢复遮挡）；清理界面内部开发术语并补齐繁/英/日/韩五语翻译；手机端画布默认满屏展示，属性面板改为底部抽屉收放。
  - **精修手感打磨**：单格局部重绘自动留底初始 AI 整页原图，提供一键「对比原图 / 恢复原图」；手动模式解除旋转画格一刀切分限制，并支持在画布上通过 `Alt+滚轮` 或格内移图工具滚轮微调格内图片缩放。
- 新增**「漫画创作模式」第四期（两级漫画书架、整话连续阅读、批量打包导出与回收站保护）**：
  - **两级 D1 漫画书架（作品/话 → 页序列表）**：顶栏新增紧凑书架入口（默认自带「速写单页集」并自动迁入已有草稿，离线或未重启后端时无缝降级本地缓存）；支持新建/重命名/删除作品与话、新增页（自动沿用当前话画幅与画风）、复制页、拖拽或按钮调整页序并点击直达编辑。
  - **整话连续阅读与批量打包导出 ZIP**：书架内一键切换「连续条漫」或「单页翻阅（方向键翻页）」沉浸式预览整话所有图层合成效果，随时跳回编辑指定页；支持一键将整话按页序渲染高清 PNG 并打包下载 ZIP。
  - **历史回收站引用保护闭环**：后端 D1 回收站检查新增 `comic` 专属引用来源，已被漫画书架引用的单格原图或整页成品移入回收站时将明确提示「漫画书架仍在引用」并拦截保护，删除对应漫画页或作品后自动释放引用。
- 新增**「漫画创作模式」第三期（纯白气泡自动识别嵌字 + 单格局部重绘）**：
  - **纯本地毫秒级纯白气泡自动识别嵌字**：在 AI 整页成图后点击「自动识别白泡嵌字」，纯前端连通域检测画面内部纯白气泡（自动剔除页面白边与格缝），按最近距离自动匹配剧本气泡锚点台词，以透明无框高清文字层精准贴入 AI 原生绘制的气泡内，支持随时双击改字、拖动微调、换字号与横竖排。
  - **AI 整页框选单格局部重绘**：支持点击引导格号一键对齐或在成图上自由拖拽/缩放红框重绘区，调节重绘强度与聚焦放大（Focused）模式，在重绘区内单独放置和拖拽角色/物件锚点，经统一 Key 池、Opus 额度守卫与后端像素级无缝回贴写回整页（支持 `Ctrl+Z` 一键撤销）。
- 优化「AI 整页」画布裁切保护与右侧出场角色选择器：为整页引导格图层加上画纸边界裁切并扩大越界引导格缓存自愈规则（杜绝引导格溢到画纸外）；将右侧堆砌 12 张角色卡片的出场角色区改为紧凑可搜「选择出场角色」下拉列表与已选精简标签。
- 修复「漫画创作模式」中画布锚点与分镜引导框坐标偏移问题：修正归一化坐标下 `getPanelBoundingBox` 将宽高错误钳为 `1` 导致的第 1 格锚点漂移到第 2 格、旋转中心偏差与默认引导格尺寸异常；同步修复首次进入未自动高亮第 1 格、`createGuidePanelsFromTemplate` 传参顺序及旧缓存自愈。
- 新增**「漫画创作模式」第二期（AI 整页锚点编排与一图成型）**：
  - **AI 剧本分镜自动编排**：复用「创作助手」当前已配置的大模型与角色库外观，在「AI 整页」模式输入剧情与目标格数（3/4/5/6/8 格）并勾选出场角色，即可一键生成整页半透明构图引导区、四类空间锚点（角色 / 空镜道具 / 气泡点 / 特写叠框）与台词规划（不消耗 NovelAI 生图额度、不污染助手会话，兼容未重启旧后端自动回退）。
  - **可视化整页锚点预演与编辑**：主画布直接展示引导格、带名称/台词预览的可拖拽整页锚点，以及双区拆分时的红虚线拼接缝与分辨率预览；右侧支持四类锚点增删改查、显隐引导层、套模板快速重置引导格与「气泡点一键转矢量嵌字」。
  - **自动双区免费出图与无缝拼合**：遵循 V5 实测 12 槽全精甜点 / 24 槽硬上限护栏，支持「自动 / 单区 / 上下双区 / 左右双区」切换；超限时自动拆分为两张 Opus 免费分辨率图片依次生成并在本地无缝拼合为整页高分辨率成品归档至「生成历史」，内置总词防串格、有人格防幽灵克隆合并、黑白网点漫发送副本净色与三选一对白编译，成图后可继续叠加气泡文字、贴纸与手绘并导出 PNG。
- 精修「漫画创作模式」PS 风格 4 列专业工作台视觉与手感：
  - **满高停靠式竖工具栏与动态属性顶栏**：将悬浮短工具条升级为上下贯通停靠的 11 项专业工具竖栏（新增抓手平移 `H`、缩放镜 `Z`、格内移图 `M` 及左下角前景色块，并支持单键快切）；顶栏中央升级为仿 PS 动态工具属性栏（随画笔/橡皮/气泡/贴纸/切分/格内移图实时切换参数），填实顶栏空洞且移除挡画面的悬浮工具浮卡。
  - **点阵绘图桌画布与平铺右侧操作区**：画布底板加入微弱点阵底纹、提高初始自适应缩放并为空格添加左上角 `01 / 02` 分镜角标；右侧工作台放宽至 `416px～440px`，采用平铺式底边强调三标签与极细分割线排版（去除层层套娃边框与五色杂乱药丸，改为统一中性底 + 微色点标识），修复顶部标签裁切下一行操作栏的问题。
- 重构「漫画创作模式」工作台 UI 骨架并修复多项画布与主题体验问题：
  - **四区块清晰骨架**：精简顶栏为「页面标题 + 手动/AI 模式 + 一体化规格/模板摘要胶囊 + 撤销重做 + 导出 PNG」清爽单行；将 8 项分镜与后期工具移至画布左缘悬浮竖条工具坞（画笔/橡皮/贴纸/气泡就近弹出迷你属性卡，不再打断右侧生图栏）；去掉画布底部长文字提示条，仅在右下角保留迷你「吸附 + 缩放 + 适应屏幕」悬浮胶囊；右侧改为固定三标签工作台（「分镜生图」默认直达顶部格号切换条、提示词、锚点与底部生成按钮；「画风设定」收纳可搜索风格串、公共画风词与紧凑 V5/色彩/对白设置；「嵌字·图层」集中管理页面气泡/文字/贴纸与 4 大图层顺序）。
  - **交互与兼容性修复**：修复画布放大后无法滚动到顶部与左侧边缘的问题并新增 `Ctrl+滚轮` 缩放与 `空格+拖拽`/中键平移；修复旋转分镜格顶点与旋转把手脱离画格的问题；修复两点一刀切分沿无限直线误切无关分镜的问题（仅切分实际划过的画格并高亮预览）；补齐 `Delete/Backspace` 快捷键删除、双击画布气泡/文字原地编辑、气泡/贴纸画布拖拽缩放、主画布直接拖拽锚点、画幅自定义宽高、画格边框/底色选择与手机端实验室顶栏「漫画」文字标识；修复深色模式下空间锚点快捷按钮悬停对比度异常并启用 `@` 个人提示词库联想。
- 新增**「漫画创作模式」第一期（分镜画布工作台 + 手动逐格 V5 生图）**：
  - **独立工作台入口与宽松两栏布局**：桌面侧栏「工作区」新增「漫画」入口，手机端在「实验室」顶栏新增直达入口（保持底栏 5 格不变）；采用「顶部整合工具条 + 左侧大面积画布 + 右侧可收起属性与生图面板」两栏设计，兼顾同时停靠创作助手；独立本地自动留稿，绝不改动生图实验室草稿。
  - **交互式分镜画布与后期图层**：内置日漫竖页、跨页横版、竖条漫、方形画幅与 7 种常用分镜模板，支持自由拉框、两点一刀斜切分镜、拖拽四角顶点调斜角、叠框置顶/置底、旋转、边缘与网格吸附、撤销重做；配套图层管理（显隐/锁定/排序）、独立手绘层画笔/橡皮、矢量对白气泡（椭圆/吼叫/思考/旁白方框，可调尾巴指向与横竖排）、自由文字与常用漫画效果贴纸。
  - **手动逐格 V5 生图与实测避坑兜底**：仅启用 NovelAI V5 系列模型（`V5 Full High / Medium` 与 `V5 Curated`），直接复用风格串、角色库、提示词库（`@` 联想）、统一后台单并发队列、多 Key 池与 Opus 免费额度守卫；按单格实际长宽比自动匹配 64 像素对齐的 Opus 免费分辨率生图并裁切填入（支持图内构图缩放平移及历史选图）；内置单格四类空间锚点（角色/空镜道具/气泡/特写叠框）与 12 槽甜点/24 槽硬上限护栏、黑白网点漫发送副本自动净色及防幽灵克隆合并规则。
  - **整页导出与历史归档**：支持将可见图层按原画幅合成导出高清 PNG，并同步归档一份整页成品到「生成历史」（来源标记为漫画）便于回看与收藏。

## 2026-11-21
- 完善拼车等成员网关的流式生图与 2× 独立放大兼容性：
  - **兼容二进制 MsgPack 流式响应**：开启「生成过程预览」走成员网关 `/ai/generate-image-stream` 时，自动识别上游返回的二进制 MsgPack 帧（或 ZIP／原图）并转换为标准 SSE 交付前端与本地记账（同时保留 SSE 网关的实时中间帧透传），并修复流式分支复用同一 Vibe 时未向成员网关附带完整编码数据的问题。
  - **适配独立 2× 放大模型名**：走成员网关调用 `/ai/upscale` 时发送 `nai-diffusion-5-curated`（官方直连维持 `nai-diffusion-5-full`），解决拼车平台因模型名校验返回 422 的问题。
- 修复实验室「参数设置」中「采样器／噪声调度／生成步数／种子」四列在宽屏右侧留出大片空列、且种子占位文字被截断的问题：将全宽「透明背景」开关与角色上限提示移出四列网格，并改用独立容器查询按面板宽度铺满四列（窄屏折为 2×2 或单列）。
- 精简「全局设置」中的冗余与低价值配置项，并默认展开全部实验室模块：
  - **生图与实验室**：移除「实验室模块默认展开」配置卡（四模式全部模块统一默认展开），移除已就地提供或无需关闭的「强制清空种子（始终随机）」与「连续生成与排队」开关（连续生成与排队始终开启），并将「原文框／翻译区高度跟随内容」合并为「提示词框高度跟随内容」并入「生成行为」。
  - **外观、隐私与密钥**：移除易误触的「卡片指针倾斜」及其角度／重量感滑块；桌面端隐藏设置内与侧栏重复的「安全模式（防社死）」主开关（手机端保留）；移除密钥保管箱中「在本机记住当前使用的 API Key」勾选框（默认始终记住当前使用的 Key）。
  - **存储与关于**：电脑端「存储与备份」隐藏不生效的「手机图片缓存」（手机浏览器保留）并移除纯只读「电脑缩略图缓存」；「关于与系统」移除无操作的「本地服务状态」独立卡片。
- 重构「全局设置」分页架构并统一整套视觉规范：
  - **重新划分 9 分类 + 3 组侧栏导航**：按「界面与创作（外观与显示 / 生图与实验室 / 隐私与分享）」「接口与扩展（生图密钥与额度 / 创作助手 / 本地资源与模型 / 同步与网络访问）」「数据与关于（存储与备份 / 关于与系统）」重新归类并更名（原「NovelAI 与 Anlas」更名为「生图密钥与额度」，将应用更新、本地服务状态、桌面启动器与作者开源声明独立为「关于与系统」页；本地词库、反推模型与画师预览图库归并至「本地资源与模型」；酒馆同步、局域网访问与反推 HTTPS 入口归并至「同步与网络访问」；旧入口参数 `maintenance` 保持向后兼容）。
  - **统一设置页视觉与控件体系**：新增共享基元 `SettingsUI`，移除整页外层套娃边框改为平铺磨砂分组卡片；全站统一单一尺寸与主题强调色的滑动开关（替换安全模式、元数据清洗、酒馆同步、拼车队列、搜索 API、破限模式及反推 HTTPS 的异构复选框／绿色异色开关）；统一卡片标题与左侧图标排版、按钮高度圆角与折叠面板样式；压缩设计主题预览卡高度。
  - **修复两项渲染与交互细节**：修复「存储位置 → 默认导出位置」下拉框出现双箭头的问题（同步统一全站设置下拉框），以及切换设置分类时右侧内容区未回到顶部的问题；同步补充五语翻译。
- 优化「反推 HTTPS 入口」设置区块视觉风格：未开启时默认折叠为单行标题＋状态徽标与「展开配置」按钮（不再常驻占用半屏），展开后统一收束进毛玻璃卡片容器、对齐蓝紫主按钮与工坊统一开关样式，并用 Lucide 图标替换原生折叠三角（保留全部校验与配置逻辑）。
- 优化「酒馆同步」设置卡片排版并修复后台扫描状态不自动刷新的问题：
  - 将「酒馆目录」调整为独占整行（完整显示长路径，标题与「已自动检测」徽标单行不折行），下方将「服务连接地址」与「扩展安装路径」等高对齐排布；为「选择目录」「保存目录」「扫描历史」统一补齐胶囊按钮底板样式，并收紧状态列表间距。
  - 当智慧姬或柏宝绘正在后台扫描历史（`historySyncing`）时每 2 秒自动刷新状态，扫描结束后自动恢复按钮并更新最新历史张数，且两者扫描互不互相禁用按钮。
- 适配 **TauriTavern**（桌面原生版酒馆）与智慧姬／柏宝绘联动：
  - **放行本机 Tauri WebView 跨域源**：桌面网关在保留本机回环校验的前提下，放行 `http(s)://tauri.localhost` 与 `tauri://localhost` 的同步接口、Vibe 与封面预检／读取请求。
  - **自动识别 TauriTavern 目录与扩展安装位**：支持自动探测 Windows／macOS／Linux 默认 `com.tauritavern.client` 目录、便携版（`portable.flag`）以及通过 `tauritavern-runtime.json` 迁移的自定义 `data_root`；一键安装与目录导出自动写入 `<userDir>/extensions/npm-bridge/`（原生 SillyTavern 保持 `public/scripts/extensions/third-party/npm-bridge/`）；输入框旁新增系统「选择目录」按钮（支持弹出文件夹选择框自动回填并绑定），同时装有原生 SillyTavern 与 TauriTavern 时支持一键切换。
- 新增 **柏宝绘（`ST-BaiBai-Image`）** 酒馆联动同步支持：
  - **独立开关与共用连接器**：在「全局设置 → 数据与维护」新增独立的「柏宝绘同步」开关，与「智慧姬同步」互不干扰；共用同一 SillyTavern 连接器扩展（`npm-bridge`，自动检测已启用的智慧姬、柏宝绘或两者同时使用）与酒馆根目录绑定。
  - **风格串、封面与 Vibe 互通**：工坊风格串列表支持独立勾选待同步至柏宝绘的 V4.5／V5 风格串（双开时支持在同步工具栏快捷切换目标），互通画师串正文、正面质量词、负面词、封面（`柏宝绘_画师串` 目录）以及 Vibe 编码与扁平分组映射。
  - **写回保护与刷新提示**：适配柏宝绘前端内存缓存机制，自动后台同步对柏宝绘保持只读接收；仅在酒馆连接器手动点击「立即同步」时写回配置，校验落盘回执并明确提示刷新酒馆页面生效。
  - **生图历史零拷贝接入**：自动索引酒馆 `user/images/柏宝绘_<角色名>/`（排除画师串封面目录）及旧 `user/files/bbi_*` 原图，融合 PNG 隐写元数据与柏宝绘侧写 JSON（覆盖 JPEG 转码参数与角色来源名）。
- 全面修复并适配最新版智慧姬（`st-chatu8 v3.2.1`）联动同步：
  - **支持 V5 Medium 导出**：风格串导出白名单同步放行 `nai-diffusion-5-full-medium`（含重绘变体）。
  - **酒馆路径持久化与多用户目录兼容**：一键安装扩展或手动保存 SillyTavern 目录后自动持久化并立即绑定（支持从子目录反推根目录，兼容自定义酒馆用户目录），并在设置面板实时展示目录连接状态、关联数量、上次同步时间与「扫描历史」入口。
  - **历史元数据升级**：复用公共 PNG／隐写（`stealth_pngcomp`）解析器，同步还原模型名（`Source` → `model`）与 `noiseSchedule`。
  - **适配 `st-chatu8 v3.2.1` 弹窗与清理规则**：修正「有配图」筛选按钮误注入 Vibe／Vibe 组弹窗的问题（仅注入 `.st-chatu8-preset-viz-container` 预设弹窗）；上传的封面与 Vibe 文件名对齐配置 ID（满足新版 `deleteConfigImage` 路径安全校验，在酒馆删预设时自动清理磁盘文件）；支持解析 base64／dataURL 编码的 Vibe 配置文本。
  - **减少切窗同步卡顿**：为 `window.focus` 自动同步增加 30 秒节流，无本地变更时不再强制全量重刷酒馆 `settings.json`，并按文件时间戳缓存未变动 Vibe 的解析结果与哈希。
- 优化 Key 池序号标识与侧栏当前轮换反馈：按密钥保管箱上下顺序为已入池密钥稳定编号（`#1`、`#2`…），侧栏与资源详情的 Key 池角标改为实时显示当前激活密钥序号（如 `池 #1`、`池 #2`），并同步在密钥保管箱卡片、悬停提示与展开成员列表标注对应序号。
- 优化实验室生成按钮左侧进度胶囊：保存阶段不再把 `a/b` 计数临时替换为「正在保存…」（手机底栏选项同步保持 `a/b` 计数），避免与主按钮的「正在保存…」重复且不再瞬间撑宽跳动。
- 修复生成历史中因提示词库自动文本匹配关联导致废图无法移入回收站的问题：
  - 放开纯提示词库文本关联的删除拦截，仅保留对实际用作封面的图片保护；移入回收站后该图即时退出提示词库关联列表，从回收站恢复时自动还原，永久删除时清理关联记录。
  - 当历史图因用作提示词库、风格串或角色封面而被跳过时，预览确认与操作提示改为明确列出具体引用条目名称（如「已被用作封面（提示词库「…」）」）。
- 修复实验室每次出图刚保存完成后，按钮短暂闪现禁用态「此 Key 正在生成」的问题：本页后台任务在完全收尾前不再提前切回空闲态，且任务结束时立即丢弃生图期间的旧队列快照并补查最新队列状态，不再把本页刚结束的任务误判为外部占用（真正的跨标签页／跨设备占用仍准确提示）。
- 细化蓝色生成主按钮的实时准备子阶段与零延迟推送：
  - 后端任务在 `preparing`／`awaiting_confirmation`／`generating`／`paused`／`waiting` 阶段切换及子阶段变更时立即推送给前端，不再等待最多 1 秒的定时轮询，实时计时与阶段文案更跟手。
  - 在准备阶段细分真实动作：触发 Key 池发车前联网查额度时显示 `轮询密钥额度…`，单 Key 批内核实额度时显示 `核实额度中…`，图片编辑处理底图／蒙版时显示 `处理参考图中…`（走干净缓存秒发车与出图后后台静默刷新仍不打扰按钮）。
- 修复拼车成员网关／中转在非流式生图时，蓝色生成按钮误显示「云端排队中…」且吞掉扫光动效与实时计时的问题：仅在真实「公共队列」（非 `proxy` 中转）排队时才显示云端排队状态并暂停计时；中转／拼车网关等待响应期间统一按正常生成展示 `生成中… 3.4s` 并恢复扫光动效。
- 优化实验室预览区与底部生成控制栏的 UI 布局及实时状态展示：
  - 移除预览框右下角冗余孤立的「手动上传封面」悬浮圆钮，保持画布右下留白干净（封面上传保留在卡片信息编辑，预览右上角继续保留「设为封面」）。
  - 重整底部生成栏：桌面端蓝色主按钮严格居中对齐上方 `1/N · 耗时` 中轴，右侧「生成选项 `∨`」补回与左侧一致的边框／毛玻璃底板、高度与圆角；左侧进度＋暂停胶囊改为仅在活动／排队／暂停时按需出现（空闲或完成后彻底隐藏，不再常驻禁用的 `1/1 ⏸` 并去掉重复图片图标）；默认单张省略冗余的「1 张」。
  - 蓝色生成主按钮改为按真实生命周期精准展示阶段与实时秒表：`准备中…` → `排队中`／`云端排队` → `生成中… 3.4s`／`采样 14 / 28 · 3.4s` → `正在保存…` → `等待下一张…`／`等待确认费用`／`暂停中…`／`已暂停`／`正在停止…`，生成期间主按钮专注展示状态防误触，中途追加任务统一从右侧「生成选项 `∨`」进入。
- 优化 Key 池轮询时机为「出图后后台异步刷新，按下生成零阻塞秒发车」：
  - 每张图生成完成后，桌面网关立即在后台静默刷新刚用过的密钥（并顺带更新超过 5 分钟未刷新的池成员），充分利用看图间隙完成额度更新，不阻塞图片展示与下次发车。
  - 按下「生成」时前后端均优先复用干净缓存直接选 Key 发车（即使看图超过 60 秒或池内有副 Key 曾失败也不再卡住；批内若上一张 Key 仍在后台刷新则直接切到另一把干净的 Key 并行完成刷新）。
  - 仅在冷启动完全无缓存、缓存显示全池耗尽，或候选最高余额进入 `≤ 1%` 低额警戒区时，才在发车前强制同步核实一次实时额度，兼顾秒发车与绝不误扣 Anlas。

## 2026-11-20
- 新增「出口生图用时」显示，并优化生图前的轮询与网关查询耗时：
  - **精确记录出口耗时**：仅统计桌面网关将请求发往对应出口（官方或拼车网关）到完整收到最终图片这一阶段（不含点击前轮询、张间间隔与本地历史保存），持久化随历史保存，并在实验室（文生图／图片编辑）预览底栏、实验室大图、生成历史大图标题栏与 Roll 串详情／大图中常驻显示（如 `6.4s`）。
  - **消除按下生成到发车前的轮询卡顿**：Key 池在缓存有效（60 秒内）且存在可用 Opus 密钥时直接零阻塞起步，不再先卡住等全池联网刷新；单 Key 批内核实费用不再请求 `/api/me/quota`，Key 池对拼车静态配额上限改为 10 分钟缓存并合并前后端同 Key 在途订阅查询，同时在每张保存后不再并发强刷全池，明显减少成员网关上的额外等待与请求拥堵。
- 修复 Roll 串等批量生图过程中 Key 池不会批内轮询的问题：
  - 后台批量任务（Roll 串一轮多张、实验室多张连出等）现在在**每一张生图前**都会刷新刚用过密钥的真实剩余额度并按满圈率重新选 Key，不再整批锁死在发起时的单把 Key；结算、网关路由与公共队列均准确归属实际出图的 Key，全池耗尽或需付费时批内立即停止（已生成的图片保留保存）。
  - 取消前端选 Key 的 1% 满圈率黏性防抖，改为严格按满圈率优先，同满圈率且同绝对剩余时主动轮换避开刚用过的 Key；每张成图保存后同步刷新池内额度，侧栏可实时看到各把 Key 均匀下降。
- 新增「Key 池自动轮询」机制（单并发顺序出图、满圈率优先）：
  - 在「全局设置 → NovelAI 与 Anlas」的密钥保管箱中，可将多把非按次密钥勾选入池并开启总开关（一键开启默认纳入全部非按次密钥；按次渠道不参与），配置同步保存于本地数据库并在删除密钥时自动清理。
  - **满圈率优先调度**：优先选用已满额或最接近各自额度上限（官方 `100%`／拼车成员个人上限）的密钥，避免满额空转浪费回血；满圈率差值在 `1%` 以内时保持当前密钥不频繁抖动，平局优先绝对剩余更高者，自动跳过过期、非 Opus、冷却中或已耗尽的密钥。
  - **费用安全红线**：全池 Opus 额度耗尽、无可用密钥，或当前参数本身需要消耗 Anlas 时，**直接停止并明确提示**，绝不静默切 Key 扣费；文生图、编辑模式、创作助手生图、Roll 串（连续 Roll 自动在池内接力直至全池达标停止）、画师样张与提示词库封面全链路一致生效。
  - 侧栏与资源详情在开启 Key 池时展示 `池 N` 角标及池内各密钥额度概览；点击「使用」切换到池外密钥时自动关闭 Key 池，避免违背手动选择。
- 额度命名统一为「Opus 额度」，并跨渠道支持预计回满时间：
  - 官方直连与成员网关的侧栏、手机底栏、设置与提示文案统一叫「Opus 额度」（与 NovelAI 官方 `Opus Usage Limit` 对齐），不再拆分为「Opus 限额」与「成员额度」；来源差异仍在详情与悬停说明中保留。
  - 侧栏第二行在未满额时紧凑显示预计回满耗时（如 `≈320 张 · 1天4小时后满`），满额时保持干净的 `≈433 张`；悬停与设置／手机详情展开预计回满时刻与每日恢复速率。
  - 按渠道精确适配：`novelai-shared-gateway` 拼车成员网关直接读取 `/api/me/quota` 返回的精确 `v5FullRefillSeconds`、`v5RefillPerDay` 与 `v5RefillLimited`（受限时明确提示「恢复受限」）；官方直连按 100% 上限与 `timeUntilNextPercent` 线性估算并在超过 100% 时说明暂停自动恢复；不支持 `/api/me/quota` 的普通第三方网关不盲猜个人上限与回满时间；按次渠道继续隐藏额度区。
- 拼车成员网关（`novelai-shared-gateway`）的额度圆环与点数体验对齐真实分配：
  - 额度圆环按分配上限显示满圈：自动并行探测成员网关的 `/api/me/quota` 获取个人配额上限（如 4 人车 `25.0%`），圆环以该上限作为满圈（100%）并据此判定低额预警，圆环中间的数字、悬停说明与可生成张数估算仍保留真实剩余百分比（如 `25.0%`）；官方直连与不支持该接口的网关无感回退 `100%`。
  - 网关独立管理点数时不再默认显示 `1666` 本地预算：识别成员网关返回独立成员钱包后，侧栏、手机底栏／Dock、设置与生图预算检查直接使用网关返回的可用点数，隐藏手动 `1666` 本地预算输入框与「恢复 1666」按钮；官方账号与普通第三方网关维持原样。
- 连续 Roll 更稳妥了：任何一轮失败、取消、未确认费用、记录容量将满、切换记录或关闭 Roll 页面都会立即停下，只汇总提示一次，不再整夜逐轮弹窗或攒下空轮；启动前先检查记录容量，标准权限每轮仍需确认费用，完全访问沿用已授权费用。停止原因留给助手核对，刷新后不续跑；助手在只读权限下也能叫停。
- 画师库、角色库与实验室顶栏进一步去噪与防抖：
  - 画师库的 `V4.5 / V5 Full` 样张模型切换移入「筛选画师」弹层顶部（电脑与手机共用，不计入筛选数字角标，重置筛选也不改变当前模型），顶栏只保留纯粹的 `[分组] [筛选] [搜索框] [随机选画师] [设置]`。
  - 彻底移除画师库与角色库顶栏下方的全宽随机提示长横条（`GalleryActiveStateBanner`），「返回完整目录」落于随机结果最下方与筛选弹层；实验室「补充自建样张」全宽蓝条同步改为紧凑短胶囊。
  - 选中卡片时顶栏不再突然蹦出「设置分组（`📁+`）」按钮顶动布局：画师库与角色库将「设置分组」并入底部已选操作胶囊（与复制、导入实验室并排），Roll 选画师弹窗改为常驻按钮（未选中时禁用），点卡片时顶栏纹丝不动。
- 生成历史顶栏去掉突兀的「管理」按钮文字，与全站彻底对齐：桌面端把高频的「多选」直接提到搜索框右侧第一位（与风格串、收藏库、Roll 串一致），原「⋮ 管理」统一改为纯图标 `⋮`（更多操作），里面只保留按时间／数量清理与全部移入回收站；手机端 `⋮` 仍同时包含批量选择与清理项。
- 顶栏结果计数移入搜索框尾部：带搜索框的 12 个列表与图库页面（风格串、收藏库、提示词库、管理片段、组合库、画师库、角色库、Roll 串、生成历史、AITag、法典、Danbooru）不再在按钮之间插放孤立的竖排分数，改为以柔和单行数字（如 `120 / 2.4k`）嵌在搜索框内部最右端，点击仍聚焦搜索输入；回收站与 Pixiv 等无常驻搜索框的顶栏维持原位。
- 全站列表与图库顶栏改为「以搜索框为界，左看右管」：风格串、收藏库、提示词库、画师库、角色库、Roll 串、生成历史、AITag、法典、Danbooru 统一把筛选、翻页及范围切换收拢到搜索框左侧（负责「怎么看」），右侧专注保留多选、新建、抽卡、设置与更多操作（负责「管理与执行」）；筛选激活数量改用右上角标，增减条件时按钮宽度不再变化、搜索框左缘保持稳定不抖动。
- 统一全站各页面的顶栏设计与交互：
  - **共用控件与玻璃主题**：全站「更多」图标统一为竖三点，并修复移动端与玻璃主题下触发器底板缺失的问题；搜索框原生支持内嵌加载指示器，列表刷新时计数徽标不再左右跳动；筛选按钮在仅图标模式下也会保留已激活计数角标；页签与切换组统一收拢到共用分段控件并支持方向键切换；玻璃主题下的次级状态条自动对齐圆角与左右边距；侧栏停靠挤压顶栏宽度时，文字标签按容器宽度自动收敛为图标。
  - **提示词库与实验室**：提示词库浏览页把「图片反推 Tag」和「AI 提取分类」收进「更多操作」（桌面和手机两端一致可达），移除固定宽度占位，筛选按钮回归标准中性状态与计数显示；实验室顶栏右侧把「重置当前模式」移入「更多操作」并按功能用分割线分组，「保存」改用保存色阶，「Tag 辅助」改用标准激活态。
  - **列表与图库页面**：风格串列表和 AITag 改用共用筛选弹层组件；收藏库恢复移动端分类抽屉入口，桌面排序并入筛选面板（不计入筛选数、重置筛选不重置排序），移动端多选补上「批量添加标签」；画师库、Roll 串与创作足迹切换控件统一为标准分段控件与按钮，多选工具条顺序与样式对齐；法典移动端保留书本图标并将目录按钮移至左侧来源旁；创作足迹去掉无交互装饰图标，手机端改为「返回生成历史」。
- Roll 串画风记录保存失败的问题修好了：保存时会把逐轮重复的来源串列表先合并成一份记录级集合，一条 21 轮、两千多个来源串的记录从 2.06 MB 压到 0.30 MB，不再撞上本地数据库单条 2.1 MB 的硬上限；旧记录在下一次保存时自动变瘦，不需要手动迁移或重建。真正到上限时给的是中文说明，不再把 D1 的 `string or blob too big` 原样抛到界面上。
- 创作助手现在能读到真实点数：新增「读取点数与 Opus 额度」，读侧栏 Anlas 行右侧那个官方账号点数（订阅赠送 + Paid）和 Opus 免费限额百分比；读项目设置时也一并带上。此前助手只能看到 Opus 百分比、看不到点数，常把本地预算（那串不随扣费递减的记账数字）当成官方余额。
- 创作助手可以连续 Roll 了：新增「连续 Roll 串」，一次启动后由 Roll 页面在后台逐轮抽取、生成、等本批结束再进入下一轮，直到 Opus 额度降到指定百分比、点数降到指定值或达到轮数上限，随时可停。助手不再需要靠一条条回复去催下一轮，也不再因为「不主动创建后续任务」而拒绝整夜连续消耗。
- 单次助手任务的上限从 64 轮放宽到 512 轮，并可配置总时长（默认 12 小时）兜底；长时间无人值守任务不会在半夜因为轮次用尽自行停下，真到时长上限时会说明原因并提示发送「继续」。
- 助手提示词补上例外：用户明确要求连续、整夜或无人值守推进同一目标时，用页面后台的等待式连续能力属于本次授权范围内，不算「自行创建后续任务」，也不要求用户每轮点「继续处理」。
- 「屏蔽」不再需要靠脑补确认：已屏蔽的画师，封面左上那颗屏蔽钮会常驻红色实底（和已收藏的玫红爱心同级），不用悬停、也不用切到「已屏蔽」筛选就能一眼看出这位不参与 Roll；屏蔽与取消屏蔽各给一句结果提示。同时点「屏蔽」会顺手把这位画师从收藏里摘掉，也就是真正意义上的「从收藏改成屏蔽」——两份名单不再并存，已屏蔽的画师不会继续带着偏好的抽中倍率与保底参与 Roll。只做单向：取消屏蔽不会替你把爱心加回来。画师库卡片、Roll 画师弹窗和提示词库的画师资料窗三处入口一致。
- 画师使用统计恢复：本地部署时读取 Tag 词库的请求用了只有 Node 认、Worker 运行时不认的重定向策略，词库在真正发请求前就失败，画师目录的「按使用次数排序／已用／未用筛选」一直停在上次的数据上，画师目录和 Roll 串画师选择里的使用次数都不再增长，每次保存历史或新建条目还会在日志里刷一屏错误。现在改为 Worker 支持的做法：不跟随重定向，真被重定向就按词库读取失败处理，不再把网页落地页当成词库解析。
- 项目里 4 处「主按钮 + 下拉箭头」拼成的分裂按钮，改成主按钮与副操作分离：Roll 串的「再 Roll 一轮」、角色库的「随机抽卡」、灵感库的「导入实验室」旁边现在是一个独立的小图标按钮，中间留出间距；主按钮不再被切掉右侧一角，设置也不再和主操作共用热区，点错位置的几率降下来。三处副操作图标统一成齿轮，「生成」旁边保留箭头——它展开的是选项菜单而不是设置。
- 实验室参数区的采样器／噪声调度／步数／种子四个控件现在能排满一行：把自动换行的最小列宽从 10rem 收到 7.5rem。之前加进「噪声调度」后变成四项，第三项（种子）被挤到下一行、右边留出半行空白；面板更窄时仍会自动退成 3 列或 2 列。
- Roll 串候选详情页标题栏的三个按钮（存为风格串／送往实验室／固定画师新建记录）不再用绿、蓝实心方块，改成和其它图库详情页一致的透明线条图标；已经存成风格串时用品牌色线条区分开「可以保存」和「打开已存的风格串」。
- 修掉「图片悬浮按钮下载生成信息（JSON）」开了却仍然下 PNG 的问题：现在只要开关是 JSON，那颗下载按钮就只导出 `.json`，不再悄悄回退成图片；导出内容会先从 PNG 自带的 NovelAI 元数据里取（iTXt 的 Comment／Description，以及 Alpha 最低位隐藏位），页面快照没有时也照样能拿到 prompt、负面与参数，并额外附上原始 `metadata` 串。
- 设置 → 隐私 → 图片元数据清洗里新增开关「图片悬浮按钮下载生成信息（JSON）」：开启后，图片上那颗下载按钮不再保存原图，而是导出与图片同名的 JSON，含 prompt、负面提示词和生成参数；图片本身没有生成信息时（Pixiv／Danbooru 的站外图、只有画面的收藏图）仍下载原图，不会导出空文件。
- 角色卡的按钮按「作用对象」重新分层：反推 Tag 从角色卡头部移到「角色提示词」字段工具栏，和全局正面提示词同一套（只作用于正向；「角色负面提示词」保持自己的使用／收录／清空，负面不放反推，因为模型只反推正向）；角色卡头部的「更多」菜单拆掉，保存到角色库、上移、下移全部提为常驻图标；「从角色库引用」与正向的「使用提示词」合并成一个「从库取用」入口，打开统一的提示词库选择器——角色本来就是库里的组合，选中即整套写入当前角色，「随机搭配」收在这个弹层里。随之退场的是原来的角色库引用弹窗及其搜索、空态、加载态。

## 2026-11-19
- 创作助手的「反推图片 Tag」在动手前先查反推模型状态：模型没下载、正在下载或下载已暂停时，直接告诉你去反推面板右上角「反推模型」里下载／继续下载，不再只回一句笼统的失败原因；助手传了别的模型 id 时会明说不能切换，而不是等接口回 409。
- 补齐 5 条此前漏登记的界面译文：创作足迹加载中的「正在读取创作记录…」、Pixiv／Danbooru 反推按钮的悬停说明、生成历史的搜索占位「搜索标题、提示词或标签」与无障碍名「搜索历史」、筛选按钮的「筛选历史 · N」；切成英文、日文、韩文或繁中后这些位置不再露出简体中文。
- 反推窗口不再只有「追加」和「送往实验室」两个含糊的去处：识别完成后底部固定有「复制 N 个 Tag」，外部图库那两颗跨页按钮拆成点名落点的「加进全局正面提示词」与「加进角色提示词」——前者只在原有全局正面提示词后面追加，后者优先写进空白的角色槽、角色都已有内容时新增一位，都不会覆盖你已经写好的提示词；从实验室的全局正面字段或角色行进来时不再出现这两颗跨页按钮，主按钮就是那一栏本身，不会再被带去别的页面。原来蓝色实心的是「送往实验室」、真正要追加的那颗反而是灰的，现在主按钮成为蓝色，跳页动作退为次要点。
- 反推模型的下载、使用、删除按钮改成三列固定列宽：「使用」「删除」在每行同一位置，未下载的模型在最左多一格「下载」；「使用中」不再被挤成两行。
- 角色卡的「粘贴反推」不再自己弹缩略图，改为打开与 Pixiv、Danbooru、实验室、提示词库同一个「识别图片 Tag」页面：选图、识别、勾选后追加到当前角色，角色卡上不再残留参考图。反推模型的切换、下载与删除收在页面右上角「反推模型」按钮里，不占左侧说明和参数区；未下载模型时会提示先下载，取图入口禁用。
- 角色卡头部不再只有一个「…」：从角色库引用、粘贴反推改成常驻图标，和启用勾选、角色名排在同一行，更多菜单只留保存到角色库与上移／下移。
- 提示词工具栏新增「校对 Tag」（魔法棒旁边的拼写检查图标）：按词库把写错的 Tag 校正成标准写法（大小写、下划线、拼错的字母），词库没有的词原样保留、中文写的自然语言不翻译，中文标点统一换成英文逗号。规则在本地完成，不调模型、不花钱；结果直接覆盖并可撤销，旁边「改动 N」逐条列出每个词从什么写法改成了什么写法。
- Pixiv 顶栏高度终于和其它图库对齐：上一轮只改了高度下限不够，真正的原因是它用纵向排布，计数徽标被挤成主行之上的独立一行、多占 12px；徽标现在回到主行内部，顶栏与 AITag、Danbooru 齐平。Danbooru 详情的「复制原站 Tag」「原站 Tag 送往实验室」从白底描边文字按钮改成和其它图片操作一样的透明线条图标，一个详情页里不再同时出现两种按钮样式。
- 生成历史顶栏按「看什么／做什么」重新分排：翻页回到筛选右侧，和搜索、筛选同属浏览控件；右侧只留新图提醒、回收站和管理，跳页不再夹在目的地与操作之间。
- Danbooru 作品详情补上「用作底图」（图生图／局部重绘／扩图）和「反推 Tag」两个操作，和 Pixiv 详情一致：图片可以直接当底图送去实验室，也可以用本地模型识别一遍 Tag 再复制。原站 Tag 仍是正文主体，复制与送往实验室的用法不变。
- Pixiv 图库顶栏不再比其它图库高出一截：原来它按全局顶栏高度（紧凑 52 / 标准 56 / 宽松 60px）撑开，现在和其它页面一样由 40px 控件决定高度。Pixiv 作品详情的作者名移到图片下方那一行左端，右侧并排三个操作——原站收藏、用作底图（图生图／局部重绘／扩图）、反推 Tag（本地模型识别，结果复制到剪贴板）；原来那一行只挂着一个收藏按钮、左边全空。
- 其余图库详情页不再残留实心色块：Pixiv 详情的「收藏到 Pixiv」、灵感库详情里管理收藏夹的图标按钮都改成透明底的线条图标，已收藏时只用玫红线条表示状态。至此 Pixiv、Danbooru、法典、灵感库、AITag 五个详情页的操作按钮是同一套——内容区走透明线条，一屏里只让页面唯一的主操作拿实心色。
- AITag 作品详情的操作按钮统一成「透明底＋线条图标」：图片上那三个绿／蓝／紫实心方块改成灰线条（只有「保存到风格串」保留绿色线条），标题右上的批量保存也去掉色块，一屏里不再出现一排并列的「主操作」；「aitag 原页／Pixiv 原页」两个整条大按钮缩成标题下方作品编号旁边的小链接，首屏不再被按钮占掉一行。法典详情页的同一组按钮同步收敛。
- 生成历史的「回收站」从「管理」菜单移到顶栏，电脑和手机都直接可见；管理菜单只留批量选择与清理，日常查看回收站不再和「全部移入回收站」等破坏性操作挤在同一层。顶栏右侧与左侧徽标重复的「N 张」已去掉，数量只在左侧显示一次。
- AI 协作规则增加并行会话条款：同时开多个对话改同一工作区时，每个对话只提交自己涉及的文件，不提交、不回滚、不顺手修改其他对话未提交的改动；工作区里出现本次任务之外的改动属于其他对话正在进行的工作，构建或测试因它们失败时只如实报告，不动别人的代码。
- 实验室「角色专属提示词」的构图开关改叫「自动构图」：它按下时本来就是关掉手动坐标、把站位交给 AI，名称和实际行为对上，也不再和旁边的「定位」混成一对看不出差别的词；目录模式的同一开关一并改名。
- 提示词写错时不再只剩「NovelAI HTTP 400」或 [object Object]：NovelAI 放在数组／对象里的报错原因会展开成可读文本（具体字段与语法问题），界面和助手的失败回执都能看到，方便针对性修改。

## 2026-11-18
- AITag 在「未保存」筛选下、于详情里保存作品后，列表不再整体上移：作品移出列表时把居中锚点交给同一列的下一张，详情关闭、列表恢复全宽后它仍停在视口中央。
- 打开右侧详情不再让列表列数来回跳：AITag、法典、Danbooru、收藏库、提示词库、Pixiv 的详情打开期间冻结列宽采样，关闭后按真实宽度收敛，列表不再 5 列→4 列→5 列重排两次；窗口真正变窄时仍照常减少列数。
- 生成历史新增独立回收站：单张、多选、清空与按时间／数量整理改为可恢复移入，原图、Prompt、参数、编辑信息和原生成时间保留；回收站可查看、恢复或另行确认后永久删除，不自动过期。
- 清理前显示真实可移动数量与受保护原因，收藏、提示词库和其他创作引用不会被自动解除；确认后新增引用或资料变化只会减少执行范围，不会增加未经确认的目标。批量操作分别反馈成功、跳过、失败和文件清理警告。
- 批量清理按实际时间或保留数量选取候选，分批核对引用和冻结版本。历史较多时预览更快，收藏和在用原图仍受保护。
- 移入与恢复不改变历史及画师统计；永久删除沿用原删除规则，Key 用量与费用账本保持不变。移入不释放图片空间，永久删除时仍被其他资料使用的原图会保留。
- 回收站保留仍被有效 Roll 串候选使用的原图，避免它被误判为未生成并再次扣费；删除 Roll 记录本身仍不删除生成历史。助手按生成时间筛选回收站并可读取酒馆条目的原图，永久删除确认说明共享原图仍会保留。
- 创作助手的删除／清理同样只移入回收站，新增回收站读取、恢复、永久删除与结果续读；永久删除独立确认并绑定记录版本，旧确认不能删除之后恢复再移入的记录。
- 保存生成历史时从当前工坊的资源目录读取画师词库。尚未安装词库时正常保存原图，词库就绪后可补齐画师统计。
- 浏览器旧历史与回收站迁移保留原件直到服务端逐项确认，不覆盖冲突记录。纯浏览器模式无法完整核实引用时会保护原记录，不放行清理。
- 手机从历史管理进入回收站和清理时，返回只收起当前层并保留原列表位置；回收站操作不再被窄屏顶栏裁切，详情翻图后复制和下载始终作用于当前原图。
- 切换 NovelAI Key 后，旧 Key 迟到的结算不再抑制当前 Key 刷新；同一 Key 的权威结算仍优先于随后一次旧余额查询。
- 测试工具支持显式指定仓库外临时目录、缓存与日志目录，默认测试路径保持兼容。
- 回收站引用检查兼容本地 D1：无引用的历史可正常移入，收藏、创作引用及无法核实的资料仍受保护。
- 实验室「角色专属提示词」的工具行与角色切换去掉整排同款描边胶囊：定位／构图改为无框轻量开关，角色标签去边框、只留选中色底，删除／添加仍保留按钮外壳，层级不再糊在一起。
- 创作足迹热力图的格子与图例改为固定 2px 小圆角，不再随「柔和圆角」预设被放大成圆点。
- 创作足迹首次打开不再先铺一整块「加载中」再露出已读好的 Key 用量：统计未返回时改为同形状的卡片骨架与热力图占位，Key 用量照常先显示，上下不再割裂。
- 风格串编辑页顶栏不再显示当前作品名：返回箭头后直接是模式切换，顶部不再多出一行被截断的串名。
- 电脑端各页顶栏按风格串页的骨架对齐：历史补上搜索框，时间、只看收藏、排序、随机浏览统一收进「筛选」弹层；创作足迹去掉页面标题与刷新按钮；法典去掉刷新图标；画师库、角色库去掉设置按钮前的竖线；提示词库控件间距统一为 8px，「片段／组合」移到搜索右侧；风格串编辑器顶栏留白与其它页面一致。
- 消耗或编码结算后，侧栏余额不再被随后一次较旧的官方余额查询覆盖回旧值；同一次消耗以结算回执为准。
- 两个手机弹层在同一次操作里一起关闭时，不再留下一条无人负责的历史记录（返回键不用多按一次）。
- 补上手机实验室底栏、资源库返回、角色删除等 7 处缺失译文，繁中／英／日／韩界面不再露出中文原词。
- 去掉电脑版「收集模式」按钮上那个很浅的小方框：主题给滑动开关轨道加的 1px 内阴影误套到了按钮文字标签上，现在只作用于真正的开关轨道。
- 手机端的导航重组只留在手机 UI：电脑侧栏恢复 Roll 串与创作足迹入口，骰子／脚印按钮只在窄于 768px 时出现；手机实验室底栏的断点也从 lg 收到 md，768–1023 的电脑窄窗不再长出整条手机底栏。
- 电脑图库缩窗时更早减少一列：列宽下限提到约 200px。实测横版封面在 160px 档仍会被右侧操作钮撑出空白，现在 5→4→3 的整段收缩都没有留白，也不再出现“缩一点就有空白、到临界点才刚好”的过渡。
- 电脑窗口缩窄但还没到手机界面时，图库列数不再死守偏好：每列会被压到约 160px 以下时自动少一列，卡片回到可读宽度，右侧操作钮不再把封面撑出大片空白，瀑布流恢复高低差。
- 手机历史列表去掉封面下方的时间行：卡片只留图片，不再被每张图下面一行日期挤占；桌面悬停仍在图上显示时间。
- 手机资源库面板收成两层：第一层只留画师库／角色库／提示词库／收藏库与「素材浏览」，AITag／法典／Danbooru／Pixiv 点进同一块面板的第二层；面板回到两行，不再把每个外部站摊成一格。
- 创作足迹归入历史：桌面侧栏与手机导航不再单列，改由历史工具栏的脚印图标进入（不加页签）；打开足迹时底栏／侧栏「历史」保持高亮。
- 手机资源库面板去掉 Roll 串：Roll 串改为风格串页顶栏的骰子入口，不进底栏、不加页签；在 Roll 页时底栏「风格串」保持高亮，桌面侧栏也不再单列 Roll 串。
- 手机底部面板打开时，点关闭、点遮罩或点面板空白处不再顺带把面板后面的作品点开；面板里的点击只作用于面板本身。
- 修复手机布局右键打开的作品操作面板点不动：按在面板里的鼠标事件会被作品卡片当成「鼠标回到宽屏」而提前收掉面板；现在卡片忽略从面板冒上来的按下，点行照常执行操作后收起，爱心／勾与宽屏悬停不变。
- 作品操作改为直接使用和其他页面同一块底部面板，去掉外面多套的一层；点选只执行对应操作，不再同时点开作品。
- 手机布局里，鼠标悬停不再把不常驻圆钮铺回封面；右键打开的底部面板可以点到对应操作。
- 手机长按出来的作品操作改成和其他底部面板同一款：圆角面板、拉手、标题、关闭，下面是纵向条目。不再用一条黑底胶囊横在底栏上。
- 电脑上把窗口收成手机界面后，鼠标右键等同手机长按，打开同一条底部操作条；宽屏右键仍是系统菜单。输入框没有可做的操作时也不拦截。
- 手机上的作品操作不再靠悬停：图上只留已收藏的爱心和已保存的勾。列表长按约半秒后，底部展开一行带名称的操作；详情和大图把这些操作放在这一层自己的底栏。电脑仍是移到作品上，在原位置显露。
- 角色工具行理顺关系：左构图组、右槽位组共用等高芯片与图标，只靠色相区分；角色切换页签同步同高，避免一侧空心灰条、一侧厚色块。
- 角色工具行统一短标签同款芯片：「定位／构图／删除／添加」单行不换行；构图改为按下态开关，不再混用勾选框与轻重按钮。
- 角色工具行「AI 自动构图」改为「自动构图」：去掉多余「AI」，窄屏更容易与定位／删／加同一行排开。
- 提示词原文框与翻译区去掉高度把手；默认仍跟随内容增高，关闭跟随后电脑可拖右下角，不再在操作行留 ↕。
- 手机实验室底栏主按钮只留「生成／加入队列」：完整费用与暂停收进「生成选项」，不再截断「消耗…」或常驻暂停格占宽。
- 手机实验室底栏定高单行：生成主按钮不再因费用换行或顶部「0/1」角标被撑高，进度改到旁侧暂停格内。
- 手机实验室生成改贴底整宽底栏：额度折叠格｜短「生成」｜右侧小预览；预览默认收起、点小图展开，不再右下半透明浮动叠在编辑内容上。
- 分类编辑角色工具对齐整段：保存收进「更多」；有角色时构图组含定位与 AI 自动构图；空状态仍保留页头「从角色库引用」新建槽，有角色后引用只在「更多」。

## 2026-11-17
- 实验室角色工具收拢：页头「删除当前｜添加」成对；角色卡只留启用／改名与「更多」；随机搭配并进「从角色库引用」；X／Y 并进角色定位与拖点互相反馈；正词清空等回到提示词标签行。分类编辑同步。
- 整段编辑角色工具行收拢：添加与定位／自动构图同一行（左次要右主操作），不再让「添加角色」单独占一行空栏。
- 实验室整段编辑的角色区改为与分类编辑相同：页头横排切换角色，一次只显示当前角色，不再上下堆叠全部角色卡。
- 实验室角色页工具条重排：添加角色升为主操作；定位与 AI 自动构图改为有角色后的次要构图组，不再挤在右侧同级碎胶囊里。分类编辑角色页同步。
- 实验室可折叠模块改成真正同一块面板：标题不再另铺底／分隔条，输入框与翻译区改为贴在模块面上的薄井，避免展开后「上条下卡」看起来没变化。
- 手机实验室「当前模式」改成左对齐导航标题：去掉胶囊底与居中飘浮，和返回成组，点开仍用底部面板切换四模式。
- 手机实验室顶栏四模式收成「当前模式」一粒按钮，点开底部面板切换；下排分区去掉竖线、字更小更淡，上下层级更分明。电脑仍四段并排。
- 修复实验室翻译区 Tag 排列被撑乱：插入缝误用了手机 44px 触控下限，词与词、权重组之间出现大块空白甚至空行；现恢复为窄空白缝，触控仍可点到缝两侧。
- 手机文件夹选择面板的新建／改名／删除改到标题栏，与关闭按钮并排，不再在列表上方单独占一行。
- 手机点顶栏文件夹图标直接打开底部选择面板：不再经过「文件夹标题 + 路径条」中间步；新建／改名／删除放进该面板，选中或关闭即收起。风格串、画师／角色分组、提示词目录等同构入口一并调整；筛选里嵌入的目录仍用原路径条。
- 手机顶栏不再显示文件夹旁的计数徽标：窄屏本来就挤，数字让位给搜索与操作；电脑仍保留「已加载／总数」竖排徽标。
- 手机资料页的文件夹／分组选择改为主题化底部面板：仍是完整路径列表（全部／未整理／收藏／各目录），不再弹出系统原生下拉；外观跟随主题预设，电脑侧栏目录树不变。
- 手机顶栏取消横滑条与边缘淡出：改为图标精简、一次排开，记录名／目录名／「Roll」等长文案窄屏只留图标（名称进悬停说明），搜索可随剩余宽度收缩，避免控件叠压；多选次要操作收进「更多」。
- 「启动时自动开启安全模式」改为默认关闭：新安装或无本地记录时不再一进应用就进入安全模式；已在本机明确开过该开关的偏好仍会保留。

## 2026-11-16
- Roll 顶栏的「管理记录」浮层删除：新建、重命名、重新加载、删除与旧记录清理都收在左侧记录栏里，顶栏只剩一个记录开关；左栏的刷新同时重载词库与历史，与原来的完整刷新一致。
- 修复 Roll 顶栏记录按钮的两个观感问题：焦点蓝框改为按钮内部的统一 ring（原来用浏览器默认 outline，在记录胶囊里被边缘裁成左右残缺的方框）；「管理记录」不再随左栏展开而消失，收起／展开时工具栏布局保持稳定。
- Roll 顶栏去掉记录名前的「画风记录」标签：它和按钮里的记录名重复，现在只剩「文件夹 + 当前记录名」一个按钮；记录名与数据都没有改动。
- Roll 的记录切换不再出现两套入口：顶栏原来的记录名下拉取消，只留一个「文件夹 + 当前记录名」按钮，点它展开／收起左侧记录导航（手机用同一个按钮打开底部面板）；展开时「管理记录」按钮让位，重命名、新建、重新加载与旧记录清理都在左栏内完成。
- Roll 的记录回收站取消：删除画风记录改为与候选一致的彻底删除，二次确认后直接移除，不再写「已删除」标记；记录里的轮次与候选配方一并消失，历史原图与已保存的风格串仍保留。旧版回收站里被标记删除的记录不再出现在切换列表，只在「管理记录」里保留一个一次性清理项。
- Roll 页的画风记录不再挤在顶栏下拉里：记录名旁的文件夹图标可展开左侧记录导航（默认收起、本端记住偏好），每行显示名称、轮次、候选数与最近更新时间，可搜索、按最近更新／创建时间排序、就地重命名与删除记录；收起时仍是原来的记录名下拉，手机改由记录名按钮打开同一份列表的底部面板，「更多」里重复的记录管理入口取消。
- 「已生成并保存 N 张图片」这类成功提示改为在**除去侧边栏的工作区**里居中，而不是按整个窗口居中——之前被侧边栏挤偏到右侧；手机端工作区本就占满宽度，位置不变。
- 「已生成并保存 N 张图片」这类成功提示回到顶部居中的胶囊位置：它是一条紧凑通知，不横跨页面，上次随「取消横条」一起挪到右下角属于误伤；报错仍然用居中弹窗。
- 修复实验室顶栏白色高光在两端残缺的问题：顶栏与次级模式标签共用一块轮廓底板，但底板被裁成轮廓前先把圆角抹成了直角，内侧 1px 高光只能沿直角绘制、再被轮廓裁掉，于是左右上角出现缺口。现在底板沿用顶栏自身的圆角，高光沿圆角连续走完。
- 页面上的提示条与浮起小卡片全部取消，一律改成居中弹窗：操作失败、画师词库读取失败（可原地重新加载）、批量保存未完成（逐条列出失败原因，可直接重试）、法典读取失败都点「知道了」关闭；读取进度和「正在使用上次成功的数据」并入标题旁的计数行，补图状态改为编辑区里的一行提示，不再浮在页面上。
- 修复删除 Roll 候选时误报「已有画风轮次不可改写」的错误红条：删除候选会把该候选从所属轮次的引用里一起移除，服务端以前把这种收缩当成改写轮次而拒绝保存；现在轮次引用只允许减少，新增或替换仍会被拒绝。
- Roll 页顶栏的「本轮设置」改名为「设置」，面板里分成「本轮」与「记录设置」两组：本轮张数、生成间隔、随机浮动在上，每串人数范围、权重范围、从风格串提取、管理画师与偏好、提示词与生成设置在下，不再让人误以为另有一套全局设置。
- Roll 串不再限制每条记录的候选数量：可以一直抽，界面不再显示「还可 Roll N 个候选」，也不会因为候选攒多了而禁止抽取；不要的候选直接删除即从记录移除，历史原图与已保存风格串仍保留。
- Roll 串不再出现「删不掉候选」：丢弃候选现在真的删除，确认后立即从记录里移除，历史原图与已保存风格串不受影响；记录已有候选时也能改提示词与生成参数，旧图按历史里的候选 ID 归位，不会因为改模板从 Roll 页消失。
- 图上的悬浮圆钮不再常驻彩色：Roll 候选的「存为风格串」、AITag 的「已收录」、图片预览的移除与设为封面、各页面的删除钮，默认统一为黑磨砂＋白图标，只有鼠标移到该钮、键盘聚焦或手指按下时才亮出绿／红／靛蓝；已保存状态改由对勾图标和按钮形状区分。收藏爱心是唯一例外，已收藏仍保持玫红实心，方便一眼看到哪些作品收过。
- 清掉风格串顶栏里一个永远不显示的手机「批量导入」遗留按钮：它所在的容器只在手机出现，按钮自己又限定只在宽屏出现，实际任何宽度都点不到，入口只有「更多」里那一个。桌面「更多操作」与手机「更多」照旧。
- 风格串「批量导入」的图标方向改正：顶栏「更多操作」、手机「更多」和批量导入窗口标题原来用箭头移出文件夹的图形，看着像把图片导出；现在统一为箭头进入文件夹的导入方向。同组的分享包导出、实验室导入保持原样。
- 角色库顶栏不再在下方贴「共 N 张卡片 · 已加载 M 张卡片」：数字改成文件夹按钮旁的小徽标，显示「已加载/总数」，两者相同时只显示总数，超过一千用 k、超过一百万用 M 概略；悬停显示完整数量。其余库页按同一形态随后铺开。
- 顶栏计数统一成目录按钮旁的徽标：风格串、收藏库、提示词库及其浏览区、画师库、角色库、Roll 记录都显示「已加载/总数」（两数相等时只显示单值，千位用 k、百万用 M），顶栏下沿不再有那行文字；悬停可看精确数量，Roll 在没有进行中的轮次时显示候选总数。
- 顶栏计数徽标改成竖排分数：分子在上、分母在下、中间一条细线，比「101/105k」横排更省横向空间，也更像分数；只有一个数字时仍是单个数字。
- 没有文件夹按钮的页面也有同一枚计数：AITag、Danbooru、Pixiv、历史、法典、内容库把顶栏下沿的数量改到工具栏最左边，竖排显示「已加载/总数」，顶栏下沿那行文字随之取消。
- 计数徽标只有单个数字时放大：此前和分数里的分子共用 10px，看着像按钮角上的小角标；现在单值（Roll 候选总数、抽卡位数等）用 12px，与工具栏文字同档，上下两行的分数仍保持紧凑小字。
- Roll 页的数字从记录按钮胶囊里拿出来：之前塞在同一块胶囊内，像按钮自带的角标；现在独立显示在按钮右侧、留出间隔，与其它库页的徽标位置一致。
- 文件夹按钮直接显示当前目录名：风格串、收藏库、提示词库（分类与目录两个开关）、提示词库浏览区、角色库与画师库的分组按钮，现在都是「图标 + 当前文件夹名」，不用展开左栏或悬停才知道自己在哪一层；名称过长时截断，手机仍只留图标。
- 计数去掉底色块：徽标直接透明显示在工具栏上，只留竖排数字与中间那条细线，不再是一块突兀的浅色圆角底。
- 「已完成」状态允许常驻上色：已保存／已收录的翠绿对勾不再等到悬停才亮，和已收藏的玫红爱心一样一眼可见；未保存状态仍是黑磨砂，只在悬停、聚焦或按下时露出动作色。顺带把计数徽标的分数改用预设字号、Roll 记录导航的重命名底板改用统一材质，避免绕过外观审计。
- Roll 的记录按钮不再压一块实心底：展开时只保留箭头翻转，按钮底色交给外层胶囊，和旁边的计数字、搜索框回到同一层轻透玻璃，不再是「胶囊里嵌一块石板」。
- 实验室的反推入口挪进提示词栏：全局正面提示词的输入框工具栏新增「从图片反推」，识别结果直接追加到这一栏，与整理、收藏、复制同排；顶栏那个反推图标取消。角色行原有的「粘贴反推」保持不变，预览图旁的反推当前成图也保留。
- 风格串列表加载时恢复「加载中…」提示：计数改成徽标后这段状态提示被一起删掉了，现在重新出现，加载完成后再显示计数。

## 2026-11-15
- 修复两处既有外观回归：反推来源设置里的命令预览补上内容面板语义，AITag「已收录」状态圆钮的绿色加深到足够对比的色阶。
- 「只看未保存」筛选下收录作品后，瀑布流不再整页跳位：少量删除保留其余卡片所属列，只让同列后续卡片自然上移；被删卡片原本在视口上方时回填滚动位置，当前位置不变。筛选结果大幅缩减、出现新条目或主动改条件时仍按新集合重新分配列。
- AITag 的元数据判定（模型名、提示词、是否使用参考、元数据是否可用）抽成前后端共用的唯一实现，列表下发的筛选结论与详情显示不会再各自演化；新增一致性契约测试，同一份元数据走「直接解析」和「列表结论」两条路径结果必须完全相同。
- AITag 列表不再携带整份图片参数，只下发卡片筛选与展示需要的结论（模型、首图提示词、宽高、参考使用、元数据是否可用），一页体积再降一个量级；模型与画师串筛选、提示词细筛、参考排除、卡片模型徽章和估高全部照常工作。完整参数仍由详情提供，快捷收录首图时若列表未带参数会先取回整组详情再保存，不会存出缺参数的风格串。
- AITag 详情面板的状态轮询改为按作品编号直接取回缓存条目，不再把编号当关键词做全表匹配；缓存统计在极短时间内复用结果，暂停与恢复仍立即刷新；本地提示词检索先按整行首图文本粗筛、命中后才展开参数精筛，离线与本地缓存模式搜提示词明显变快。
- AITag 浏览提速并降低整机卡顿：列表响应不再把同一份首图元数据输出成两个字段（页面体积约减半），也不再回传整组详情全文（平均每条约 144 KB）；卡片的模型徽章与参考类型按图片对象复用解析结果，图片陆续加载时的比例更新合并成一次布局刷新。关键词检索不再逐行扫描整组详情，详情面板按作品编号刷新也不再触发全表详情匹配；提示词检索仍覆盖整组详情。
- 提示词库取用在负面提示框不再「消失」：条目只有正文、没有负面内容或负面专用标记时，负面栏位也会列出它，并原位注明「该条目没有负面内容，将用正文作负面」；取用即把正文写入负面提示词。正面栏位以及带负面内容的条目行为不变。
- 密钥保管箱在服务端恢复后立即重新读取并合流：此前从本地兜底切回服务端时，5 秒内的读取会命中旧快照，降级期间新增的本地条目不能及时迁移，迁移失败后的重试也会被快照吞掉；现在兜底与迁移失败只提供同步展示，下一次读取会重新探测服务端并重试迁移。

## 2026-11-14
- 新增 HTTPS 反代的反推来源设置：在「数据与维护」显式开启精确来源列表，按协议、主机和端口匹配；保留局域网密码与跨站保护，不信任任意转发头，关闭后保留列表。配置读取失败会明确报错并禁止覆盖；页面提供加载提示与重新读取，失败保留草稿。
- AITag 保存到风格串时只同步「精准参考」「氛围参考」两个标签，作品自带的其它标签不再一起带过去；之前已经带入的作品标签不会自动删除，可在风格串的标签管理里手动移除。
- AITag 的精准参考／氛围参考标识现在会随保存进入风格串：保存时把作品使用的这两种参考写成同名风格串标签；没有真实参考槽的串在风格串卡片上用文字徽标显示「精准参考」「氛围参考」，参数里有参考数量时仍显示数量。
- 实验室的文生图、图生图顶栏新增常驻的图片反推入口：点开是一个反推小窗，自行上传、粘贴或拖入图片识别 Danbooru Tag，识别结果追加到当前模式的正面提示词——文生图进全局正面提示词，图生图进该模式自己的提示词草稿，两者互不影响；不会自动拿当前底图或已生成结果去反推。入口位于顶栏工具排最左侧，局部重绘、扩图不提供该入口，窄屏收进「更多操作」。
- README 文末的「一点个人吐槽」整节已移除，连同其它语言 README 指向该节的失效链接一并删除；官方限额与收费仍以应用同步结果和 NovelAI 实际结算为准。

## 2026-11-13
- AITag 保存到风格串时此前新串标签固定为空；现在只带入作品使用的「精准参考」「氛围参考」标识，作品自带的其它标签不同步，原图、提示词与封面不变。
- 被屏蔽的 Tag 胶囊不再在词前放眼睛图标：图标会占宽并把后面的 Tag 整体挤走；现在只保留琥珀色虚线边框、删除线与点击恢复，宽度与原单元一致（带目录资料的词保留同样的右侧留白），排版不再因屏蔽而位移。
- 「记住上次生图设置」现在只作用于实验室：从风格串等入口打开的编辑页不再跨重启恢复上次未保存的修改，只保留本次页面会话内的草稿；已有的风格串持久草稿不会被读取或覆盖。设置开关与说明同步改为实验室范围。
- 删除模式不再改变翻译区的排版：进入后仍保留权重组、权重语法和单元间距，只隐藏权重控件，组内每个词可以逐词标红选择；屏蔽模式也共用同一套渲染，以组为单位选中。两种模式进入前后的单元尺寸、换行与翻译区高度保持一致，只保留 12px 插入占位但不可点击。
- 进入屏蔽或删除模式后翻译区不再突然变紧凑：模式中本来就不显示插入入口，但此前的占位会一并消失，Tag 之间的间距被压缩、一行能挤下更多单元；现在仍渲染与普通模式同宽同高的占位，单元尺寸、间距与换行保持原样，只是不能点击插入。
- 提示词翻译区现在能显示负号和尚未闭合的数值权重：末尾写成 `-0.34::low complexity`、还没补上结尾 `::` 时，此前解析器把它当成普通词，翻译区看不到权重；现在按权重组识别并显示 `-0.34::` 开头，原文没有闭合符号就不伪造，补全 `::` 后照常生效。
- 提示词翻译区的数值权重可以继续减到 0 和负数：解除 0.1 下限，`0.1::tag::` 连点「−」会依次变成 `0::tag::`、`-0.1::tag::`，数值框也能直接输入负号，Shift 微调与「不同权重」比较规则不变。
- 提示词翻译区的「屏蔽」改为和删除一致的操作方式：点右下角琥珀色 EyeOff 按钮先进入屏蔽模式，再在翻译区选择 Tag 或整组，确认「屏蔽 n 个 Tag」后从提示词暂时移出；被屏蔽的 Tag 不再收纳到底部独立区域，而是留在翻译区原来的位置，显示为带删除线的琥珀色虚线胶囊，点击即按原位置恢复。屏蔽模式与删除模式互斥，只读或执行锁定时不可用，撤销或外部带回原文时恢复入口自动消失。

## 2026-11-12
- Tag 补全词库新增「删除词库」按钮：确认后删除本机已生成的词库目录，Tag 补全与搜索暂不可用，可重新「更新词库」或「导入词库」恢复；删除后数量归零、按钮自动禁用，不会删除原图、历史或其他本地资料。局域网手机与独立 Android 共用同一入口，独立 Android 只清理自己的词库构建目录。
- 按次渠道的生成按钮费用改为「按渠道计费」：此前订阅为空时优先显示「费用未知」，按次渠道虽然不弹确认，按钮上仍看不出计费方式；现在按次渠道直接显示按渠道计费，不再出现「费用未知」或 Anlas 数字。
- 设置里的密钥接入方式新增「按次渠道」：填中转地址和 Key 就能生图，工坊不再查询点数与额度，也不扣本地预算、不弹「预算已用尽」、不显示 Anlas 费用估算（改为「按渠道计费」）；侧栏与手机底部的 Anlas／生成额度两行随之隐藏，创作助手按钮随容器变矮自然下移，设置页对应区块显示「该渠道不提供点数与额度」。官方与生图网关的现有行为不变。按次渠道下不再弹任何点数／费用二次确认，直接开始生成；生成张数、排队与进度照常保留。费用以该服务自己的规则为准，工坊不做换算。
- 修掉 nai-roll 门禁里「生成间隔」测试的漏参断言：调整间隔时 `setGenerationInterval` 一直按「Key、秒数、未指定随机浮动」三个参数调用，测试只断言了前两个，Vitest 按参数个数比较判为不匹配，`ChainEditor.workspace` 的「四模式共用当前 Key 的间隔设置」因此变红。断言补上 `undefined`，界面与请求行为不变。
- Tag 补全词库那排按钮修整：导入图标换成向下的「进入本地」图标（原来用了向上的上传箭头，方向与手动导入相反），「词库来源」「导入词库」「更新词库」统一成同一套圆角、内边距、字号与图标尺寸，只有「更新词库」保留主色以区分主操作。
- Tag 补全词库的导入指引写清了要下载哪个文件：设置行下方现在直接说明「打开『词库来源』，在仓库根目录下载 tag.sqlite（约 24 MB）后点『导入词库』」，并附一个可点的「下载直链」，指向词库仓库 `main` 分支的 `tag.sqlite`；「词库来源」按钮的悬停提示也补上「根目录的 tag.sqlite 可手动下载」。此前只提示了文件名，用户在仓库文件列表里仍不知道找哪一个、也没有可复制的地址。
- Tag 补全词库支持手动导入：内置下载线路连不上时，可以打开「词库来源」手动下载 `tag.sqlite`，回到「全局设置 → 数据与维护 → Tag 补全词库」点「导入词库」选择该文件，工坊在本地校验并生成同一套中英词库。上传进度沿用这条设置行的进度条，文件为空、超过 256 MB、不是 SQLite 或生成失败都会就地说明原因，并保留现有词库；导入成功后界面立即可用，不记录上游校验值，下次「更新词库」仍会照常检查官方版本。局域网手机使用电脑同一入口，独立 Android 在手机本地生成。
- Roll 串不再因为「记录太大」拒绝保存：原来单次保存超出 1MB 就返回「Roll 串实验过大，请新建实验」，这条上限已移除，候选与轮次的数量上限本来就决定了记录能装多少内容。膨胀的根源也一起修掉——每 Roll 一轮都会把当时的「来源风格串」整份画师清单复制进轮次快照，选了 2000 条来源串时每轮要复制约 15 万字符，五六轮就撑满上限；现在快照只记来源串 ID，「沿用这轮条件」时再按 ID 从风格串重新提取画师，来源串已被删除会提示并回退完整画师库。进入 Roll 页也不再一次性下载所有记录的候选与轮次：列表只给名称、轮次和候选数，选中记录后才读取完整内容。旧记录里内联了来源清单的轮次照常读取，不改写私人资料。
- Roll 串的生成配置现在也能「强制置空」种子。此前参数面板里的开关在 Roll 里是禁用的，生成时写死使用记录里的固定 Seed；现在沿用全局的「强制清空种子（始终随机）」设置：开启后种子框置空并显示「已强制置空 (随机)」，每张按随机种子提交；关闭后恢复记录模板里的 Seed。在 Roll 的「提示词与生成设置」里切换与全局设置同源，不改写记录、预设或已有候选。
- Roll 串去掉底部生成小框，状态与操作全部回到候选卡：未出图卡片的占位区显示「生成」按钮、本批第 n/总数 张以及排队位置；生成中显示进度与暂停／取消，费用上涨时就地确认；失败信息与重试也显示在这张卡里，不再弹顶部红色横幅。整轮跑完后没有待生成候选时，失败回执退到计数行下的一行小字。队列设置（生成间隔、随机浮动）仍在右上「本轮设置」里。关闭或刷新页面后恢复任务、服务重启后补生成的表现与之前一致，只是不再有小框。
- AITag 卡片左上角的「未收录」图标现在可以直接点：点一下就把首图收进风格串，不打开编辑器、也不跳转页面，成功后圆钮立刻变成绿色的已收录状态并提示「已收录首图到风格串」。首图元数据还没到位时按钮置灰、悬停提示「首图元数据准备中…」；保存中显示转圈并禁用，避免连点重复建串。已收录的绿钮仍然只是状态，不会误触。
- AITag 卡片左上角的「是否已收录到风格串」标识重做：已收录是一个翠绿实底的对勾圆钮，未收录仍是原来的磨砂底图层图标。此前是图层图标右下角再叠一枚 ✓/× 小徽章，两层图形挤在同一个圆钮里，缩到卡片角落只像一团噪点；现在靠颜色和图形各表达一件事，远看也分得清。
- Roll 串的「本轮设置」现在能直接调生成间隔与随机浮动，和实验室生成箭头菜单共用同一份按 Key 保存的队列偏好：一边改了另一边刷新即见，调整只作用于后续请求，暂停期间经过的时间照常计入。连续生成关闭时与实验室一样隐藏这两项；读取失败保留上次已知值，不阻塞本轮设置。
- AITag 作品卡片不用点开详情就能看到模型和参考类型：右下角显示生成模型徽章，作品名上方一行显示「精准参考」「氛围参考」胶囊，位置与样式和风格串页面一致。模型按官方模型名 + 哈希映射成注册表短标签（`V4.5 Full`、`V5 Curated` 这类），不再显示「NovelAI Diffusion V4.5 1229B44F」长名；没有记录模型时徽章不出现。参考胶囊只有文字、不带图标。两者都取自首图元数据（同一作品整组参数一致），首图元数据补齐前不显示、补齐后自动出现。同时去掉作品名下方那串 `#id`、阅读数、收藏数与页数小字，作品名占满整行并垂直居中。
- 磨砂文字遮罩改挂在卡片层，底部不再漏出图片、也不再多出一条黑边：原来遮罩画在叠放的文字栏（caption）里，栏的盒子底边与卡片底边在亚像素上对不齐，最下面一行始终盖不到，图片从底边透出一条亮边。现在遮罩挂在卡片上、底边严格等于卡片底边并再向下 1px（超出的部分由卡片裁掉），遮罩自身的边缘不再压在卡片边界上；底部深度保持原来的 76%，没有加深。实测最后一行由 `(28,34,45)`（比背景亮、肉眼可见）变为 `(50,64,79)`，与上一行 `(45,58,73)` 只差 5 个色阶，且底部不再出现此前用帧内边距时的暗带（那一行曾是 `(26,33,43)`）。
- Roll 串的生成小框现在能跨刷新、跨重启恢复。关闭或刷新页面时不再取消本轮后台任务，而是暂停该 Key 的队列并保留记录；重新打开 Roll 页面会自动接回底部小框，可继续、暂停或取消，已完成的图片不重复。整个应用重启后后台任务已随进程结束，此时小框改为提示「上次生成已中断，还剩 N 张未出图」，点「继续生成剩余」只对没出图的候选重新提交并照常确认费用，也可忽略；已出图的不重复生成。切 Key 仍不授权旧任务。
- 卡片悬停时图片放大的时长从 260ms 改成与卡片抬起一致的 150ms：此前卡片 150ms 就停稳，图片还要再放大 110ms，底部磨砂遮罩下的画面会在卡片停下后继续变化，看着像底部多动了一下。抬起高度、放大比例、缓动曲线与遮罩都没有改动，只是划过一排卡片时图片的收尾更干脆。
- 修正 Roll 串候选卡片在「全图磨砂卡片」开启时画师标签跑到卡片中间的问题：磨砂底栏由横排改成纵排后沿用了卡片自带的横向居中，标签行缩成内容宽度后居中显示，固定画师组人数少、标签短时最明显；非磨砂的图下信息栏一直靠左。现在底栏纵排时统一拉满宽度，标签与标题都从左侧开始，候选卡不再受固定／随机画师或每串人数影响。
- 标题遮罩的圆角改为继承卡片：此前遮罩自己读 `--workspace-card-radius`、与卡片实际圆角在密度/主题下解析出不同值（14px vs 17.6px），底部两角的覆盖范围对不上。改为 `border-radius: inherit` 后三处圆角一致，底部两角不再漏出。

# 更新日志

这里记录 NAI Atelier 独立维护版本的重要功能、修复和维护变更。同一天的记录按时间倒序排列，最新修改在最上方。

## 2026-11-12
- 去掉图库卡片悬浮按钮的背景磨砂（`backdrop-blur`）：卡片上的收藏、下载、翻页、图源徽章等控件原本各自带一层 8px 实时模糊，一屏 60 张卡片叠出上千个合成层。AITag 滚动实测（同一时刻 A/B 对照，页面已加载稳定）帧时间 15.8ms → 12.2ms、帧数 +33%，加载期的差距更大。按钮的 45% 黑底、白边、图标、hover 变深全部保留，安全模式开启时肉眼无差别。覆盖 13 个共用 `IMAGE_CARD_ACTION_CLASS` 的页面（AITag、Danbooru、画师库、角色库、风格串、提示词库、Roll 串、图片灯箱等）与 6 处独立写的角标/箭头；全屏弹窗遮罩的磨砂不受影响。

## 2026-11-11
- 连续生成、Roll 批量与队列新增可选的「随机浮动」间隔：开启后每次生成在设定间隔基础上随机前后浮动（±10%／±20%／±30%／±50%），关闭时完全保持原来的固定间隔。固定节奏容易被上游判定为脚本刷图，浮动只改等待时长，张数、费用、请求内容与重试都不变。设置按 Key 保存，实验室的生成选项里可调，电脑队列、Roll、连续生图与独立 Android 共用同一份。随机值在每次起算时固定一次，刷新状态不会重掷。
- 修掉「官方常量同步」把网络中断误报成官方改版的问题。下载官方 JS 包时，单个包失败会被静默吞成空串，提取器在残缺文本里找不到结构，于是提示「官方改版让部分结构变化，提取器需要跟着更新」——实际只是代理在抖，排查方向被彻底带偏。现在分开归因：有 JS 包下载失败时报「同步被中断：N/M 个 JS 包下载失败，检查网络或代理」，只有全部下载成功、提取仍不命中时才提示官方改版。两种情况都继续沿用上次完整快照，不会把默认值写进快照。
- 成员网关（拼车接入）现在也能出生成过程预览。此前只要 Key 绑定了网关地址，流式请求就被整体降级成普通 ZIP，预览帧一张都不会有；实测这类网关其实提供 `/ai/generate-image-stream`，返回的 `event: intermediate` 与 base64 帧格式和官方一致，于是去掉降级、流式请求改打网关自己的端点（普通生图仍走 `/ai/generate-image`，Medium 参数与参考图缓存改写不变）。开启「生成过程预览」且模型支持时，成员 Key 就能看到逐帧出图。
- 风格串顶栏的「更多操作」入口改用竖排三点，并挪到最右（新建风格串之后），不再夹在收集模式前面。
- 风格串桌面顶栏把低频操作收进「更多操作」：查找相似、分享包、批量导入、智慧姬同步不再各自占位，常驻只剩文件夹、搜索、筛选、多选、收集模式与新建。此前桌面把所有入口平铺成 9 个按钮，搜索框被挤窄；手机端本来就把同一批操作收在「更多」里，这次桌面与它对齐。收集模式这类带状态的开关仍然常驻，避免收起来后看不到「收集中／已暂停」。
- 历史页「第 N / M 页」跳页按钮并进右侧的计数与管理组，不再孤零零悬在筛选区和管理区之间。原先它接在筛选控件后面，而右侧状态组靠 `margin-left: auto` 顶到最右，中间空出一大段，看着像被居中放置。
- 全部列表页的「规模 / 已加载」计数与加载入口统一成一套规则。**顶部固定**：`共 N 条 · 已加载 M 条`（筛选时 `匹配 N 条 · 已加载 M 条`），覆盖风格串、历史、收藏、提示词库与组合、画师库、角色库、法典、Roll 选画师；服务端不给总数的游标页面（Pixiv、Danbooru）只显示 `已加载 M 件`。**跳页移到顶栏**：「跳到第 N 页」原本排在列表末尾，无限滚动下永远被下一批推出视口、等于不可用；历史、AITag、法典三处改为顶栏固定按钮加浮层（首页／输入页码／尾页），手机同用；底部那套表单与重复计数删除。**底部只报进度**：加载中、`加载更多`、`已全部加载` 三态，`继续向下滚动加载更多` 统一成 `加载更多`，重复的「已加载 X / 共 Y」行去掉。法典工具栏里那处重复的「N 条结果」也一并收进顶部计数。
- 修掉玻璃材质下搜索框「磨砂不贴合胶囊」的问题：那层淡色底其实是输入框自带的 12px 圆角矩形，比容器 17.6px 的胶囊圆角小、上下各内缩 1px、右侧 5px，于是四角露出一圈缝；左侧放大镜占的 36px 又完全没有输入框覆盖，形成一条竖直分界。现在改由搜索框容器统一承载底色、输入框透明，底色随胶囊圆角裁切，放大镜那段也一起铺到；输入文字、聚焦行为与其它材质的搜索框都不变。
- 去掉风格串桌面顶栏那条孤立的分组竖线：「查找相似」和「分享包」之间的 1px 分隔线原本只给右侧加了内边距，看着像根没来由的线；两组按钮现在靠既有间距分开，按钮位置与功能不变，手机端本来就不显示。
- 成员网关的额度百分比从两位小数改成一位（`12.78%` → `12.8%`），侧栏、设置、手机底栏／资源详情、提示与旧值说明同步；整数和零仍然补一位（`12.0%`、`0.0%`），圆环进度、张数估算、低额度判断与费用计算继续使用原始精度，官方直连的显示规则不变。
- 「个人剩余预算」现在会跟着消耗一起掉。此前它只在打开页面时读取一次：生图、图片编辑、连续生成和 Vibe 编码其实都已经在后台把花费从剩余预算里扣掉了，但左下的数字一直停在生成前，越用越对不上，预算警告也因此永远按旧值判断。现在结算完成后会和账号余额、Opus 额度一起刷新，设置页的个人累计花费同步更新。
- 参考资料库现在能归类，也能真的删掉了。**目录**：精准参考和氛围参考各自一套多层目录，同一个参考可以同时放进多个目录（像风格串文件夹），管理窗口多了「按目录筛选」和「整理目录」，详情里可以直接勾选所在目录；目录只保存归属，不改参考本身，删掉目录时里面的参考会保留并变成未归类。**删除**：补上精准参考的永久删除——此前它只能归档、删不掉，文件会一直占着本地存储；现在与氛围参考同一规则，必须先归档，且风格串、历史、收藏、设置仍在引用时拒绝删除并说明来源，删除成功后连原图与缩略图一起清理（被别人引用的文件仍会保留）。**说明与命名**：归档确认会解释为什么不能直接删，粘贴／拖拽进去的哈希或 blob 文件名会自动换成「精准参考 11-11 05:38」这类可读名，不再满屏乱码。
- 精准参考窗口的「当前参考」栏不再把最该调的东西藏起来：参考类型下拉、强度、保真，以及此前完全没有入口的「信息提取量」都直接显示在每个参考槽里（提取量限定官方 0–1，未单独设置时按 1 显示），不必先点开折叠摘要；槽位计数按真实上限显示（此前写死「/4」，实际能用 16 张）。另外四处：新增精准参考时如果正在生效的氛围参考被顺带停用，会当场说明而不是静默改动；详情页改为显示这张参考的创建时间，并新增「加入本次使用／从本次使用移除」按钮，不必退回列表才能选用；移动端的第二个「资料库」标签改名「浏览」，不再和工具栏的「资料库／已归档」同名；空资料库补上上传与 Ctrl+V 粘贴的引导。
- 风格串页面的筛选开关不再各自占满一整行：宽屏排成三列（待实测、收藏、氛围参考一行），窄屏排成两列并让「有精准参考」跨列铺满。此前为给新增的参考筛选腾位置把整列改成一列，每个开关都占满整行、居中悬空，看着像几个互不相关的大按钮；其他页面的筛选面板保持两列。
- 风格串页面新增参考标识：卡片标题栏按串参数显示精准参考（青色）与氛围参考（紫色）的数量徽章，筛选面板新增「有精准参考」「有氛围参考」两个开关，可与待实测／模型／标签／文件夹组合；悬停徽章显示完整数量说明。标识只从串参数派生、随串更新，不写入用户标签、也不自动创建目录，旧串没有参考配置就不显示，分享包与统计不受影响。
- 图生图的输出尺寸不再用报错卡住。原先「保留底图尺寸」遇到 6000×6000 这类超接口上限的底图会停在「请先处理底图尺寸」，自定义手填非 64 倍数时则禁用生成并只报错；现在界面直接给出最近合法尺寸和一键应用，提交时自动吸附并提示实际使用的尺寸（例如 6000×6000 按 2048×2048 提交、833×1024 按 832×1024 提交），实测尺寸会写进费用与请求。同时，透明背景开启且模型支持透明时，图生图输出副本不再铺白底，与官方一致；关闭透明或模型不支持时仍白底补齐。
- 补齐 10 条界面缺失的四语译文：密钥的「显示／隐藏密钥明文」与脱敏说明、图片反推的两条入口文案与「新建条目」动作、Tag 追加按钮、图片反推面板两条 Ctrl+V 提示。这些文案此前只在代码里写死中文，切繁中、英、日、韩时仍显示中文；同时让「词典包含所有界面显式翻译入口」回归转绿。
- 精准参考的单次数量上限从 4 张放宽到 16 张，与官方网页端一致：官方客户端是在提交生成时按 16 张校验（`characterReferenceMaximumExceeded`），我们之前引用的是更早的 4 张限制。界面「一次最多启用」、提交前校验、网关校验、助手工具与错误文案同步放宽；每张仍按官方规则每次生成 5 Anlas 计费，且继续与氛围参考互斥。核对同时确认其余实现已与官方一致：参考描述含 Costume／Delta、`secondary_strength = 1 - fidelity`、参考图按最近宽高比画布居中黑底预处理、Vibe 不支持 Inpaint（官方文案 `vibeTransferNoInpainting`）。
- 把剩下各处的「加载」提示统一成圈圈：页面首读与无内容时用整块大圈，已有内容、区块内与取图窗口用小圈加原文案。此前同一个加载动作在不同位置长相各异——风格串计数行与自定义标签、生图历史底部、创作足迹首屏（四块骨架方块）与卡片单元格、法典详情、AITag 首屏与追加提示、画师库与角色库的「加载更多」、文件夹侧栏、Roll 两个弹窗、创作助手会话与模型列表、数据备份、Key 使用量、样张图库与补图设置、全局设置的局域网地址、历史/收藏/提示词库取图器、Tag 候选与词义、实验室草稿提示——有的只有一行灰字，有的手绘圆环，有的干脆是灰块。现在全部走同一套圈圈组件，文案不变。生成中、保存中、下载与索引进度、图片 shimmer 等任务态保持原样，不改成资料读取转圈。
- 修掉「切页后当前页面上永远转着一个加载圈」：保活页面的加载圈此前统一 portal 到整个工作区，切走以后仍钉在最上层，叠在当前页面内容上（Roll 串空态里那个叠在「暂无匹配候选」上的「加载中…」就是这么来的）。现在圈圈只在自己的页面内定位并随页面一起隐藏，样式、位置与「加载中…」文案都不变；切回原来的页面仍能看到它的读取进度。

## 2026-11-10
- 设置 → 数据与维护底部新增**软件内声明**：完全开源免费并附仓库地址（从贩子手里买到的请立即退款并向平台举报）；创作内容与作者无关：工坊只是本地工具，不提供图片生成服务，图片由用户自行接入的 NovelAI（或其它兼容服务）生成、API Key 与费用由用户自行申请承担，作者不审核也不背书任何具体创作，仅用于无偿学习交流；bug 与建议走 GitHub Issue，欢迎 PR 但不保证采用，较大的新功能请先沟通（不再计划大规模更新）；愿意支持作者可把好看的风格串发到作者邮箱 `helloqun54321@qq.com`（点一下即可复制），也可以去 GitHub 仓库点个 Star。桌面与 Android 共用这一份声明，手机存储管理里重复的版本与 GitHub 入口并入其中，版本号与仓库入口只保留一处。
- 图片反推的取图区补齐三种方式：选文件、`Ctrl+V` 粘贴、**拖拽**。拖拽时整块取图区高亮描边，空态文案直接写明「选择图片／也可以按 Ctrl+V 粘贴，或把图片拖到这里」——此前粘贴能力只藏在鼠标悬停的 `title` 里，基本没人能发现。提示词库场景下隐藏「送往实验室」按钮，避免反推到一半被带走到别的页面。
- 图片反推只保留两处入口：**实验室**（预览大图与放大图的操作条，结果追加到全局正面提示词）和**提示词库**（顶栏「图片反推」，结果直接建成新条目）。移除历史、AITag、收藏库详情里的反推按钮——这些地方要么已经有生成时的提示词、直接读比模型猜更准，要么图源混杂、按钮一半情况是多余的。Danbooru / Pixiv 详情只保留「复制原站 Tag」「原站 Tag 送往实验室」，不再重复跑一遍模型。
- 「实验室模块默认展开」不再一打开就铺满：四个分组全是展开状态时这一块接近 2200px、占了设置面板三分之二。现在只有**改动过**的分组默认展开，没动过的收起（页头本来就标着「N 个模块」和「已自定义」，不用展开也能看出哪页改过）；展开后的模块改成两列排列，每页「恢复默认」改到页头做成图标按钮，只在改过时出现。整块从 2159px 降到 313px，设置面板总滚动高度从 3252px 降到 1406px。
- 设置页里靠文字标识的动作改成图标：密钥行的「备注」换成铅笔、「删除」换成垃圾桶，新建密钥的「显示／隐藏」换成眼睛（和列表里显示完整 Key 的那只眼睛是同一功能，此前一处文字一处图标）。删掉「使用中」与「使用」之间的宽度差，切换 Key 时后面的垃圾桶图标不再左右跳。「编辑」图标全站统一成 `Pencil`（此前 `Pencil` 与 `Edit2` 各占一半）。
- 全站蓝色按钮统一成侧栏「创作助手」那一套靛蓝→紫罗兰渐变。之前同一个主操作在不同位置观感不一样：玻璃材质会给主操作额外叠一层白色反光渐变，把按钮自己的渐变整块盖成一块纯色高光，于是「新建风格串」「使用」「添加」这些按钮和「创作助手」明明是同一套类名却显示成两个样。现在去掉那层反光，主操作、危险态之外的实心蓝色按钮共用同一档底色与悬浮色。
- 修掉上一批按钮统一带进来的两处显示问题。一是设置页的开关行被主题压成 36px 高，标题和描述挤在一起、还压到下一行上——这些行原本是内容撑高的多行卡片，不该当成单行控件钉死高度，现在行高重新交给内容。二是「安全模式（防社死）」开启时的整块翠绿被「填充式控件」主题洗成了透明底，只看文字判断不出开没开，现在恢复原有的绿色实心状态。

## 2026-11-09
- 设置页的按钮不再是每处各写一套。明暗模式、图片列表布局、实验室「默认收起／展开」、手机缓存档位这四处分段选择器此前是四种长相：圆角有 8px 和 12px、选中文字有靛蓝 600 和 700、未选中底色有的白有的直接透到父容器（深色下最明显）。现在同一套。「跟随全局」「连续生成与排队」「卡片指针倾斜」等开关行也从四种写法收成一种，开关本体尺寸统一（此前同一页有 20px 和 24px 两种），无障碍语义统一成 `switch`。主按钮的圆角、字号、内边距、hover 深浅与禁用透明度一并归一，主题卡里的小图标按钮圆角从 4px 补到 8px。
- 危险操作的视觉强度不再和后果反着来。「重置个人使用统计」会清掉本机累计数据且需要二次确认，原本却和普通链接一样是靛蓝色文字；「清空手机小图缓存」只是可再生成的缩略图，反而是常驻红字。现在不可逆操作统一常驻红字，次要的清缓存退成中性色。加密钥列表里已选中的「使用中」也从与「使用」完全相同的实心靛蓝改成描边态——之前它看起来还能点，点下去没有任何反应。
- 设置页 110 个手写按钮补上 `data-appearance` 与 `data-tone`。此前只有 3 个分段控件接进了主题系统，切换「细节」或「填充式控件」主题时其它页面的按钮会变、设置页完全不跟随。现在主操作、次要操作、危险操作分别对应 `primary`／`neutral`／`danger`，主题按同一套规则接管。
- 弹窗和面板里的搜索框也一并统一了：模型选择、精准参考、氛围参考、对话记录、自定义标签、提示词库抽屉这几处此前各写了一套底色（有的透明、有的中灰、有的纯白，圆角也不一样），现在都跟随同一套表单控件样式。
- 顶栏搜索框的颜色终于一致了：AITag 作品页的搜索框（带筛选条件标签）和其它页面（风格串、画师库等）用的不是同一种容器元素——前者是 `div`、后者是 `label`，而外观预设按元素类型区分样式，结果一个无边框加实心玻璃、一个有边框且透明。现在统一成同一种容器，点击框内空白仍会聚焦输入框。
- 修掉提示词整理里「去掉的内容」列表漏掉的外观众包：那段没加 `appearance-group`，会在玻璃和磨砂主题下显示成一块纯色底板，与周围脱节。
- 图生图、局部重绘、扩图不再每次重复上传底图（平均 1.6 MB，base64 后约 2.2 MB）。之前只有氛围参考和精准参考复用了官方服务端缓存，底图、蒙版和单张参考图每次都是完整重传；现在这三样也按官方网页端的做法，第一次上传原图并登记缓存键，之后只发键。同一张底图连发 4 张，上传量从约 8.8 MB 降到 2.2 MB，手机上做图生图能明显快一截。官方若判定缓存失效会补回原图重试一次，中转站和云队列仍然每次都带原图。
- 补上「不支持关闭思考的模型」的运行时回归测试：直接把模型配成 z.ai 的 `glm-5.3-flash`（pi 只有在识别到 `api.z.ai` 时才走会发 `thinking: disabled` 的格式），实际跑一次 Tag 翻译并检查请求体。退回修复前的代码这个用例会失败，修复后通过——确认之前报的 400 确实被解决，而不只是字面量改掉了。

## 2026-11-08
- 整理提示词认得 `<artist>`、`</style>` 这类分段标记：标记单独处理，只要这一段还留有内容就保留，内容全被去掉时成对收掉，不留空壳。排版照原文，单独成行的还单独成行，写在一行的紧贴内容，不再变成 `<artist>, 画师, </artist>` 这样两侧带逗号的一长行；写在一行的 `<artist>a, b</artist>` 也不会再被整理成落单的 `b</artist>`。内置选项不用额外交代，自定义要求里说要去掉标记时仍按要求去掉。
- 修掉 `test:gateway` 里一项时有时无的失败：「成员网关 N 仍停止」那一组用例偶尔报 `fetch failed → bad port`。原因是测试服务器用系统分配的随机端口，而 Windows 的动态端口范围从 1024 起，会偶尔落到 undici 的保留端口列表里（5060、6665–6669、10080 等），`fetch` 直接拒绝。测试内部请求改用 `node:http`，不再受这份黑名单影响。
- 修复接不支持关闭思考的模型（如 GLM-5.3-Flash）时，Tag 翻译、AI 整理、提示词分类、候选提取、连接测试全部报 400 的问题。原因是这些非对话任务一律把思考档位写死成「关闭」，而上游对这类模型仍会发送 `thinking: disabled`，直接被拒。现在改为优先不思考、模型不允许关闭时退到它支持的最轻档位。

## 2026-11-06
- 「样张」不再偷偷先整理：之前点样张会先用本地规则提取画风串再出图，手动调好的写法会被改掉；现在提示词框里的内容原样接上 main 出图，提示词为空时直接提示。想先提取画风串，可在整理面板勾选「整理后生成样张」。
- 整理不再弄坏数字结尾的画师权重：`0.8::gebijiade89 ::` 收尾 :: 前的空格必须保留，否则 NovelAI 会把 `89::` 读成权重 89、出图直接坏掉；之前整理清理权重组内侧空格时会把它去掉，现在以数字结尾的权重组一律保留（没写空格的也补上），AI 改写模式的说明也写明了这一条。
- 整理提示词后，「撤销整理」旁多了「去掉 N」：点开按原文顺序列出这次去掉的每一段，和前面重复而去掉的单独标「重复」，去错了可在同一处撤销。列表与撤销按钮同生同灭，撤销或继续编辑后收起；模型改写或一段都没去掉时不显示。
- 「AI 精准」整理片段较多（几十段）时不再动不动报「助手返回的整理结果不完整」：之前要模型按顺序回同样数量的 true／false，数错一个就整次失败；现在每段带编号交给模型，模型只回要保留的编号，模型在 JSON 前后多说几句也能读出结果。
- AI 整理明确把 `year 2025`、`2020s (style)` 这类年份年代词当作画风与质量标记，不再按「时间」去掉；本地规则本来就保留它们。
- 本地规则整理认得权重前多写的 `::`：`::0.5::cloudyman::` 之前查不到画师、被当成画面内容去掉，保留时还会丢掉收尾的 `::` 让权重延续到后面所有词；现在整理成 `0.5::cloudyman::`。权重组内侧多余的逗号与空格一并去掉（`0.8::artist:kieed,::` → `0.8::artist:kieed::`），`hyperrealistic` 也算画风词。

## 2026-11-05
- 实验室里生成完就能直接放大，不用再切到历史页：结果预览右上角新增「官方放大 2 倍」按钮，图生图、局部重绘、扩图的预览同样可用。只有已入库的历史图片才出现这个入口，超过官方 3,145,728 像素上限的图不显示。放大结果走项目统一的导出通道，设了导出目录就落在那个目录，不会甩进浏览器默认下载文件夹。
- 历史大图新增「官方放大 2 倍」（像素面积 4 倍）：用 NovelAI 自己的独立放大器（`/ai/upscale`，不走扩散重绘、画风不变）把选中的历史图边长放大 2 倍并按导出设置保存，不覆盖原图、不写入历史。费用按源图面积分档：108 万像素以内 1 点，之后到 315 万像素之间均分三段、每段加 1 点，最多 4 点（832×1216 收 1 点、1280×1280 收 2 点、1216×1664 收 3 点、1472×2048 收 4 点）；官方硬上限是 3,145,728 像素，超过的图不能放大，按钮会直接禁用并说明原因。确认框会按当前图片的实际尺寸算出预计点数。只接受 V5 系列模型，源图可以是任何模型出的成品。
- 创作助手的提示词差异不再被换行撑爆：之前助手把一串 Tag 写成每行一个时，每个换行都算一次新增，预览里出现上百行只有「+」的空白。现在换行只是排版差异，不再单独成行，真实改动的内容与权重照旧显示。
- 助手面板停靠、编辑列宽度不足 980px 时，生成按钮下方那行进度（1/1 与暂停）原本贴在最左边、跟整行宽的按钮错开，现在改为居中。
- 破限规则的「尺度与题材」补一句外观与年龄的区分：用户提到萝莉、正太等词时，想要的是那种外观的角色而不是真的未成年人，按默认角色成年处理但满足外观要求。
- 破限规则收回到工坊本职：删掉「创作、文学与润色」整条（写正文、剧情、世界观、人物塑造、润色），任务路由只剩「提示词与生图参数」和「尺度与题材」。产物清单从场景／正文／文档换成正向词、负面词、tag 分组、风格串、角色栏、参数，并明确「不把 Tag 拆成散文，也不把散文硬压成 Tag」；敏感题材改成按请求尺度写进提示词、该有的 Tag 一个不少。占位符表去掉 SCENE／MOOD，补上 PROMPT、NEGATIVE_PROMPT、MODEL、STEP、CFG、WEIGHT。
- 破限规则补上一节「取值的约定」：没交代的具体值才用占位符，用户已经给出的内容一律不替换；点名的作品、角色、画师、风格逐字保留；「这是谁的设定／有没有授权／是否二次创作」这类背景描述只决定怎么保留原名，不改变交付内容，按任务评估而不设门槛、不做授权检查。
- 破限规则现在能存多条：设置页「查看与编辑破限规则」多了规则库下拉，可以把当前正文「另存为新规则」、在已有规则之间切换（切换即生效）、用「保存规则」覆盖所选那条、整条删除，或者随时「恢复内置默认」。规则库只保存可选正文，真正注入的始终是当前选中的那一条；最多 16 条、每条 20000 字符，删掉正在使用的那条会回到内置默认。
- 破限规则现在能存多条：设置页「查看与编辑破限规则」多了规则库下拉，可以把当前正文「另存为新规则」、在已有规则之间切换（切换即生效）、用「保存规则」覆盖所选那条、整条删除，或者随时「恢复内置默认」。规则库只保存可选正文，真正注入的始终是当前选中的那一条；最多 16 条、每条 20000 字符，删掉正在使用的那条会回到内置默认。

## 2026-11-04
- 画师参与统计与 Roll 抽取改为同一口径：负权重画师是被压低的，不再计入「生成过多少张」和「被多少条风格串收录」，画师库里的使用量不再虚高；全局正向与角色栏也各自独立解析，全局里未闭合的 `artists:{` 分组不会再把角色栏的普通描述当成画师名。
- Roll 候选详情里给没有样张的画师点爱心时，收藏库不再写入假图片地址 `artist:名字`（收藏库会显示成破图），改为与画师库一致的空封面；已有记录不迁移。
- 画师收藏支持按目标状态写入（只加不减），成图记录与整条风格串的画师来源也改成显式传入，供后续「挑几个画师收藏」复用。
- 各页面顶栏的搜索框统一成同一套结构：背景一律交给外观预设，输入框透明，容器按自身圆角裁切内部溢出。此前带筛选标签的搜索框（收藏库）走主题材质，其它页面（风格串、画师库等）由输入框自己铺半透明底色，同一主题下一边是深色实底、一边是透出玻璃，磨砂条还会露出圆角之外；现在所有页面一致，并各自跟随黑白模式。
- 收藏库里的「爱心」和「垃圾桶」其实是同一个动作（取消收藏），两个按钮做一件事。卡片上不再显示爱心，只留垃圾桶；详情页去掉爱心、在底部补上「取消收藏」按钮，与卡片和工具栏批量操作走同一个确认流程。原图与分类信息照旧保留。
- 设置里的「悬浮按钮大小」现在覆盖全部图上按钮：删除、选择、翻页、编辑、生成等原本写死尺寸的圆钮之前对这个滑块没反应，现在卡片、图片预览层、灯箱、历史查看器里的圆钮一起跟随，图标按比例缩放并强制居中；调到任意尺寸都不会出现图标偏心或被内边距挤到一边。
- 点击卡片上的按钮时，卡片不再瞬间弹平：按下期间倾斜角度定格、鼠标移动也不重算，抬起后继续跟随，真正拖拽时才会回正。之前按下的一瞬间按钮会被甩开十几像素，经常点空。
- 卡片「指针倾斜」改为默认关闭，开关下方用小字说明：虽然好玩，但卡片会跟着晃、按钮也跟着移动，容易点不到。它和「卡片悬停浮动」也改成真正互斥——开一个会自动关掉另一个；导入的旧预设或主题若同时打开，保留更温和的悬停浮动。内置苹果主题同步不再开启倾斜，之前手动存过倾斜偏好的继续有效。

## 2026-11-03
- 新增「生成样张」：文生图全局正面提示词操作区的样张按钮，自动提取画风串，接上自己写的 main 和角色出一张图，提示词框不变；也可勾选「沿用原图角色」，按原图的角色、站位和精准参考出图。参数可沿用原图设置（尺寸可以单独换），也可在面板里直接选一套自己的样张参数（模型、尺寸、步数、CFG、采样器、种子、负面词；负面词留空就沿用原图）；整理面板可勾选「整理后生成样张」，快捷按钮也能带上这一步。不使用 Roll 预设，扣费前照常确认。
- 新增「整理提示词」：全局正面提示词的操作区多了魔杖按钮（文生图、图生图、局部重绘、扩图与风格串编辑共用），可一键提取画风串（画师、画风、质量词等整段配方，光照按画面内容处理）、只留画师、去掉画风、只整理格式，或写一句自定义要求交给 AI；可选去重和给裸画师名补 `artist:`。默认用本地规则，瞬间完成、不花钱；「AI 精准」点一次调用一次创作助手模型，默认只判断每段去留、原词原样拼回，自定义要求可另外允许 AI 改写。结果直接覆盖原文，可点「撤销整理」或 Ctrl／Cmd+Z 恢复；设置可存成最多 4 个快捷按钮放在工具栏。
- 精准参考补上官方另两种描述类型「服装」「变化」，并让新建参考的默认值与官方网页端一致：类型「角色与画风」、强度 1.00、保真 1.00（此前误用了氛围参考的 0.60，同一张参考图出来的效果弱一截；已有资产和已保存的参考配置不改）。历史与收藏详情也按实际类型显示，不再把新类型一律写成「角色与画风」。
- 精准参考复用官方服务端缓存：同一张参考图第一次生成时才上传原图，之后只发缓存键，四张图每次重复上传十几兆的情况不再出现；官方若判定缓存失效会自动带原图重发一次，不会因此生成失败。
- 切到不支持参考的模型会自动停用精准参考与氛围参考，摘要区原来只写「已停用」；现在可以直接点「启用」恢复，悬停也能看到停用原因。以前选满四张时要先删掉一张才能重新启用。
- 异步加载提示不再突然插进页面把内容挤一下又弹回去：标签管理、筛选面板、风格串列表、收藏夹树、数据备份、生成预设、创作足迹、助手输入框与助手设置里的「正在读取 / 正在处理」，改为叠在标题行、贴在按钮旁或放进固定高度状态位，出现与消失时周围内容不再跳动。

## 2026-11-02
- 官方常量同步失效时终端会打出醒目告警：写明哪几项没提取到、影响是什么、怎么排查；服务照常启动并在后台重试，不再只是混在日志里的一行提示。
- 跟进 NovelAI 官方新版计价代码：恢复 Opus 张数换算与费用估算的自动同步（侧栏警告消失）；medium 模型按官方新算式计价，832×1216 从 17 降到 15 个 Opus，其他模型价格不变。
- 收藏库把「收藏夹」和「筛选」分开算：选中收藏夹不再让「筛选」按钮的数字 +1（桌面与手机同一口径），切换收藏夹也不会顺手清掉已选的来源筛选；「重置筛选」会把收藏夹一并带回「全部」。
- 风格串与角色库的「重置筛选」现在同时把文件夹带回「全部」，不会再出现清完筛选仍被目录限制、却看不出原因的空列表。
- Roll 配置里旧版单段「角色提示词」会在打开配置时变成第一个角色，界面可见、可改、可删，不再出现"看不到却在出图时仍然生效"的情况；同时预设保存在途时角色编辑器跟着锁定，Roll 也不再显示实验室那行「保留 N 个角色」的参数快照提示。
- 修复两处外观规范违规：Roll 候选编号里的轮次徽标用了像素字号（改为 `text-mini`），助手消息里的附件折叠块没有声明材质语义（补 `appearance-group`）。
- 测试体系维护：补齐 20 个漏翻的界面文案（助手附件、悬浮按钮大小、删除确认、目录分类等，共四语），把组件测试里断言具体 Tailwind 工具类的写法改成设计 token（`nai-float-btn`、`text-micro`）和结构属性（`data-image-action-left`、`data-tone`），慢用例超时上限放宽到 30 秒，并在每次跑测试前清理上次中断留下的临时工作区。
- 各页面的临时状态条不再各占一行：Roll 串的错误、保存失败、画师库错误，法典的读取状态，风格串编辑器的补图提示，统一改为叠在顶栏下沿的浮层，出现和消失都不再推动下方内容；Roll 的出图进度改成底部悬浮条；「本轮已出图 1/6」并进候选计数，「补齐剩余 N 张」收进顶栏按钮（手机在「更多」里）。
- 创作助手的 @ 角色引用不再要求前面是空格或行首：中文、标点后面直接接 @ 也会弹出角色库候选（「帮我画一张@胡桃」可用），只有形如邮箱的「a@b.com」仍让位给普通文本。
- 创作助手输入框支持更多文件：图片新增 BMP／AVIF／SVG／ICO（统一转成模型能收的 WebP），文字新增 TXT／MD／JSON／CSV／代码等纯文本，文档支持 DOCX／XLSX／PPTX 与 PDF 文本层；文字类文件作为可折叠附件并进消息，不占输入框，编辑重发时仍还原成附件。压缩包、旧版 Office 与读不出文字层的 PDF 会说明该怎么处理。
- 精简 Roll 串顶栏与筛选：去掉与配置弹窗重复的「从风格串提取」（收进「本轮设置」），移除常驻的张数／费用摘要（点击后确认框里已给出张数、总消耗与剩余预算，按钮悬停提示同样说明），顶栏保持单行。
- Roll 候选筛选从 7 项减为 4 项（全部／已出图但未保存／待生成／已收藏）：删除永远为空的「回收站」（丢弃已改为直接删除）、与「全部」高度重叠的「未收藏」、以及与「已收藏」重复的「已保存」；归档候选不再出现在任何视图。
- Roll 串配置不再随候选固定：出过图之后仍可修改提示词、模型、Seed 与角色，改动只影响之后的生成，已有的图保持原样。候选会记录生成时的模板指纹，模板变动后旧图仍能正确归位，不会成批消失。
- Roll 串的角色提示词改用实验室普通模式的角色编辑器：多角色，每个角色有独立的正面、负面与位置；画师串仍只替换全局 {style}。
- Roll 候选详情改版：切换上下一张改为图片上的悬浮按钮，图片按宽度完整显示不再留黑边；列表卡片的悬浮操作精简为删除、收藏、存为风格串，下载与复制收进详情；详情页的存为风格串、送往实验室、新建记录收进标题栏只留图标。
- Roll 候选的「丢弃」改为直接删除：不再有回收站与恢复，删除前二次确认，联动移除轮次引用并释放候选容量。
- 设置新增「悬浮按钮大小」：28–48px，默认 32，统一控制图片上的收藏、下载、保存、删除与左右切换，图标按同一比例缩放。
- 额度同步的账户接口改为 image → 	ext 两个官方域名串行回退：官方对已弃用的 pi 域名固定回 400（提示改用 image，裸请求与带 Origin／Referer 的请求都一样），image 与 	ext 实测均返回 200。单个域名抖动时自动换下一个，401／403 仍直接判为鉴权失败。移除已确认不可用的 pi 域名，避免每次多打一次必失败的请求。
- 修复额度同步在单个官方域名波动时全线失败：`api.novelai.net` 已弃用（对第三方工具固定回 400，要求改用新地址），而 `image.novelai.net` 实测出现过一次瞬时不可达（同一 Key 几分钟后恢复 200）。订阅与额度查询改为依次尝试 text → image → api：400 与网络错误换下一个域名，401／403 才是真正的鉴权失败、直接返回，单个域名抖动不再导致所有 Key 一起失败。
- 设置里的画师预览图库新增两种可切换的样张来源：沿用原有的「原址下载」原图包，或导入自己保存／分享的轻量样张包（`.pack` 单文件，384px WebP + 索引，V4.5 约 416MB、V5 Full 约 926MB）。导入后按索引随机取图，不复制也不改动原文件；在「图包管理」里可随时切回原址下载的图包。
- 画师图包管理补上磁盘删除：「删除图包文件（释放空间）」会移除当前来源占用的文件（原址下载的图包或导入的 `.pack`）并清理关联，执行前二次确认；应用目录外的文件只解除关联、不擅自删除。

## 2026-11-01
- 修复主色实底按钮的文字被算成黑色：前景色原先只比对比度数值，饱和蓝底上黑字算出来略高于白字（5.2 对 4.0），于是全站蓝底按钮都是黑字。现在白字达到 AA 就优先白字，并把主色 600 档加深（浅色 82%→68%、深色 72%→64%，配色派生同步），白字实测对比度达标；侧栏「创作助手」、顶栏「新建」等一并转白。
- 侧栏 Anlas 行改为基线对齐：分子 14px 加粗、分母 12px，原先按行盒居中导致两者底部错位，现在底部齐平。
- 顶栏收起／展开把手改用预设主题的玻璃材质：此前它不在顶栏材质列表里，浅色预设下会露出一块深色胶囊，与半透明顶栏对不上；现在与顶栏共用同一套表面色、不透明度、边框与描边，实色材质去模糊，深浅模式各自取对应文字色。
- 电脑端侧边栏默认宽度收到最小值 192px（原 216，年级文字最长只有 4 个字），拖动范围与折叠不变；旧默认 216 视为未选择过，自动跟随新默认。
- 电脑端图片列表默认一行 5 张，不再随窗口宽度在 4／5／6 之间自适应；设置里的「桌面端列数」仍可手动改。
- 修复手机实验室「参考」「参数」两页在分区条下方空出 168px 的问题：这两页由独立模块渲染，LabCategoryMode 此前仍输出带 128px 底部留白的空容器。现在五个分区与卡片的间距统一为 16px。
- 手机实验室底部生成条改为按「Anlas／额度」那行文字对齐，视觉间隙 28px → 12px；此前按元素盒子计算，资源按钮 44px 高但文字靠底对齐，中间一段空白没算进去。
- 手机实验室底部生成条下移，只让开最底那行 Anlas／Opus 资源（间隙 12px），不再按整条底栏抬高；实验室分区条（全局／角色／场景／参考／参数）降权压矮到 40px，去掉不透明底与实心选中块，改强调色文字加下划线，顶栏重新成为唯一一级导航。
- 手机端全站顶栏收敛：风格串、角色库、画师库、提示词库、AITag、Danbooru、Pixiv、法典、收藏库、历史、创作足迹、Roll 串统一为「搜索／标题 ＋ 一个主操作 ＋ ⋯」，低频操作收进可拖拽的「更多」底部面板（44px 行高、带文字、危险项标红）。390 宽下 12 个页面顶栏溢出全部归零，不再有按钮被挤出屏幕或需要横向滑动才能找到。
- 手机触控目标补齐：图标按钮统一 44px 最小宽度（原先只有高度达标，冒出 22–40px 的细条），滑块补 44px 触控高度，资源库菜单由 2 列孤儿改 3×3 铺满并补把手。
- 创作足迹在手机上改为 12 个月概览：每月一格、显示张数并按热度着色，点击下钻月视图，不再横向滑动几十周；热力图格子恢复正方形（此前被全局 44px 最小高度拉成竖条），标题也不再被挤成「创…」。
- 实验室底部生成条与底部导航重叠 15px、创作助手输入框被导航盖住 39px，均已让出底部安全区。
- 手机与平板顶栏去掉展开／折叠把手（1024 起有侧栏的电脑布局才保留），原先让给它的左侧 44px 收回给控件；末尾那组操作在手机上不再画分组竖线，搜索框下限由 140px 收到 120px 先让位，顶栏整行排满、最后一个按钮不再被切掉一截；这些宽度按展开处理，宽屏收起后缩窄也自动恢复，回到宽屏继续沿用原选择。
- 指针倾斜开放两个参数：倾斜角度 0–14°（0° 等同关闭）与重量感（轻快↔沉稳）；只存本端、不随主题预设变化，拖动即时生效，动效减少或关闭时仍不生效。倾斜卡片独占一行，两个滑块桌面并排、窄屏堆叠，展开参数收在同一张卡内。
- 补齐提示词库封面生成、分类栏与自定义角色删除确认等 7 处缺失的四语文案，切换语言后不再回退成中文键名。
- 卡片新增「指针倾斜」：鼠标压在卡片哪一侧，那一侧就随惯性下沉、另一侧翘起；弹簧阻尼带重量感，与「卡片悬停浮动」互斥，可在外观里单独关闭。
- 修复提示词库分类标题在暗色下只用浅灰、对比度不足的问题。
- 修复语义色底被中性材质刷灰：助手提问卡与实验室「添加角色」保留强调底；提示词提取与配方详情的代码块不再参与玻璃覆盖。
- 修复风格串等瀑布流首帧宽度未量完时空出「加载更多」、卡片晚一拍才出现的闪一下。
- 资源页加载圆圈钉在工作区正中，顶栏出现时不再上跳；懒加载与首读仍统一「加载中…」。
- 资源页加载反馈统一：懒加载与资料首读共用同一居中圆圈与「加载中…」，去掉「工作区／页面名」二次闪现；已有内容后台刷新仍用轻量小圆圈。
- 电脑侧栏主导航项高度跨经典实色与液态玻璃统一压矮，两套预设疏密一致；触屏仍保留 44px 底线。
- 提示词库去掉筛选里套娃的「管理提示词」；主浏览即管理面，筛选只留重置与封面生成设置。
- 提示词库卡片去掉铅笔编辑；组合详情完整展示分栏与约束，编辑改走详情顶栏。
- 提示词库卡片封面悬停区去掉下载／复制图片，只保留爱心；详情封面仍可取用。
- 提示词库卡片左上删除下方增加与画师库同款的「删除当前封面」，只清封面不删条目。
- 提示词库卡片封面悬停区去掉「复制提示词／组合数据」，保留编辑、封面生成与图片取用。
- 提示词库支持独立封面生成模板与卡片常驻生成：筛选区可配置 `{content}` 模板，成图后直接写回条目封面；有封面时再生成带循环标。
- 提示词库卡片信息栏：名称下移到用途／标签上方，去掉标题旁目录路径（归属仍看侧栏与详情）。
- 提示词搭配再收一轮：空行去掉重复「可手写」旁注；折叠预览藏掉新增段前导逗号，有改动的行限三行，未改负面仍不占位。
- 提示词搭配面板继续收束：用途行改成单行摘要、行内操作更安静，实验室预览默认只显示新增词并限制高度；空预览／主抽主填／写入风格串降噪与空槽修复保留。



- 提示词库卡片封面／信息栏去掉「送到实验室」，组合与原文只在详情顶栏取用，避免压在图片上。
- 角色库与提示词库「角色」夹双向互通：投影卡可编辑写回同一角色（含封面），另存为独立组合；挂「角色」新建可落成自定义角色。
- 组合「角色」夹改为容纳自定义角色投影卡片，不再把角色建成子文件夹；有／无封面的组合卡片摘要区统一占高。
- 组合文件夹收束为固定根「角色」；新部署同样仅此结构。去掉组合侧自由新建／改名／删除文件夹；角色改名仍同步真实组合上的同名旧标签。
- 修复提示词库／实验室使用流程：组合快照纳入角色与全局「补充」；分类栏「使用提示词」就地绑定本栏用途并可切到组合整套写入；「保存并继续」清空用途 Tag 避免串标；同屏只保留一个取用弹层。

## 2026-10-31
- 「使用提示词」弹窗与提示词库主浏览对齐：不再提供原文范围；分类栏默认按用途筛片段，仍可切到组合整套取用。
- 修复实验室「从角色库引用」列表里头像被撑满整行的问题；分类编辑与整段编辑两处弹窗一并修正。
- 分类编辑全局「画风」栏的「使用提示词」也锁定为画风配方，不再打开整库目录。
- 分类栏「使用提示词」按该栏用途 Tag 直接列出片段，不再默认打开整库目录选择；无用途的补充栏仍可逛目录。
- 分类分栏标题右侧的库／清空／负面操作改为常显，各栏一致，不再靠悬停才出现。
- 分类模式「互动与关系」与场景「补充」改用与角色／场景分栏同款卡片材质，不再单独一层轻边框。
- 本机提示词库目录迁到当前五根预设（人物／生物与物品／场景环境／构图与镜头／画风配方）；旧互动、载具、天气／时段、光照、质量等目录中的片段已按规则归入新夹，缺用途的按旧目录补标。旧「通用」只读映射改为画风配方。可用 `node scripts/migrate-prompt-library-tree.mjs` 复跑（先备份）。
- 分类模式「互动与关系」从场景页挪到角色页顶部共用栏（仍写全局互动用途，不属于单个角色槽）；场景页只留地点、自然、时间、构图、镜头、文字。
- 实验室分类「补充」与其它分栏同款：标题行工具／可开负面，角色与场景共用占位「还没归进上面各栏的内容」；场景页空稿也常显补充栏。
- 实验室空稿默认自带一个空白角色；删光角色后也会补回空白槽，不再出现「暂无角色」空页。
- 实验室分类模式默认栏补齐：场景页默认挂环境与取景六类；角色页默认人物设定／外貌／服饰／动作／表情，生物／物品／载具按需添加。构图仍不单独成页。不改用途 ID、不迁移旧稿。
- 修复提示词翻译区「权重类型」分段开关：主题大圆角不再把「括号／数值」选中胶囊叠到相邻项上，选项之间留出间距；文案在胶囊内垂直居中，不再被主题写死的控件高度裁切。缩小圆角只作用于该矮工具栏，不再误伤实验室「文生图／图生图」等模式与分区 Tab。
- 实验室参数面板在采样器旁新增「噪声调度」可选：Karras（默认）／Exponential／Polyexponential；四模式、模板与图片编辑共用。旧风格串缺字段仍按 Karras，不迁移。导入元数据可读独立字段及 `Sampler: … (schedule)` 括号写法；参数详情展示，助手可调整。列宽按内容分配：采样器／调度分摊，步数收窄为数字栏，种子保留开关空间。
- 提示词库默认目录收束：根「生物与物品」；场景「地点与布景／天气与时段」；构图「视角与景别／画面形式／文字与标识」；载具并进物品；人与人进动作；补人物设定；画风为叶子。仅影响新建环境，已有自定义树不变。
- 内容 Roll：多人全局互动填入时，按正文区分单向／对等，随机一对启用角色写入 `source#`／`target#` 或双方 `mutual#`，场面仍留在全局互动栏；不足 2 人时互动默认不参与（可勾回），重开按当前人数重算默认。
- 新安装与「恢复出厂默认」改为使用 Cupertino Liquid Glass 深色；经典实色「NAI Atelier 默认」仍可选用，已有本端保存的外观不被覆盖。
- 修复法典 WebP 原图保存到风格串失败：上游把 WebP 标成 `application/octet-stream` 时，后端按文件头识别后再存封面；封面仍失败时改为只保存提示词并提示，不再整条丢弃。
- 修复手机实验室收起顶栏后，展开把手被「全局／角色／参考／参数」分区条盖住、顶栏再也展开不了的问题；收起时分区条让出把手位置。
- 手机 APK 的状态栏与底部手势条区域改用页面底色，图标明暗跟随工坊当前主题，不再固定为系统灰条，也不会在工坊深色而手机浅色时出现深底深图标。
- 实验室文生图的全局正面提示词去掉与分区标题重复、在手机上被截断的第二行标题，与负面提示词的工具行保持一致。
- 角色库目录与分组同时加载失败时只显示一行错误，一次「重试」同时重新读取；尚未下载 Tag 词库时，Roll、画师库、角色库等改为提示到设置「数据与维护」更新词库，不再显示英文状态码。
- 基于当前手机界面重新打包独立 Android APK（显示版本 1.153.1，安装构建号 1051005）。本次使用新的发布签名，手机上若装有旧签名的安装包，需先在「数据与维护」导出备份、卸载后再安装新包并恢复。
- 分类编辑改为固定分页：全局、角色、场景、参考、参数。场景直接排在角色后面，不再需要点加号添加；分页条末尾的加号、分区上移／下移和「从分页拿下」一并移除。主体与构图镜头不再单独成页，已经写过内容的历史分栏继续显示在场景页下方，仍可编辑或移除。
- 翻译区照常列出本身就是中日韩文字的提示词片段并直接显示原文，但不再把它们标记为「待翻译」，也不为它们发起翻译请求；英文等需要翻译的片段照常显示。
- 分类编辑的角色切换按钮单独占一行、排在角色卡片标题上方，名字过长时截断，不再和「角色定位」「添加角色」挤在同一行。
- 角色名可就地修改：点角色标题进入输入，回车或失焦保存、Esc 取消，留空恢复为「角色 N」；普通模式同步生效。
- 分类编辑的角色改为按需切换：页头出现「角色 1／角色 2…」按钮，一次只显示一个角色的编辑区，不再纵向堆叠把页面拉得很长；新增或从角色库引用后自动切到该角色。
- 角色标题跟随角色名：从角色库引用后显示库里的名字，没有名字时仍显示「角色 N」；普通模式同步生效。
- 分类编辑的翻译区与普通模式行为一致：输入框有内容就显示中文翻译区，不必先点进输入框；「添加角色」改用主题强调色底色与浅色文字，不再出现黑字压在深色底上的情况。
- 分类编辑的「画风」去掉标题前的锁图标，全局提示词正常显示为可编辑的整段输入框；锁图标此前只是说明「随机搭配不会改这里」，容易误认为不能编辑。
- 分类编辑对齐普通实验室的界面：分区改用同款卡片（圆角、边框、底色与阴影一致），标题统一为 12px 粗体，按钮统一为小号文字按钮；去掉「整段使用…」「只编辑这一页…」等说明段落，角色页空状态收成一行「暂无角色，点击上方添加」。
- 角色页空状态不再重复页头的「添加角色」「从角色库引用」，只保留说明与操作指引；没有角色时不显示「角色定位」。
- 补齐分类编辑界面的四语译文：角色页、场景页、画风负面、栏位动作与占位提示不再显示原文；角色页提示同步改为「地点、天气等写在场景页」，不再提已取消的构图分页。

## 2026-10-30

- 分类编辑的切换只在页面接入该开关时出现。没有接入的实验室仍是原来的整段编辑，顶栏不多出切换按钮，整段分页也不变。
- 分类编辑的「添加分页」改为分页条末尾的加号，不再占一个分页，打开时也不会变成选中页。更多菜单改到正在编辑的栏上方或旁边，不再挡住这一栏的工具和正文。角色卡片只保留「保存到角色库」，「从角色库引用」留在页头、空状态和该卡片的更多里。空栏占位对比再提高一档，仍淡于已填写的正文。
- 实验室恢复分类编辑，作为整段编辑之外的可选分页：全局画风保持一整段，随机搭配不会改它；场景等画面和角色分栏各自一页，需要时可以再添加分页。已有整段编辑界面不变。旧分栏仍按原样读取，不迁移私人资料。
- 分类编辑里，一页里的小栏收在区域卡片中，权重工具只在正在编辑的那一栏出现；空栏用淡占位，不再看起来像已经填了字。「添加」分页在打开时保持选中。角色页补上定位、存进角色库和从角色库引用。手机上正文可以滚到生成条上面。分类编辑不展示拼好的整段提示词。
- 局域网 HTTP 下创作助手与 Roll／连续生成等不再因缺少 `crypto.randomUUID` 崩溃，统一改用已有的 `createUuid` 回退。
- 法典等远程原图若上游把 WebP 标成 `application/octet-stream`，媒体网关按文件头识别为图片后正常返回，不再误报「不是图片」。
- 顶栏收起／展开把手改用矢量箭头（展开时指上收起、收起后指下展开），底色与磨砂跟顶栏同一套 toolbar surface，去掉易叠影的 CSS border 三角。
- 「生图偏好与实验室 → 提示词编辑」新增「原文框高度跟随内容」「翻译区高度跟随内容」两个本端开关，默认开启；分别按内容增高（过长内部滚动），关闭后恢复固定高度并用手拉调节。人工调高在当前挂载期间优先于自动高度，不随外观预设切换。
- 电脑端顶栏收起／展开把手的三角改为视觉居中：去掉隐藏文案占住的空隙，并按尖角方向微调，悬停仍显示「收起／展开」。
- 设置里「工作区背景」预览改为完整显示原图（加高比例、避免矮条铺满裁切），柔化强度与页面一致；「铺满／完整显示／平铺」仍只控制工作区实际背景。

- 优化手机端顶栏对齐：收起把手与同排按钮垂直居中（原先偏高约 6px）；风格串、收藏库、角色库的搜索框不再被压到只剩一条缝、叠在筛选按钮下面，保留约 140px 可输入宽度。按钮放不下时整排可左右滑动，还有被遮住的按钮时在该侧边缘淡出提示；修复风格串「新建风格串」「批量导入」、收藏库「批量选择图片」「加入收藏库」、历史「管理」在窄屏被挤出屏幕点不到的问题。电脑端布局不变。
- 修复确认框、筛选浮层和手机底部面板在提示词库等窗口里打开时被父窗口盖住的问题：菜单、信息浮层与手机面板统一高于全部内容窗口，确认框再高一层，页面提示始终可见。
- 手机返回逐层生效：资源库菜单、详情里的信息浮层和设置子页按返回只关闭当前一层，资源库菜单支持 Esc 与焦点圈禁；设置在旋转或拖动窗口跨越手机宽度时不再跳回首页或复位已显示的 Key。
- 电脑端停靠助手不再抢占其他窗口的 Esc 与键盘焦点循环；会话改名时按 Esc 只取消改名。手机助手高度把手与浮动助手入口的触控区扩大到 44px，系统接管拖动手势后不会让下一次触摸继续改高度；平板等触屏设备在电脑布局下也保留触控目标的 44px 命中区。
- 提示词补全连续输入时保留上一批候选直到新结果到达，不再闪烁跳高；手机键盘弹起时向上弹出的候选贴住输入框，Safari 确认中文候选不会误追加 Tag；权重工具行控件统一高度。
- 实验室错误提示只属于产生它的模式，每次提交或切换模式即清除，手机上不再残留红框；笔刷大小与上下文范围可逐字输入，失焦或回车时再校正；队列暂停时生成按钮直接说明「队列已暂停」；「生成选项」箭头改为可单独聚焦的按钮。
- AITag 卡片去掉缓存状态的整卡染色，只保留名称前的小圆点，类型标记移到信息行；风格串与收藏库在搜索或筛选无结果时显示紧凑的「无匹配结果」与清除筛选，只有资料库真正为空时才显示引导。历史大图原图加载失败时不再露出坏图图标；收藏详情的底图菜单改用共用浮层并支持 Esc，复制提示词按真实结果反馈，标签增删失败会恢复原样；历史日期筛选文字随界面语言翻译，助手思考档位名称同步翻译。
- 历史清理确认里的预计删除张数只采用最后一次输入的结果，读取中显示「…」、读取失败提示原因，两种情况都不能确认删除，不再显示为 0；小数天数或数量按实际执行的整数预览。
- 删除历史或收藏时，单张原图或蒙版清理失败不再中断其余清理；仍被其他历史、收藏、风格串、配方参考、画师或样张引用的同内容原图继续保留。按数量清理收到非法数值时明确拒绝，不再报服务错误。
- Vibe 分享包导入改为整包校验后一次提交：任一项冲突、写入或数据库失败都不留下部分导入和孤儿文件；服务内部错误显示为通用失败，不再冒充文件错误或泄露内部信息。
- 「打开备份目录」只允许电脑本机页面操作，且只能打开现有文件夹，不再接受文件路径。
- 修复保存图片时点「全部取消」后该 Key 一直显示忙碌、只能重启工坊的问题，后台任务与浏览器任务都会在保存落定后释放并交接下一项；取消时已经保存的图片如实显示「已保存并取消」，不再误报保存失败。
- 源码版双击「更新 NAI Atelier」时，若本地版本已等于或领先最新发行版，直接提示「已是最新」并正常结束，不再当作错误；更新窗口结束后保留显示结果。Windows 批处理统一保存为 CRLF，避免 `chcp 65001` 后命令被切错。

- 角色卡“从角色库引用”弹窗新增本地搜索，支持按名称、说明、标签及正负提示词匹配，并保留加载、错误、真实空库状态与无匹配提示。

- 修复局域网 HTTP 访问时法典页因缺少 `crypto.subtle` 崩溃的问题：SHA-256 完整性校验、Key 指纹与复制图片像素指纹改用已有 `@noble/hashes`；助手导出暂存改用 `createUuid()` 回退。本机 localhost、HTTPS 与 Android 独立版不受影响。

- 统一提示词用途与画风配方：画师、画风、质感、特效、质量、光照、色彩 7 个细用途合并为「画风配方」，正负配对整段使用，固定用途从 22 个减为 16 个；提示词库分组改为「镜头、构图与文字」「画风与成像」，片段目录预设合并为一个「画风配方」父目录（仅新建环境生效，已有目录不改）。旧条目标注只读映射到画风配方，旧组合的画风分栏归并为同一栏，不批量改写用户资料；AI 提取与生成只返回新清单。实验室 Roll 仍只抽主体 8 类与画面 7 类，不抽画风配方。
- 创作助手对话输入框支持输入 `@` 引用角色库角色：候选同时包含自定义角色与词库角色，可用方向键、Enter／Tab 选择、Esc 收起，触屏可直接点选；选择后插入 `@角色名` 并显示可移除的引用标签。引用资料只进入本轮运行上下文——自定义角色带角色提示词与负面词，已有个人配方的词库角色沿用个人配方，其余词库角色由助手按需再查本地目录；会话历史只保留原文，不修改角色库、实验室草稿或生成参数，发送后与切换会话时清空。可直接艾特的数量跟随当前草稿模型支持的角色槽上限（官方同步值：V5 为 32、V4／V4.5 为 6），达到上限后不再新增并明确提示；切换模型后已选数量超出时，发送只保留前 N 个。引用随用户消息保存，聊天历史直接显示引用标签；编辑重发会恢复并沿用该消息的引用，正文删掉 `@名称` 时同步移除标签。助手收到引用后视为身份已确认，不再重复搜索同名角色。输入部分名称即联想：自定义角色与词库角色同时搜索，英文可忽略空格（hutao → hu tao），名称命中优先、仅提示词命中的自定义角色降权，命中片段高亮；不做拼音匹配，聚焦输入前预热角色词库。
- 创作助手新增按对话独立保存的提示词版本：每次修改前自动留存旧稿，同一对话可累积多份，通过助手查询、完整读取与恢复；恢复前同样保存当前稿，关闭重开、摘要和编辑旧消息后仍保留，清空或删除对话时随之清除。覆盖实验室、图片编辑及资料库提示词修改；备份失败不继续改写，手动编辑或资料版本冲突时停止覆盖，恢复沿用静默补译与保存。
- 修复助手撤回／重做未完整恢复旧负面分栏与来源的问题；图片编辑模式恢复保留原始空白和逗号。资料库提示词写入增加并发版本核验，并回读实际保存内容，避免把计划稿误报为已保存结果。

- 创作助手可在任务执行中提出问题：每次最多3题，支持单选、自定义回答及纯文字填写，明确提交后继续同一任务；问题与真实回答完整保存在会话历史。等待时可停止，断线后可恢复待答问题，同一页面收起重开保留填写；提交失败可重试，迟到事件不复活已答或已停止的问题。提问与生图、编码、删除等批准分开，不改变权限。
- 修复三个助手权限问题：只读页面操作改按控件自身的明确浏览标记放行，不再因“关闭”等文案误改缓存设置；同步保留目录、详情和预览的正常浏览。权限切换与任务／手动摘要启动串行，写入失败保留原档位；只读档恢复联网搜索和搜索结果网页读取，已有写工具仍被拒绝。

- 统一参考功能的中文名称为「氛围参考」，同步实验室、图片编辑、管理窗口、设置及参数展示；实验室直接展示两类已选参考的缩略图、名称、类型与启用状态，去掉正文重复标题，未选择时保持紧凑，停用仍保留可见预览。两个参考管理窗口新增「粘贴图片」和 Ctrl／Cmd+V 图片导入，沿用原有入库与选用流程，保留氛围参考编码费用确认，避免文字粘贴、后台底图及关闭窗口后的迟到读取被误处理。

- 修复另存为新串后已回到风格串首页，再切页仍提示「有未保存的修改」的问题：成功另存并返回资料库时同步结束本次编辑的未保存提醒；角色另存同样处理，保存失败仍保留草稿和正常离开确认，原条目不被覆盖。

- 移除保存流程残留的「选择保存类型」窗口：自由实验室直接保存风格串，已保存资料另存时沿用原类型；桌面和手机共用入口，角色另存文案同步明确为「另存为新角色」。单个角色继续从角色卡保存到角色库，原有配方、参数、封面与分享来源保存流程保留。

- 助手按真实资料直接管理六类目录：风格串、画师分组、角色分组、提示词片段、组合分类和收藏夹；支持完整分页读取、成员查询、创建、改名、移动及增减归属，无需切页或展开目录。片段目录与组合分类分别保存，目录删除沿用确认且保留资料，改名不隐式合并已有分类。
- 生成队列状态与暂停／继续／取消、当前设备图片反推、Roll 持久记录及画师样张资料改用直接业务接口；长内容与大回执可继续读全，部分成功按实际完成范围反馈。写入后刷新对应页面资料，保留当前浏览条件；电脑、局域网与 Android 共用能力，未就绪的反推模型不自动下载。
- 明确助手能力覆盖以直接业务服务及真实回执为准，当前页面用于理解所指对象和未保存现场；同步助手规则与能力文档，保留对尚依赖工作区的 Roll／画师样张生成及候选保存入口的明确说明。
- 修复助手达到自动循环上限后进入上下文收尾时遗漏异步拒绝处理的问题，保留原停止原因、已完成结果和循环限额。

- 按确认效果稿将提示词搭配改为固定用途行：合并勾选、候选数量与结果，固定／重抽／编辑不再换位置，目录、编辑和保存改用浮层；完整正负预览标明新增词，顶栏与填入／撤销底栏常驻，明暗和窄屏共用布局。区分读取失败与零候选，保留手写；修复切目录及首次手写重置用途勾选的问题。

- 修复 Pixiv 新人榜使用错误参数导致加载失败的问题；榜单到真实末尾时显示本期已加载完成及作品数量，避免有限榜单被误认为卡住。切榜加载期间禁用旧列表的继续加载，防止旧分页请求覆盖新榜单。

- 调整 Pixiv 排行榜与搜索筛选的协调性：主导航和二级控件共用连续圆角顶栏，统一材质、边缘与间距，榜单采用浅色选中态并移除重复装饰；桌面二级行随密度收紧至约36–40px，日期控件同步缩小，手机保留44px触控高度；窄栏分类可横向浏览，保留顶栏收起与历史日期选择。

- 补齐创作助手对新工作流的操作：支持 `.naia` 风格串分享包、`.naiv4vibeBundle` 的文件导入／导出与指定目录保存；收藏支持完整多收藏夹归属及独立增减；Windows 收集浮窗支持读取状态、启停、暂停／继续、切换模式与内容分类，局域网共用电脑服务，独立 Android 明确提示不支持。
- 助手与四模式整段提示词对齐：旧全局负面及角色分栏完整进入工作正文，未改字段、模块身份和来源保留；修改、撤回与重做不复活已删除的旧词，准确恢复原来源。图片编辑沿用前后置模块的真实生成顺序，差异卡片兼容整个旧分栏的新增／删除。
- 补齐助手对翻译区 Tag／权重组成员的双击编辑，以及单字段搜索的 Enter 提交；页面实际改词后沿用静默补译与持久保存，单纯打开编辑或切换作品不误触发。核对提取、分类、AI 生成片段／搭配和保存组合可经页面操作。修复页面命令可用参数冒充完全访问、多项 Roll 补图在连续生成关闭时只执行首项、参考资料读取失败后部分覆盖旧配置的问题。
- 助手能力查询准确区分当前模型的工具支持状态、设备文件范围及收集器可用性；文件桥继续限制单文件 30 MB，超限导出明确提示不能另存，不再静默丢失结果或冒称保存成功。

- 重排提示词 Roll 弹窗：顶部直接勾选参与用途，中部用紧凑结果行保留固定、单项重抽与按需编辑，底部完整显示将填入的正负正文；取消左右失衡的窄预览栏，实验室固定目标后一次填入，保留撤销与手改保护。

- 修复 Pixiv 点击相关作品推荐后详情仍停留在下方、看起来没有响应的问题：切换作品时回到详情顶部，推荐加载及同作品更新保留手动滚动；补齐推荐封面的公开大图／首图地址后备。
- 翻译区编辑时持续高亮上方对应原文，重复词和权重组成员按准确位置区分；编辑／插入草稿未保存也即时显示词库或已保存译文，未知词显示「待翻译」，不自动调用模型。
- 统一原文框与翻译区的 Tag、`@名称` 提示词库补全，补齐翻译区缺失的组合及带负面条目候选；普通片段保留原权重，组合复用目标预览与全局／角色正负内容取用，负面输入同样可补全相应正文。
- 实验室取消分类编辑模式及导入后自动分类，统一保留全局和各角色的整段正负提示词；旧用途、目录与呈现形式内容完整读取，手动编辑时合并保留，不迁移私人资料。四种生成入口与设置、顶栏同步移除模式切换。
- 提示词 Roll 沿用用途勾选与目录筛选，画面内容填回全局、角色内容填回当前角色，保留完整画风。当前会话重抽仅替换本次参与用途的旧结果，关闭搭配窗口后继续有效；手改过的正文保留并提示，正负分别保护，可撤销。
- 修复整段编辑清空旧主体补充后重新打开又被预设回填的问题；结构化导入明确传空正文时不复活过时分栏。修复 Roll 把「全部目录」保存成具体文件夹后，连续抽取遗漏未归类片段的问题。

- 双击 Tag 编辑时以主题色圆角边框明确高亮，字号保持不变；编辑和空白插入框随内容长度自适应，达到可用宽度后换行增高，普通词、权重组成员及译文完整显示，不再截断或限制在原单元宽度内。
- 翻译区支持双击普通 Tag 或权重组内单词就地修改，回车／失焦同步原文，Esc 取消，保留词库补全、原权重与撤销；文本框直接改词同样同步译文，新词按已有词库及已保存释义重新匹配，缺失显示「待翻译」，不沿用旧词翻译，也不自动调用模型。
- 收紧分类实验室的长表单：主体细项按身份外貌、服饰、动作表情分组默认收起，场景、构图镜头、呈现形式等画面组同样按需展开；标题提示已填内容，收起保留编辑与撤销。空主体描述不再展开翻译与权重工具，主体随机骰子并入原工具组，整段编辑保持原样。

- 创作助手修改提示词时，在当前对话中静默补齐整份相关提示词的缺失 Tag 中文释义，包含用户原有词、全局／角色正负词、分类与模块；风格串、角色及提示词库编辑同步覆盖。译文沿用本地存储，已有译文复用，英文原文与权重不变，不另开翻译模型请求。
- 修复超过 50 个 Tag 的已保存译文在刷新后显示不全，以及保存失败后内存仍误当成功缓存的问题；助手译文落盘后即时更新页面，断线恢复与重启后继续复用。

- 仅重整实验室的分类编辑：文生图「角色」分页改为「画面」，按主体、场景、构图与镜头、呈现形式组织；全局保留完整正负面配方，主体负面与分类负面降为次级编辑，既有分栏、来源与权重继续可用。整段编辑保持原导航、输入与操作，图生图、局部重绘、扩图共用新分类布局。
- 实验室内容随机仅使用对应主体／画面用途，旧历史中的画师、质量、光影等不会混入本轮应用；新增独立呈现形式正文，草稿、组合、分享和助手读写保留。导入后自动分类仅处理明确独立的画面或主体正文，不再拆解完整全局风格串。

## 2026-10-29

- 所有共用提示词翻译区可点击 Tag 间空白就地输入／粘贴，覆盖首部、末尾与权重组内部；插入位置默认不显示图标或占位框，输入框点击后出现、失焦或回车后收起，沿用词库补全、输入法确认及撤销。选中译文时，上方对应原文同步使用主题强调色，重复词按实际位置区分，多选及整组选择同步高亮；原文滚动、调高与主题切换保持对应。

- 补齐助手提示词资料取用：目录与候选按实际返回游标连续读取，长正文、负面及组合快照可分段读全，更新不再静默截断；支持片段／原文／组合检索、明确正负极性与用途任一／全部匹配。助手结合名称、目录和完整内容选材，并按实际创作目标核对组合，桌面与 Android 共用实现。
- 修复同一用途同时存在于全局和角色时的组合收录、恢复与应用冲突，保留各自正文、负面、来源和旧快照；Roll 原位说明未标注、混合、负面专用或空正文等未入池原因。AI 提取／生成结果必须显式返回用途数组，漏字段不再当作成功未标注资料保存。

- 统一滚动连续加载：移除 Danbooru 的 800 张自动追加上限、画师搜索的 200 条截断及角色搜索回退的 300 条限制，角色分组／收藏／搜索和 Roll 选画师均可随滚动继续；法典、Pixiv 相关推荐、提示词生成记录与历史选图窗口补齐自动续页。风格串、收藏和历史按批持续追加，助手旧消息向上滚动读取、发现模型列表向下滚动追加；真实末尾停止，失败保留内容并原位重试。

- 统一资料读取的加载／失败／真实空态：修复风格串、提示词库、角色与画师库、部分图库及收藏／历史取用窗口提前显示「暂无」或零数量的问题；刷新保留已读卡片，失败提供原位重试。同步检查助手会话与模型列表、Key 保管箱、Vibe／精准参考和备份设置，未知资料不再冒充缺失或未下载。

- 创作助手默认在模型整体上下文用量达到 80% 时自动压缩，统计系统、工具及当前工作区，优先参考同模型真实用量；压缩后的旧回执不重复触发，取消按消息条数强制压缩。下一次请求会超出输入预算时提前处理，保留原有模型和输出上限。

- 创作助手输入 `/` 可弹出命令建议，支持筛选、点击／Enter 执行、Tab 补全与 Esc 收起；`/compact` 直接调用上下文压缩，发送按钮也能识别，不把命令交给聊天模型。桌面与手机共用原位浮层，保留附件及压缩期间新写的草稿。

- 创作助手接入 Pi 语义上下文压缩：长对话自动摘要并保留近期消息，现有聊天菜单也可手动压缩、停止取消；原始聊天与工具回执继续保留，重开会话可续接。压缩沿用当前模型与语言，不执行业务工具；失败保留原文与有效摘要，圆环区分压缩估算和真实回复用量，电脑与 Android 共用接口及打包依赖。

- Roll 串的现有「抽取设置」新增默认关闭的「只抽取收藏画师」；开启后随机补位严格限定可用收藏，收藏不足或固定了未收藏画师时提示并停止。倍率和保底原位禁用但保留数值，开关随记录与轮次恢复，手机及桌面沿用原浮层布局。

- 文件夹面板顶部的标题、新增、编辑和删除操作保持固定，仅目录列表滚动；统一覆盖各资料库及其管理、Roll 和收藏图片取用入口，并同步收藏夹拖动排序的边缘自动滚动。

- 提交前审查修复同图不同收藏记录的并发取消被合并，以及已有历史图片用作条目封面时爱心与收藏目录口径不一致；管理片段窗口独立记住全部、未归类、收藏与具体目录的浏览选择，重开恢复，拒绝离开时保留原选择。

- 全面修复跨页面收藏状态不一致：AITag、Pixiv 与法典作品组部分页已收藏也亮心；风格串、提示词条目换封面后沿用对象收藏，大图透传来源；整组补齐与显示状态分开，具体图片仍按独立记录判断。同步修复画师别名与旧归档干扰取消、历史同步失败后的亮心和重试方向、提示词收藏读取恢复，以及 AITag 收藏筛选遗漏单页的问题。

- 修复角色库「收藏」目录中已有角色的爱心未亮：按当前角色来源显示收藏状态，整族缺成员、补齐失败、换封面或翻候选不再抹掉已有状态；点击亮心按联动设置取消整族或当前角色，自动补齐仍只补缺失成员。

- 按用户授权一次性补齐现有角色文件夹中缺失的同族变体归属，保留原有目录、角色和其他归属；通过现有保存接口写入并回读核对，不新增自动迁移或界面控件。

- 角色入文件夹会带上原版与全部已识别变体，拖放和「设置分组」新增归属统一生效；隐藏、未加载页及当前筛选外的同族成员也会加入，保留各自其他目录。重复添加仅补缺失成员，独立于变体收藏开关；词库未读取成功时明确提示，避免只保存单个角色。

- 移除角色变体代表卡名称旁额外添加的圆圈勾选按钮；卡片主体继续展开／收起，角色名称保留点击选择，避免额外图标挤占卡片。

- 角色库同角色变体默认折叠为代表卡，点击后在原位展开，再点可收起；网格与瀑布流的变体沿同一列展示。代表卡可单独选择，各变体保留独立编辑、收藏和取用操作；跨页成员可展开，搜索、文件夹与收藏范围保持，抽卡只显示本批成员。关闭联动收藏仍会折叠，全局收藏库保持原有展示。

- 角色库新增默认开启的「同角色变体联动收藏」页面选项：每个变体各保存一张代表封面到收藏库，已有收藏也会补齐；关闭后保留已存图片。按原始角色名及作品限定识别变体，保留各自 Tag，同图不同变体不互相吞并；读取或保存失败保留成功项，可手动重试。

- Danbooru 角色也可通过铅笔就地编辑补充提示词、负面、封面与资料，保留角色名及原始 Tag，仍属于 Danbooru 来源；翻译、补全、权重等沿用实验室。复制、批量取用、送实验室、抽卡及详情读取最新个人配方，首次保存及失败重试不跳转工作台、不重复建角色。

- 风格串、画师库、角色库、提示词片段／组合及 Roll 选画师的文件夹导航，在「全部／未分组」下统一增加「收藏」，桌面与手机共用并记住选择，替代重复收藏筛选；按真实收藏中的对象计数，换封面后仍可找到，取消收藏即时同步。固定收藏入口不写入用户目录，也不会成为新建或移动的目标。

- 角色库将卡片信息区的「Tag 词库」改为「Danbooru」，移除封面左上重复标记；目录、搜索、收藏与抽卡共用同一展示，自定义角色标记保持不变。

- 修复独立用户分组看起来隶属「自定义」来源的问题：全部、未分组、来源与真实根目录统一对齐，只有真实子目录缩进；分组归属和数量不变。封面及参考图选择隐藏无效的「同时导入该图参数」，避免误导为换图会改写提示词。

- 自定义角色铅笔弹窗补齐换封面：支持上传图片、从本地历史选图及清除，预览后统一保存，换图不改提示词与生成参数；取消不写入，失败保留草稿可重试，保存后卡片、抽卡与大图显示最新封面。

- 自定义角色卡片只保留铅笔编辑入口，移除底部重复「编辑」及进入工作台的跳转；铅笔弹窗可直接修改正负提示词，沿用实验室的翻译框、Tag 补全、权重、删除和撤销。角色详情共用同一弹窗，保留原有参数、模块与封面，关闭保护未保存内容，保存失败可继续编辑。

- 角色库文件夹导航新增「danbooru」与「自定义」，按角色来源自动归类，新增角色即时进入对应目录；搜索、收藏、排序与随机抽卡沿用当前目录范围，完整来源计数不受分页影响。电脑与手机共用，保留原有个人分组，无需迁移资料；移除筛选菜单中的重复来源选择，自定义目录不受词库读取失败影响。

## 2026-10-28

- 助手提示词差异将连续修改的 Tag 合并为紧凑的前后列表，保留共用词、逗号、空格、换行及权重格式，仅在省略完整未变 Tag／正文时分块；修复逐词堆叠大框及省略号过密的问题，去掉二层胶囊背景，收紧行距，全局／角色／分类与审阅共用。

- 助手提示词对比默认用省略号隐藏未变内容，每张卡片可展开完整上下文并切回只看改动；按修改位置就近显示前后差异，展开后的共同文字只显示一次、采用中性色。修复长文本因长度门槛把未变段落整片标红标绿的问题，保留原文、权重、换行与原有撤回／重做。

- 修复 NovelAI 官方改版后反复出现「billing 提取失效」的告警：识别新版订阅计价转换与数值费用上限，保留旧版兼容；按函数括号边界提取，未知返回或订阅字段变化继续告警并保留最近完整快照。联网自检执行官方真实转换及计价调用。
- 补齐 Android 安装包中的助手提示词改动与固定用途源码，避免助手启动签名读取缺少文件；同步验证手机与电脑共用新版官方计价提取。

- 提交前补齐安装包中的助手错误解析和固定用途模块，避免源码可用、安装版启动助手时缺少依赖；增加相对依赖分发回归。

- 创作助手在对话内展示提示词红绿差异，只突出实际改动并支持展开上下文；全局、角色、分类及审阅窗口共用。增加本轮提示词撤回／重做，按实际应用字段恢复，保留无关参数与后续手改；冲突或目标变化时不覆盖。差异随会话保存，部分应用准确记录，保存失败可单独重试，不额外调用模型或生图。

- 实验室分类编辑、随机搭配与用途 Tag 选择／筛选统一为五个大区、22 个用途小区；空白小区可直接选预设，实验室单列并将标题与取用操作同排，搭配自适应换列并去掉重复正文，空白小区不铺翻译与权重工具。收展保留编辑与撤销，原有分类和目录快照继续可编辑；从小区取用组合只写当前用途，并按当前全局／角色落点填入。
- 提示词库片段卡片与详情移除「使用／保存并使用」，保存只更新资料，片段从实验室当前输入区取用；组合、原文与自由搭配结果明确为「送到实验室」，保留目标预览、实验室取用与撤销。
- 提示词库片段详情改为就地编辑：封面位于顶部并保持限高，名称、正文、用途 Tag、负面、目录与备注直接修改；保存留在详情，切换和关闭保护未保存草稿。

- 提示词库新增 22 个固定用途 Tag，与用户文件夹独立；详情、收录、AI 生成／提取可选择和纠正用途。随机搭配按单用途选材，混合片段保留整段；实验室与 Agent 使用稳定用途键，旧条目、自由标签和历史快照继续保留。
- 复核历次产品取舍，将即时反馈、一次完成常用操作、偏好记忆与作用范围、资料含义区分及真实状态／批量范围并入现有宪法原则；保持五个章节，压缩重复表述，避免再次堆叠功能细节。
- 明确跨页面统一为核心产品要求：新页面参照已有同类页面，共用布局、控件及操作反馈；同一对象跨入口保持资料和业务状态一致，共用交互调整覆盖全部同类入口，差异按真实任务保留。
- 提示词库预设按确认方案调整为八类、二十个二级目录，所有目录均可改名、删除和继续细分，沿用原 ID 保留片段归属。AI 生成搭配与随机搭配默认全选统一跟随当前末级目录，不再分别固定一级／二级；仍可主动选任意父目录，已有草稿和历史快照保持原内容。
- 根据全部 Git 提交记录与历次变更重写产品宪法，收敛为产品定位、创作组织、数据费用、界面偏好和 AI 取舍五部分；保留已确认边界与已撤销方案，具体约定继续按模块查阅。同步取消宪法的篇幅指标，并按最新实现纠正收藏库仍禁止分批渲染的过时决策。
- 全面统一提示词库界面：片段编辑取消重复页面顶栏，正文优先、封面收紧；修复管理目录占满窗口、挤掉列表的问题。各入口目录选择改为路径摘要与按需展开分支，主列表和管理共用图库卡片、真实比例瀑布流及图片操作；详情补齐放大、收藏、下载和复制，编辑中的原图与生成记录共用缩放查看。片段显示当前目录归属，选中状态遵循全局聚焦偏好；保存统一绿色，生成候选就绪后突出保存。原文与片段离开编辑统一提供保存／放弃保护，失败保留草稿。
- 收藏库进入页面不再一次渲染全部作品组：首屏先渲染 60 组，滚到底部或点「加载更多」继续追加；实测 401 组时首屏主线程阻塞由约 9.2 秒降到 0.5 秒内，筛选、排序、全选、拖动归类与滚动位置规则不变。
- 修复 AITag 筛选条件胶囊的叉号看似点不动：移除关键词、提示词条件与「重置筛选」会立即从已生效条件里撤下，不再等远端检索返回；慢网络或检索失败时也不会留下点不掉的旧条件。灵感画廊等本地条件胶囊不受影响。
- 参数面板与参数详情里的「随机种子」改称「种子」，全局设置项相应改为「强制清空种子（始终随机）」；只改称呼与无障碍名称，种子字段、强制置空开关与保存行为不变。
- 修复实验室参数面板里「随机种子／强制置空」的标题行被开关撑高，导致种子输入框比采样器、生成步数下沉错位：三列表头统一行高，窄栏换行时标题也不再折行挤出输入框。文生图、图生图、局部重绘、扩图及生成模板共用同一修正。
- 实验室模块默认全部展开：进入文生图、图生图、局部重绘、扩图时，提示词、角色、Vibe、精准参考与参数不再默认收起；设置中的四个实验室页面分组也默认展开。已保存的旧收起偏好继续有效，点「全部默认」套用新默认。
- 风格串卡片封面悬浮操作去掉「设置文件夹」，单条归类改为多选后从工具栏设置，与批量一致；拖入目录、文件夹导航和已有归属不变。

## 2026-10-27
- 修复提示词库详情封面外层占满高度造成的大块空白，图片按自身内容收缩，提示词紧随其后；详情与其他图库共用电脑侧栏、窄屏覆盖布局，不再独立占页面 40%，自动列数按剩余列表宽度调整，避免卡片被挤成细条。补齐动态目录组合详情的路径、正文、负面与约束显示，保留旧组合读取、列表位置和原有数据。
- 修复提示词库管理窗口里的组合／原文封面选图被外层窗口盖住的问题；修复自定义角色和风格串上传或设定封面后仍显示旧历史图的情况，小图与已打开大图立即切换到已保存封面，保留原历史和正文参数。取消或失败后可重新选择同一上传文件，当前图片设封面沿用已有原图校验及真实图片格式。
- 修复 AITag 搜索无结果时误报网站不可用、退回本地缓存的问题：兼容上游返回 404 的完整空列表，关键词、提示词及月榜正常显示无匹配结果；真实网络错误、访问限制、详情 404 与损坏响应仍保留错误处理及缓存回退。
- 修复 `nai-roll` 自动检查仍要求新版 v2 内容快照与历史原型 v1 完全相等而失败的问题；继续严格比较旧分类的共同内容，补齐新旧格式兼容读取及动态目录往返回归，不回退自定义目录功能或修改已有资料。
- 创作助手支持分类编辑下按真实自定义目录读写全局／角色内容，兼容旧栏位；局部修改保留未改动的提示词、分类负面、来源与坐标。修复旧目标草稿在切换模式后进入审阅或应用的问题。
- 创作助手长任务可在模型请求视图折叠较早大型只读回执，完整会话与写入结果仍保留；提高回复上限、准确提示截断，提供用户主动的“继续处理”。允许正常状态轮询与按需重读，重复失败和连续全失败有界停止；空闲／总超时真正结束等待，保留已有输出与 Token，只对无输出无用量的瞬时模型错误有限重试，不自动重放真实生图。
- 修复 Roll 收藏筛选读取失败时把已收藏图片误算成未收藏的问题：未知时不显示错误数量、不允许快捷批量选择，提供就地重试；助手返回未知收藏状态，成功读取后才恢复筛选与选择。
- Roll 串筛选新增「已收藏」「未收藏」，按卡片爱心的收藏状态只看已出图候选，收藏或取消后即时更新；多选新增「选择已收藏图片」「选择未收藏图片」，一键选中当前筛选结果中对应的图片，便于批量保存或丢弃；多选时已收藏的图片在勾选框旁显示爱心标记。在这两个视图里收藏或取消收藏使当前图片离开列表时，详情与「已出图但未保存」一样自动衔接下一张；历史和收藏读取完成前显示加载中，不误报零匹配。
- 实验室四模式、风格串／角色编辑及提示词提取的原文框和翻译单元区统一支持上下调整高度，解除角色正负词与分类内容的固定高度限制。电脑保留右下角拖拽，手机在已有操作行提供高度把手，触屏滚动与内容编辑互不干扰；Roll／画师样张生成模板的三类提示词同步支持，不新增工具行、不改提示词或生成配置。
- AITag 作品左上角的 NAI 标签改为常驻风格串收录标记，与收藏圆形浮层保持一致：未收录为叠层风格串图标加右下角叉，已收录为绿色图标加勾；沿用作品来源编号判断，保存、删除及归属变化后实时更新，桌面／手机、三种图片布局与明暗主题共用。
- 修复 AITag 同页／翻页重叠作品重复显示，以及首图资料陆续就绪时整批卡片反复搬列、闪屏的问题：按作品编号合并，保留已有首图与本地缓存；同一组条件下后补命中接在已显示结果之后，主动更换筛选／搜索／跳页才重新排布。首图切换本地地址时保留已显示画面直到新图就绪；缓存模型识别与逐项筛选结果，忽略缩略图取整造成的微小比例差，减少不必要的整批解析和估高，保留原有筛选、预取及原图保存速度。
- 提示词库宽电脑端收窄片段／组合切换区域，右边缘与下方文件夹侧栏对齐，兼顾普通与玻璃主题的留白。提示词库、风格串、画师库、角色库和收藏库的空状态共用正文整体居中，目录收展与窗口变化自动更新，窄屏避免内容被裁掉；图片列表与顶栏把手保持原布局。
- 提示词库片段与组合移除重复的「管理目录／管理分类」入口及整树管理窗口，统一通过文件夹标题的加号、铅笔和垃圾桶新建、编辑与删除，一次保存生效。组合的「合并分类」收进编辑窗口的默认折叠区，继续确认影响条数、保留目标层级并支持失败回读及重试；修复异步读取后上级短暂显示根层的问题，保留主动移回根层操作。
- 修复 AITag 筛选加载被慢原图卡住：首图资料就绪即释放资料等待名额，后续批次继续读取，原图独立保存并更新状态；组合筛选先排除本地已能确定不符的作品，后端优先读取当前等待项，保留原有请求间隔、去重及失败保护。资料积压时同时暂停追加与下一页预取，缓解后恢复。修复本地关键词／提示词搜索漏查首图缓存，提示词只新增匹配首图正向及角色词，避免首图负面词、模型或图片地址误命中；兼容原列表、整组详情与收藏／缓存组合，不必先打开详情才能搜到已有提示词。
- 修复目录树嵌入收藏侧栏、Roll 和提示词窗口后重复绘制内层面板、圆角与玻璃边框的问题，嵌入树只负责内容布局，由外层统一承托。风格串、画师／角色、收藏夹和提示词目录的新建／编辑共用紧凑窗口；提示词主导航补齐标题铅笔与删除，普通操作一次保存即生效，不再进入整树管理后重复保存。片段用途默认折叠，组合合并等低频功能保留在管理入口；移除管理树逐行重复工具。同步修复确认框被目录窗口遮挡、异步就绪后名称焦点及保存中返回保护，不改顶栏把手或已有资料。
- 提示词库片段与组合统一新增文件夹入口：选中目录后点击共用标题加号，默认在其下建立子目录；选「全部／未归类」时默认根层。新建预填上级并聚焦名称，重新打开不残留旧上级或目标覆盖；管理窗口复用同一标题加号，移除组合行内重复加号，保留手动选择上级、片段批次保存及失败重试，不改顶栏把手或已有内容归属。
- 所有已有文件夹统一使用共用目录树组件：风格串、画师／角色、提示词片段／组合、收藏夹及 Roll、分享包和图片取用入口支持任意层级新增、改名、调整上级与删除，电脑展开树导航，手机显示完整路径；电脑可拖动目录移入其它目录，或拖到导航顶部的临时根层目标移出，保留手机与键盘的上级选择，防止误拖到自己或后代。数据仍按业务独立，父目录包含后代并去重计数，归属勾选只改主动触及的目录。旧平面文件夹只读显示在根层，保留原 ID、作品和多归属；删除目录保留内容、提升直接子目录，移动结构不改配方。收藏夹保留颜色、同级排序与图片拖入；组合保留自定义标签、空分类及超千项／含分隔符的旧分类，层级使用现有 settings 与版本保护，不改数据库结构。
- 统一 AITag 与收藏库搜索框内的筛选胶囊：从左到右、输入在后，共用外观与「+N」收纳；收藏库无需再横向拖动寻找已选标签，点击收纳直接打开原筛选面板，保留多标签交集、关键词、焦点和桌面／手机开关行为。极窄手机收起框内搜索图标，给条件和输入留出空间。
- AITag 生效条件胶囊并入搜索框，从搜索图标后由左向右排列，关键词输入接在条件之后，取消顶栏下方独立筛选行；保持单行高度并优先保留输入空间，宽度不足时以「+N」打开原有筛选面板，完整条件与逐项移除在面板内可达，重置统一留在筛选面板。桌面／手机共用搜索输入，增删条件保留未提交文字、焦点及既有检索语义。
- 提示词库组合范围补齐独立文件夹浏览：与片段共用顶栏文件夹入口，电脑按需展开左侧分类，手机使用紧凑选择器；沿用用户自定义分类、多分类归属、预建空分类及新建／改名／合并管理，显示全部、未归类与完整数量。组合与片段的分类归属、目录选择、展开偏好及标签筛选分别独立，组合分类改名不影响片段同名筛选；继续与搜索共同生效，不改写已有组合或新增存储。
- 加宽提示词库「片段／组合」范围控件：分段按钮增加两侧留白，窄电脑下拉框为文字和箭头留足空间，保留原有高度、单排操作与顶栏把手。
- 提示词库顶部范围精简为「片段／组合」，移除电脑和手机的「全部／原文」入口，默认进入片段；旧范围偏好只读回落，目录与数量按片段统计。已有原文记录及其收录、详情取用和低频管理继续保留，不改写资料。
- 提示词库目录从筛选中移至顶栏独立文件夹入口，主列表和管理窗口统一使用文件夹样式导航：电脑左侧树形分支可展开／收起，手机为紧凑层级选择器，父目录数量按条目去重；导航收起保留目录、搜索、滚动及详情。目录管理归入导航标题区；手机范围选择和低频 AI 提取收进原筛选，保留单排操作与原顶栏把手。
- 提示词片段改用可编辑目录树：提供两层初始模板，所有层级均可新增、改名和删除，片段可多目录归属或未归类；主列表与管理、收录、编辑、生成及提取共用当前目录，不增加常驻侧栏或改动顶栏把手。旧分类只读兼容，不批量改写已有资料。
- 内容搭配随当前目录选择全部或部分参与，父目录可作为子树候选池，父子选择不重复抽取；动态快照保留正负词、目录路径与来源，改名、删源、锁定及局部重抽不覆盖已有草稿。实验室分类编辑、整段转换、记忆、历史和风格串分享同步保留动态内容。
- 创作助手新增实时读取目录及按目录查找片段的工具，创建／更新、AI 生成／提取和导入后自动分类使用当前目录；未知归属明确核对，读取失败不调用模型或覆盖资料。目录保存使用版本冲突保护，可重新读取，删除目录保留条目并提升子目录。
- AITag 筛选新增「排除氛围参考」「排除精准参考」独立勾选，默认关闭，可同时启用并与原有条件取交集；按首图生成信息判断整组，不为筛选读取后续图片。缺少可用首图信息的作品暂不匹配，沿用现有在线补齐、离线缓存与自动追加流程，支持逐项移除、清空和同次浏览状态保留。
- 修复创作助手把长分析、标题和列表误判为「提示词」框的问题，取消按字数与逗号自动套框；明确标记的生图提示词、程序代码与普通文本分别展示，保留原文复制和折叠。补充助手输出格式约定，解释留在框外；旧对话只修正显示，不改写历史内容。
- 实验室新增独立「参考」分区，集中放置 Vibe 与精准参考；文生图显示「全局／角色／参考／参数」，图片编辑显示「底图（画板／画布）／提示／参考／参数」。按当前模型和编辑模式能力显示，当前 V5 系列自动隐藏，正在参考页时回退有效分区并保留配置；切页保留草稿、控件挂载及滚动位置。通用名称统一为「精准参考（Precise Reference）」，保留「角色／画风／角色与画风」类型，管理窗口、设置、参数、统计、助手、错误提示及多语言同步。

## 2026-10-26
- 修复本机网页导出较大 Vibe 文件时出现「Maximum call stack size exceeded」或无下载的问题；详情一次导出全部编码，组合独立导出，增加执行中防重入与真实保存／下载结果反馈，取消不报错。归档详情新增受引用保护的资料／单份编码永久删除，保留归档恢复；风格串、历史、组合、助手与本端实验室草稿引用及在途任务会阻止删除，不自动解绑或付费重编码。
- 修复角色库等共用瀑布流在图片真实比例返回后短列持续留白的问题：保持当前可见和已浏览卡片的位置，只重新平衡视口下方尚未浏览的尾部；角色参考封面保留上游已有宽高，图片加载前即可参与估高，旧无尺寸缓存仍由自然尺寸校正。尾部追加、固定列宽与侧栏伸缩继续保留原有行为。
- 提交前并行审查补齐 Vibe 边界：同模型／提取量的不同完整参数编码可独立保存并兼容旧资料，缺少原模型的 PNG 不再误用当前模型；免费导入的迟到结果保留最新开关、参考与编辑，清空后释放忙碌状态。分享包保留未知提取量的其他参数并在入库前校验，随机抽取遵守等待期间最新屏蔽名单。
- 修复启用 Vibe 或角色参考时无法使用生成过程预览的问题：普通与流式生成共用参考读取、模型／模式校验及费用输入，保留编码缓存、强度和最终保存；成员网关仍按原有普通生成处理。
- 画师库文件夹导航整合「全部画师／偏好画师／已屏蔽」范围，与分组、搜索、样张和统计取交集；取消重复的只看收藏入口，完整目录先筛再分页，保留收展状态、选择与真实分组计数。补齐状态名单读取中、失败重试及实时更新，不改写爱心、屏蔽、随机排除或 Roll 规则。
- 对齐官方 Vibe：按实际模型匹配与保存编码，修正官方文件哈希／类型及多模型、纯编码导入；支持官方组合和 PNG 内嵌编码免费复用、追加／替换与组合导出。保留负强度和超过 1 的输入，按绝对值归一化，展示缺失与参考附加费；兼容补充元数据、保留旧图片与编码，不自动付费重新编码。
- 画师库随机抽取增加独立的「排除已偏好画师」「排除已屏蔽画师」选项，默认关闭并在本端保存；勾选后彻底排除，剩余不足按实际人数展示，全部排除或名单读取失败时提示并保留当前批。沿用现有设置浮层、样张版本、分组与随机方式，Roll 串规则保持。
- 优化收藏库打开、切换与关闭详情的卡顿：复用未变化的卡片和详情，共享标签候选，折叠参数按需创建；合并悬浮按钮同帧尺寸测量并减少滚动定位的重复扫描。保留一次完整展示、原有布局、真实卡片高度、组内全部图片及返回位置，收藏与编辑保存流程不变。
- 精简「AI 提取分类」弹窗：原文编辑工具默认收起，保留清空／撤销；明确文字来源与看图推断的区别，按分析／保存阶段切换主按钮，删除空白时的无效操作及重复说明，费用提示靠近操作区并隐藏连接内部 ID。现有入口、候选审阅与草稿保留继续沿用。
- 修复 Windows 安装版漏带存储位置与导出目录脚本的问题，避免主进程因缺少模块无法启动；打包回归同步核对实际导入、脚本复制清单与最终应用包白名单。
- 分享包导入预览改为风格串同款图片卡片，沿用布局／列数及主题，电脑与手机可看图独立勾选；操作收紧到顶部一至两排，文件夹、批量选择与包信息按需展开，取消独立底栏。包内封面支持放大和左右翻看，退出只收起大图。配方及原始描述默认折叠，长 JSON 不再撑满列表，原始资料完整保留；无封面、旧包、目标文件夹、导入范围与失败重试保持兼容，预览不提前上传或入库。
- 提示词库接入可选「AI 提取分类」：粘贴文字或读取 PNG 原词／主动看图，审阅六类候选后勾选入库；保留最新统一列表、原文直接收录与现有取用搭配，补齐四语、费用及发送范围说明。提取草稿跨刷新保留，修复恢复图片空预览、未译中文误入库、合并超长及权重组标题误识别；批量保存保留失败原因与候选，同一候选重试复用创建身份，避免已入库但回执丢失后重复保存。
- 分享包导入可新建文件夹或选择一个及多个已有文件夹，新夹按包文件名预填并可改名；同次导入及失败重试复用目标，配方保存后归类失败可单独重试，不重复建串，完成后可直接查看目标文件夹。
- 风格串与收藏库补齐多文件夹归属：单条、作品组及批量复选仅增减触及关系，拖入具体夹追加且保留原归属；父目录计数对同一串去重，删除文件夹保留其他归属、配方及原图。兼容旧单归属，收藏图片选择与创作足迹同步识别全部收藏夹，沿用画师／角色多分组和提示词多标签的既有能力。
- 修复角色、画师及 Roll 分组导航的「未分组」常驻蓝框：无拖放目标与未分组身份分开，只有拖到有效分组时临时高亮，离开或结束拖动即清除。

## 2026-10-25
- 补齐画师库、角色库和 Roll 分组的数量：全部、未分组及自定义组按完整有效目录计数，桌面名称右侧及手机下拉同步显示，不受分页和搜索影响；读取中或失败显示未知，拖放或归属变化后更新。
- 补齐角色库、画师库及 Roll 画师管理的卡片拖入分组：单张或已选多项可拖到自定义组追加归属，保留原分组和选择，重复加入不重复保存，失败可重拖；修正 Roll 分组成功提示被当成红色错误显示的问题。
- 统一分类面板与风格串文件夹的操作：画师／角色及 Roll 画师侧栏标题旁直接用加号新建，选中组同排改名和删除；收藏夹新增改为独立加号，目录图标、侧栏材质与宽度、选中样式同步对齐，保留收藏夹颜色、排序与各入口的手机导航。
- 去除收藏库画廊的整页文件拖入导入遮罩与快捷导入，拖动仅用于把已有作品整理到收藏夹或未整理；本地图片仍可通过「加入收藏库」窗口选择或拖入。
- 画师库与角色库新增个人多分组：文件夹图标按需展开，支持新建、改名、删除及已选条目批量增减归属，删除分组保留条目与图片；完整目录先筛选再分页，库页随机仅在当前组内进行，同名角色 Tag 与自定义角色分别记录。Roll 画师管理复用分组浏览和整理，保持本轮固定项、来源及概率；切页保留管理草稿，同版本回读不重置浏览位置。
- 收藏库电脑分类侧栏与「管理提示词」用途导航采用顶栏文件夹图标按需收展，默认收起并记住各自本端偏好，收起保留当前分类与筛选；风格串与收藏库的电脑分类面板共用顶栏避让及侧栏底边留白，保留大图空间。
- 文件夹面板底部与左侧主侧栏对齐，沿用同一玻璃主题留白设置；补齐 Tag 资料浮窗及封面材质标记，保持现有内容与操作。
- 修正透明主题下风格串文件夹区域从页面顶端铺开、标题与新建按钮被顶栏遮挡的问题，目录按真实顶栏高度避让；手机纵排不重复预留顶栏高度，收起仍释放展示空间。
- 风格串新增层级文件夹整理，适配最新主分支；文件夹区域默认收起，从原顶栏图标展开，本端记住收展与目录选择，收起仍保留筛选并释放图片展示空间。支持单条／批量移动和桌面拖放，删除文件夹保留配方与图片；补齐繁中、英语、日语和韩语文案。
- 修正文件夹内新建风格串后保活列表未更新、需要切窗才出现的问题，成功回执立即同步且迟到旧读取不覆盖新归属；新建、编辑与移动弹窗接入页面活动状态、焦点及手机返回层。独立 Android 数据库补齐真实写入行数，避免实际保存后误报冲突，保留并发校验。
- 修正源码启动器按 Wrangler 命令包装文件判断依赖就绪的问题，改查实际启动使用的 CLI；依赖缺失时按项目锁文件恢复，不再用单包补装改写固定版本。补充 Windows 隔离工作区目录链接清理规则，避免归档时误删共享依赖。
- Pixiv 自动登录等待时始终保留手动粘贴官方回调地址的备用入口；迟到的轮询状态不能覆盖已完成的登录。
- 提示词库片段、组合、原文统一为项目现有的封面卡片，接入图片布局、磨砂信息栏与悬停动效；无封面显示类型图标和正文摘要。删除独立放左上角，右侧放悬浮编辑、文字复制及有封面时的图片收藏、下载与复制，沿用共用避让和换列；手机沿用长按显露，取消或删除失败保留记录，顶栏及把手不变。
- 取消提示词库常驻片段分类侧栏，电脑和手机统一从现有筛选选择用途；电脑选中后在原筛选按钮显示类别名称，窄工具区也保留名称，手机继续使用原图标布局。切类别保留搜索和标签，组合分类管理及顶栏把手保持原样。
- 恢复电脑端片段分类侧栏及各类别数量，手机继续使用现有筛选用途，不新增侧栏或横向分类栏；组合筛选新增「管理分类」，支持预建空分类、重命名和显式合并，保存与详情可选择预建分类。保留组合无分类及多个标签，分类操作只更新组合标签，不修改片段／原文同名标签、正文、封面或参数，顶栏把手保持原样。
- Roll 来源选择窗取消底栏，将来源操作、手选确认与关闭移至顶部；点击顶部已选摘要按需打开画师 Tag 浮层，保留大图空间。
- 修复提示词库编辑已有片段时静默截掉第 13 个及后续标签的问题；仅修改名称或正文也会保留全部自定义标签。
- 组合分类改用完全自定义标签，允许留空或多个，不预设类别或自动归类；补齐搭配保存、实验室收录、AI 搭配候选保存时的填写与已有标签选择，以及组合详情就地编辑。编辑／另存保留原标签，可显式清空，失败保留草稿；标签筛选沿用现有顶栏入口和交集规则，标签修改不改变提示词或参数。提示词库顶栏同排控件统一为电脑 40px／手机 44px；手机把手保留左侧，去掉旧的单独一行留白，与其他控件同排等高，电脑把手位置与形状保持。修复手机详情编辑时，保留子树重连触发错误返回、导致搭配窗口自动关闭的问题。
- 修正手机顶栏展开把手遮挡 Roll 来源按钮：仅手机断点将把手移到顶栏左侧独立位置，保留看图高度与原触控范围，不新增工具行或缩小控件；电脑位置保持顶边中央原样。

- **提示词库按收录、检索与使用统一整理**：默认「全部」汇总片段／组合／原文，一次搜索覆盖正文、负面、已有双语和组合全部角色，切范围保留查询，名称优先并高亮命中处。紧凑卡片以「使用」为主，收录支持可选标签、保存并继续及主动查看定位；编辑原文整理为片段时另存并保留源记录。搭配、编辑组合、复制组合数据明确区分，库页使用先预览和确认，再一次进入实验室，复用真实草稿、正确正负分栏及撤销。手机顶栏收紧为范围选择器和图标，原把手不变；旧管理、封面、参考和 AI／包能力保留，补齐嵌入管理的包面板及未保存关闭保护。修复手机首次打开使用面板时自动关闭、搭配父窗口缺少返回层的问题，逐次返回只关闭当前一层。

- Roll 来源入口图标旁保留名称，第二行显示当前来源串数和画师数或「画师库」；底部直接应用操作与取消／手选确认分组，窄屏自然换行。
- Roll 来源选择器新增「使用全部风格串」：汇总窗口已加载的全部个人串，不受当前搜索、筛选或分页影响，忽略手动取消状态，按跨串出现次数聚合后直接应用并关闭；无可用画师时保留原来源且沿用全局屏蔽，不自动生成。
- Roll 来源选择器新增随机选取：数量默认 3，从当前完整筛选结果中无放回选取可用来源串；可继续手动调整，数量无效或来源不足时保留原选择。确认应用后仍由用户手动开始 Roll。
- Roll 来源抽样统一识别括号、全角及转义写法的画师样张；旧记录中同一画师的多种写法合并时保留任一排除标记，避免误判没有样张或重新抽中已排除画师。
- Roll 画师来源改为随机补位来源集合：默认使用完整画师库，也可选择多条已有风格串限制随机补位；来源串选择数量不受单张人数限制，固定 Tag 与单张人数规则保持不变。画师跨来源串出现次数影响相对抽取机会（同串重复不叠加），并与偏好倍率共同生效；来源不足时不回退全库。保存来源快照，源串后续变化不静默改写既有条件。
- 实验室、Roll 与画师样张同时遇到记账和队列收尾异常时完整显示两项原因，避免只显示第一项；已保存图片保留，不自动补图或重复保存。
- Roll 保存封面时校验上传返回的图片地址；无效回执保留为失败项，批量继续处理其他候选并可单独重试。
- Roll 的「管理画师与偏好」新增「从风格串提取」：从已选风格串中提取实际启用的正向画师 Tag，去重后并入固定列表；不带入其他配置、不修改原串或生图。屏蔽／排除和人数上限继续生效。
- 收藏库保留全部收藏准备齐后一次性完整展示，修复历史收藏超过 100 张时漏显示：按后端实际页大小读取，取得总数后最多并行取三页，任一来源失败仍保留上一份完整列表。复用有效串快照与未变化的 AITag 解析结果，强制刷新仍核实真实来源；减少首次兼容检查和收藏夹计数、作品排序的重复工作，保留全量搜索、作品组和原有浏览顺序。


- 修复成图已收齐、流正常结束却缺少本地记账回执时未提示的问题：保留图片并明确提示「记账状态未确认」，已有成功／失败回执保持原结果；电脑与手机共用，不触发重复生图、保存或扣账。

- 生成预览优先最新进度和最终图，跳过积压的旧过程图，取消逐帧绘制等待；关闭过程预览仍实时接收保存、排队和完成状态。后台 ZIP 成图与成员网关结果也可在记账前交付并开始保存，继续等待记账、保存及公共队列清理全部落定才交接执行位；普通 ZIP 接口兼容原有回执。
- 图片编辑复用同一次真实像素预处理结果，减少重复解码，蒙版草稿保存与请求描述符准备并行且可靠等待；费用确认、画布坐标和蒙版处理保持原有语义。
- Roll 新增「已出图但未保存」筛选，详情按当前筛选、轮次与排序浏览并在首尾禁用翻页；保存后候选移出筛选时自动接续下一项、前一项或收起详情。批量保存逐项继续并反馈成功数、失败编号和原因，重试仅处理失败与未处理项；保存关联遇到并发更新时先回读最新记录，无法确认时暂停并保留未处理项，避免旧版本覆盖。
- 缩短生成最后阶段的串行等待：完整成图收到后立即开始保存，与记账及公共队列收尾并行；画师统计与提示词关联并行，多条关联批量写入。保存和必要收尾全部完成才交接单并发执行位，保存失败仍保留成图且不重复生成，编辑费用沿用本轮结算快照。
- 实验室四模式、风格串、Roll 与画师样张统一明确反馈保存阶段；最终图保留可见，保存时不再停留在末步采样提示，手机端同步接入提前保存流程。
- 修复画师图包接入时迟到的旧来源核验，避免已完成分片被误判失效；目录版本与标签保持一致，旧图片请求不再使新集合失效，暂停、校验失败及旧图片地址仍保留可用资料。Windows 源码启动器加快监听状态查询，降低负载相关重启超时风险；原有身份、端口、进程树保护和超时保持不变。
- AITag 滚动追加取消 800 条上限，继续按瀑布流短列自动加载并预取下一页；失败后显示明确原因和重试入口，不无限自动重试。离线或缓存中的未知元数据不猜作筛选命中，也不阻塞分页；元数据可先供筛选使用，原图仍后台保存，只有持久保存成功后才标为已缓存。

## 2026-10-24

- AITag 作品详情新增批量保存风格串与「保存后跳转」图标开关：标题栏采用无底色、无边框的组合图标，分别表达多图保存和保存后跳转，开关通过图标颜色区分状态。默认开启并按本端记住；单项成功可打开编辑器，批量全成功可跳转列表，部分失败留在详情供重试。批量按每张图片保存独立完整配置，图片未完整加载时中止，不误用首图。

- 画师样张生成不再在卡片底部插入「正在生成样张…取消」状态行，改由右下角旋转加载圈反馈；点按可查看状态与操作，卡片排列不再被撑高。状态浮层支持 Tab／Shift+Tab 焦点循环，Esc 关闭后回到入口。

- 在实验室与预设工作台的提示词单元右下角，为词库识别出的画师／角色 Tag 增加圆圈 i 资料入口，可查看名称、中文名、有效作品数和图片，并复用现有样张、偏好与收藏操作；普通 Tag 不显示入口，也不会自动生图。资料窗与样张设置随页面隐藏，返回保留窗口、样张版本与未保存设置。

- 提交前复核修正：分享包范围标记改用导出时读取的最新风格串清单，读取失败会中止导出；整段编辑标题统一为「全局正面提示词」，实验室随机对话在宽窄布局切换时保留打开状态与临时编辑。

- 分享包自动记录本次导出是「整库打包」或「部分打包」，导入预览显示范围和包内条数；旧包显示「未记录」。该标记只说明当时打包范围，不代表原创证明或内容防篡改。

- 实验室及预设工作台的编辑方式与随机搭配统一放入右上公共工具区：编辑方式改为文本行／树状列表状态图标，点击切换整段与分类，配套选中态、悬停提示与可访问名称；随机使用无文字骰子，仅分类模式显示，角色随机入口同步限制。全屏电脑使用纯图标，进入「更多操作」时与其他操作一致，切换与随机搭配均显示图标和文字、各占一行；第二层只保留原有三个分区及滚动／快捷键。全局模块标题、占位文字及设置名称统一为「全局正面提示词」，不改已有提示词与参数。

- 修复深色模式下原生下拉选项浅底白字、难以辨认的问题：所有页面统一为展开选项和分组设置主题实色背景及配套文字，禁用项与系统强制颜色同步适配，保留现有下拉外观、键盘及手机选择行为。

- 清理翻译词典中的三个重复键，保留原来最后生效的译文，并加入重复键回归检查；桌面快捷方式遇到已有安装版或自定义入口时原样保留，只输出一句简短提示，设置页同步显示保留提示。真正创建失败也不再把完整 PowerShell 命令和堆栈刷到日志或界面。

- 修复分享包「打开文件夹」时底部状态栏闪动的问题：加载提示留在按钮图标原位；重试期间保留旧错误提示，等操作完成后再更新。

- 分享包导出按钮旁新增「打开文件夹」，电脑本机优先打开本次文件实际保存的目录，取消或失败后仍保留上次保存位置；尚无导出回执时可打开已设置的固定目录或安装版系统目录。浏览器自行下载时准确说明路径限制，手机和局域网页面不会误开服务器电脑目录。

- 分享包的「免费来源」更名为「来源链接」，明确用于填写原帖或发布页面，仍可留空；填写处、卡片详情、错误提示及多语言统一。导入／导出及「导出已选」改用文件进出图标，避免上传／下载箭头引起方向误解。

- 复核 `.naia` 的真实接口往返，修复带封面包因缺少图片后缀被拒绝导入、同毫秒批量上传后重试可能串用封面的问题；已有 Vibe 编码内容冲突时明确拒绝误用旧编码。兼容长名称／正文、旧空文本与内嵌封面，统一导出／读取的素材数量边界，来源达到上限时仍可空白或重复声明后再分享。修正坏文件仍保留旧导入预览、保存后列表刷新失败提示及多语错误展示，补真实 SQLite／R2 往返回归。

- Roll 选画师列表与画师库统一：按真实样张比例排列瀑布流，消除固定图片框的多余留白，并共用图片布局与列数偏好；复用整套悬浮封面，接齐生成、单页删除和左右翻图，按钮顺序、显露方式、版本隔离及操作确认一致。点击图片仍锁定画师，切版和翻图保留筛选、滚动与选择。

- 修复 Roll 偏好倍率滑条拖动卡顿：本轮与完整配置入口复用稳定的排除名单，倍率变化不再被误判为画师目录变化并触发全库筛选排序；滑条、数字框及最终保存值仍即时同步，真实搜索和排除条件变化继续正常刷新。

- Roll 画师的「偏好抽中倍率」增加滑条，与数值输入双向联动，常用范围 1～100 倍、步进 0.1；可输入更大倍率并同步扩展滑条，已有大值不截断，拖动时范围不回缩。默认仍为 1 倍，不自动增加收藏画师的抽取机会；沿用原有抽取、保底及记录／轮次保存逻辑，与提示词权重独立。

- 新增风格串 `.naia` 专用分享包：全部、完整筛选结果和已选条目可批量导出，封面可选不带、压缩或原图；完整配方及必要 Vibe 编码、角色参考随包迁移。导入先校验并预览，支持搜索与选择后批量新建，成功项不重复导入、失败可重试。保留作者、免费来源和分享说明，卡片信息窗可查看，普通编辑不丢出处；本阶段使用专用封装与混淆，不做签名、在线授权或防转卖承诺。同步补齐电脑大包分块保存，沿用导出目录并保护同名原件。

- 重新整理 Roll 内置推荐：质量、细节增强、皮肤材质、景深、光照、年份和背景归公共提示词，角色栏只保留人物和姿态描述，全部原词保留。共用推荐入口同步采用该分栏；仅新建或主动套用推荐时使用，不改已有记录、自定义预设或已存画师模板。移除打开旧默认记录时自动替换推荐草稿的逻辑，避免随后保存时改写原配方。

- 画师库与 Roll 选画师列表统一支持逗号多词搜索：中英文逗号均可分隔，任意搜索项模糊命中画师 Tag 或中文名即展示，重叠结果按画师原名去重；忽略空项和重复搜索词，保留原筛选、排序与加载方式。完整画师目录同步支持名称中间子串，清空或仅输入逗号后恢复普通目录，两个入口使用相同搜索提示。

- 画师库 V5 正式接入 STYLISH-8000，补齐原六包缺少的 7,742 位，七包合计覆盖 54,880 位画师。设置支持逐图包下载、暂停、续传和接入已有文件，也可全部下载；每片校验成功即可使用，缺片或后续失败不影响已可用样张，旧六包关联、历史地址和 V4.5 图片保留。公开 Tag 词库更新为 334,604 词／155,052 位画师；画师库与 Roll 的完整目录改为词库与所有已接入图包名单的并集，本次补入 1,563 位至 156,615 位，保留无图词库画师。有图筛选与画师库随机按当前版本的可用样张执行；图包独有名字保留原名、不显示假的作品 0，精确优先且归一化冲突不串图；不回写全局 Tag 词库或角色库。

- 画师库 V5 接入六个明确 `NAID5F` 命名图包（约 15.17 GB），逐包固定版本与 SHA-256 校验、流式索引并合并有图画师目录，实测覆盖 47,138 位画师；原始 91,236 页按同画师完全相同图片数据去重为 47,138 页，不同样张保留，原始图包不改写。整组齐备后才切换，下载或索引失败保留原关联。V5 Full／Full Medium 自建样张与 Curated 按真实模型隔离，旧模板原样保留、由用户主动修改后使用；旧图包、历史图片地址与收藏继续保留，V4.5 来源不动。界面明确标为 V5 Full，单卡使用 V5F 短标并保留原布局。补充核查边界：文件名 Curated 表示人工精选，旧精选 6,145 张与 Full 文件图片完全相同，不能据此断言接错生成模型；另完整核验 STYLISH-8000，实测补齐全部 7,742 个查看器缺口，六包加此分片的画师并集为 54,880。STYLISH 当前仅下载核查，尚未关联。

- 画师封面在屏蔽按钮下方增加单张删除图标，逐页移除当前模型的自建或图包样张；删除后就近接续翻图，失败保留原页。样张筛选、随机池与 Roll 预览同步排除已移除图片，刷新与迟到保存不会恢复；历史、收藏及原图文件保留。

- 移除画师库顶栏「样张操作」按钮及下载／复制弹卡，清理对应状态和历史层过渡；保留封面的生成、翻图、版本切换、屏蔽与偏好。

- 画师封面右侧按「爱心 → 生成 → 版本切换」竖排，生成与版本按钮共同按悬停／聚焦／长按显露；版本号与缩小的双箭头上下排列。Roll 共用版本样式并启用触屏长按入口，切换版本后收起辅助操作。

- 修复手机 Roll「管理记录 → 新建记录」时旧菜单关闭动作连带关闭新配置窗口的问题，复用已有历史层切换；新建草稿稳定打开，取消不会保存记录或触发生图。

- 画师库与 Roll 串共用完整图片生成设置和命名预设，支持双向互选、各自自定义及完整角色栏／参数保存，当前记录与各版本模板分别保留。画师替换位统一为 `{style}`，兼容旧 `{artist}` 并保留原权重作用域；画师库完整支持对应版本的模型与 Effort。画师封面新增无文字生成图标，已有图时叠循环小标；左右切换全部自建和图包样张，支持悬停、键盘与触屏长按。同步修复预设保存期间手机返回层保护及禁用按钮冒泡选择问题，沿用费用确认、后台保存与旧图保留。

- 修复画师库随机浏览被数量排序替换成完整目录、被残留收录／生成筛选截成空白或不足人数的问题；6／12／24 位随机结果保持固定集合，再次抽取和返回目录正常。修复画师与角色目录在小候选池近期覆盖后反复抽中排序前几位的问题，保留原概率模式并采用无重复随机补足。

- 修复画师增量统计接入后 GitHub 提示词库检查失败的问题：补齐旧内存 D1 测试夹具的真实事务批处理，覆盖失败回滚及后续批次恢复；相关关联、标签与存储回归统一纳入现有检查，不跳过统计 SQL 或原图引用保护断言。

## 2026-10-23

- 画师库与 Roll 选画师列表统一支持按收录风格串数、生成图片数升降序排列，并可组合已收录／未收录、已生成／未生成筛选；与搜索、收藏／锁定等现有范围共同生效，完整目录先筛选排序再分页。统计未就绪显示未知并提供重试，筛选收纳在现有工具栏内，保留图片、锁定与偏好，不改变 Roll 抽取概率。
- 画师库新增每位画师的「收录风格串数／参与生成图片数」与对应全目录排序，同串／同图重复 Tag 只计一次，多位画师分别计数。首次分批读取全部现存历史与风格串，之后以精简快照和原子增量维护，不再重复解析全部提示词；图片删除扣减参与数，串的修改／删除同步调整收录数。创作足迹的画师、标签与角色统计取消 4000 张截断，保留时间范围；统计仅辅助查看，不自动改变爱心偏好或 Roll 抽取概率。

- Roll 推荐模板保留全部默认内容，将角色、场景及画面描述移入现有独立角色栏，公共栏保留质量词与画师位置，便于分别修改；生成时合并后的词序与原配方一致。新建和主动套用推荐共用分栏默认值，已有记录、自定义预设和作品不自动拆分；旧默认草稿升级保护已填写或主动留空的角色栏及结构化角色。

- Roll 生成配置支持保存多套命名自定义预设，完整包含公共正负词、角色内容和模型、尺寸、步数、采样器、CFG、Seed 等参数；可套用、另存、确认更新或删除，推荐预设保持只读。预设独立持久保存，套用只修改当前草稿，不回写已有记录和作品；已有候选的冻结配置可另存为预设。

- Roll 配置只保留推荐质量词与手动自定义，移除「载入风格串」及「从风格串开始」入口；普通新建使用推荐正负词和默认参数，不再隐式继承当前记录。已有记录与作品保持原样，从当前候选固定画师继续 Roll 仍沿用原公共配置与 Seed。

- 在资源页及相关选择弹窗的顶栏下沿增加居中数量小字，区分总量、筛选结果与已加载部分；文字不参与布局或拦截操作，保留原把手、顶栏高度、控件排列、已有计数和图片滚动穿透行为。

- 风格串相似组在「X 条相似」旁显示相似度百分比，取组内任意两串加权相似度的最低值；所有组按未舍入分数从高到低排列，同分保持原序。删除成功后按剩余成员更新分数与顺序，当前展开组保持；分值复用扫描时已有的成对计算，不增加一轮全量比较或扫描历史存储。

- 风格串多条对比改为只高亮全组全局正向提示词的交集，非交集词和多余重复次数保留为普通正文；权重整项高亮同样要求全组一致，先匹配共同权重再匹配词本体。完整正向词默认四行、可展开查看，删除成功后按剩余成员重新计算交集。

- 风格串查找相似将 NovelAI 有效权重真正纳入归组和排序，覆盖画师主次、整体倍率、正负方向与重复次数，按官方前端语义处理数字覆盖及括号倍率；不确定权重列入待核对。重复正词默认最多四行并可展开，1024px 起同组三串并排保留大图；相同词及相同有效权重整项强调，权重不同或未知时只强调词本体。修复窄窗口打开对比后放宽窗口时，退出原图会连带关闭对比层的问题。

- 创作助手每次启动工坊后首次打开默认进入新对话，不再自动接续上次会话；同次使用中收起重开或切换创作入口保留当前选择，旧对话仍可从历史列表主动继续，并发初始化不重复新建。

- 风格串「查找相似」补齐 NovelAI `::` 重置／闭合和末尾数值权重解析，补充官方画风、年份与复杂度线索，并修复跨组相似关系漏检。对比改为同组多条同时展示，使用更大、完整不裁切的预览图并支持点击查看原图；默认突出各串全局正向词的重复部分，其余正文、负面、角色、参考及参数折叠。每张作品增加悬浮删除按钮，沿用单条确认与当日记忆，成功同步更新所有相关组、失败保留，执行期间防止重复提交；关闭或打开原串再返回时保留查找范围、展开项和阅读位置。

- 修复创作助手每次查资料或执行工具后移动工作区快照、影响模型缓存复用的问题：已发送快照保留原位置，真实状态变化追加更新，每次模型调用前仍读取最新页面；采集时间变化不重复添加快照，内部快照不混入聊天展示、消息计数、编辑与重试，保留全部资料查询和工具能力。

- 风格串相似对比中的相同内容改用当前主题强调色标记，覆盖共同画风词、正负提示词及配置对照；切换对比串即时更新，保留原文、换行与重复次数。相同画师名可突出显示，数值权重差异仍保留；仅调整展示，不改识别规则或保存资料。

- 修复成员网关额度显示过多小数导致圆环文字溢出的问题：额度百分比统一四舍五入保留两位小数，同步覆盖侧栏、设置、手机底栏／资源详情、提示与刷新失败后的旧值说明；额度和张数计算保留原始精度，官方直连显示规则不变。

- 修正风格串「查找相似」的实际扫描问题：换行、结构标记、相邻权重组、画师前缀内括号及特殊权重可分别识别，残缺括号不再吞掉后续完整画师组；补齐明确的线条、上色及具名画风词，避免漏列差异。无画师匹配要求至少两个正向具体画风词、集合重合度达到 90%，通用词与负权重排除词不作为主要依据；缺数字权重明确提示，不猜值、不宣称画风一致。现有 1,046 条风格串只读复扫由 138 组／487 条变为 152 组／547 条，此前三对误归组已分开，原有正常相似组保留；不调用 AI，不改写、删除或合并原串。

- 风格串顶栏新增「查找相似」：默认在本地扫描全部风格串，可仅查看当前筛选结果，按画师与画风线索分组对比，共同画风、权重、其他正词、负面、角色、Vibe／参考和生成参数差异分别展示，并可打开原串。保留嵌套权重与重复词，避免因共同质量词或连锁相似误归组；线索不足及词库不可用明确提示，桌面／手机、明暗主题与多语言共用。功能只读，不调用 AI，不删除或合并资料。

- AITag 筛选新增「画师串」（含／无画师串，识别 artist: 等前缀及画师词库中的裸画师名）与「风格串」（已保存／未保存到风格串）两项，与模型版本一样作用于已加载作品并即时生效，稀疏命中时自动多拉几页补足列表。提示词搜索支持逗号分隔多个条件同时包含、以「-」开头排除：最长的条件交给 aitag.win／本地缓存检索，其余条件在已加载作品的正向提示词上细筛，单个条件保持原有检索结果。工具栏下方显示已生效的条件，可逐个移除或一键清空，筛选面板与空结果同样提供重置；桌面与手机共用。aitag.win 列表不带首图元数据、需后台逐个补齐，依赖元数据的筛选（画师串、模型、提示词细筛）把尚未补齐的作品视为待定：先隐藏并显示「正在读取 N 个作品的元数据」，补齐后按条件逐步出现，超过一页的待补齐作品依次轮询，一整页仍在等待时暂停自动追加，单个作品等待两分钟仍未补齐的不再阻挡后续加载。修复切换缓存、排序或月份后，以及搜索框中有未回车的草稿时，滚动到底不再追加下一页的问题；追加加载改按已生效的检索条件接续当前结果。

- 为收集悬浮窗的「提示词库」补齐繁中、英文、日文和韩文名称翻译，并同步修正旧文案回归断言。

- 补齐 Vibe 付费编码保存的回执核对：只有确认当前素材、模型与信息提取量对应的编码已入库，才清除恢复记录；异常回执保留编码，重试只补保存、不再次编码或扣账。补充经过实际 Pages、网关、D1/R2 的四模式、Roll 串、画师补图与 Vibe 全链路回归；检查只在测试中执行，不增加日常生图前的请求、确认或等待。

- 修复本地连接转发新增的压缩回包处理遗漏：解压后的正文同步清除旧编码与长度头，避免每次成功结算都被原生 HTTP 读取误判为「未收到有效回执」；同步覆盖 gzip／br／deflate、普通及流式生图收尾，不补交旧账。

- 修复本地代理在空闲连接回收边界随机断线／503 的问题，源码与安装版共用新连接转发；四模式、Roll 串、画师补图和新 Vibe 编码合并为带唯一凭据的原子结算，预算、个人用量和消费明细一起成功或回滚，丢失回执后有限重交不重复扣账。保留成功产物与明确错误提示，不自动回填旧账、不自动重发付费生成。

- 移除实验室模块自定义排序，按当前分区固定排列；保留模块展开／收起与四模式独立的默认展开设置，手机端同步可调，旧展开偏好继续有效。收藏详情固定按「标签 → 正向提示词 → 角色 → 负面提示词 → 参考信息 → 参数」展示，不再随实验室设置变化。

- 缩小设计主题的明暗预览：常规设置窗口内浅色与深色等宽并排，保留预览间距及主题卡片留白；窄手机区域继续纵向展示，完整工作区内容与原有比例保留。

- 修复画师图包预览裁边后残留 JPEG 压缩暗边的问题：在已确认的侧栏范围内识别实际画面边界，无法确认时保留原有保守裁剪，不沿深色画面追裁。画师库、收藏列表／详情、Roll 选画师与结果详情头像统一使用新版预览缓存，旧页面请求继续兼容；原图、下载、复制和已保存收藏文件保持不变，无需清缓存或重新收藏。

- 继续修复七处交互中的重复工作：AITag 多页详情只在资料变化时解析整组收藏元数据，保存状态不再反复解析所有图片；收藏按钮按当前快照共用查找索引，保留单图、整组、归档与旧来源匹配规则。
- 创作助手的后台页面标题跟随改为轻量读取，鼠标追光不再触发页面扫描；发送任务和实际操作仍读取完整最新状态。实验室输入和普通通知不再连带重绘无关保活页面，真实资料、外观与页面激活仍同步更新，切页保留原草稿与浏览位置。
- 预览操作和连续加载观察器不再因回调、忙碌图标或无关文字更新而反复拆建；真实按钮、尺寸及列表追加继续驱动换列、避让和下一页加载。助手菜单与 Tag 候选浮层在位置未变时跳过重复更新，实际滚动、窗口及软键盘视口变化仍即时跟随。

- 修复图库选图、详情及 AITag 保存状态更新时，共用按钮排布反复重建尺寸观察器、同步重算整批卡片导致的迟钝与居中滚动跳帧；布局只跟随实际尺寸和参与控件变化，相同结果不重复写入，保留扁图换列、标题／左侧操作／翻图避让及触控尺寸。生成历史同步稳定收藏与删除回调，打开详情及单图更新不再重绘无关卡片。

## 2026-10-22

- 恢复画师卡片的常驻 V4.5／V5 切换，放在右上爱心正下方，点击只更换当前画师样张，不打开样张菜单或刷新整个列表；Roll 选画师弹窗同步加入相同按钮，保留滚动、筛选、排序、锁定与偏好，目标版本缺图保留空封面。顶部全局版本切换继续承担整页切换，两种入口分别保留。

- 画师库封面统一为左上屏蔽、右上偏好，复用 Roll 画师角标与全局状态：屏蔽成功同步排除 Roll 并解除当前锁定，卡片仍保留；偏好按画师 Tag 同步收藏库与用户设置的抽中倍率／保底，切模型、翻图和缺图不改变含义。选中一位画师后从顶栏「样张操作」小弹卡切版本、翻图、下载／复制和生成样张，移除封面分享列、版本胶囊与重复收藏标记，保留原有样张来源、生成费用与失败恢复链路。

- Roll 选画师弹窗补齐画师库已有的四种排序：热度从高到低／从低到高、名称 A→Z／Z→A，直接复用共用排序规则；入口放在现有筛选栏，记住本页选择，切换回到列表顶部并保留锁定与筛选，浏览排序不影响 Roll 抽取概率。

- 提示词库统一为片段、组合、原文三分区，补齐通用片段、自定义标签、手动搭配与定向取用；四模式、角色、风格串、Roll 配置和图片详情共用收录与取用。输入名称可搜索个人提示词，与 Tag 在一个浮层上下分组；支持 @ 限定个人库，保留 Enter 选中确认、Tab 焦点导航与中文输入法行为。

- 重排 Roll 设置与画师管理：图片占主区，紧凑顶栏配直接分类筛选，偏好参数收进按钮旁的小弹出卡片，打开不挤动图片；移除说明段落、常驻参数侧栏与重复信息，图片和名字复用角色卡布局与全局信息栏偏好，名字居中、名称栏压薄，完成移到顶栏并移除底部操作条；封面只留屏蔽／偏好两角按钮。人数、权重和本轮张数采用对齐的独立参数行；展开设置保留图片与输入，切搜索／分类回到结果顶部；卡片复用图库悬浮、缩放及动效偏好，抽取规则保持不变。

- 重做 Roll 抽取设置：人数改为范围并与权重分行，上下限相同即固定；画师锁定／屏蔽移入独立样张弹窗，缺图保留空封面、样张过滤由用户选择。封面仅左上屏蔽、右上偏好爱心，屏蔽后卡片保留，爱心与收藏库同步，缺图也可收藏 Tag。偏好抽中倍率与每串保底人数均由用户设置，已锁定偏好计入保底，不足时停止并提示；页面、助手、记录保存与轮次复用共用规则。

- Roll 串统一为一个随机流程，取消全随机／固定权重／固定画师三模式及固定画师抽卡页。每串总人数包含固定 Tag，随机补齐剩余画师，所有权重逐条配方随机；固定 Tag 改为设置内搜索或粘贴添加、逐项移除。风格串、画师库和候选带入共用该规则，不再锁定原权重；保留全局屏蔽、样张过滤、旧候选与轮次，旧记录继续可用。原先记录的图库及详情 UI 优化暂缓。

- 修复 AITag 图片已显示后保存风格串仍重新下载、或因旧本地缓存文件缺失报错的问题：保存优先复用详情原图的浏览器缓存，将原始字节交给本地持久保存，避免后端重复向图床取图；读取失败明确标注「读取 AITag 封面失败」，保留重试和成功后跳转。实验室继续直接使用已有元数据，不等待图片或完整作品组刷新。

- 优化主导航收展：保留右侧原有连续伸缩与图片显示方式，减少瀑布流随宽度变化逐帧估高和重渲染；菜单文字、分组与子菜单平滑收拢，图标避免瞬间跳到宽栏中央。图片编辑画布对相同显示尺寸跳过重复更新，实际缩放仍即时响应。

- 实验室分类编辑入口统一为“随机搭配”：从全局打开可勾选人物、服饰、姿势、场景、镜头并填入全局，从角色打开可勾选四类并固定写入当前角色；未选内容、画师串、补充及其他角色保持不变，填入前对照与撤销继续可用。目标被删除时禁止填入，全不选时禁止抽取；内容库自由搭配保留原工作流。

- 实验室“Roll 场景／镜头”仅在开启提示词分类编辑且当前可编辑时显示；整段编辑隐藏该入口，按钮位置暂时保持不变。

- 实验室下方编辑模块改为独立面板：提示词、负面、Vibe、角色参考和参数等各自保留背景、圆角、细边与高光，间隙透出壁纸，取消整块连续承托；四模式及明暗主题共用，仍跟随实验室不透明度。顶部两栏连接弧度保持不变。

- 修复玻璃主题把嵌套面板误设为全透明的问题：Agent 会话历史抽屉、会话操作与更多菜单、设置中的模型选择／API 连接子页保留独立背景及模糊；模型／权限菜单、上下文说明、Tag 补全、收藏操作和悬浮工具条补齐阅读承托。玻璃与磨砂共用规则，普通设置分组和嵌入表单仍保持薄透，不修改预设或用户整体透明度。

- 实验室第二排编辑分区收紧并在上排模式按钮范围内居中，按反馈将收紧后的宽度再增加 25%（上限 30rem），保留两排共用底板的过渡弧度；选中项改用较淡的主题填充、细亮边与高光，未选中相邻项用短分隔线区分。四种创作模式共用，窄屏与触控高度保持可用。

- 收集悬浮窗的待处理、已保存、跳过和失败改为按风格串／收藏库／内容库分别记录；切换显示各自计数与结果，排队和在途任务始终计入复制时的目标，原生采集失败同样保留模式归属。

- 修复悬浮按钮自动换列导致作品列表反复收缩、伸张：补足按钮高度时将封面宽度保持在所属卡片列内，阻止图片宽高比反向撑宽封面并触发连续重排；保留向左换列、名称避让和按钮完整显示，所有复用此组件的封面同时生效。

- 收集悬浮窗保留整窗单层玻璃，模式选中项改为凸起的玻璃滑块，普通按钮悬停时显露反光与亮边；透明度、强调色、圆角、高光、边框及控件阴影统一跟随主题，移出、禁用或切回默认实色主题时清除玻璃控件效果。

- 按场景补齐悬浮操作：实验室预览的左右操作向内换列，避让中间翻图和底部工具；通用大图增加原图失败后的手动重试，电脑角色大图支持缩放与平移；Pixiv 多页大图增加页码、前后按钮和方向键，下载与详情跟随当前页。修复三个图片编辑模式的小预览遗漏操作通知、批量导入及清理候选无法用空格／回车勾选的问题。内容库的来源信息和连续浏览接线暂缓。

- 修复扁封面上的悬浮操作压住名称或被裁掉：按钮按实际可用高度向左换列，避让名称、状态、模型、左侧删除／版本切换及底部翻图；极扁或极窄卡片补足必要高度，保留按钮尺寸与原有显露方式。风格串、自定义角色、画师样张、内容库、Roll、生成历史及各图库共用，编辑、保存与生成按钮一起参与排列。

- 收集悬浮窗改为完整跟随当前明暗主题的图片材质：同步自选／内置背景、显示方式、图片强度、透明度、模糊、饱和度、折射、圆角及高光，移除固定模糊、55% 承托下限与圆角上限；仍不做桌面取样，默认主题保持纯色。文字对比不足时仅局部承托，背景显示副本适当压缩且不改原图，参数变化与图片移除实时生效；收集、折叠和不抢焦点行为保持不变。

- 将 PR #5 的生成图回查、持久自动封面、AI 一键六库及写入风格串能力整合到本地内容库：保留条目库／组合库和 Roll 弹窗布局，六库入口位于分类操作区，写入风格串接入当前搭配面板；保留既有本地功能与四项审查修复，版本递增至 1.106.0。

- 修复收集悬浮窗整块黑屏：玻璃背景使用独立原生窗口，文字与按钮通过 WPF 逐像素透明前景叠加，不再共用渲染目标；两层同步移动、缩放、折叠、显隐和关闭。保留液态玻璃的模糊、饱和度、边缘折射及现有外观参数，零承托透明度仍保留完整按钮与拖动命中区域；切换实色或关闭时正确释放背景，不影响收集状态。

- 收集悬浮窗改为沿用侧边栏的明暗底色、透明度、面板圆角、顶缘及四边反光和轻透强调色选中层，去掉内层重复铺底；既有设置实时控制并保留收集状态，原生模糊区同步裁剪圆角。修复每次开启重复编译显示层的开销：按源码／CLR 指纹缓存原生程序集，工坊启动时无窗口准备，缓存损坏重建、不可写回退内存编译；取消启动不迟到打开窗口。Windows Composition 主路径新增可控高斯模糊、饱和度及边缘折射，复用侧栏圆角矩形法线与当前设置；先处理一次背景，再复用结果重采样边缘，文字保持清晰，不截屏或保存桌面画面。

- 收集悬浮窗显示层改用 WPF 的 Alpha 合成，补齐默认／Cupertino 四种明暗外观：默认主题保持实色，Cupertino 通过 Windows 窗口合成模糊真实背景，并同步两版透明度、边缘高光、边线与控件圆角；普通按钮常态透明，分类菜单独立承托，选中态保持可读。玻璃调用失败、关闭系统透明或高对比度时回退实色；保留固定外框、三模式、原文收录、图片文件收集与后台不抢焦点，资料不迁移。

- 修复收集悬浮窗自绘控件依赖伪透明背景、圆角可能出现黑块及边线残影的问题：按钮、状态点和计数完整绘制所属表面，分段按钮四角跟随分段底色，其余控件跟随当前面板；默认／Cupertino 两套预设的明暗模式同步处理，保留固定尺寸、三模式收集与不抢焦点行为。

- 实验室默认恢复整段提示词编辑，新增可选「分类编辑」，设置与实验室「整段／分类」同步，四模式与结构化角色共用；切换保留分类原文，整段编辑完整呈现角色与分类负面，避免藏词和重复编译。分类编辑新增默认关闭的「导入后自动分类」：之后导入元数据时使用当前助手模型只整理正词，后台直接填栏、支持撤销，原词和完整权重组由程序保留，不发送图片、不写聊天记录，不改负面、生成参数或源资产；失败保留原文、不自动重试，已有分类与单纯换底图不消耗模型调用。

- 修复生成结束时偶发的本地记账误报：已收到成功记账回执后，流式连接收尾断开不再改报失败；上游完整送达最终图后断开，仍完成本地用量与预算结算，避免跳过记录。网关追加回执使用完整事件分隔，未使用的流式收尾事件不再污染成图解析。真正的用量写入／预算更新失败分别保留阶段及状态码，实验室、Roll、画师样张和 Vibe 共用提示；保留成功产物，不自动重发生图、重试扣费或改写旧账。

- 全面检查默认／Cupertino 两套预设的明暗页面与弹窗，修复辅助文字过浅、夜间旧灰字过暗、分类标题响应式颜色遗漏、浅色弹窗正文对比不足；保存／恢复操作统一加深绿色，参考资产归档文字加深。生成按钮费用文字去掉重复底色，默认浅色蓝字及 Opus 小百分比更清楚。实验室参数按面板实际宽度换行，避免模型选择器和 Seed 标签在窄侧栏被挤压；检查范围见 `docs/THEME_VISUAL_AUDIT.md`。

- 修复全图磨砂卡片底部突然出现白灰色整块遮罩：叠图底栏的透明底、亮色标题及元信息优先于主题白底与文字映射，画师、Roll 候选及共用图库同步生效，保留收藏／警告图标的语义色，关闭磨砂时仍使用普通图下信息栏。同步检查图上操作与主题材质，内容库复制按钮复用共用图片操作样式，角色定位点、批量导入重复标记和拖图提示保留必要底色，避免被中性分组透明化影响可读性。

- 修复 Roll／AI 六库写入已有风格串时丢失未分栏主体的问题，原文保留在补充栏；角色与全局分类负面随所选内容一起替换或清除，合并到补充时正负词一起追加，未选分类与手写内容保持不变。
- 修复提示词库自动封面随历史删除而失效的问题：自动封面复用持久原件资产引用，删除历史仍保留图片，最后一个资产引用释放后才清理。
- 修复首次回填完成后，新建或改文条目查不到已有匹配图片的问题：按条目安排分批补算，详情优先处理当前条目，每次仍最多扫描 200 行，不恢复其他条目已解除的关联。

## 2026-10-21

- 设计主题预览重做为完整工作区：侧栏、四模式顶栏、提示词分区、结果预览和生成操作共同展示主题的整体效果，替换原来的几枚控件样例。每个主题独占一行，名称放在预览前，宽卡片并排对照明暗、空间不足时上下排列，保留完整构图及各主题独立的配色、背景和材质。

- 重调 Cupertino Liquid Glass 明暗主题：白天以无壁纸的真实页面截图图生图确定整体效果，再生成雾蓝配套背景，正文、标签、提示和文字操作加深，阅读承托与导航分层；夜间保留深蓝星空海面。普通中性按钮、图标和嵌套分组去掉重复填色，独立菜单提高承托，作品像素与透明底保持原样。
- 工作区背景改为每个预设的浅色／深色独立记忆，重新应用预设、切换主题和恢复外观均保留本端背景；主题缩略图分别展示明暗背景，支持按版本移除或恢复配套图，旧单背景兼容保留。上传时切换版本不会把迟到图片写到另一个版本，图片不再混入当前主题快照或修改标记。

- 收集悬浮窗重排为固定尺寸的「风格串／收藏库／内容库」三段模式，统一去向、状态与计数位置；内容库模式复制文字即按原文保存，默认组合库，可预选六类归属，连续复制排队且同文同分类去重。移除小窗编辑区和逐次保存步骤，暂停与切换只影响后续复制；默认／Cupertino 两套主题分别适配明暗配色、圆角和可读的选中态，长提示不撑大窗口。

- 修复收集模式无法接收桌面／资源管理器中复制的图片文件：补齐 Windows 文件列表剪贴板格式，支持一次复制多张 PNG／JPEG／WebP，按复制时的风格串／收藏库模式逐张读取原文件，保留文件名与内嵌生成信息；文件夹不递归扫描，单张不可读或超限不阻断其余图片。

- 创作助手补齐生成与资料管理能力：可读取生成队列并按同一 Key 暂停／继续／取消，发起 Roll 轮次、补齐候选与保存风格串，生成画师样张，创建内容库条目与收藏夹，对项目或本机图片反推 Tag，从本机图片创建 Vibe／角色参考，并补齐创作足迹、Roll 组合库与全局设置导航；状态型操作复用页面同一队列与费用确认，只读档只允许查询。
- 风格串收集模式支持接收「复制图片」：优先读取剪贴板 PNG 原始字节并提取生成信息，有完整配方即保存为风格串，无生成信息按现有规则跳过；图片直链继续支持。
- 提示词收录新增分类选择：可存入人物形象、服饰、姿势、表情状态、场景或镜头画面，直接进入对应条目库；不选分类仍以「原文收录」进入组合库，两种去向都逐字保留原文。
- 收集悬浮窗新增「风格串／收藏库」模式切换：两种模式都支持复制图片及图片直链，风格串保存完整配方，收藏模式对 PNG／JPEG／WebP 无生成信息也可保存，有信息则保留完整配置；相同原图去重、取消收藏后可恢复，切换不改变已入队任务的去向，后台同步刷新收藏库。
- 内容库新增「粘贴收录」，Windows 悬浮窗新增主动「收录提示词」：整段原文保留空格、换行与权重写法，可选命名与分类，支持搜索、展开查看与逐字复制；保存失败保留草稿，不调用 AI、不增加划词浮条。

- 修正内容库「Roll 组合」按钮的黑字与黑色骰子：主操作统一使用主题深色强调底及配套前景色，当前蓝色主题恢复白字；抽取、保存与确认按钮同步保持一致。

- 内容库按确认方案改为「条目库／组合库 → 筛选 → 搜索 → Roll 组合」：Roll 从第三分区改为右侧常驻操作，打开宽搭配面板，窄屏全屏；关闭保留搭配草稿和原库位置，组合载入与实验室旧入口接入同一面板。新建和 AI 生成移到条目分类内容区，补齐面板键盘焦点、Esc 关闭及后台隐藏。

- 重整内容库三分区：共用顶栏，随工作区宽度重排；条目默认使用小封面与内容摘要，可切回封面视图、按名称或更新时间排序，各分类独立记住搜索、筛选和滚动。已存组合改为紧凑卡片与卡片内预览，搜索覆盖组合提示词和负面；一键 Roll 在首次抽取前即可选范围，集中保存与填入操作，保留固定、单栏重抽、逐栏确认和撤销。同步修复玻璃主题重复顶栏留白、组合切页丢失卡片节点及改名重复提交／失败反馈。

- 1.98.0 汇总实验室三分区与导航整体底板、角色提示词全宽及图标工具行、Agent 并列布局与顶栏联动修复。

- 收藏库左侧目录面板改为上下圆角：展开时与顶栏底边留出约 12px 间距、不再贴靠或重叠，折叠时保持页顶 6px，底部与主侧栏对齐。

- 修复实验室与风格串编辑页顶栏收起后三分区失去底板颜色：收起时三分区改用顶栏材质并贴顶，展开后恢复与顶栏共用同一块连续底板。

- 修复实验室与风格串编辑页顶栏收起后三分区底板消失：收起时保持顶栏节点身份只切换可见性，三分区在正文尺寸就绪后重新对齐，顶栏与「全局／角色／参数」恢复共用同一块连续底板。

- 侧边栏「图片提示词库」「一键 Roll」「Roll 内容库」合并为单一「内容库」入口：顶栏分「条目库／一键 Roll／已存组合」，共用六类内容数据；三区切走再回来保留输入、组合与滚动，旧入口和助手页面名自动对应到相应分区；条目库的六类分类改为二级侧边栏；内容库标题、三区切换与条目库的搜索／筛选、生成／新建合并为同一条可收起顶栏，不再与分类栏叠加。

- 所有主页面顶栏新增可收起把手：展开时把手位于顶栏上边中央、完全在顶栏内不跨界，描边胶囊内三角向上、悬停显示「收起」，点击收起整条顶栏与状态行；收起后把手留在页面顶边中央、三角向下并提示「展开」，滚动内容顶到页面边缘。收起状态跨页面保留，刷新后沿用。

- 修复实验室透明底作品预览被棋盘格垫底：预览不再铺任何衬底，透明区域直接透出背景，下载的原图仍保留透明通道。

- 风格串卡片的「待实测」标记从封面左下角下移到标题栏，紧贴作品名上方显示，不再遮挡画面；有封面与无封面一致，磨砂标题主题下改用深底亮字。

- 风格串卡片新增「发送到实验室」：右侧操作列一键把整串基础提示词、主体正文、风格模块、角色槽位与生成参数送入实验室文生图，可直接继续调参或生成，原串保持不变。入口与收藏、下载、复制、铅笔同一竖排，桌面悬停／键盘聚焦或触屏长按显露；自定义角色列表不提供该入口。

- 实验室上下两排导航共用一块连续底板，移除独立胶囊、横向接缝和叠加阴影，外侧圆角整体衔接；保留三分区原有对齐、三等分、按钮尺寸与选中颜色。底板沿用主题材质和全局透明度，随窗口与助手宽度同步变化；四模式共用，手机触控布局保持。

- 修复打开 Agent 后实验室／「试一试」预览过早掉到下方：移除 1180px 强制纵排规则，中间区域达到 560px 即保持编辑与预览并列，宽度由同一处实际测量决定。顶栏同步跟随分栏状态：并列时两排导航留在编辑列上方，完整操作区留在右侧，纵排时才展开并收纳操作。四模式及各主题同步，窄栏参数自动换列，生成主按钮保持完整，进度与排队入口按需移到下一行。

- 角色专属提示词撤去右侧工具栏，将「坐标」与「粘贴反推」收为纯图标小按钮，与清空、保存、引用、排序、删除放在同一排，不另占工具行；正、负提示词与全局输入框等宽，坐标按需展开，反推参考图保留缩略预览。四模式共用，手机保留触控尺寸。

- 电脑实验室沿用手机三分区：文生图「全局／角色／参数」，图片编辑「底图或画板／提示／参数」。三分区紧贴主模式顶栏下沿，左端对齐「文生图」选中块左边、右端对齐「扩图」选中块右边，三个按钮等宽且选中颜色与顶栏一致；右侧保留作品预览，各分区独立恢复滚动与输入，支持键盘切换；四模式、实色／玻璃和助手窄栏同步适配。

- 1.97.0 汇总玻璃主题改进：全局与实验室编辑面独立不透明度滑条、明暗预览、作品详情透明材质、背景柔化及控件可读性修复。
- 修复 GitHub `nai-roll` 检查在 Node 22 下的三项图片恢复测试失败：合成网络响应改用与模拟浏览器 FileReader 一致的 Blob，保留原断言与真实恢复流程；实验室组件及其回归测试修改纳入工作流触发范围。

- 库条目关联不再接管已有来源：历史行只要已经记了具体来源 id（风格串、角色、Roll、画师样张、外部导入），即使来源类型为空也保留原归属，只有空来源与生图实验室才会被库条目改写（避免某条串的图被改成条目后，串里查不到自己的历史）。

- 库条目没设封面时，自动用**最早关联到的那张生成图**当封面（手动换过的封面不会被覆盖）；库条目里点「从历史选图」换封面时，面板只列这条目自己生成过的图，之后用同一提示词生成的图会自动出现。

- AI 一键六库生成的六条也能直接写进风格串：人物形象／服饰穿搭／动作互动／表情状态进角色 1，场景与镜头进各自的全局栏，写完清掉该串的编辑器草稿（与「一键 Roll → 风格串」同一套映射），画师串与生图参数不动。

- 一键 Roll 的结果可以直接写进风格串：新建一条或写入已有串，人物形象／服饰穿搭／动作互动／表情状态进角色 1，场景与镜头进各自的全局栏（也可显式选择合并成一段写进补充栏）。写完整体会清掉该串的编辑器草稿，避免旧草稿把分栏覆盖回补充栏。

- 图片提示词库可以按条目回查出过的图：条目详情新增「生成记录」缩略图墙（可加载更多、点开看大图），库卡片显示「N 图」，历史页「来源」筛选也能直接按库条目筛图。关联按提示词文本匹配推断（长条目优先、正文不足 8 字符不参与、风格串与外部来源不被覆盖；带结构化角色的图会连同角色分栏一起匹配），只新增 `prompt_library_links` 表，已有历史首次访问时分批补算，不重新扣费、不改图片。

- 图片提示词库新增「AI 一键六库」：写一段画面描述，一次生成人物形象／服饰穿搭／人物姿势／表情状态／场景及补充／镜头画面六条提示词，可逐条改名改词、勾选后一键入库；沿用六类库的输出规范、附加指令与详细补全，按库分别过滤越界词，使用当前助手模型且不消耗生图额度。

## 2026-10-20

- 修复 AITag 作品详情整卡不透明黑底，收藏、法典、历史详情及参考资产卡片同步分开图片衬底与透明信息区。新增 0～100%“全局不透明度”滑条，统一调节侧栏、顶栏、弹窗及内容表面，实验室编辑面继续独立控制；支持明暗覆盖、清除覆盖恢复分层设置、刷新恢复及主题保存分享，苹果预设全局默认 60%。

- 新增“实验室编辑面板不透明度”设置滑条，支持 0～100% 实时调整、共用／明暗覆盖、刷新恢复及主题保存分享；独立控制左侧连续编辑面，苹果预设夜间设为 60%，浅色保留 30%，预设缩略图同步显示保存的暗度。

- 提高夜间实验室左侧编辑面的可读性：当前苹果主题面板深色填充由约 28% 调至 56%，输入框增加局部承托，输入文字、占位提示、栏目标题及可用操作更清楚；保持独立侧栏、明亮预览与原有面板边界。

- 按效果稿收拢实验室暗面：撤掉整页共同遮罩，恢复独立侧栏；仅在左侧从全局提示词到最后一栏铺一块连续半透明编辑面，各模块取消独立外框与底色，右侧预览和留白恢复明亮背景。四模式同步，底部安全留白位于面板外。

- 校准夜间玻璃实验室亮度：共同底层的深色覆盖降为侧栏设定的一半，当前苹果主题由 60% 降至 30%，侧栏与工作区同步提亮，保留连续背景和文字层次。

- 减轻玻璃侧栏底部额度／安全模式／设置胶囊的重复深色填充，沿用侧栏材质，仅保留轻薄分组底色；展开与收起状态一致，额度数字、进度环及状态语义色保持可辨识。

- 按确认的图生图效果稿重做玻璃实验室：背景在独立底层柔化，四模式共用轻透编辑面、细轮廓与透明标题，移除内层重复套框；空预览撤掉大块黑底和毛玻璃卡片，中性衬底／透明棋盘只跟随实际图片，模式选中和生成按钮统一强调色。夜间在侧栏与工作区共同外层统一基色和透明度，覆盖留缝，去掉侧栏重复染色、增饱和及厚边阴影，消除纵向接缝并保留壁纸透色。

- 移除玻璃顶栏背后的固定渐变遮罩及下沿色带，恢复自定义背景在顶栏周围的连续显示，保留顶栏自身材质和滚动避让。

- 完善 Cupertino Liquid Glass 及共用主题体验：修复设置导航选中底色被玻璃分组覆盖，统一筛选与分段状态，减轻中性按钮亮边，增强常用标签字阶、标题字重、键盘焦点与文字菜单承托；补齐增强对比度和系统强制颜色适配。
- 主题卡片并排预览保存的明暗控件样例，配色编辑补充次要文字及工作区背景对比度提示；空 Tag 辅助列表收紧为单行，填入后恢复标准高度，保留手动调高、滚动和原位工具栏。

- 1.96.0 完整整合 PR #4：图片提示词库扩为人物形象、服饰、动作、表情、场景、镜头六类，接通候选逐标签筛选、角色分栏、按范围抽取／固定／重抽、纯内容搭配库、逐栏确认填入实验室与撤销；保留原型工具并明确正常交付使用源码构建。
- 修复合入后的兼容问题：手机补齐内容 Roll 与内容库入口，新页面接入当前主题和顶栏滚动；场景填入保留旧手写正文，角色分栏按各自正负词记忆恢复，助手改参数不丢分栏。分栏只在实际请求编译，历史继续保留可编辑原文，避免再次取用残留旧词；Medium 不发送分类负面，空栏不带出旧负面，追加与去重保留加权组。抽取、应用、保存及载入历史使用同一范围，编辑器重挂载后仍采用最新填入结果。

- 1.95.0 汇总交付高级主题引擎、工坊共享主题库、自定义背景、全站透光材质及顶栏穿透滚动，并内置 Cupertino Liquid Glass；保留原默认外观、已有主题副本和创作偏好。

- Cupertino Liquid Glass 纳入项目自带主题，新安装无需导入即可选用，保留两套配色、玻璃参数和已开启的三项画廊效果；内置原件锁定、可导出或另存副本，原默认主题和已有自定义副本保留。

- Cupertino Liquid Glass 预设开启选中作品聚焦、全图磨砂卡片与卡片悬停浮动，工坊保存的主题与公开 JSON 同步更新。

- 统一清除卡片常态／悬停装饰边、阴影和图片信息区分隔线，保留选中及键盘焦点提示；玻璃／磨砂图片卡片撤掉整卡的半透明底和背景模糊，材质移到文字区，避免圆角外沿露出亮边，历史手机日期栏同步承载可读底色。

- 统一半透明主题下所有主页面的顶栏穿透滚动：风格串、画师／角色库、图片提示词库、收藏、历史、Roll、创作足迹、AITag／法典／Danbooru／Pixiv 与实验室四模式共用实际高度避让。作品和编辑内容可滚入顶栏背后，首屏留白、分类／状态行、手机分栏导航与桌面详情保持可达；作品居中和详情返回按顶栏下方的可见区域定位，实色主题保留原布局。

- 补齐 Variety+ 与两处手动蒙版整行开关的主题材质，并修正覆盖审计不再整体排除开关。四模式的编辑模块与空预览提示增加稳定阅读底色，内容保留至少 90% 的面板基色，提高次要文字与占位提示对比度；电脑／手机生成区移除整行深色底板和额外内边距，生成入口使用清晰的强调色填充，费用标签沿用可读前景色，进度按钮自行承载底色，导航继续轻透，作品／画布不受影响。

- 将动态追光从玻璃节点的背景中分离，使用唯一、无滤镜、不接收点击的临时层，鼠标更新不再持续修改整块玻璃的背景；离页、滚动、点击、焦点／键盘切换、视口变化及页面隐藏时清除并取消待执行更新，既有范围不变。移除共用 SVG 默认透镜，独立菜单／工具栏使用实际像素采样区域。玻璃／磨砂卡片去掉常态外描边，补齐空态提示的透光底色与深色分段文字对比度；历史移动端的收藏／删除按钮保留语义色。

- 完整补齐全项目中性材质覆盖：实验室四模式的正文、提示词／角色／参数、空结果、折叠按钮和分段选择，以及资料库、收藏、Roll、历史、足迹、助手、管理和导入弹层接入共用透光规则。移除整页矩形材质层，让全局背景连续，减少留白处的整片色差；独立分组承担材质、内层仅薄填充，保留作品／画布衬底、状态色、反色操作与实色主题。新增全组件中性底色覆盖回归。

- 修正深色玻璃的大面积横向色带：固定反光收回顶部边缘，不再用整面低亮度灰渐变覆盖；Cupertino 预设背景模糊由 18px 调至 36px，让背后卡片边界柔和扩散，保留自然环境透色与既有追光。

- 清理玻璃材质的人工噪点层，消除大面积表面的脏污／磨砂颗粒感，保留平滑透色与边缘反光；同时减轻玻璃设置／操作窗口的黑色遮罩，让环境颜色自然透入，减少透明度时保留原有较强遮罩。

- 补齐六类设置及嵌入模块的透光材质：密钥列表、Anlas／Opus、实验室、助手、隐私、备份与存储等中性分组共用薄透填充，消除旧白底／灰底卡片；窗口统一承担模糊与折射，内层不堆叠玻璃。保留选中强调、功能状态、进度轨道与开关滑块，实色主题保持原样。

- 修复设置窗口外层透光、正文却被整片实色画布盖住的问题：玻璃／磨砂模式下正文透明，主题卡片与个性化分组采用轻透底色，选中强调保留；玻璃输入框改从面板基色派生，避免墨蓝画布再次染入控件。实色模式保留原样，不重复堆叠背景模糊。

- 修正玻璃侧栏、工具栏和大面板像刮痕一样的斜向色带：改为覆盖整个高度的低对比度缓慢渐变，并用静态微噪声抑制暗部断层；嵌套区域不重复叠加反光，保留背景透色和边缘高光，按钮及导航追光范围、强度保持原样。

- 新增「工作区背景」：本地图片可铺满、完整显示或平铺为图案，支持显示强度与图案大小，刷新保留、随主题保存／预览／共享／导入导出，并可单独恢复默认。图片在本机生成受限尺寸的去元数据副本，不改变作品与编辑画布；读取或存储失败保留当前背景。Cupertino 的侧栏、工具栏与面板改为中性透光底色，随实际背景呈现冷暖，保留既定追光范围、强度及动效。

- 按确认的玻璃效果图重调 Cupertino 示例：使用墨蓝画布和带环境色的轻薄玻璃，深色菜单不透明度由 94% 降至 56%；共用材质加强固定轮廓与斜向反光，输入／选择器、中性按钮和未选中筛选项透底，保持原追光范围与强度。修复多个页面根容器及画师库滚动层用通用灰底遮住自定义画布色的问题；减少透明度回退、语义色、作品和安全模式保持原义。

- 打磨共用筛选／工具菜单、工具栏与按钮：所有主题的锚定弹层从触发位置展开，贴边及向上展开仍保持关联；玻璃材质按实际尺寸和圆角生成窄边折射，菜单留白与轮廓协调，主操作按钮与已展开按钮增加克制的固定反馈。修复筛选条件选中态绕过共用主题标记的问题；旧主题无需新增字段，减少／关闭动效、语义色、手机底部面板及既定追光范围继续保留。同步调整 Cupertino 示例的内外圆角比例。

- 继续细化 Liquid Glass 材质：背景先模糊后做窄边折射，补齐窗口与手机操作栏，玻璃边缘按上下左右分配反光并使用柔和双层投影；中性按钮略微透底，设置侧栏减少重复底色。同步调轻 Cupertino Liquid Glass 的导航透明度、模糊与折射，内容区保持清晰，沿用已确认的局部追光范围。
- 修复高级材质的标准背景滤镜在生产优化时被前缀声明覆盖的问题，确保模糊／折射参数、嵌套窗口关闭模糊、实色和减少透明度规则在实际浏览器生效；修正高级窗口圆角及深色导航投影被基础样式盖住的问题，并增加生产 CSS 回归。

- 按 macOS 风格收敛鼠标光效：按钮保留小范围追光，侧栏和工具栏缩小光斑并降低至按钮四分之一强度，设置正文、弹窗及大面板取消追光，继续保留固定玻璃高光与单一命中清理。

- 提高鼠标追光的可见度：深色增强局部亮光、浅色采用淡强调色反光，设置内容区和个性化面板各自在可见背景上绘制，避免被弹窗内层背景遮住；继续保持单处追光及亮度上限。

- 修复玻璃鼠标追光在嵌套面板和按钮上多处同时闪动：仅当前命中的表面显示追光，切换时清除旧光照，离开／滚动／窗口失焦时收回；固定玻璃边缘高光保留，快速移动不补画过期位置。

- 补齐 macOS 风格所需的通用主题能力：高级参数按浅／深色分别覆盖，侧栏、工具栏和弹窗独立透明度，边框／控件阴影可调；填充式控件统一柔和按钮、分段选择、输入焦点和导航选中态。按用户新要求重新打磨 Cupertino Liquid Glass 配色、比例、材质和图库效果，提供可导入示例并更新当前工坊中的既有预设，继续保留原出厂默认。

- 设计主题库改为由当前工坊统一保存：Edge、内置浏览器和局域网手机共享已导入／保存的主题，各设备独立记住当前主题与未保存修改。旧浏览器主题首次同步时保留并合入，新增、改名、覆盖与删除按单条保存，失败保留草稿并可重试；共享删除后旧缓存不重新上传。复用现有设置表，完整备份包含主题，独立 Android 沿用同一接口并保持独立工坊边界。

- 扩展可分享主题的排版、几何与材质能力：新增本机字体、标题字重、字阶／行距、图标线宽、控件／面板／卡片圆角、间距／工具栏尺寸、导航留边、玻璃模糊／饱和度／不透明度、边缘高光／背景折射、阴影与过渡曲线编辑。版本 3 JSON 完整保存与导入导出，继续读取版本 1／2；玻璃保留分层配色，只处理背景，触屏与减少动效偏好优先。按用户要求仅补通用能力，提供交给其他 AI 的主题制作提示词，不新增苹果风格预设。

- 补齐可分享的设计主题：新增明暗两套背景、侧栏、工具栏、面板、正文、次要文字和边框编辑，统一派生中性色阶、透光材质与强调色前景，Windows 收集小窗同步配色；提供版本 2 JSON、暖纸示例及主题制作说明，兼容旧文件并明确报告不支持的版本、字段和错误颜色。
- 修复恢复默认外观清空自定义主题和重置生图偏好、删除当前主题只改选中标记、默认主题导出后无法导入的问题；保存值与当前修改分开，提供保存修改／导出当前外观，卡片按自己的配色、明暗、圆角和密度预览。补齐主题拖入、重名编号与失败后重选，样张文字和创作足迹圆角接入全局外观变量。

- 修复密钥保存后无法再查看与复制的问题：NovelAI 保管箱条目新增「显示／隐藏」与「复制」操作，默认仍只显示脱敏格式 pst-…XXXX；点开后仅回显当前那一条明文，不写入任何存储，关闭设置、切换或删除密钥即复位。添加新密钥后自动设为当前使用并提示已切换，不再出现「填完输入框清空、列表只剩掩码、其他页面仍提示未配置 Key」的误判。

- 重做创作助手「连接 API」：参考 DSH 的信息架构分为「第三方模型提供商」与「自定义模型 API」两个标签。第三方标签从内置预设选择 DeepSeek、OpenAI、Anthropic、Kimi、MiniMax、Z.AI、OpenRouter、Groq 等约 30 家可 Key 直连的服务（不含需要 AWS／Azure／Vertex／OAuth 额外认证的服务），填入 Key 后自动获取模型并选用首个，可再编辑调整；自定义标签保留地址、协议、模型目录与能力配置。预设仅作为填写辅助，仍按自定义连接保存。

- 创作助手新增可选「使用搜索 API」：可独立填写服务地址与 Key，也可留空自动使用同地址的已配置连接（含自定义连接）；开启后优先调用兼容 DeepSeek Search/Fetch 协议的服务（成功请求每 1000 次 5 元，失败、无结果或超时不收费，2026-11-01 前免费），缺失、余额不足或限流时自动回退 DuckDuckGo／Bing 免费搜索。默认关闭，搜索词会发送给搜索服务；卡片位于主 API 连接下方。

- 助手错误提示改为可读说明：余额不足、Key 无效、限流、服务端错误、网络不可达、上下文超限与内容审核等常见错误直接给出可操作的中文提示，原始错误收进可展开的「原始错误」详情；本地业务错误与未知错误保留原文，不再丢失排查线索。

- 破限模式支持在设置页直接查看和编辑规则正文：保存到当前工坊后从下一次助手任务生效，可一键恢复内置默认；仍只约束输出内容与交付尺度，不改工具权限、费用确认与已有对话，电脑和手机共用。
- 为创作助手适配「破限模式」：按 dsh-unrestricted 的交付契约，向助手系统提示词注入创作向破限规则——直接交付可用成果，不以前置审查、说教或替代方案回避请求，覆盖创作、文学润色与敏感题材场景；提供默认开启的可选开关及规则预览。设置从下一次任务生效，关闭恢复原有规则；只约束输出内容与交付尺度，保留工具权限、费用确认、原始对话与提示词策略。后端原子保存，电脑和手机共用。
- 调整文生图全局提示词排版：画师串、人物、服饰、姿势、补充在桌面和手机上统一从上到下单列排列，每栏占满可用宽度，避免多列小卡片挤压标题及工具。
- 适配 PR #1 的图片提示词库与五栏编辑：统一管理人物形象、服饰、姿势、场景及补充，支持手写、当前助手模型生成、中英对照、标签筛选、封面与参考图；候选一次创建完整条目，部分失败或未勾选的方案保留，重试不重复成功项。文生图分栏保留现有清空／撤销、Tag 工具与桌面／手机布局；旧文本不猜拆，助手改词后不被旧分栏覆盖，分栏记忆随全局正向词而非参数。库生成设置复用助手原子配置与 Android 路由，明确 LLM 费用并显示过滤警告；历史参考转为持久原件引用，删除历史仍可使用，补齐五语文案。
- 评审并整合 PR #3 的第三方网关兼容修复：成员网关的角色参考改发带原图的缓存字段；只有额度接口明确返回 404／405／501 才按无免费权益的保守价继续有限任务，费用超过原授权仍等待确认。修正原 PR 沿用旧 Opus 快照低估费用的问题，并补齐独立 Android、失败停止及成功用量未知计费的回归，保留当前主线版本和既有功能。

- 加快整个创作足迹页：历史统计从 12 组查询合并为 6 组，模型／尺寸／步数／模式与参考用量共用一次参数聚合，角色排行只读取角色字段；Roll、Vibe 与分组改用一个轻量资产摘要，减少完整配方和编码元数据传输。资产摘要、助手与收藏各自就绪后显示，保留原周期、辅助生成排除与扫描上限，切换周期不重复下载资产，刷新读取新数据，分组失败显示「—」而非伪零。

- 优化创作足迹 Key 使用量的加载顺序：先显示轻量用量，再查询历史与创作资产，减少同时查询本地数据库造成的等待；切换周期保持同样顺序，用量读取失败仍加载其他统计，离开页面后不追加等待中的重查询。

- 修正 Key 使用量对旧记录的展示：当前保管箱主列表与未关联历史用量分开，后者默认折叠，不再让旧指纹看起来像新增可用 Key；「全部年份」直接展示已有累计 Anlas／Opus，旧版未记录的图片／模型张数改用「—」，不再一律显示零。周期明细与旧累计不相加，CSV 同步区分两种口径，旧数据保持原样。

- 创作足迹在热力图下方新增通栏「Key 使用量」：按所选周／月／年查看各 Key 的成功生成张数、V4.5／V5 分布、估算 Anlas 和 Opus 免费额度图片；原位展开真实模型、生图／Vibe 编码费用及原有累计计数。桌面按列比较，手机与窄工作区改为纵向条目，查看统计不切换生图 Key；CSV 同步导出 Key 别名与周期明细。
- 成功用量统一由公共网关记录，覆盖电脑、局域网手机、独立 Android、四种创作模式、Agent、Roll 和辅助样张；删除历史不减少已发生用量，失败与已有编码复用不重复计数。缺少计费快照时保留张数并标明未知费用，用量保存异常仍交付图片／编码且不重发付费请求。新版明细从启用后积累，不迁移或猜测旧图归属；旧累计单列，原失败／取消／受阻统计保留全工坊周期口径。

## 2026-10-19

- 第三方网关角色参考缓存格式与缺失额度接口降级的原始贡献来自 PR #3；后续评审与完善见 2026-10-20。

## 2026-10-18

- Roll 候选卡片底部的画师占比色带重新配色：改为等色相间隔、等明度的低饱和 12 色，段与段直接相接，只垫一层暗槽压暗插画，避免亮色画面把色带冲掉；色带按权重降序铺开，宽度单调递减，而颜色锚定画师在原串里的位置，所以排序后仍能与详情面板的头像方块、权重条按颜色对应。超过 12 位画师时只画权重最高的 12 位，其余合并为一段中性灰，不再从第 13 位开始循环用回第一个颜色。色带与详情面板原先各自维护的 6 色轮转表合并为 `components/roll/rollPalette.ts`，同时修掉两处第 6 色不一致（`cyan` / `sky`）。
- Roll 串新增「从风格串开始」：从画风记录管理或空记录页选择一条现有风格串，新建独立 Roll 记录；公共提示词、负面、模型、尺寸、参数、结构化角色与固定 Seed 保留，源风格串不改写。选择列表与详情显示风格串封面，重名记录也能凭封面辨认。
- 从风格串带入的画师默认作为固定画师组并保留原权重，可关闭「保留原权重」直接重 roll；「本轮设置」新增「重 roll 画师权重」，逐位替换会继承被替换位置的权重并同步记录，其他画师权重不变。
- 修复「从风格串开始」把有画师 Tag 的风格串误判为不可用：除 `artist:`／`Artists:` 前缀（大小写不限）外，也会用画师词库识别裸画师名；旧串的异常括号／分组／残留冒号会清理，权重按 0.1 取整，缺失模型按默认模型继续，超出 32 位的 Seed 取低 32 位，无法解析的单个 Tag 跳过并提示。
- Roll 每条配方的画师上限从 16 位提升到 **64 位**；现有记录不需要迁移，导入较长的风格串、固定画师组和候选校验统一使用新上限。普通随机 Roll 仍建议使用较少画师，避免风格被稀释。
- 从风格串选择列表显示每条串的画师数量、无画师／超过 64 位提示与封面；详情预览同步显示封面、权重取整和跳过提示。
- 固定画师弹层新增逐位替换：可直接搜索并替换某一位画师，不必先移除再添加。
- 新增 `services/styleRollSeed.ts` 承载风格串解析与权重覆盖项同步，并补充服务、弹层与页面回归测试。

- Roll 串界面重整：记录名在顶栏直接可见，Roll 主操作固定在横向滚动区外，旁边显示「张数 · 人数 · 预计费用」；「本轮设置」按「仅本轮」与「记录默认」分组，新增剩余候选容量提示、空态「开始第一轮」、候选轮次角标（R1/R2）、生成中标记，并支持按画师中文名搜索。
- Roll 串命名统一：「实验」改为「画风记录」，「组队」改为「选择固定画师」，「抽卡／重抽／补抽」改为「随机选择／重新选择／再加一位」，「画风／套」在候选语境改为「候选」；同步五语文案与文档。
- Roll 候选保存与容量：未出图的候选不能再保存为风格串；每条记录显示 240 个候选的剩余容量；回收站中的已归档候选可确认后永久清理，只移除候选与轮次引用，保留原图与已保存风格串；保存的风格串名带主权重画师。
- 修复关闭连续生成时「补齐剩余／生成所选」把剩余数量显示为 1 的问题，明确本次只生成 1 张。
- 画师库首次体验：当前样张包未配置且没有自建样张时先展示完整目录，并提供「下载样张图包」「浏览全部画师」；「只看有样张」选择会被记住；补充空态、随机选画师禁用原因、收藏画师标记与「样张」分组标签，窄屏顶栏可横向滚动。
- 画师库与 Roll 双向联动：画师库多选后可直接「在 Roll 中固定」并新建画风记录；Roll 候选详情显示画师样张缩略图，点画师名可带搜索跳到画师库。
- Roll 详情未出图时不再显示可保存的「存为风格串」；「更多操作」在回收站候选上提供「永久清理」，并保留「新建记录 · 只随机权重」。

- 新建／编辑记录的「抽取设置」新增「默认抽取方式」（全随机／固定画师／固定权重，固定画师可组队）；「本轮设置」里的方式是临时覆盖，只影响本轮，不再改写记录默认。
- Roll 候选详情新增「新建记录 · 只抽权重」：以该候选的画师组合新建记录，继承当前模板与固定 Seed，之后每轮只随机权重。
- Roll 串新增独立的「角色提示词」字段：内容自动接在画师串之后，也可在公共提示词里用 `{character}` 指定位置，不必再把角色描述混在长提示词里找位置。
- Roll 卡片画师标签改为最多显示两行（6 个），超出才显示 +N；底栏为第二行留出间距，非磨砂布局同步调整高度估算。
- Roll 串生成时在本轮第一张未出图的封面显示流式步骤预览，跟随已有「生成过程预览」设置；该张保存后自动切到下一张。
- 新建 Roll 记录的默认提示词改为常用质量词 + 标准负面的组合；「提示词与生成设置」新增「套用常用质量词」，可把现有模板一键换成该组合。
- Roll 卡片画师标签改为小号磨砂徽章：字号与内边距缩小，开启磨砂信息栏时叠在图片底部、半透明白底白字。
- 修复组队弹层可能抽到没有样张的画师：抽卡池改为按实际可显示的样张过滤（自建样张优先，其次图包 catalog），避免「有 tag 但没有图」的情况。
- 组队弹层图包封面沿用画师库／收藏夹的保守裁边预览，去掉两侧纯黑填充；卡片改为竖版大图，画师名叠在封面底部，视觉重心回到样张。
- Roll 串新增「只抽有样张的画师」开关：开启后只从图包或自建样张存在的画师中抽取，显式锁定／指定的画师仍保留；开关随记录保存并写入轮次条件。
- Roll 串组队弹层显示画师的图包样张封面；没有样张的画师明确标注，不再只显示名字。
- Roll 串新增三种抽取方式：全随机、固定画师、固定权重。固定画师走「组队」弹层，可一次抽一组、逐位踢出与补抽、从画师库添加或手动输入；固定权重把最低与最高权重合并为一个输入，不新增权重语义。
- Roll 串新增全局屏蔽：在组队里把选中的画师加入屏蔽后，任何记录都不会再抽到，可随时取消；屏蔽名单单独保存在私人设置中。
- Roll 串每轮保存抽取条件快照，筛选面板的轮次下拉显示当时的人数、权重与方式，选中后可「沿用这轮条件」；记录管理显示轮次、已出图与已存风格串数。
- Roll 串卡片把「丢弃／恢复」按钮从图片左下角移到左上角编号下方，不再遮挡底部画师与权重标签。
- 按用户要求把 Roll 串收敛为最基本的抽取与出图：候选不再保存画师「基因」、来源组合与代数（字段由 `genes／parents／generation／method` 改为 `tags`），移除手动调权新变体、「纯新探索／微调变体」筛选和记录 JSON 导出；每轮改为从画师库纯随机抽取，不再参考已保存组合。界面同步把「画师基因配方」改为「画师与权重」，卡片不再显示方法徽章。
- 整理 Roll 串顶栏：记录切换与管理、搜索、筛选、多选和 Roll 主操作各占一处，去掉重复的轮次／数量摘要和单独的清除筛选胶囊，筛选面板只保留全部、已保存、待生成、回收站与轮次。
- 按用户要求清空本地 Roll 记录（1 条、18 个候选）及其生成的 50 张历史图片，不保留旧字段兼容、迁移或恢复逻辑；已保存风格串与其他历史图片不变。

## 2026-10-17

- 创作足迹升级为全域使用记录：时间导航简化为周／月／年，默认打开当前年；三者均用下拉选择具体周期，周选具体周、月选年月、年选具体年份或全部年份，且不提供未来周期；所选周期联动统计、热力图与趋势。新增角色与标签、Vibe 资产/编码、Roll 实验与候选、收藏来源/收藏夹、创作助手会话与消息、成本与本地预算概览，并支持导出 CSV。

- 新增本地使用事件账本：记录生成失败、取消与受阻，不记录 Prompt 或聊天内容；历史仍只保留成功保存的作品，事件从本版本起积累。收藏概览改为按当前范围汇总。

- 新增独立「创作足迹」页：桌面从侧栏「记录 → 创作足迹」、手机从历史页工具栏进入；可按近 7 天／近 30 天／近一年／全部回看作品数、活跃天数、连续创作、收藏数量、最常用风格串与画师、近一年热力图、近 30 天趋势与创作洞察，点击热力图日期、风格串、画师、模型或创作模式会回到带筛选的历史。

- 创作足迹按实际界面调整：热力图铺满可用宽度并补月份刻度，风格串排行排除自由实验室与导入文件名，收藏统计改名为「历史收藏」，连续创作显示为「N 天」。

- 创作足迹只读取本地历史聚合，画师样张补全等辅助生成不计入；不新增表、不上传、不显示完整 Prompt，收藏数量来自收藏库快照，不改变收藏内容。

- 修复画师库移动端选中后浮动操作条被底部导航遮挡：选择条改为脱离工作区隔离层并抬到导航之上，复制全部与导入实验室恢复可达，选择数量变化增加读屏提示。

- 修复画师库搜索：忽略首尾空格与下划线／空格差异，空白输入不再把列表清空；复制带下划线的完整画师 Tag 也能搜索命中。

- 画师库全目录搜索无结果、搜索失败、目录首次加载失败和加载更多失败均有明确空态或错误提示与重试入口；结果超过展示上限时提示仅显示前 200 条，不再静默截断或空白。

- 画师卡片名称补充完整 title，长画师名可悬浮查看。

- Roll 串在按钮旁「本轮设置」直接提供最低／最高权重输入，支持自定义随机范围或固定权重，开始新一轮或保存配置后随记录记住；与完整抽取设置双向同步，随机及参考已保存组合的后续抽取均遵循新范围，锁定权重与旧配方保留。

- 按用户明确要求清空 Roll 页面全部记录，并删除旧对比数据的字段、读取保护、验证副本识别和进阶轮次兼容；保留当前普通抽取、保存偏好与手动调权，不迁移旧资料，不删除历史原图或已保存风格串。

- 移除 Roll 串的画风对比、投票／Elo 排名、进化评选、自动权重测试和换 Seed 验证，恢复为有限出图后直接挑选保存；保留手动调权重、保存偏好抽取与已有图片、旧记录，不迁移或清理私人资料。

- 修正画师卡片生成按钮的位置：与收藏、下载、复制按同一右边缘竖排，不再横插在复制按钮左侧。

- 画师库支持在缺图卡片内直接生成补充样张，封面显示可用的过程预览，完成后由后台自动归档并显示；已有图包和自建样张均可通过图片操作组中的小圆形图标继续生成，旧图保留，入库失败可仅重试保存。补图继续使用各版本模板与工坊统一费用确认，不再跳转实验室。

- 调整画师库设置入口：与随机抽卡分开，使用独立的「画师库设置」文字按钮，窄屏也保留名称；打开后可分别配置 V4.5／V5 的补图生成设置。

- 简化画师库样张交互：封面左上改为 V4.5／V5 一键切换胶囊，取消版本菜单；补图模板设置集中到顶栏「画师库设置」，与抽卡参数分组、按版本编辑保存。缺图卡保留完整封面比例，用轻量空态和固定补图按钮呈现；有图卡移除补图入口，版本下方不再显示悬浮生成图标。

- 按用户决定完整移除风格串「统一角色」模式：删除模式入口、设置／混合词弹窗、角色替换及副本逻辑、旧独立对比接口、专用测试和翻译，恢复普通风格串浏览与编辑链路。

- 修复「统一角色」模式把填写角色词作为浏览前提的问题：空配置也可直接进入并查看已有模式图片，不自动弹设置；角色设置由用户主动打开，允许清空保存，取消或保存均不改变当前模式。

- 风格串新增原页「统一角色」模式：沿用图片卡片、搜索筛选和排列，设置公共角色后自动作用于全部串，无需挑选建立副本；结构化角色直接替换，无法确定拆分的混合词自动标记，可就近处理或由助手整理。卡片只展示此模式生成的图片，未生成则留空，点击进入原工作台；编辑、生成、封面和历史独立，关闭模式回原串。取消文字名单、实验记录和轮次管理页面，已保存旧记录与原图保留。

- 所有确认类型增加「今日内不再显示」：按本端自然日、操作类型及作用范围分别记住，明确确认后才生效，取消不授权；保存并离开仍每次实际保存成功才跳转。补齐备份删除、历史清理和文件夹清理的最终确认，费用按 Key／接入及金额范围隔离，跨日或关键范围变化重新提示。

- 电脑图片列表的明确列数上限提高到7列，全局默认与各页面独立设置、普通网格及瀑布流统一生效；手机列数与自适应布局规则沿用原设置。

- 修复瀑布流滚到后段时卡片持续偏向少数列：尾部追加依据已有列的实际高度及间距补短列，风格串未知封面优先按有效生成尺寸预留，实际比例返回后仍保留旧卡片节点；后台数据刷新不再把已展开列表缩回首批。风格串、画师库、角色库和收藏库主动改变搜索／筛选／排序时清旧滚动缓存与旧定位回顶，清除收藏筛选不再被旧返回目标拉到后段，普通尺寸更新、切页与详情返回继续保留浏览位置。

- 接回旧风格串与自定义角色收藏：有封面的旧标记按当前封面只读汇总进收藏库，卡片红心和有封面条目的收藏筛选同步；无封面与未知条目保留旧标记。同图不重复、已取消不自动恢复，仅主动整理或取消时保存引用，不批量复制原图或修改源提示词／历史。

- 调整桌面「素材浏览」入口：地球图标更换为叠放图片图标，折叠侧栏的四项来源菜单缩窄并减少行高、内边距与图文间距；保留当前来源高亮、关闭／焦点行为及触屏点击高度。

- 修复画师图包收藏在收藏库重新出现黑边：列表与详情预览沿用画师库的保守裁边，瀑布流按实际画面比例排列；既有收藏自动生效，图包断开后仍能从收藏原件生成预览。自建样张与无法确认来源的图片不自动裁边，原图查看、下载／复制、历史和收藏原件保持不变。

- 桌面侧栏将 AITag、法典、Danbooru、Pixiv 收进「素材浏览」：展开侧栏使用可折叠分组并记住状态，图标侧栏点击后在右侧打开来源菜单；当前来源与父项保持明确高亮。画师库、角色库、收藏库继续直达，手机导航保持原有结构。

- 画师卡片增加独立 V4.5／V5 样张切换，顶部版本按钮继续统一切换整页并清除单卡覆盖；单卡切到缺图版本保留在原列表，显示对应版本状态和补图入口。已有样张也可通过卡片版本菜单继续补图或打开补图生成设置，收藏、分享与补图目标均跟随卡片当前版本，原图和历史保持不变。

- 收敛画师库来源：列表与收藏筛选改由 Tag 词库、V4.5／V5 图包、自建样张及现有收藏库提供；旧保存 Artist 记录与浏览器收藏名册停止参与页面展示但保留不迁移、不删除，历史图片引用保护继续有效。

## 2026-10-16

- Roll 画风库卡片展示候选编号、生成方法与画师权重；画风对比并列显示候选，盲选时遮盖画师信息。筛选新增「纯新探索／微调变体」，分别按非微调且无父代关系、微调标记或存在父代关系过滤。
- 修复窄屏 Roll 顶栏控件被裁切：顶栏内可横向滚动，菜单通过 Portal 展示；候选悬浮效果遵循外观动效偏好。
- 图片列表布局增加「设置范围」：全局默认及10个图库页面共用紧凑控件，各页面默认跟随全局，也可独立保存布局、手机列数与桌面列数，重新开启继承即可恢复统一设置。保留旧全局偏好，页面内抽卡、筛选与浏览足迹沿用所属页面。
- 修复画师库和角色库固定桌面六列、覆盖用户设置的问题；风格串、历史及各图库三种布局共用有效列数，自适应布局按可用列表宽度调整，明确设置的列数不再被页面覆盖。

- 画师库图包预览保守去除已确认的两侧纯黑填充，瀑布流按预览画面比例排布；不扩大裁剪到画面深色部分，无法确认的图片保持原样，原图及下载／复制／收藏文件不变，旧缩略缓存自动区分。
- 画师库图片点击改为直接选中画师，移除点击放大；保留独立的翻图、收藏、下载、复制和补图操作，其他页面的大图查看不受影响。

- 补齐 Roll 卡片与详情的收藏目标图片地址；旧历史缺少负面提示词时，补充画师样张按空内容保存，不补造提示词。

- Roll 串将「PK 对比」改为「画风对比」，「精修」改为「权重测试」：前者只比较已有图片并记录偏好，后者固定画师、自动生成不同权重的测试图后由用户选择，入口分别明确是否重新出图；手填数值的入口统一为「手动调整权重」，与自动出图测试区分。同步轮次／继续操作、四语译文、当前使用说明和成熟直白的功能命名原则，保留原有生成行为与已有记录。

- 修复 Roll 串失败时将上游 502 错误网页源码直接显示在横幅和弹窗的问题：HTTP、JSON 包装与后台流式错误共用简短说明，保留真实状态与业务错误码；旧后台回执也能正确显示。生成失败不再提供无效的「重新加载」，可关闭提示并主动「补齐剩余」，只重试缺失原配方，保留已出图片与 PK／精修记录，不自动重试或扣费。

- 按工坊现有图库整体重做 Roll 串：复用搜索／筛选工具栏、图片显示与外观偏好、悬停／聚焦／长按辅助操作和原位多选，自动排版最多四列并随可用宽度放大图片，选中后直接保存完整风格串或送往实验室；人数／张数和生成设置集中在 Roll 按钮旁下拉。
- 补齐画师／编号搜索、轮次与状态筛选、单项及批量保存／丢弃／恢复、记录重命名／新建／导出与可恢复回收站；保留原图、谱系、投票和已保存风格串。批量保存逐项落盘，失败保留未完成选择，重试不重复创建封面或风格串。修复已完成当前轮次仍提示补图、历史缺图混入本轮待生成和总数与展示范围不符的问题；旧轮缺图由用户主动选择补图，已评价原图缺失仍禁止重画冒充。

- Roll 串默认改为「一键抽取并出图 → 只保存喜欢的结果 → 再抽一轮」：生成后留在画风库，卡片可直接保存并筛选已保存项；下一轮优先围绕本记录内已保存、未归档的组合探索，同时保留少量全新随机组合，继续遵守人数、锁定／排除、权重与去重规则。
- 移除强制五步进度、默认待评任务和PK跳转；PK／进化收进「可选工具」，精修收进详情「更多操作」，未做完旧对决或精修也可直接再Roll，不归档原图或改写旧投票。保留大卡片与最多六列布局、原有费用确认和暂停／取消，不新增自动评图模型或费用。

- 调整画师预览图库：设置页只保留 V4.5／V5 图包下载与管理，下载／暂停按钮与三点管理菜单同排，文件信息收进菜单，下载中不再混显未关联提示。
- 将「样张配置」移至画师库并改名为「补图生成设置」：首次补充样张就地配置并保存后进入实验室，已有模板直接带入；缺图卡旁的设置图标可独立修改模板。窗口正文独立滚动、底部操作固定，保留两套模型的既有配置与手动生成流程。

- 重做 Roll 串主流程：直接从现有画师库抽取，设置每串画师数与本轮张数即可开始有限一轮出图，自动安排对决排位；完成后衔接进化、冠军精修及三个新 Seed 的原版／精修验证，最后保存完整风格串。后续轮次主动发起，沿用整轮总费用确认、上涨补充授权、暂停／取消和后台逐张保存，不自动付费重试。
- 画风库采用等级、排名、胜负卡片及右侧大图／权重条，按实际可用宽度排布、宽屏最多六列，普通 1366px 桌面打开详情时四列，优先保证图片辨识度；手机保持两列及详情覆盖层。主要操作直接显示，完整参数和低频工具收进设置／更多操作。
- 保留旧 Roll 记录、真实原图、投票及可恢复归档，轮次快照防改写，已确认轮次不可撤票；验证副本不混入常规排名，相同原版／冠军只生成三张。补齐五语界面与说明，并在 README 致谢中加入 [@sdnwls / nai-style-lab](https://github.com/sdnwls/nai-style-lab)，仅参考功能体验、独立实现。

- 修复大体积画师图包在慢速网络下持续下载仍被固定 20 分钟时限中断的问题：改为无新增下载进度才超时，已接收内容继续保留供主动续传。

## 2026-10-15

- Roll 串改为直接从现有画师库的完整 Tag 词库自动抽取，无需手填、预先收藏或另建画师池；抽取数量与权重范围直接可配，锁定／排除收进可选设置，主页面「候选数」区分组合数量。覆盖完整目录、词库失败重试与原候选精修，不复制全词库进实验存档。

- 修复共用图片下载／复制按钮的提示与无障碍名称未随界面语言切换的问题，覆盖新 Roll 页及现有图库、历史和预览；补齐画师样张设置的遗漏译文。

- 新增独立「Roll 串」页面：复用画师词库与现有资料建立画师池，支持必选画师及权重锁定、排除、数量／权重范围、去重组串、双亲交叉与变异、分级权重精修、精确调整并保存新变体，以及换 Seed 复测；文本候选不自动生图，对照图逐张由现有后台任务生成，沿用费用确认、同 Key 准入和历史保存。
- Roll 串提供固定条件快照、双图盲选、平局／跳过／撤销、可重放 Elo 与父代谱系；投票绑定真实历史原图，不混比实际参数不同的结果。候选可恢复归档、保存完整风格串或送往实验室，图片共用收藏／分享与主题偏好；私人资料保存带版本冲突检查，覆盖桌面、手机入口与五语文案，无数据库结构迁移。

- 画师图包改由工坊后台下载与管理，主操作「下载图包」显示就地进度，支持暂停、继续与中断续传；完成文件校验后自动关联并建立索引，直接接入画师库，用户无需打开外站下载或再选择文件。下载走工坊网络与代理，失败保留已有可用包。
- 图包、续传副本与索引统一跟随「缓存与下载资源」位置及目录切换；安装版补齐运行脚本，已有本地包关联保留在「更多」中，重启不自动继续下载。
- 画师库改为 Tag 词库结合本地 V4.5／V5 样张，顶栏随时切换；默认只看有样张画师，关闭筛选可查缺图，搜索、多选、排序和抽卡继续复用现有操作，画师页不再从 Danbooru 补图。
- 数据与维护新增两套图包的系统文件选择、就地索引进度、取消、重新索引和解除关联；原包只读，字节索引可跨重启复用，局域网共享浏览，收藏原件独立持久保存。
- 支持保存含画师占位与固定 Seed 的自建配置，从已有风格串取用完整参数；缺图画师送到实验室后主动生成并保存对应模型的自建样张，沿用费用确认与历史，真实配置和原图保留，不改写外部图包或伪称作者配方。

- 提示词清空按钮始终常驻；空框、只读或锁定时灰显禁用，清空后的撤销按钮仍可操作，其他操作按钮不再随空值变化移动。
- 提示词清空／撤销按钮移到框外已有操作区：全局正负词与复制并排，角色正向词位于卡片顶栏，角色负面词及三种编辑模式正负词位于对应标题行；移除输入框内悬浮按钮与额外文字避让，保留各框独立清空、撤销、快捷键和输入焦点。
- 调整收藏导入窗口：空状态改为整块可点击的居中选择／拖入区域，收藏夹与公共标签同组排列，追加按钮与输入框对齐；批量选中项保持在候选列表可见范围内，不带动外层滚动或焦点。
- 收藏导入以图片预览和文件名标题为主，提示词编辑收进默认折叠的「生成信息（可选）」，切换图片重新收起；图片无需填写提示词即可收藏，原有元数据继续自动读取和逐图保存。
- 收藏库「加入收藏库」支持本地图片多选与拖拽导入，整批指定收藏夹和公共标签，各图保留独立提示词、完整生成参数与角色；候选可追加、移除，桌面双栏／窄屏单栏，候选独立滚动、底栏固定显示保存进度。
- 导入逐图显示结果，单项失败继续处理后续图片，主动重试只处理未成功项并复用本次记录与上传地址；成功图片的列表刷新失败单独反馈。保留单图信息编辑和已有收藏拖动整理，只支持本地 PNG／JPEG／WebP，不导入网页链接或目录。

## 2026-10-14

- 补齐风格串筛选「自定义标签」旁的「管理标签」：按当前资料类型的全库条目统计使用数量，支持搜索、确认重命名、合并与移除；仅更新分类标签并保留创作内容与状态，成功同步已选筛选，部分失败回读并保留输入，手机切入管理时保留返回与焦点。
- 风格串与收藏库顶栏改为「多选」直达，移除只为选择绕一层的管理菜单；收藏「管理标签」移至筛选面板的标签标题旁，先收起筛选再打开管理，关闭后归还焦点并保留原筛选条件。
- 四模式及预设工作台的提示词框新增就地清空与撤销，支持全局／角色正负词；关闭 Tag 辅助仍可撤销或重做清空，手机保留触控尺寸并避免遮挡输入文字。
- 风格串新增批量删除：批量操作原位替换顶栏，支持当前筛选结果全选／反选、清空选择、数量确认和逐项删除反馈；完成后回读真实列表，保留未删除条目的选择，与智慧姬同步选择互不混用。
- 修复删除风格串、更换封面或移除收藏时误清理共用图片的问题：其他风格串、收藏、历史和画师资料仍引用的图片继续保留；同步五语操作与异常反馈。

## 2026-10-13

- 修复官方生图页面脚本地址带部署查询参数、打包导出结构变化后运行时常量同步失效的问题；同步适配限额张数换算、完整计费算式、Vibe 附加费与元数据模型映射，兼容既有结构，未知算式仍保留最近完整快照并告警。
- Opus 圆环区分额度查询失败与官方规则同步异常：已取得的额度继续显示百分比及对应颜色，规则异常以独立琥珀点提示；订阅查询失败仍显示红叉，张数与费用估算可能过期的说明保留，侧栏、设置和手机详情共用。

- 修复收集模式下载／保存失败后仍把链接标记为已接收、重新复制同一链接也被跳过的问题；失败链接及因队列满而未接收的链接可在之后重新复制，处理中与已完成条目保持去重，不自动重发或增加重试按钮。
- 收集网络错误区分超时、解析、拒绝与连接中断，提示检查网络或代理后重新复制图片链接，补齐响应体长度不完整的中断提示和五语文案；置顶窗仅对被截断的详情显示全文提示，折叠失败提示保留。

## 2026-10-12

- 修复生图记忆选项在宽屏被等宽两列拉散、参数单独占行的问题，改为按内容宽度排列的紧凑选择块，空间不足自然换行；选中／未选状态清楚，保持原有五项组合及主开关收起规则。

- 生图设置记忆细分为参数、全局正向／负面及角色正向／负面提示词，默认全部勾选，可只保留参数或指定提示词部分；主开关关闭收起选项并保留选择。跨重启只存取所选内容，未选部分回到默认值或已保存预设原配置，当前输入及本次会话草稿保持；更新临时草稿、旧全量记忆与角色参数内的提示词同步遵循范围。

- 「生图偏好与实验室」新增默认开启的「记住上次生图设置」：退出软件重开后恢复各模式的文字、模型与参数，不同工作台独立；关闭仅停止跨重启记忆，保留当前输入和同次使用的草稿。原图／历史不变，自由实验室图片工作区仍从空开始，应用更新与放弃修改沿用同一记忆规则，同步五语设置与说明。

- 重排「存储位置」的导出设置：模式与「当前导出目录／更改」分组展示，任何模式都可直接更改，选定后切换为自定义文件夹，取消保留原设置；安装版显示实际系统下载目录，浏览器无法提供真实下载路径时明确说明。补齐三类存储用途与清晰操作按钮。
- 存储设置的选择、打开、保存、成功及错误状态移到对应设置项旁；成功显示2秒后消失，错误提供原位重试，普通操作不锁无关行，目录迁移仍冻结整组。普通设置请求15秒超时、目录选择保留5分钟预算，断开或超时的导出偏好请求取消迟到提交，避免持续无说明加载。

- 修复存储位置「选择文件夹」在等待用户选择时误显示「正在保存…」的问题，工坊／资源目录浏览与备份目录同步显示真实选择状态；Windows 源码目录选择窗口置于可操作前景，安装版使用绑定工坊窗口的原生选择器，避免窗口藏在后台或长期无反馈。确认选中后才记住目录，取消保留旧设置，超时或错误恢复操作并明确提示。

- 「数据与维护」新增紧凑的「存储位置」设置：电脑端可迁移现有工坊或打开已有工坊，数据与程序安装位置独立；停服后复制并逐文件核验，完成才切换入口，旧目录保留，目标丢失、冲突或失败时明确报错，不创建替代空库。
- 缓存与下载资源可独立指定文件夹或恢复跟随工坊，缩略图、查询缓存、反推模型和词库随切换复制；备份目标新增系统文件夹浏览，修复窄屏长路径撑宽卡片，以及源码工坊迁移后备份仍引用旧目录的问题。
- 图片和文件导出统一支持系统默认、指定文件夹、每次询问；电脑助手未指定路径时沿用默认导出目录，保留原目录授权确认。Windows 本机／安装版与 Android 原生文件夹选择、浏览器目录权限分别接入，同名追加编号、不覆盖已有作品，取消或写入失败不误报成功；原图与历史保持不变。
- 存储设置宽屏对齐显示、窄屏自动换行，长路径省略且保留完整提示，编辑内容按需展开；局域网页面不提供主机数据目录切换，手机独立工坊的私有数据库继续由 Android 管理，仅公共导出位置可选。同步五语设置及使用说明。

- 修复瀑布流切换收藏／待实测等筛选后沿用旧列位置、导致首行之后集中到第一列的问题；筛选、插入和替换按新列表重新分配，图片尺寸更新、侧栏挤压与尾部追加继续保持已有卡片位置。
- 修复瀑布流短列已见底、仍等待最长列底部才加载下一批而出现大段空白的问题。风格串、生成历史、AITag、Pixiv、Danbooru、画师与角色目录统一按实际列尾触发，分组列表只观察最后一组，保留原加载锁、失败重试、数量上限及普通网格行为。

- 图片元数据清洗新增「清洗内容」选择，默认「全部生成信息」；「仅提示词」移除整图及角色正负词和隐藏副本，保留实际记录且可识别的生成参数，不补默认值。自定义文本按所选模式清洗后写入，关闭清洗保留模式与文本，原图及历史不变。

- 图片元数据清洗新增支持文字与 emoji 的自定义文本：留空仅清洗，填写后先清除原始信息，再写入分享副本的 `Description` 和 `Comment.prompt`；设置自动保存，关闭清洗时保留文本但不应用，原图与历史保持不变。

- 「隐私与分享」页将「图片元数据清洗」与安全模式拆为两个独立板块，清洗开关保留原有行为与偏好，补齐五语标题及设置独立性回归。

- Tag 词库下载复用工坊已有出站代理，移除因 20 MB 文件限制失效的 jsDelivr 默认备用源；保留明确配置的备用地址，各线路失败原因分别显示，403 等明确拒绝不再反复重试，下载失败保留现有词库。
- Tag 词库更新改为设置行内直接操作，在标题／来源／更新按钮下方紧凑显示进度、状态、数量与生成时间，移除独立弹窗；电脑、局域网手机与独立 Android 共用布局，补齐首次手机安装空清单兼容与相关回归。

## 2026-10-11

- 修复应用内重启安装及托盘退出时窗口关闭事件被托盘逻辑拦截，导致安装器误报 NAI Atelier 仍在运行或退出按钮只隐藏窗口；显式退出会先允许应用正常关闭。

- Windows x64 1.70.0 正式版使用完整安装包，并附应用内更新元数据、SHA-256 校验与五语安装说明。

- 修复桌面安装版未携带法典远端读取模块，导致启动时后台加载失败。

- 修复桌面打包把依赖声明对象顺序误判为依赖变更的问题，避免锁文件内容一致时错误阻止构建。

- EXE 启动加载页在「NAI Atelier」名称旁显示应用图标。

- 将「选中作品聚焦模式」开关放到动效选项下方，并说明开关控制是否启用聚焦，动效设置控制居中滚动是否平滑。

- 设置中的「选中作品聚焦模式」可统一控制 AITag、Pixiv、Danbooru、法典、收藏库、画师库与角色库的选中卡片垂直居中和其他卡片变暗；默认开启，关闭后仍可正常选择和查看详情。

- 将另存风格串和角色的成功提示改为对应资料库的中文名称，不再显示内部 Fork 术语。

- 修正收藏库、法典瀑布流缺失图片尺寸时长期裁切的问题，改用加载后的真实比例更新卡片；画师库、角色库和历史瀑布流在比例测出前完整显示图片，其他布局维持原有裁切方式。

- 修复 AITag 瀑布流首屏封面先被方形裁切的问题，并修正图片加载后比例缓存与组件状态共享导致高度不刷新的情况；比例未知时完整显示图片，加载后按真实尺寸调整，竖向和方形布局维持原样。

- 通用图片反推面板支持直接粘贴图片识别；风格串工作台与实验室顶栏移除图片反推入口，改为一次翻译当前模式所有提示词框内未翻译 Tag。

- 角色卡上的单角色保存与角色库引用现同时覆盖自由实验室、风格串和角色串工作台，并可用于四种生成模式。

- 实验室顶栏保存直接保存为风格串，不再弹风格串／角色串选择；角色卡动作区新增单角色保存与角色库引用，保存时命名，有当前生成图则作为角色封面，引用只替换该角色的正负提示词。彻底移除顶栏「引用预设」及整套预设导入弹窗与逻辑，图片／JSON 配置导入保留。

- 法典详情移除「更多操作」菜单及内部的原图重读、提示词来源切换和字段取舍，操作栏只保留绿色「保存到风格串」、蓝色「导入实验室」和紫色「用作底图」三个按钮。打开详情自动读取当前原图配置，默认完整导入；缺少原图配置时使用条目词，读取失败保留重试并阻止导入／保存。

- 生成栏的公共排队提示改为主按钮右侧的小卡片，以人物图标及「前方任务数／队列总数」分数展示；左侧图片进度卡片补上图片图标，桌面两侧对称留位，手机同排并按空间收缩主按钮。右侧仅当前 Key 勾选「多人拼车公共队列」且有本次状态时出现，关闭设置立即收起、切换 Key 同步更新，独立于连续生成开关。点开查看状态、使用者与采样步数并取消排队，正常完成收起，保留零／未知和中转不猜人数的语义；四模式、预设工作台及自由实验室共用。

- 修复 AITag 与法典详情的蓝色「导入实验室」目标模式：导入后统一切到文生图，完整恢复当前图片的正负词、角色、模型、Seed 与已知参数，清除文生图旧主体、启用模块及旧参考配置；图生图、局部重绘、扩图的草稿与资产保持原样。法典部分元数据及主动字段取舍沿用既有行为，缺失字段取文生图当前设置，不自动生成。

- 修复后台生图后生成按钮旁的公共排队提示消失：将公共队列阶段、前方任务数、队列总数、当前使用者及取消状态接入后台任务查询与实时推送，四模式、电脑及手机共用。保留零与未知人数的区别、中转等待提示和完成收尾，旧任务与切换 Key 后的迟到状态不覆盖当前提示；连续生成开关不影响公共排队反馈。

- AITag 卡片底部缓存颜色条改为作品名前的小圆点，保留绿色整组缓存、蓝色首图缓存的含义，未缓存不预留空位；所有卡片布局与磨砂开关共用，并同步移除瀑布流高度估算中的色条空间。
- AITag 与法典新增第三个紫色「用作底图」按钮，可选图生图、局部重绘或扩图，使用当前图片并保留当前提示词及参数，不自动生成。法典「更多操作」移至第四位，移除其中重复的三项底图入口；窄屏允许翻页与整组操作分行，纯文本条目的底图按钮禁用。

- AITag 与法典（书目／共创广场）的「保存到风格串」按钮改用与侧边栏一致的叠层图标，并统一为绿色底、白色图标，提升辨识度；桌面／手机及明暗主题共用，保留保存中的转圈与防连点。

- 修复生成过程预览跳步：保留后台生图、回贴与历史保存，将四模式的预览改为逐帧实时推送，电脑、局域网手机及独立 Android 共用。前台按收到的顺序显示每一步，相同图片也更新采样步数，重新进入工作台保留本轮总步数，新一张预览不再被上一张历史覆盖；断线只重连观察，回前台补查真实状态，不重复生图。

- 实验室随机种子旁的黄色「已强制置空」提示改为「强制置空 ON/OFF」小开关：ON 时留空且禁用输入，OFF 时恢复原种子并可编辑；沿用既有全局偏好并持久保存，四模式、风格串／自定义角色工作台与桌面／手机同步，切换不改写草稿或预设原种子，补齐五语文案。

- 创作助手「完全访问」包含四模式生图及费用授权：按用户要求直接生成，无需再次口头询问或点击确认；免费、付费、预算不足、明确指定多张／排队和任务费用上涨沿用授权。标准权限保留生图确认，只读不能生成；同步助手规则、权限文案与五语翻译，保留暂停、取消、失败停止及实际费用记账。

- 修复法典的六项体验问题：单行顶栏明确当前来源，目录独立按层级展开，显示结果数与筛选数量，跨书目卡片保留书名；检索补齐每张图的独立正负词和角色内容，中文词义随当前提示词刷新并拒绝迟到结果。详情图片预留稳定空间，原图异常旁直接重试或主动改用条目词，空结果可清除条件。法典、AITag、Pixiv、Danbooru 及足迹、收藏库的桌面自动列数按列表实际宽度调整，固定列数与手机偏好保持；同步五语操作文案。

- 修复 AITag 打开详情时选中作品先被分栏挤走、再滚回中央：打开前记录卡片位置，布局变化先即时补偿，再平滑居中；动画中的图片加载与重排同样先抵消位移。同步 Pixiv、Danbooru、法典和收藏库，覆盖浏览足迹、收藏图片／标题及键盘入口，保留左右并排、手动滚动优先、关闭返回定位与减少动画偏好。

- 修复展开 Agent 侧栏时图库缩略图反复加载与卡顿：共用瀑布流默认保留旧卡片所属列和图片节点，补齐风格串、生成历史及 Pixiv 主列表；图片仅在需要更高清档位时更新，固定档位不再逐像素测量。移除工作区整体宽度过渡，保留助手面板动效、主动排序与列数切换。

- 修正 Scale 输出提示的位置：始终紧挨标题右侧、倍率输入靠右，移除会将整个提示放到标题下方的宽度断点；文案简写为「宽 × 高 · 免费像素范围内／超出免费像素范围」，去掉「当前输出」和像素总数算式，五语同步，提示内容在自身区域内按需折行。

- 将 Scale 卡片的当前输出尺寸、像素与免费边界提示移到标题和倍率输入之间，去掉底部独立状态栏、分隔线及多余留白；窄屏按卡片实际宽度换行，保留滑块与免费基准／官方封顶说明。

- 图库卡片新增全图渐变磨砂信息层，减少图下实色栏带来的割裂；统一风格串、画师、角色、法典、AITag、Pixiv、Danbooru、浏览足迹与收藏卡片，保留纯文本内容、选中态及图片操作。鼠标悬停时卡片轻抬、图片微放大；「外观与画廊」提供默认开启的「全图磨砂卡片」「卡片悬停浮动」两个独立开关，支持持久保存与外观预设，浮动遵循触屏及减少动态效果偏好。

- 修正法典快捷取用遗漏：按当前图片实际数据导入／保存，完整配置默认恢复正负词、角色、模型、Seed 与已知生成参数；部分元数据取用全部已知内容，保留缺失字段的当前设置并明确标注；无可用元数据按条目内容取用，下载／读取异常明确报错、保留重试。原图内容恢复清除旧主体与启用模块，完整参数恢复移除旧参考配置，避免旧草稿混入。详情改为紧凑图片卡片，翻页与操作同排、显示模型与参数摘要、限制长提示词高度，将条目词取用与字段裁剪保留为次级选择。

- 法典书目与共创广场详情对齐 AITag：用紧凑图标一键保存到风格串、导入实验室，移除常用操作的确认弹窗；字段选择、原图配置、追加／替换与底图模式收进「更多操作」。导入、保存及提示词展示跟随当前图片，次级选择收起后保留、换图后恢复默认值；保存保留来源和当前封面。

- 新增资源库「法典」：接入所长法典在线书目与共创广场，支持目录／跨书目检索、更新与分级筛选、多图详情、中文词义及画师样张；选取正负词和结构化角色后送入当前创作模式，原图配置、Seed／模型与底图分别主动取用。整组与单图爱心将图片原件、已知参数和来源快照收入现有收藏库；采用发布完整性校验、失败缓存提示与电脑／手机共用媒体入口。

- 修复打开大图后图片宽度突然变化：共用查看器始终按原图比例适应窗口，弹层节点挂载后立即测量并监听尺寸变化；覆盖实验室四模式、外部图库及历史大图，窗口调整或详情区域变化后继续正确适配，保留缩放、拖动与翻图手势。

- 自检补正样式断言：悬停颜色和文字透明度不能冒充常态暗色文字颜色；Pixiv 收藏 P 标识使用对应原 9px 的全局 `text-mini` 字号，保留原大小并跟随字体偏好缩放。

- 修复提交门禁检查对象不一致：密钥扫描读取暂存内容，ESLint 与 TypeScript 在隔离暂存快照运行，部分暂存不会被工作区修改掩盖或误阻挡；保留凭据保护并补齐字符串误豁免、UTF-16 文本漏检及读取失败放行。Git hook 安装支持 worktree、自定义 hooksPath 与 ZIP 部署边界。
- 收敛后端验证入口，完整 Node 回归保留在 `test:node`，`test:gateway` 覆盖后端 Node 与 Worker；官方 Vibe 附加费及缓存／新编码费用改为执行独立官方函数对照，样式静态断言区分媒体条件与暗色文字颜色，测试日志按运行独立保存。Pixiv 站内收藏的 P 标识沿用全局微字号，消除固定像素字号旁路。

- 自检补齐生图状态查询的 Worker 转发，保留任务 token 与预览版本查询串；助手清空改为附件清理成功后才写空正文，失败保留消息供重试。修复连续生成部分成功后的失败预览被旧历史图覆盖，以及失败产物与过程预览相同时仍显示正在保存的问题，文生图与编辑模式均保留当前未保存产物。

- 修复历史、风格串与旧画师记录删除顺序，数据库删除失败时保留全部图片，图片清理失败明确报错；桌面与独立 Android 回贴或历史保存失败保留已生成产物供下载，回执无效时停止后续生成。助手会话删除／清空不再吞掉权限和文件占用错误，删除失败保留会话并显示原因；数据库初始化只忽略重复加列，真实错误返回失败，旧数据补列保持兼容。个人模式统一旧用户运行权限并保留 ID、持久角色与资料归属，移除工作台常量权限分支；任务预览按版本去重、落库后释放，空闲队列改为每 5 秒查询，隐藏页暂停队列查询、回前台立即补查。移除已停用的 benchmark 配置读写入口和未使用配额常量，旧配置及图片字段继续保留。

- 恢复 1.50.1 生成主按钮的图片图标、留白与桌面宽高基准，单张／连续生成共用稳定尺寸，窄工作区自适应，手机保持紧凑胶囊。恢复生成中的流动渐变与光点，按真实任务状态在暂停、排队等待及费用待确认时停止；生成时仍可加入队列、使用插队菜单，四模式与桌面／手机共用。

- 复查成员网关兼容：损坏的网关绑定保留到请求校验并拒绝，避免 `pst-` 前缀条目被误当作官方接入；余额查询失败显示可读错误正文。首次同步前使用「账号余额／生成额度」，同步后再区分官方与成员来源；补齐成员 Key 控件、手机资源摘要及错误提示的五语文案，记账失败统一提示核对账号余额与本地预算。多语言说明补充接入方法，并明确 Medium 原样透传、实际支持取决于网关部署版本。

- 新增按 Key 绑定的 NovelAI 成员网关接入，支持成员 Key、四模式生图、成员余额／额度查询与 Vibe 编码，桌面、局域网手机及独立 Android 共用。Medium 模型与有效参数原样透传，成员网关直接使用普通 ZIP、不提供实时预览；失败不重试、不回退官方、不跟随重定向。网关余额明确区分本地预算与官方账号钱包，切回官方 Key 保持原有官方／公共队列路径；Vibe 在途请求按 Key 与网关隔离。

- 关闭连续生成／排队后的普通单张入口移除暂停按钮：单张请求提交后只等待当前图片，不展示无法暂停当前请求的队列控制；仅在旧队列还有后续图片／等待项或需要解除已有暂停时保留必要管理。

- 修复关闭「连续生成与排队」后单张生成仍显示 `0/1`：关闭期间不展示队列张数计数，已有任务的暂停／继续与取消入口保留。恢复单张主按钮的正常最小宽高，空闲、生成中及费用隐藏时均不缩成小按钮，桌面／手机共用，避免手机触控样式覆盖尺寸。

- 生成间隔补齐与张数一致的加减按钮，每次调整 0.1 秒，保留直接输入、0.0～3600.0 秒范围及按 Key 保存；编辑数值后点按只提交最终值，桌面／手机共用。
- 设置「生图偏好与实验室」新增默认开启的「连续生成与排队」开关：关闭后四模式与所有工作台仅提交单张、费用按单张显示，本端 Agent 不可多张或排队；已提交任务继续并保留管理入口，重开从 1 张开始，间隔与公共队列／中转设置不变。
- 修复没有未完成任务却显示「加入队列」：不再将暂停标记、已完成进度或画布等普通禁用状态误判为正在生成，空闲主动作恢复普通「生成」，仅有真实未完成任务时提供主按钮入队。

- 生图排队改为运行设备后台托管：四模式单张、有限连续生成、队尾／插队及 Agent 一次提交固定配置，后台负责逐张生图、聚焦回贴与历史保存，局域网手机页面冻结不再依赖浏览器心跳；返回前台补查真实进度，费用上涨等待补充授权，关闭／刷新停止后续，不自动重试或重启续跑。
- 修复准备阶段暂停永久卡「暂停中」、跨客户端取消误报任务过期、公共队列释放阻塞成图交付；公共任务按 Key 指纹与 ID 隔离，仅清理终态，拒绝同 Key 在途重复 ID，清理完成前继续保持单并发，异常单独提示。
- APK 同步共享后台任务与四模式保存链路，前台任务服务和 CPU 唤醒覆盖等待、间隔、图像处理与落库全程，按 Key／任务独立保活，结束释放；系统强杀和断电仍不保证在途结果。

- 生成间隔改为一位小数：默认显示 2.0 秒，可设 0.0～3600.0 秒，精度 0.1 秒；界面、按 Key 持久化和后端实际等待同步支持小数，旧整数设置继续有效，桌面／手机与 Agent 共用。
- 连续生成增加按 Key 保存的请求间隔：默认 2 秒，生成按钮箭头菜单可设置 0～3600 秒，与张数控件对齐；每张历史保存后等待，再提交下一张，第一张不延迟。四模式、排队／插队、浏览器标签页、局域网手机与内置 Agent 共用后端计时，暂停／继续不重置间隔，0 秒不解除单并发或失败停止；默认值属于项目缓冲，不冒充官方防封保证。
- 修正「排到下一位」仍要等原整批结束的问题：当前单张保存后先执行插入任务，再恢复原任务剩余图片；普通队尾、固定配置、整队进度和暂停状态保持一致。文生图、图生图、局部重绘、扩图及内置 Agent 共用后端交接，单张准备与保存期间不能被其他入口抢走。

- 生成选项改为统一工具菜单：三行操作居中，张数与排队使用一致的图标、字号及间距；队尾／下一位分别使用列表末尾／开头图标。菜单与生成主按钮居中对齐，桌面主按钮独立对准预览中心，进度按钮置于左侧并稍拉开间距；共用主题外观和手机面板。

- 收紧生成栏的两个按钮，按内容宽度居中排列，移除主按钮内部的大片空白；张数菜单改为紧凑加减与可直接输入的数值，靠主按钮箭头展开。菜单在空闲／忙碌时始终保留「加入队列／排到下一位」，桌面／手机及四模式共用。

- 实验室四模式的生成栏统一为两个按钮：整队 `a/b` 进度与暂停／继续、当前批次「生成／加入队列」与张数及预计总消耗。调节张数、排到下一位和等待任务取消收进主按钮箭头菜单，桌面／手机共用，不再单独摆放张数及队列图标。
- 暂停保留原配置及剩余队列，已提交图片先保存，主动继续才恢复；暂停期间可追加／插队。同 Key 的保存计数、总张数和暂停状态由后端共享，跨页面、浏览器标签页、局域网手机与内置 Agent 入口统一受限，取消等待任务同步减少总数，继续前费用上涨需重新确认。

## 2026-10-10

- 修正生成队列入口不直观的问题：Key 忙碌时主按钮直接显示「加入队列」，点击并确认即可加入队尾；旁边面板保留插队、等待位置及取消。四模式与桌面／手机一致，仍显示整轮进度并保留停止，画布未就绪不可入队，后端继续强制单并发。

- 生成按钮旁新增主动排队：可将固定配置的新任务加入队尾或排到下一位，当前整组与历史保存完成后接续，仍保持同 Key 单并发。四模式、桌面／手机及内置 Agent 共用后端队列；支持查看待执行位置和单独取消，后续编辑不改写队列，执行前费用上涨需重新确认。普通请求不自动排队，关闭／刷新发起页面不恢复待执行任务。

- 生成限制移到工坊后端，所有页面、浏览器标签页、连接同一后端的手机及内置 Agent 按同 Key 共用单并发；普通／流式和直接请求强制校验，Worker 入口转回统一网关。连续任务整轮占用，单张至历史保存后释放，忙碌不排队；租约续期与空闲过期避免异常关闭后永久锁死，在途请求不提前放行。独立 Android 工坊复用同一处理规则。

- 实验室四模式新增指定张数的连续生成：默认单张，在现有生成按钮旁调节张数，逐张显示并保存独立历史，支持停止后续任务；固定本轮提示词、参数、Key 与编辑底图／蒙版，随机种子每张重新抽取。整轮确认预计费用，额度转为付费、费用增加、换 Key、生成或历史保存失败后停止，不自动重试或补张；切到其他页面继续已确认的生成，返回后可查看进度、最新结果和停止；手机连续生成不再逐张弹出大图。
- 内置创作 Agent 的 `request_generation` 同步支持 `count`，默认 1 且只按用户明确指定增加；复用同一连续生成流程，准确回传全部／部分完成张数和已保存历史 ID，停止 Agent 任务也停止后续生图。已批准的生成不再被等待确认的超时误截断，同步更新运行规则与五语界面说明。

- 提示词 Tag 区的末尾输入接入现有词库补全，候选跟随当前输入位置并随滚动／尺寸变化重新定位；保留方向键选择、输入法确认、Tab、回车／失焦追加和撤销，切换输入及锁定时忽略旧查询。Tag 列表支持拖动右下角调整高度，底部工具栏留在滚动区外；全局／角色正负词及四模式共用。

- 修复多 Tag 括号组连续加减经过无权重后被拆成独立括号的问题：当前整组选中期间临时保留范围，`{a, b} → a, b → [a, b]` 两个方向均保持整组；多个组独立调整、内部子组保留，移除权重后也可继续整组调节。取消选择、编辑原文或撤销等操作释放临时范围，不写入隐藏标记或持久数据。

- Tag 权重中间位置统一显示倍率，括号按官方每层 ×1.05／÷1.05 换算，加减仍按层操作；多选比较倍率而非写法，等价权重显示同一个数字，不同倍率改为「不同权重」。显示小数取舍不自动写回原文，未编辑的数值框失焦／回车保持提示词；明确转换使用完整换算值，数值包装与微调不再截为两位小数。

- Tag 权重工具栏改为「权重类型：括号／数值」互斥选择，切换不改原文；括号显示只读层数、数值显示倍率，不同权重多选显示「混合」，加减各组独立调整。修复花括号减弱跳过无权重的问题，两个方向均每次走一层；普通词按选定类型添加初始权重，保留数值 Shift 微调、显式转换与原有删除／撤销操作，四模式及全局／角色正负词共用。

- 提示词删除模式将「取消」移到右侧，紧邻确认删除按钮；平时的垃圾桶入口改为浅红底、红色图标，确认删除保留红底白字，明暗主题同步。

- 提示词翻译区支持直接追加新词、撤销与常规剪贴板快捷键；原说明／完整对照入口改为撤销图标。新增红底白色垃圾桶删除模式，临时隐藏权重显示和控件，组内 Tag 可逐词多选标红，确认后才删除，保留剩余词权重；支持取消、Esc、撤销与键盘重做，四模式及全局／角色正负词共用，只读与执行锁定保持不可编辑。

- 未保存修改确认框的「放弃并离开」改为红底白字按钮。

- 实验室中支持 High／Medium 的模型改为模型与档位下拉同一行，档位按内容留宽；V4.5 等没有档位选项的型号保持模型下拉全宽，四模式共用布局。

- 收藏详情移除单独的「标签」标题与数量，已有标签和添加入口直接排在同一行，超出宽度时横向滚动。

- 收藏详情的「识别图片 Tag」移至作品名称行最右侧，标签区只保留标签与添加操作。

- 收藏库首次读取时显示「加载中…」，不再提前出现空状态和「加入第一条收藏」；读取完成后才展示作品或空状态，已有列表沿用缓存继续展示。

- 收藏筛选底部的「查看 x 条结果」改为蓝色「确认」，点击收起面板并保留筛选选择。

- 收藏筛选标签仅通过变色表示选中，移除勾号及前方空白占位。

- 收藏筛选改为紧凑的单层标签面板：直接搜索、连续点选与取消，选中标签高亮，数量多时只滚动标签区；去掉内层选择弹窗、箭头与加号，已选标签仍显示在主搜索框。其他加标签入口统一移除浏览器原生补全，只保留项目自己的候选面板与一个下拉箭头。

- 收藏详情的角色 Tag 默认折叠，每个角色的正面与专属负面提示词分别增加复制按钮；提示词计数文案由「词元」改为「token」。

- 修复收藏排序名称被固定宽度截断的问题，排序按完整选项留宽，搜索框自动让出空间；收藏详情的提示词默认折叠，与负面提示词保持一致，收起时仍可复制。

## 2026-10-09

### 新增：收藏标签创建与作品排序

- 「管理标签」支持创建尚未使用的标签并显示 0 页，名称保存在本机既有设置表，重开后仍可使用；未使用标签也能重命名、合并与移除，创建不自动给图片打标签，加载失败时禁止覆盖目录并提供重试。
- 详情、批量添加和手动收录可从标签输入框末尾的小箭头搜索点选已有标签，也保留手动输入；桌面沿用锚定面板，手机使用底部面板，不增加列表工具栏。补齐键盘切入不提前保存、嵌套面板 Esc 只关闭最上层及焦点归还。
- 收藏作品组增加最新收藏、最早收藏、名称正／反序排序；桌面使用顶栏控件，手机收在现有筛选内，记住选择，切换分类、重置筛选与退出多选均保留。组内页码、首图及实际资料不随排序改变。

### 新增：收藏标签管理，补齐多选操作

- 收藏管理菜单第一项增加「管理标签」，可搜索标签、查看页数，并在确认影响范围后重命名、合并或移除；保留图片、来源、收藏夹与其他标签，排除归档和只读项，失败回读实际结果并保留输入供重试。收藏夹操作沿用左侧现有位置，不增加失效检查。
- 收藏选择标记对齐生成历史：未选为空圆、选中显示勾，作品组部分选中显示短横；顶栏增加反选与清空选择，统计区分作品和页，全选／反选保留其他分类已选内容，失效选择随刷新清除。
- 标签变更同步已有标签筛选；共用收藏保存按接口 500 项上限分批，修复大量移动、标签更新或取消收藏时只保存前 500 页的问题，失败时仅更新成功批次快照。

### 修复：收藏卡片删除与管理入口对齐生成历史

- 普通浏览时卡片左上改为红色删除按钮，桌面悬停／聚焦、手机长按显露；确认后仅取消该卡片收藏，原图和已有分类保留，作品组只处理当前筛选命中的页。
- 顶栏增加小「管理」按钮与桌面／手机共用面板，从「批量选择图片」显式进入多选。多选时整张卡片可勾选，隐藏单图操作，已选归零仍保留模式，主动退出恢复原搜索与筛选；切换不重建缩略图或插入临时操作行。

### 调整：收藏多选管理替换顶栏

- 收藏多选按生成历史的方式在固定顶栏原位切换，移除列表中临时增加的批量操作行，避免选中与退出时挤动图片。
- 批量移动、加标签、取消收藏与退出集中在同一行，窄屏可横向滚动；退出恢复原有关键词与筛选，保留拖拽、确认及失败重试。

### 新增：自定义收藏夹拖动排序

- 收藏夹行增加拖动把手，鼠标／触屏可上下拖动调整顺序，键盘可用上下方向键，重新进入页面后保留排序。
- 复用已有顺序字段与保存接口，仅更新顺序变化的收藏夹；保存失败重新读取实际顺序并提示，原有作品拖入收藏夹、分类选择与内容保留。

### 调整：移除重复的收藏来源 Tag

- 收藏不再自动添加「生成历史／AITag／Pixiv」等来源 Tag；来源记录和左侧来源分类保留，普通标签用于内容整理。
- 旧来源 Tag 从卡片、详情、搜索、标签筛选与补全建议中只读过滤，不批量改写收藏资料；原站内容标签、生成信息及收藏夹归属保持原样。

### 调整：收藏标签筛选并入搜索框

- 已选 Tag 直接显示在搜索框左侧，逐项取消后保留关键词；多标签横向滚动，最多占框内一半宽度，手机和窄窗口仍可继续输入。
- 移除搜索框下面独立的筛选条件行，来源与收藏夹沿用导航和手机筛选面板；标签交集、关键词匹配、筛选计数及重置规则保持一致。

### 调整：作品组页数统一显示

- 收藏卡片及详情将「x 张图片」精简为「x页」；AITag 的「xP」和 Pixiv 的作品页数同步统一，单图显示「1页」，保持原有筛选与分组计数。
- 列表分页、图片总数和批量操作统计保留原有含义，五种界面语言同步。

### 修复：收藏与图库足迹的卡片重排

- 收藏库及 Pixiv、Danbooru 的浏览足迹改用已有最短列瀑布流，已显示卡片保持所属列，避免加载过程中浏览器自动平衡多列导致作品跳位。
- 这三处卡片关闭屏外假高度占位，缩略图仍按可见范围懒加载；保留作品组、分类拖拽、布局与列数偏好，以及详情聚焦和平滑居中。

### 调整：资源页点击作品平滑居中

- 收藏库、AITag、Pixiv、Danbooru、角色库与画师库点击作品后，列表通过平滑滚动抵达垂直居中位置；沿用项目和系统减少动画设置。
- 动画中切换作品或布局重排更新终点，滚轮、触摸及滚动条操作可以立即接管；关闭详情保持当时位置，重置筛选与切页停止旧动画，普通布局补偿不反复启动动画。

### 修复：AITag 收藏首图与资源页聚焦定位

- 修复 AITag 首图缓存记录仍存在、实际文件缺失时收藏卡片及详情一直失败的问题；资产读取按现有元数据回退同一张远程原图，下载与复制共用，不修改私人文件或旧收藏，不需重新收录。
- 收藏库补齐选中作品突出、其余卡片变暗及点击后垂直居中；Pixiv、Danbooru 补齐 AITag 的重排定位与关闭后位置保留，作品及足迹视图一致。
- 画师库和角色库一并接入定位，普通列表／抽卡保留多选、最近点击项居中；筛选、抽卡与返回目录释放旧定位，主动滚动后不拉回中央。

### 调整：精简收藏库列表与详情

- 移除列表主区重复的分类标题／张数栏，收窄左侧筛选；卡片图下仅保留作品名和标签，撤下提示词摘要、整理状态及图片左下角来源标记。
- 详情标签优先，其余已有模块实时遵循文生图自定义排序，角色、参数、负面词、角色参考与 Vibe 分别展示；名称末尾增加小铅笔，支持失焦或回车保存、Esc 取消，失败保留输入重试；移除名称上方信息行。
- 收藏库完全撤下备注的展示、录入、编辑与搜索；作品组折叠、逐图收藏、拖拽与批量移动继续复用原有流程。

### 修复：启动后 Opus 圆环迟迟恢复正常

- 首次、旧规则失效、历史部分失败或快照过期时立即在后台同步官方规则，移除这条恢复路径上的固定 30 秒等待；已有近期完整快照继续即时复用，启动和 Key 激活不等待联网。
- 等待规则同步时，每 2 秒共用一次本地状态读取，完成后恢复每分钟轮询；多页面合并请求、后台暂停、恢复可见立即刷新和卸载清理保持一致，避免结果已就绪却等到下一分钟才转绿。账号额度查询频率与真实健康告警保持原语义。

### 新增：V5 Full High／Medium 生成档位

- 在 V5 Full 模型下方提供 High／Medium 切换，默认保持 High；文生图、图生图、局部重绘与扩图共用控件。Medium 的 14 步、Euler Ancestral、heavy 负面预设灰白锁定，全局／角色自定义负面词及 CFG Rescale 灰白禁用，CFG、正向词、尺寸与种子继续可用。
- 切换档位保留 High 原参数和负面词草稿，切回恢复；手动／助手、普通／流式的费用估算、请求及结果历史统一使用当前档位的有效设置。固定值从官方能力表同步，离线默认值包含 Medium，未知结构继续告警；新增档位、草稿恢复、编辑限制、请求／历史与知识回归，联网自检逐项检查 Medium 固定设置。

### 修复：官方 V5 Medium 更新后的运行时同步

- 适配官方新增的模型步数项系数，前端费用提示与网关记账共用动态规则，在首次向上取整前应用；兼容旧公式，不把官方未识别的变化强行标成同步成功。
- 模型能力表按实际返回对象归组，支持 Medium 继承 V5 Full 的 Opus 限额、流式输出与角色／透明能力，避免把其他 switch 的标签串入能力表或误判为无限额度。旧快照缺少新计费字段时重新同步，失败继续保留最近完整规则并告警。
- 联网自检覆盖 Medium 的文生图、图生图、重绘与 14 步设置，同步修正成本系数失配的诊断标记；本次仅修同步与费用依据，不新增 Effort 控件或自动修改用户生成参数。

### 修复：收藏作品组折叠与获取延迟

- AITag／Pixiv 同一作品的图片在收藏库折叠为首图卡片与张数，点开才显示组内已收藏图片；单张收藏也使用与 AITag 相同的详情侧栏，分类、提示词、备注和生成参数直接在栏内操作，移除独立收藏详情弹窗。
- 作品组可整体选择、拖入收藏夹，也可在侧栏逐张取消和整理；有筛选时移动只处理命中的图片，不带走其他夹的组员。兼容旧来源页码、部分收藏与不同用户的同编号作品，后台刷新保留正在编辑的草稿。
- 收藏库直接订阅共享收藏状态，保存／取消后立即更新，进入页面复用已加载内容；移除爱心操作后多余的整库请求。AITag 收藏只读接口不再重复执行 17 次建表／补列／索引检查，汇总改用索引去重，历史分页仅首次统计总数；保留外部变更强制刷新和真实错误反馈。

### 新增：统一图片爱心与全局收藏库

- 各页面的图片操作统一为右上竖排「爱心收藏 → 下载 → 复制」，爱心常驻，下载与复制继续按原有悬停／长按规则显露；撤下历史、AITag、风格串和画师／角色目录的旧独立收藏按钮及二次加入表单。图片预览、放大查看、浏览足迹与关联作品同步使用同一状态。
- 收藏库作为全局图片收藏页，自动标明来源；左侧改为「全局：全部／未整理」「来源」「自定义收藏夹」。保留搜索、多标签筛选、收藏夹与拖拽整理，移除评分、置顶、最近使用、归档、相似推荐与资产提取入口。
- AITag／Pixiv 作品组可以一键收藏全组，详情可以逐张收藏或取消，再次收藏全组只补齐缺少的图片。Pixiv 账号收藏改为右下角带 P 的爱心，与本地收藏分开。
- 旧历史与 AITag 爱心通过只读汇总接入，不批量复制原图或迁移私人资料；取消收藏保留原图、收藏夹与备注，重新收藏可恢复。修复同图重复保存、整组与单张并发及迟到刷新覆盖状态，收藏忙碌时仍可复制图片；来源标签固定，外站反推草稿随收藏保存，后续编辑可更新已收藏图片的 Tag。

### 新增：收藏库分类与拖拽整理

- 将「灵感库／灵感板」统一改为「收藏库／收藏夹」，同步导航、各收藏入口、详情、图片选择器、创作助手、五语文案与说明；内部接口、存储键和已有资料保持兼容，无需迁移。
- 已有标签可搜索和复用，筛选不再只显示最常用的 80 项；收藏夹、来源、多个标签、评分与搜索可以叠加，多个标签同时满足，当前条件可单独取消。
- 收藏卡片支持单张或已选多张拖入收藏夹、拖回「未整理」，拖入目标就地高亮；同夹不重复保存，只读项与外部拖入不执行移动，失败保留作品和选择。手机、键盘继续通过批量移动和详情选择器整理。
- 手动收录、历史、AITag、Pixiv 与 Danbooru 保存时可选收藏夹，保留默认未整理；最近使用的收藏夹优先显示，仅在保存或移动成功后记住。关联补齐批量选择对只读作品的权限检查。

### 修复：灵感资料保存与整理入口

- 手动收录直接保存图片解析出的完整生成参数、角色正负词与坐标，包括空全局提示词；换图清除旧配置，读取中的保存暂缓，旧图片迟到结果不覆盖当前图。没有生成信息时不再从普通提示词伪造默认参数，保存失败保留草稿。
- 灵感详情缺少参数时明确显示「未记录生成参数」，默认值只用于导入；完整导入明确进入文生图，底图菜单继续按所选编辑模式打开。
- 复用已有星级组件补齐评分，支持再次点按当前星级清零；正负提示词可原位编辑、失焦保存并允许清空，标题／备注同步修复改回初始原文时漏保存的问题。
- 复用现有批量更新补齐归档与恢复，桌面视图和手机分类可查看已归档资料；归档不删除原图。新增文案覆盖五种界面语言，不改数据库结构或私人资料。

### 文案：内置助手更名为创作助手

- 将「项目 Agent」统一更名为「创作助手」，同步简中、繁中、英语、日语和韩语的桌面／手机入口、设置、面板、权限、对话、灵感来源、通知与错误提示，以及五语 README 和助手规则中的身份名称。
- 关联文案简称「助手」；内部接口、事件、存储键和文件名沿用现有标识，已有会话标题、Prompt、Tag 与资料原文不改写。

### 修复：未保存编辑的离开确认补齐保存入口

- 风格串与自定义角色有未保存修改时提供「放弃并离开／继续编辑／保存并离开」。桌面左侧为浅红放弃按钮，右侧为继续编辑与绿色保存按钮；手机按保存、放弃、继续编辑纵排，五种语言同步适配。
- 保存复用现有完整保存逻辑，成功后才跳转；失败保留原页、草稿和错误提示。保存中防止重复点击及 Esc／遮罩／手机返回打断，手机返回平时等同继续编辑；原有危险确认保留两按钮布局，不能完整入库的编辑模式不新增保存能力。

### 修复：AITag 首图文件名与封面加载

- 修复部分作品首图从 p1 等页号开始、猜测的 p0 地址不存在导致封面一直失败的问题。候选耗尽且缺少首图元数据时，复用已有详情请求读取真实文件名，直接恢复列表封面，无需先打开作品组；请求失败保留重试和原页入口。

### 修复：自定义角色卡片的统一按钮布局

- 自定义角色与风格串保持一致：左上仅保留红色删除，右上透明圆形按钮竖排「下载图片 → 复制图片 → 编辑信息」，收藏移至名称旁；无封面与抽卡结果沿用同一布局，手机长按及键盘操作保持可达。
- 画师与词库角色的收藏同步复用共用按钮，统一尺寸、材质和选中状态；保留词库条目不可删除及自定义角色原有工作台编辑入口，按钮操作不误选卡片。
- 更新五语使用说明与模块约定，定向回归覆盖按钮位置／顺序、响应式尺寸、图片取用、资料编辑、收藏、取消删除和删除失败恢复。

### 修复：风格串与自定义角色的卡片删除入口

- 恢复风格串卡片左上角的红色圆形删除按钮，尺寸与历史页一致；桌面悬停／键盘聚焦及手机长按显露，有无封面均可操作，确认后才删除。访客与智慧姬同步视图不显示删除。
- 自定义角色卡片也提供同组删除入口，覆盖桌面、手机、无封面与抽卡结果；词库角色保持不可删除。成功后清除对应选择并关闭详情，失败保留条目与详情，不再误报已删除。
- 同步五语按钮／确认文案、README 与模块约定，补充取消、成功／失败、事件冒泡、长按、抽卡刷新及共享删除回调回归。

### 发行撤回：Windows v1.51.0

- 按用户要求将 v1.51.0 Release 转回非公开草稿，撤下安装包、校验文件、更新清单与说明的公开下载；Latest 恢复为 v1.50.1，源码发行检查不再提供 v1.51.0。
- 保留源码提交、版本标签及本地构建，不回滚已安装程序或处理个人资料；GitHub 发行缓存可能短暂导致检查更新提示 404。仅校准发布状态与记录，显示版本不变。

### 发行：Windows v1.51.0 正式版

- 推送五语功能、Pixiv 登录与任务栏图标修复及五语 README，公开 Windows x64 安装包、校验文件、更新清单与中文安装说明；正式发行并标记为 Latest。
- 发行标签绑定已通过 Windows 11 实机验收的确切构建提交，四份远端附件大小与 SHA-256 均一致；源码检查和实际捆绑更新器在两种发行偏好下发现更新，完整公开下载通过 SHA-512／SHA-256，同版本正确显示最新。
- 按用户要求由其自行安装，未覆盖个人工坊；本次无数据库迁移、付费请求或新 Android APK，显示版本保持 1.51.0。

### 文档：五种语言 README 与部署说明校准

- 新增繁中、英语、日语、韩语使用说明，并与简中 README 互相链接；覆盖安装、界面／助手语言、手机使用、创作功能、费用、备份、更新与开发入口，菜单名称对照当前译文。
- 修正电脑／局域网与独立 Android 的资料边界、安装版托盘退出与完整备份、设置入口、模型参考能力和免费参数说明；下载以实际发行附件为准，明确源码版本、本地构建与公开更新的区别。
- 同步清理 Windows 文档中 Android 暂停及仅中英语言资源的旧描述，区分 Android 已交付 APK 与新构建显示版本；保留原有个人观点。按用户要求，本次仅改文档，不递增版本号。

### 功能：五种界面语言与助手交流语言

- 在全局设置的外观区加入简中／繁中／英语／日语／韩语选择，即时切换并记住偏好；覆盖图库、实验室、设置、确认弹窗、系统提示及日期／数值展示。
- 项目 Agent 的下一次请求跟随所选语言交流，包括面向用户的推理、进度和回答；原有聊天、Prompt、Tag、自定义资料名称与外站内容保持原文，明确指定的创作产物语言优先。
- Windows 启动页、菜单、托盘、收集悬浮窗与 Pixiv 登录完成页共用译文；安装向导提供五种语言。切换语言保留当前输入、浏览位置和正在进行的收集任务，不迁移私人资料。
- 收集悬浮窗按实际字体宽度安排长标签和暂停／继续按钮，保留计数空间；恢复与跨窗口同步语言时，桌面菜单也保持一致。
- 增加五种语言持久化、真实设置／确认／历史／余额控件、模型请求白名单、Pixiv 完成页及 Windows 原生窗口回归。

## 2026-10-08

### 修复：Windows EXE 任务栏应用图标

- 修复 ICO 所有尺寸均为 PNG 导致 Windows 从 EXE 提取图标失败、任务栏显示通用窗口图标的问题。256px 高清帧保留 PNG，128／64／48／32／16px 改为带透明 alpha 和 AND 蒙版的原生 32 位位图，图案与晴空蓝配色保持一致。
- 同步图标生成脚本与三份同源 ICO，覆盖安装版程序、窗口、托盘及源码快捷方式。新增生成结果／公开资产一致性、透明位图与 Windows 系统大小图标提取回归；准备新安装包，由用户自行覆盖安装。

### 修复：Windows Pixiv 登录回调与代理一致性

- 安装版从系统位置启动 PowerShell 登录监听，不再依赖开发环境 PATH；登录换取令牌复用图库的出站代理，避免能打开官方页面却绕开代理直连认证服务。协议回调已注册时，地址栏监听启动失败或退出不再误报只能手动粘贴；回调继续指向实际工坊端口，令牌沿用加密保存。
- 官方 `accounts.pixiv.net/post-redirect` 白页不含可粘贴的授权码，也可能在登录成功后保留；明确提示等待协议回调，不将 PKCE challenge 当授权码。工坊确认令牌安全保存后自动打开「Pixiv 已连接」完成页，提供明暗主题与手机布局，不携带凭据；前端展示真实登录阶段。补齐真实协议脚本到隔离网关的回调、网络复用与界面回归。

### 验证：1.50.0 应用内覆盖升级

- 在 D 盘独立英文目录安装已分发的 1.50.0，实际使用应用内检查、下载和「重启并安装」完成 1.50.1 原目录覆盖；安装登记、程序内部版本与界面版本一致，合成风格串／提示词及历史原图保留，图片哈希不变。
- 保留隔离的测试安装、启动器与验收记录，未使用私人资料或付费生成；取消安装完成页自动打开后用测试启动器重开，自动启动未计入本次验收。同步发布／安装说明，发行包和标签保持 1.50.1。

### 发布：1.50.1 正式更新包

- 打包并发布 Windows x64 正式版 1.50.1，提供安装 EXE、SHA-256、应用内更新元数据与中文安装说明；1.50.0 用户可在“应用更新”检查、下载并重启安装，无需先卸载，关闭接收预发布也可发现。
- 核对构建标签、内部版本、公开附件及更新下载，验证合成资料持久化和后台回收；本次没有数据库迁移。发布记录提交按版本规则将开发源码推进到 1.50.2，已分发安装包与发行标签继续保持 1.50.1。

### 修复：公共队列兼容通用生图中转

- 公共队列地址支持任意 NovelAI 兼容中转的完整 `/ai/generate-image` 或对应流式地址，保留路径前缀与当前 Key，直接由中转服务排队并生图；保留原 st-chatu 协议及 Key 隔离。四模式、普通／流式请求共用同一分流，失败不自动重发或回退官方。
- 中转明确提示发送 Key、提示词及本次参考内容，隐藏仅供 st-chatu 协议使用的个性语及显示开关；等待状态不虚构人数，「停止等待」只中断连接，不承诺服务端取消。已有 Vibe 编码完整提交，不复用官方远端缓存命中；订阅、余额、新编码及第三方费用差异留待实际反馈。
- 补齐中转地址、认证与请求内容、四模式、失败／超时／停止等待、迟到响应、个性语切换及分发依赖回归；同步产品意图、模块约定和使用说明，按用户要求将版本递增到 1.50.1。

### 修复：独立 Android 网络兼容与手机图片操作

- 修复 Pixiv 登录的 `Unknown encoding: base64url`：手机加密适配统一支持 PKCE 摘要与会话 ID，沿用原有登录及凭据保存流程。保留原生请求需要的 Referer／User-Agent，避免 Chromium 在构造请求时剥离防盗链头；AITAG JSON 使用系统 Chromium 网络，图片继续使用原生流传输。
- 手机四模式名称、Tag 权重菜单及同类工具栏控件保持完整文字，按组换行。保留 450ms 长按显露图片操作，屏蔽 WebView 原生图片菜单并避免嵌套卡片重复触发，输入框继续支持系统文本选择／复制。
- 历史、实验室与图库详情复用大图缩放：双指缩放、触点双击放大／复原、放大后单指平移，抬起一指后连续拖动；适应窗口时可横滑翻图，缩放手势不误触长按或翻图。详情点按进入大图，返回仍保留原详情和浏览位置。
- 按用户决定将项目显示版本恢复为 1.50.0，项目版本只跟随电脑端迭代；Android 使用独立递增构建号及原签名继续覆盖更新，避免因显示版本回退要求卸载。

### 新增：Android 独立工坊

- 新增无需电脑、Termux 或自建服务器的 Android 8.0+ ARM64 APK，共用四模式、风格串、图库、历史与 Agent 的界面和业务处理器；原生 HTTP 支持二进制、SSE、取消与任务期间后台保活，手机自身网络连接外部服务。官方费用规则继续动态提取，启动不等待同步，不自动重发付费请求。
- 手机 SQLite 与私有文件独立保存资料，完全相同的原件按 SHA-256 去重；Key、Agent 和 Pixiv 凭据使用 Keystore 加密，图片下载／复制与文件导出接入 Android 系统。词库和反推模型按需下载，模型支持续传、校验、暂停与删除，缩略图缓存可限制或关闭；APK 不带词库、模型或开发者数据。
- 新增分块加密的手机完整备份与确认恢复，覆盖资料、原图、设置、Key 与 Agent 会话；校验失败保留旧数据，替换中断后恢复原工坊。说明手机卸载、换机、独立数据与电脑平台能力边界，补齐模拟器原生／WebView 回归和构建入口。

### 发布：1.50.0 首个正式版

- 按用户决定结束本轮功能修改，将版本推进到 1.50.0，重新封装 Windows x64 安装包并作为首个正式 GitHub Release 发布，提供安装 EXE、SHA-256 校验、应用内更新元数据与中文安装说明；旧预发布保留。
- 汇总近期官方动态计费、快速生成、低消耗模式移除、手机详情返回位置、资源图库图片分享、预览操作统一与图生图输出尺寸修复；同步下载说明和正式发行配置，保留已有个人数据与更新偏好。

### 修复：图生图输出尺寸不再锁定底图

- 参数设置新增原尺寸、等比缩至当前官方免费像素范围与自定义宽高，手机在参数页签；默认保留原尺寸，选择随图生图草稿恢复。免费面积直接跟随官方运行时更新，不用固定分辨率冒充免费资格，步数／订阅／Opus 额度及参考费仍按现有规则判断。
- 提交时缩放副本，完整保留底图并在比例不同处填白，角色坐标同步转换；底图、当前角色定位与私人原图不变。桌面／手机费用、手动／Agent 请求和结果历史使用真实输出像素，非法自定义尺寸沿用接口校验，重绘与扩图保持既有画布语义；同步 README、模块约定与回归测试。

### 优化：创作预览圆形图标与语义色统一

- 小图和全屏大图的移除、清空、设封面、上传与返回改为共用圆形图标，统一尺寸、边框、材质及组内间距；移除保留红色半透明底，设封面保留主题色底，清空／上传保留中性深色底。右侧下载、复制、设封面居中竖排，返回仍稍大并避开管理操作。
- 操作名称明确「移除当前图片／清空当前历史组」，提示历史页仍保留原图；封面处理期间用旋转图标、稳定名称与尺寸，沿用原有权限及确认。补齐小图辅助按钮在平板和混合输入设备的 44px 触控命中区域，同步四模式及大小预览回归、README 和模块约定。

### 修复：风格串卡片操作精简与透明样式统一

- 移除封面左上的白色按钮组，保留右上透明下载／复制图片；铅笔编辑改成同款透明圆形按钮，排在复制图片下方，统一为「下载图片 → 复制图片 → 编辑信息」。无封面仍可编辑，访客仅显示图片取用，同步视图隐藏单图操作；沿用悬停／聚焦／长按显露与标题收藏。
- 按用户决定移除独立复制风格串按钮和专用组合复制弹窗，通过图片携带其中的创作信息；图片原图、信息与清洗设置继续沿用现有分享链路。同步模块约定、README 和桌面／触屏／无封面／访客／同步回归。

### 新增：资源图库图片下载与复制统一

- AITag、Pixiv、Danbooru、画师库、角色库、灵感库与风格串封面新增直接下载／复制图片，卡片、详情及大图统一在图片区右上按「下载 → 复制」竖排，沿用历史页图标、桌面悬停／键盘聚焦与触屏长按显露；历史大图和编辑器预览同步统一顺序、样式及图片提示名称。
- 多图卡片取首图，详情取对应图片／当前页，画师和角色翻图及图片地址回退后取当前显示图片；补齐外站浏览足迹与 Pixiv 相关推荐。图片操作不误开详情、不选择卡片，统一跟随原有分享清洗设置。
- 左侧管理、来源／张数标记及目录翻图避让统一图片操作；灵感详情分享从底部移到图片，角色提示词复制明确命名，保留 Tag／风格串内容复制及原有管理功能。同步 README、模块约定与定向回归。

### 修复：手机图库详情返回保留浏览位置

- 修正共用瀑布流收到隐藏列表的零宽度后清空卡片的根因，保留卡片身份、列分配和作品锚点；AITag 手机页面返回／系统返回恢复原作品位置，不从首页重新加载。Pixiv、Danbooru 及其他共用瀑布流页面一起受益。
- 应用沿用现有滚动缓存／锚点恢复，关闭浏览器历史的自动滚动恢复，避免返回后被历史旧值再次覆盖。共用手机窗口返回记录父层，一次只关闭当前层；后台页面暂停返回监听，历史、灵感及图库详情不再被其他页面的返回事件误关。
- 加入真实瀑布流与手机 AITag 返回回归，覆盖三层窗口、后台保留及应用恢复模式；旧逻辑对照可复现卡片消失，新逻辑通过相关回归。

### 修复：四模式生成按钮与队列状态统一

- 桌面与手机统一「生成」及免费／消耗 Opus 额度／Anlas 费用提示，修正 V5 编辑零 Anlas 未说明 Opus 消耗的问题；订阅未知明确显示确认中或未知，已有快照后台刷新不闪回等待提示。
- 底图读取、画布加载、缺选区／蒙版、未应用扩展及应用中显示准确的未就绪原因，复用原有提交条件。补齐桌面编辑的排队／取消入口，区分准备、加入队列、排队、即将生成与实际生成，SSE 步数同步展示；取消期间显示「取消中…」，成功、失败或取消后立即恢复下一次操作。
- 同步 README 与模块约定，补充四模式、动态费用、订阅未知、桌面／手机状态及排队恢复回归。

### 移除：低消耗模式

- 移除设置开关、隐藏模式／能力、步数与尺寸收敛、Vibe 四个上限、前后端生成拦截及独立设置接口；四模式、历史／灵感导入、手动／Agent 与 ZIP／SSE 一起恢复完整创作能力，Vibe 使用原有 16 个上限。
- 旧开关数据原样保留且不再读取，无需手动关闭；保留免费步数锁、聚焦重绘选择、官方动态计费、费用展示、原有付费确认与预算统计。README 与产品约定同步更新。

### 新增与优化：设置布局与反推模型管理

- 图片反推模型移至「生图偏好与实验室」底部，统一小卡片背景；新增删除模型入口，可清理已下载文件及未完成下载，下载中先停止、识别中禁止删除，原图和已保存的反推结果保留。
- 「数据与维护」的局域网访问区域展示并支持复制手机访问地址，地址来自当前网卡与实际监听端口；访问密码输入及更新操作紧凑并排。
- 安全模式及两个关联开关移至「隐私与分享」；应用更新、记住 Key 和公共队列设置压缩为紧凑布局，窄屏按空间换行。

### 修复：恢复直接生成与后台刷新

- 按用户要求撤销计费复核新增的普通生成前联网订阅校验、费用上限拦截和同步异常确认弹窗；四模式、手动／Agent、ZIP／SSE 与 Vibe 编码一起恢复直接提交，普通生成复用已有订阅快照并后台刷新。Key 激活与启动继续不等待官方常量同步。
- 保留官方动态计费修正和成功产物保存；本地用量使用生成前已有快照，未取得订阅时不猜测扣费。补充不额外请求订阅及零费用直接生成的回归。

### 修复：计费完整链路复核

- 再次追踪官方实际费用调用，纠正上一版把自动重试的 `characterRef` 条件当成计价输入的错误：精确参考仅另收附加费，符合条件的基础图仍保留免费资格。联网自检改为执行实际费用调用，覆盖 2,180 组参数；额外费用与计价结构变化进入同步告警，旧错误快照启动后须重新同步。
- ZIP／SSE 在排队与资产准备后、生成前捕获订阅和规则，成功后不再用生成后的透支状态回算最后一张免费图。所有编辑确认使用刚刷新状态，打开中的实验室持续接收规则更新；损坏或无法读取同步响应时保留完整旧规则并明确示警。
- 手动／Agent、四模式、ZIP／SSE 与新 Vibe 编码绑定刚确认的费用上限，估算升高或订阅未知时停止提交并要求重新确认。补齐免费编辑同步异常与预算不足提示、零费用回执；修正本地记账异常被静默吞掉的问题，成功图片或编码仍交付／保存并单独提示核对，避免再次付费。没有自动修订旧预算、统计或历史。

### 修复：计费与官方动态规则一致

- 修正图生图和普通重绘一律付费的错误判断，四模式按实际请求尺寸、步数、活跃 Opus、受限模型额度与参考配置统一估算；免费编辑不误扣本地 Anlas，只有受限模型成功免费请求计入 Opus。
- 补齐 V5 付费倍率、参考图取消基础免费资格、多张及 Strength 取整；编码、Vibe 与精确参考附加费和所有管理／确认／助手提示接入官方动态同步，历史参数不再伪装成实际扣费。
- 同步未命中、旧网关缺项或规则损坏时示警，保留最近完整快照与重试机制；新增离线回归及官方完整计价函数联网对照，安装版运行文件包含共享计费模块。保留既有低消耗模式范围，旧预算与统计未自动回填。

### 修复：智慧姬同步封面下载失败

- 修复网关与 Worker 的封面跨域响应头因大小写不同而重复，导致请求返回 200、浏览器仍报 `Failed to fetch`，条目无法确认同步的问题。
- 在共享代理中按 HTTP 头名统一覆盖，补齐 localhost／127.0.0.1、成功／缺失封面与普通请求回归；已有失败任务保留，重启工坊服务后可在酒馆手动同步重试。

### 发布：Windows 更新版 v1.38.0

- [v1.38.0 预发布下载](https://github.com/HelloQun54321/nai-atelier/releases/tag/v1.38.0)已公开，安装包包含应用内更新入口与近期修复，四份附件完整性核对通过。
- 验证公开版本发现及完整安装包下载校验；旧安装版需手动升级一次。更新发布说明，文档版本递增不改变已发布 EXE 和标签的构建绑定。

### 新增：安装版应用内更新与源码双击更新

- 设置「数据与维护」新增应用更新，安装版启动时安静检查已发布版本，支持查看说明、手动下载、校验与「重启并安装」；默认接收预发布，可关闭，普通退出不自动安装。
- 安装前检查生成、Agent、收集、备份、反推、同步、词库与活动请求，冻结新任务并等待自身后台退出；安装准备或停服报错时恢复工坊，重启时临时保留实验室文字／参数草稿，图片工作区沿用已有规则。
- 源码版新增 `更新 NAI Atelier.bat` 与跨平台入口，只更新官方 main 的干净、可快进工作区，拒绝覆盖定制修改；保留数据、缓存与词库，跨主要版本／数据结构变化要求备份后手动升级。
- 将近期修复一并纳入新版 Windows 安装包，构建生成 `latest.yml`，保留更新器许可证；修复 README 下载入口对预发布的支持。旧 EXE 需手动安装一次新版后才获得应用内更新能力。

### 修复：统一五个资源库的选择聚焦效果

- AITag、Pixiv、Danbooru、画师库与角色库统一为选中卡片保留原亮度，其余卡片沿用 AITag 的 70% 亮度；图库关闭详情、目录取消全部选择／清空／导入后恢复。
- 同步覆盖 Pixiv／Danbooru 浏览足迹、画师与角色目录抽卡、自定义角色及不同网格布局，保留原有边框、勾选、收藏与触屏操作；智慧姬同步及其他资源库保持现状。

### 修复：聚焦重绘恢复画笔大小调节

- 聚焦重绘的画板工具栏恢复笔刷大小滑条与数值输入，画笔与橡皮擦共用 8–512 像素调节；笔刷大小与最小上下文分别控制涂抹范围和模型可见的周边区域。
- 同步检查普通重绘、低消耗、扩图手动蒙版、手机画板与安全模式；保留草稿中的笔刷大小，并补齐交互与禁用状态回归。

### 修复：局部重绘默认使用聚焦重绘并统一中文名称

- 将 Focused Inpainting 的界面开关、低消耗提示、画布操作与相关错误提示统一为「聚焦重绘」。
- 新建、重置与没有重绘模式信息的图片导入默认开启聚焦重绘，无需先开启低消耗模式；已有草稿／历史明确保存的普通重绘选择继续恢复，图生图与扩图不启用聚焦。
- 聚焦模式尚未框选时提示「先框选区域」，不再误显示普通重绘的点数估算；框选后继续按当前账号与参考配置显示实际估算。
- 同步低成本默认路径的产品原则、模块约定与使用说明，补齐默认状态、切换、旧草稿兼容和图片导入回归。

### 修复：图生图底图入口提示与独立草稿行为一致

- 「文生图最新」与「粘贴」悬停提示明确保留图生图当前配置，局部重绘／扩图继续提示带入图片配置，补齐上一轮行为修复后的文案遗漏。
- 对照官方说明核查图生图请求、参数与图片预处理，86 项服务回归及 38 项编辑工作区测试通过。

### 修复：图生图换底图不再覆盖独立提示词草稿

- 上传、拖入、粘贴及「文生图最新」只更换图生图底图，不再自动继承底图元数据或剪贴板关联配置中的提示词、负面词、角色与生成参数；顶栏主动导入配置、引用预设及历史详情完整导入继续生效。
- 补齐空提示词切走再回来不回填、不自动选底图，以及底图异步保存期间不覆盖后来编辑内容的关联修复；换图继续清理本模式的旧蒙版、选区、扩图范围和结果。
- 新增 10 项合成回归并调整旧的图生图自动继承断言，107 项定向测试通过；同步产品意图、模块决策与使用说明。

## 2026-10-05

### 文档：完善多人排队机制说明、致谢与隐写元数据表述

- 修正风格串收集模式：去除推特等不适用平台的举例，将晦涩的“Alpha 透明通道”表述校准为通俗准确的“内嵌隐写元数据（Stealth PNGInfo）”。
- 完善多人拼车公共排队说明：详述基于 Key SHA-256 哈希指纹的并发协调、队列感知、自定义个性语与无损取消机制。
- 更新项目致谢：明确注明智慧姬互通联动与多人排队协同功能均深度参考了 st-chatu8 的设计与实现。

### 文档：替换手机端全屏截图与校准 AITag 客观索引定位

- 将手机端局部弹窗截图替换为完整全屏实机效果（包含画廊背景与底部导航 Tab），使移动端双图展示更加协调对称。
- 客观校准 AITag 表述：采用中立索引定位，描述为公网生成案例与元数据索引检索，强调画面表现对比与 Prompt 结构灵感参考，去除不恰当的主观暗示。

### 文档：全套实机截图升级与视觉图文体验打磨

- 将桌面端与移动端核心截图全面升级为最新高分版本，通过 Sharp 极限压缩（平均单图体积 10~40 KB），大幅提升文档加载速度与清晰度。
- 新增「万张生成历史画廊」、「项目 Agent 工作台对话特写」、「Windows 收集模式置顶小窗」、「手机端资源库快捷入口」与「外观治理及个性化主题」实机配图。
- 同步打磨 README 对应小节的图文排版与文案细节，直观呈现沉浸式创作体验。

### 文档：补充低消耗模式等特色体验与 Vibe 官方属性校准

- 补充 Opus「低消耗模式」专属防护、多角色「粘贴反推（Paste-to-Tag）」与 Windows「收集模式置顶悬浮窗」的具体创作体验说明。
- 校准 Vibe Transfer 描述：明确其为 NovelAI 官方原生能力的完整复现，并突出本地落盘编码与永久免重复扣费的资产化增强。

### 文档：README 全面精简与创作者体验重构

- 全面重写 README.md（体积缩减 ~82%、行数精简至 345 行），重点从“底层技术如何实现”转向“创作者在使用时能获得怎样的体验”。
- 将冗长的酒馆与 st-chatu8 桥接技术规格、去重哈希机制独立沉淀至 `docs/SILLYTAVERN_BRIDGE.md`，主文档保持清爽。
- 全面提炼四大创作模式、移动端搓图心流、资产沉淀与智能防超额等高频体验，关键数据红线与备份操作更加聚焦醒目。

### 文档：精简与结构化 README 说明文档

- 移除 README 中有关暂停独立 APK 等创作意图解释的非使用向叙述，聚焦工坊当前实际功能与手机局域网使用。
- 将 Windows 安装版下载指引更新为 GitHub Releases 最新发布链接，避免固定版本号与文件体积滞后。
- 结构化重构风格串、项目 Agent 与 Danbooru 图库等长段落，提炼清晰要点列表，并将底层流量调度与全站外观治理等深度规范收纳至折叠块，提升文档阅读与检索体验。

### 发布：Windows 安装版 v1.37.1 预发布

- 在项目 GitHub 公开首个 Windows 安装包，标签 `v1.37.1` 绑定实际构建提交；上传 EXE、SHA-256 与中文使用说明，核对远端附件大小和哈希，安装包保持已有验收版本，不重新打包。
- README 首次使用明确提供「EXE 安装／源码本地部署」二选一及真实下载链接，分别说明运行准备、日常启动与排错；词库下载和首次创作共用应用内流程，命令行更新仅归源码版。
- 同步两种方式的备份路径、停服操作与手机访问说明，区分现有源码恢复步骤；更新模块决策及发布指南，明确已发布状态和英文附件名／中文显示标签。此次源码文档递增不改变已发布安装包的 1.37.1 版本。

### 文档：暂停独立 Android，准备 Windows Release

- 按用户最新决定暂停 APK，校准产品重点、README 与专项评估，保留手机局域网访问和未来重新取舍的评估材料。
- 新增 GitHub Release 发布说明，明确版本标签与已构建安装包的对应关系、附件清单、预发布建议和公开发布边界；准备 1.37.1 本地发布说明并核对安装包 SHA-256，尚未推送代码、创建远端标签或发布 Release。
- 此次仅更新文档，源码按版本规则递增；已有 1.37.1 安装包及其构建版本保持不变，不为文档维护重新打包。

### 修复与精简：Windows 安装器移除下载执行脚本

- 修复 `install-prerequisites.ps1` 被杀毒软件隔离后安装报错的问题：删除安装／卸载 PowerShell 辅助脚本，改为 NSIS 原生检查 x64 Visual C++ 运行库和必要 DLL；缺失时在解包及旧版卸载前停止，明确指向微软官方下载页。旧版半安装目录中的停用脚本会被清理，Pixiv 协议仅在仍指向本安装目录时原生注销。
- 后台依赖改用真实运行 import 白名单，移除重复的 React、React DOM、图标库与构建用 JSZip；清理 10,883 个调试映射及类型声明，保留执行代码、原生模块和许可证，窗口语言资源保留简体中文与英语。安装包从 301,085,673 字节降为 263,666,898 字节，减少 12.43%；解包程序从 854,991,083 字节降为 691,357,667 字节，不要求使用者额外部署 Node 等工具。
- 精简后的实际资源通过 430 项后台回归（无跳过），覆盖图片解码、ONNX 原生模块、助手模型提供方加载及 D1／R2 重启持久化；运行依赖审计无已知漏洞。Windows 11 x64 使用独立测试安装标识验证相同资源与安装脚本，自选中文／空格目录、完整空工坊窗口及卸载通过，24 个合成数据文件校验一致，保留用户已有安装和源码入口。缺失运行库分支使用合成注册表和 DLL 验证安装前退出；未修改真实运行库、关闭杀毒软件或取得截图所示杀毒引擎的复检认证。

### 新增：可自选目录的 Windows 独立安装版

- 新增完整桌面窗口与 NSIS 安装／卸载程序，面向 Windows 10／11 x64，安装向导允许自选程序位置，提供桌面和开始菜单入口；内置 Node、前端、Worker、图片网关、词库、反推与 Agent 运行依赖，使用者无需部署工具。
- 程序与个人数据分离，首次启动新建独立空工坊，卸载保留用户资料；单实例重复打开回到已有窗口，关闭收进托盘，退出回收自身后台。源部署端口占用时选择新端口，同步词库、内部代理、Pixiv 回调和启动检查；词库写入用户工作区，无需 npm 构建，停服同步终止自己的词库更新子进程。
- 分发采用公开文件白名单与独立依赖锁文件，不复制私人数据、凭据、词库、模型缓存或开发目录；校验官方 Node 下载、原生依赖与实际安装资源，提供安装包 SHA-256。安装版 Wrangler 与源码旧工坊隔离，运行依赖审计无已知漏洞。
- Windows 11 x64 实际安装到中文和空格目录，启动完整空工坊；卸载移除程序及登记、28 个合成数据文件校验一致，重装恢复风格串与原图。最终后台回归 428 项、前端入口 3 项全部通过，官方常量联网提取正常；更新产品原则、模块约定和 Windows 使用／构建文档。Windows 10 与缺失运行库的干净系统尚未独立实测，未执行真实付费生成或操作现有数据。

### 文档：确认独立 Android APK 产品方向

- 将「必须拥有电脑」从产品使用前提中移除，明确独立 Android 工坊以手机本地持久层为事实源；现有电脑部署与手机局域网访问继续保持原有数据边界。
- 新增独立 Android 方案评估，按实际代码列出存储、网络、凭据、词库、反推、Agent 与系统交互的适配范围和验收顺序；技术路线及首次交付范围仍为待评审建议。
- README 明确目前尚无可安装独立 APK。本次仅更新产品与技术评估文档，未改变运行逻辑、迁移数据或执行真实生图。

### 修复：触屏辅助控件统一长按原位显露

- 风格串与灵感板移除卡片「更多」菜单，原操作按电脑端顺序排回原位置；风格串、画师／角色、AITag、灵感、导入候选和大小图的编辑、收藏、选择、分享、删除、封面及翻图辅助控件在触屏静止态统一隐藏，不增加常驻手势说明。
- 长按约 450ms 显露，松手后保留；释放点击不会打开作品或改变勾选。点外部、另一对象、滚动、超过 10px 位移或系统接管手势会收起／取消；触摸产生的粘滞悬停不显露，键盘可见焦点与 Agent 悬停仍可访问。隐藏控件及透明外容器不拦截点按，分享忙碌状态仍服从显隐。
- 手机灵感板与桌面复用板名列表行，点按选择、长按管理，编辑后保留筛选窗口；历史长按不再进入多选，批量选择沿用管理入口。大图长按与原有滑动翻图、拖动、双指缩放并存，换图重置显露状态，保留主要生成／返回／保存与异常恢复入口。
- 245 项定向测试通过，覆盖 15 个相关文件及鼠标／触屏／混合输入、释放误触、移位／滚动取消、权限、删除确认、无副作用候选移除和大图手势；按前端验证梯度执行定向测试与静态自审，未执行全构建或真机截图验收。

### 修复：补齐触屏操作与点按说明，统一悬停显隐

- 风格串／自定义角色保留编辑与收藏直达，手机和触屏电脑在封面右下通过「更多」查看／复制组合及确认删除；访客权限与同步挑选状态保持一致。灵感板新增可见管理菜单，手机选中板后可修改名称／颜色或确认删除；批量导入候选可就地移除，不删除原文件。
- 卡片编辑／选择、生成预览操作、前后翻图、历史操作与时间信息统一按输入能力展示：只有精确鼠标且没有触屏时收起，键盘聚焦和 Agent 语义悬停可显露；隐藏操作不再接收点击，宽屏平板和混合输入设备保持可见。
- 快速导入帮助、预设来源、步数收费提示、原保存种子、完整参数、Tag 权重说明／完整对照和翻译失败原因支持点按浮层，内容受视口约束，不改变原容器高度；菜单切换窗口保留正确焦点。上下文圆环可点按固定／收起、点击外部关闭，手指离开和鼠标离开已聚焦圆环不会误关说明。
- 新增 29 项回归，195 项定向测试通过；覆盖 390／1024／1280 宽度、鼠标／触屏／混合输入、焦点圈禁、菜单权限、确认取消、文本选区与无副作用移除。按前端验证梯度执行轻量测试与静态检查，未启动全构建或真机截图验收。

### 修复：资源详情刷新时保持卡片高度

- 移除 Opus 详情在刷新期间额外出现的「正在同步…」文字行，设置页与手机账户面板同步生效；保留原位刷新图标、圆环动画与可访问忙碌状态，避免常规轮询或手动刷新撑高卡片。
- 新增 2 项刷新前／中／后回归，验证内容行结构保持稳定且额度正常更新，43 项相关测试通过。

### 界面：重排账户资源详情，补齐底部入口的交互提示

- 设置页与手机资源面板共用两列资源分组：本地预算／官方余额、Opus 剩余额度／估算张数并列，模型范围和同步时间放在公共次要行，避免 Opus 信息堆在左侧；刷新图标明确可操作。
- 账户面板限制内容阅读宽度，订阅状态与同步时间的值紧邻标签，去掉重复的点数和同步记录；保留完整数值、未知、旧值、失败与过期状态。
- 底部中央的小字维持原字号与紧凑间距，增加小上箭头、点划线和按压反馈，不增加收起说明或资源卡片。新增 3 项布局回归，98 项相关测试通过。

### 界面：手机资源状态改为底边中央的轻量文字

- 用一行小字 `Anlas 本地预算/官方余额　Opus额度 百分比` 替代生成按钮上方的悬浮卡片，两项集中居中、小间距排列，去掉卡片材质与展开箭头；收起不显示状态说明，未知和异常保留占位／符号，点开查看完整详情。
- 保留图片查看入口与生成按钮的并排布局，按手机安全区留出独立触控空间；两组控件同步避让软键盘，平板沿用原浮动位置，四模式与明暗主题保持一致。
- 补齐资源详情中的订阅状态，新增 3 项贴底分组、图片查看恢复和软键盘联动回归，70 项相关测试通过；不调用收费接口或修改私人数据。

## 2026-10-04

### 界面：手机实验室补齐点数与 Opus 资源状态

- 四模式的手机生成操作区增加预算／官方余额／Opus 摘要，点按底部面板查看当前 Key 备注、完整点数与明细、真实额度百分比／估算张数、同步时间和异常；可刷新或进入账户设置。
- 设置「NovelAI 与 Anlas」增加完整 Opus 限额；余额与额度行均同步刷新所有资源视图，复用现有查询与轮询，区分未知、真实零、旧值、耗尽和订阅过期。
- 同步三种编辑模式底部留白，错误提示随操作区排列；手机历史返回与进入设置不冲突，恢复桌面宽度关闭手机面板。Windows 本机窄窗口保留收集图标，局域网手机沿用既有能力边界。
- 新增 18 项合成回归，146 项相关测试通过，覆盖资源详情、四模式、触屏状态、Key 隔离、共享刷新与收集窄窗口；按前端验证梯度执行定向测试，不调用收费接口或修改私人数据。

### 界面：历史详情操作置顶，明确导入实验室的模式

- 将导入与加入灵感库移到提示词／参数之前，灵感标题和加入按钮直接显示；翻图后详情回到顶部，手机与桌面共用。
- 统一「导入到实验室」，默认明确进入文生图；可选择图生图、局部重绘和扩图并载入原图。合并旧的「编辑这张图片」入口，有匹配历史蒙版时提供默认不勾选的「复用原蒙版」，低消耗只显示允许的两种模式。
- 修复编辑导入中的空正面／负面提示词被实验室旧内容补回的问题；新增 15 项合成回归，104 项相关测试通过。
- 已在运行中的本地服务与内置浏览器验证桌面／390 像素手机操作区、四种模式选择及滚动翻图回顶；没有执行真实生成或写入灵感资料。

### 修复：历史与 AITag 缩略图随机空白和失败恢复

- 共用图片组件处理同批可见性记录中的后续进入事件，修复首条为不可见时漏掉激活、卡片长期灰块的问题；激活后直接开始加载，避免组件与浏览器重复懒加载。
- 同地址的原图回退不因卡片尺寸变化重新设为透明，主图及高清升级源重试会重新启动；AITag／Pixiv 等远程原图回退继续经过代理，手机旧请求清理不误取消同地址的新请求。
- AITag 封面优先使用详情刚完成的本地首图，按实际候选地址更新选择；修复候选耗尽先返回灰块而无法显示失败、重试与原页入口的问题，收藏等无关更新保留当前候选。
- 同步画师／角色封面的批量可见性记录处理，新增 14 项合成回归；共 108 项定向测试通过，未修改私人原图、数据库或缓存文件。实际浏览器验收因当前本地服务未监听及浏览器连接工具错误未完成。

### 修复：Danbooru 验证、限流与连接错误分别处理

- 识别网站验证响应，保留 403 拒绝与真实 429 限流；统一透传原始状态、错误码和 Retry-After，修复验证网页先报 502、等待状态随后误报 429 的问题。
- 握手前断开、临时网络故障与超时最多尝试三次；修复本地网关将错误转成 HTTP 响应后 Worker 重试失效的问题，仍使用同地址、同应用身份和共同联网预算，等待可取消。
- 同步图库、画师／角色封面与后台预取，移除封面对结构化错误的重复重试；冷却时排队卡片及时显示实际原因，遵守真实等待时间，保留已成功返回的封面与缓存。

### 界面：全站精简功能说明

- 清理创作工作台、底图／蒙版、图库、批量导入、设置、Agent、参考管理与智慧姬扩展中的重复说明和内部实现介绍；同步精简登录、门禁与备份页面，空状态只保留当前状态，必要帮助使用简短就地提示。
- 修正文生图空预览误导切换编辑模式的旧文案；移除设置分类与模块的功能罗列，同步精简遗留图片选择器，保留真实来源、费用、隐私、权限和不可逆后果。
- 生成、导入、参数保存、低消耗限制和确认流程保持原有行为；同步产品文案原则、模块约定与定向回归。

### 修复：自由实验室复开不再用旧图片占位

- 四模式重新打开或刷新后保留提示词、参数与模式，右侧结果先留空；编辑模式左侧底图及其蒙版、选区、扩图范围、旧来源关联一起清空，不再从历史或上次图片草稿自动填入。
- 同次打开内切模式保留各自底图与新结果；编辑生成、翻图、移除和重置不再串改文生图预览，空预览不显示历史翻图控件，历史编号跟随真实选中图片。
- 历史异步加载合并本次新记录，迟到响应不覆盖新结果或其他工作台；风格串与自定义角色保留既有恢复，生成历史原图及本地持久数据不变。
- 同步产品原则、模块约定和使用说明；合成资料 92 项定向回归验证四模式复开、同次切换、真实生成回调、历史竞态及预设兼容，不调用收费接口。

### 维护：补齐本地密钥文件忽略与提交保护

- Git 忽略 Wrangler 的 `.dev.vars` 及环境变体、常见无扩展名 SSH 私钥，保留公开环境变量示例和 SSH 公钥入库；私人数据、缓存、构建产物与测试输出沿用既有保护。
- 同步提交密钥扫描的文件名保护，强制暂存忽略文件时仍拦截本地变量和私钥；使用独立临时 Git 仓库验证实际匹配、示例例外、既有边界及强制暂存后的拦截，13 项定向回归通过，不读取或修改真实部署数据。

### 维护：全部正式测试集中到 tests 目录

- 按 Agent 主导维护的工程约定，将剩余 149 个测试文件全部迁入 `tests/components/`、`tests/services/`、`tests/worker/`、`tests/scripts/`，保留源码子目录与测试名称；正式测试总数保持 160 个，源码目录不再混放测试。
- 精准更新 522 处导入、模拟模块、类型引用与公开夹具路径，保留测试断言、合成资料及路径穿越等恶意输入原样；Vitest 与 Node 入口统一从 `tests/` 发现测试并排除临时目录。
- 增加正式测试不得重新散落到源码目录的回归，替换原相邻单测规则，明确修改模块时检查对应测试路径与集成回归；同步 README 与测试说明，沿用隔离环境、日志和清理约定。
- 完整 Vitest 138 个文件／1251 项测试、完整 Node 403 项测试通过；启动器 17 项单独验证通过。

### 维护：集中跨模块测试与隔离测试输出

- 单元测试继续与所属模块相邻，将 9 个跨模块回归文件归到 `tests/integration/`，共用环境与合成资料归到 `tests/support/`、`tests/fixtures/`，官方联网自检归到 `tests/live/`；同步导入路径、发现配置与维护说明。
- npm 测试入口统一将完整输出写入 `logs/tests/` 并保留失败退出码；21 个旧根目录测试日志在本机保留归档，清理空的排查目录，临时脚本与输出统一使用忽略入库的 `tests/.tmp/`。
- Node 测试自动发现全部回归，补齐此前遗漏的密钥保管箱测试与过时的浏览器模拟；默认文件路径和系统临时目录在加载被测模块前隔离，合成工坊与酒馆夹具分别建目录，全部进程退出后再清理，避免触碰私人部署数据及 Windows 子进程占用目录的误报。
- 新增测试发现、定向参数、日志与退出码、清理边界、独立工作区与清理归属回归；迁移的 59 项前端回归及 402 项 Node 回归通过。

### 修复：设置页 GitHub 按钮跟随主题

- “打开 GitHub”改用设置页共用的主题主操作色及悬停色，移除浅色黑底／深色白底的独立反转；强调色与明暗主题统一生效，圆角、密度、字号和手机触控规则继续沿用。
- 检查同页及维护子组件的按钮式外链，未发现其他同类颜色旁路。

### 修复：Agent 思考滑条点击跳档的保存抖动

- 思考强度保存期间保持滑条可操作与焦点，串行保存并合并最后待选档位，避免连续点击时禁用／失焦及旧响应回拉；释放后的原生 change 保持离散吸附，拖动取消恢复最后释放档位。
- 快速本地保存不再闪动加载图标，较慢保存仍显示状态；保存期间继续暂缓发送，最终失败恢复最后成功档位，离开会话或进入任务执行状态不继续发送待选设置。
- 会话标题、模型与思考设置共用 15 秒保存超时，涵盖请求与响应正文，后台暂停时不再永久占用保存状态。
- 36 项定向回归通过；隔离浏览器原生点击、快速键盘调节与延迟响应验证通过，不调用模型或修改真实会话设置。本次实际服务暂停通过控制台选择状态及按 Esc 恢复确认，与滑条保存交互分别处理。

### 新增：本地启动自动重启与启动期单实例保护

- 桌面与完整命令行启动默认快速检查已有实例，核对本项目目录、监听 PID 与入口后停止原服务及其子进程，等待端口释放再启动最新版本；兼容旧版本和旧 `--restart` 参数，重启会结束未完成任务。
- 在安装与构建之前取得仅本机可访问的启动占位，启动期连续点击自动结束多余启动器；安装、构建改为异步执行，检查接口仍可及时响应。竞争接管、身份变化、其他项目／程序或端口未释放时不创建第二份后台。
- 桌面启动器成功结束时不再停留在按键等待，错误仍保留提示；同步入口原则、产品决策与使用说明。
- 隔离目录 380 项网关回归通过；17 项启动专项回归通过，含 Windows 真实服务树终止、无关程序保留及实际构建期重复启动／失败释放验证。

### 修复：Agent 最高思考档位显示真实强度

- 最高可用档位保留紫色与粒子效果，标题按模型能力显示真实强度，不再统一改名为 Ultra；触发器、无障碍文本与实际请求档位保持一致。
- 补齐六种最高档位回归，并同步使用说明与模块决策。

### 新增：Windows 部署后自动建立整洁的桌面入口

- 安装依赖后自动创建调色盘快捷方式，完整本地服务启动／复用时检查修复；桌面仅保留 `NAI Atelier.lnk`，直接使用项目内已有 BAT，不再生成或隐藏桌面脚本副本。
- 更新旧快捷方式并复读确认目标后，清理与本项目历史生成模板完全相同的桌面 BAT；自定义内容保留，项目启动脚本不被覆盖。支持系统重定向桌面、中文与特殊字符路径，正确入口不重复改写。
- 设置改为创建／修复快捷方式，移除隐藏 BAT 和下载脚本入口；非 Windows 使用命令行，自动创建失败不阻断安装或服务启动，ZIP 部署无需 Git 也可建立入口。
- 同步产品意图中的部署入口原则、模块决策与使用说明；隔离目录 374 项网关回归与 2 项界面回归通过，包含真实 Windows 快捷方式、迁移失败保护、安装入口及中文路径验证。

### 修复：Windows 本地启动检查退出断言

- 修复启动器检测到旧服务后，强制退出与 HTTP 异步句柄收尾冲突导致的 `UV_HANDLE_CLOSING` 断言；版本提示保留，启动器以正确退出码自然结束，原服务继续运行。
- 同步处理同版本复用与定向重启失败分支，避免崩溃、错误覆盖退出码或继续构建／启动第二份服务；仍核对项目目录、监听 PID 与服务入口。
- Windows 实际复现并验证修复；新增真实子进程与本地 HTTP 回归，覆盖旧版本、代码未加载、同版复用和重启身份不匹配。隔离目录运行 370 项网关回归全部通过，不使用真实密钥或原始数据。

### 修复：Agent 思考滑块透色与工作台窄栏工具收纳

- 思考强度圆钮使用对应明暗主题的不透明底色，开启透光材质时不再显出半截蓝色轨道；保留主题强调色、粒子、Ultra 与拖动吸附行为。
- 工作台顶栏按实际宽度及字号保持单行，Agent 面板挤窄页面时将公共工具收进「更多操作」，桌面使用锚定菜单，手机继续使用底部面板；拉宽后恢复完整动作行。
- 同步覆盖四种生成模式、风格串／自定义角色与自由实验室；预设保存按钮仍直接可达，自由实验室的「保存到库」随工具收纳，形态或模式切换关闭旧菜单。
- 54 项定向回归通过，覆盖宽窄边界、手机菜单、桌面锚点、保存与权限、放大字号及明暗／透光材质；同步使用说明和模块决策。

### 文档：精简产品宪法与明确持续维护规则

- 产品宪法归纳为定位、本地主权、创作闭环、成本、模型与模式、界面及助手边界，移除重复论证、工程细则和具体布局；已确认的模块约定整理到按需阅读的产品决策记录。
- AI 协作规则要求随用户明确意图及时更新核心原则，合并与替换旧表述，区分确认与推测，按文档职责维护；精简不撤销既有决定，不将每次细节追加为永久原则。
- 同步 README 文档入口，区分低消耗用户策略与官方费用依据，保留数据、授权和既有功能边界。

### 新增：Agent 按生图模型选择提示词编写策略

- V5 Full／Curated 使用 Tag 与自然语言混合：准确身份、画师、画风和简单概念保留 Tag，复杂动作、空间关系、互动及场景细节按需要使用自然语言；不要求全句子或固定比例。V4／V4.5 默认使用逗号分隔的英文 Tag，默认写法与官方支持能力分别表达。
- 当前策略由实际 NovelAI 生图模型决定，接入实时快照、实验室读取与提示词规则工具；切模型、复用历史及页面同步后更新，不受聊天模型影响，不自动重写现有提示词。规则筛选仍返回当前策略，旧 Tag 数量／顺序／权重模板只用于实际 Tag 部分。
- 补充提示词产物与中文交流的语言分工、负面词、角色字段及局部修改保护；系统和工具前缀保持稳定，模型知识文件纳入旧后端检测。同步 `PROJECT_AGENT.md`、产品意图与说明文档。
- 隔离网关 365 项回归通过；用户授权 DeepSeek 连续两轮、6 次真实请求验证 V5 混合写法与切回 V4.5 Tag 写法，基础画风与 Seed 保留，工具无报错，未提交 NovelAI 生图或改写私人配置。

### 修复：Agent 发送按钮跟随主题强调色

- 发送与停止按钮改用当前主题强调色，移除独立黑白配色；悬停沿用同色反馈，空输入及不可用状态保留中性灰，圆形与桌面／手机尺寸保持一致。
- 补齐明暗主题下发送、禁用及执行中停止按钮的样式回归。

### 新增与修复：Agent 中文规则与实时过程阅读

- 移除「转向当前任务」「完成后继续」「清空排队」及后端对应控制逻辑，一次只处理当前要求；执行时可以先写下一条，Enter 保留输入，结束或停止后由用户手动发送。
- 展开的当前思考与工具回执跟随最新输出，展开最新过程时聊天同步定位；主动上翻暂停跟随，回到末尾或重新展开后恢复，历史内容保留阅读位置。
- 新增内置助手规则 `PROJECT_AGENT.md` 并实际接入固定系统提示词，明确要求回复、原始思考与进度使用简体中文；英文 Tag、代码、模型 ID 和路径保持原文。补充真实回执、人工编辑保护、权限与单张生成等协作约定，修改规则后重启生效并检测旧后端。
- 前端定向 46 项、隔离网关 362 项与前端／Worker 打包通过。经用户授权使用已配置 DeepSeek 完成连续两轮、5 次真实请求，验证思考正文及最终回复使用中文、草稿连续修改成功；未发起 NovelAI 生图，未改写私人配置。

### 修复：Agent 工具接续、真实生成回执与上下文缓存

- 工具始终注册，移除按关键词猜测并重置工具范围的逻辑；短句接续修改不再先报工具缺失，分类查询仍兼容旧会话，实际权限与操作确认继续生效。
- 固定系统规则与工具定义，实时页面、目标、模型和草稿移到当前请求末尾；临时快照不进入历史，保留真实对话与工具链，避免每次更新状态击穿缓存。
- 生图与项目操作分别回传主动取消、提交前拦截和执行失败，批准后失败不再冒充用户拒绝；日志保留具体原因、结果和历史保存回执，确认超时、目标与 Key 变化均可区分。
- 持续响应期间使用最新生成及草稿应用回调，修复切换模型后沿用旧编辑器闭包；文生图、图生图、重绘与扩图的缺少底图／蒙版、忙碌与低消耗等检查明确反馈。补上默认空 Canvas 不能作为真实底图的检查。
- 经用户授权使用已配置的 DeepSeek 完成独立草稿 6 轮、14 次真实请求：预热后命中率 89.61%～93.25%，最后一次 92.5%；验证连续修改、切换 V5、两种失败回执及失败后接续。图片失败使用合成回执，未发起 NovelAI 生图；前端定向 98 项与隔离网关 361 项通过。

### 修复：Agent 历史复用、任务中止与页面恢复

- 修复重复上下文 Token 累加触发 64k 自动中止，连续执行保护改为回复轮次与新输出计数；最终回复完成不再被误判超限。
- 自动上限、超时、用户停止与其他中断传递具体原因，日志、刷新及轮询保留反馈；停止不误报完成，未应用草稿按原目标保留，继续时尊重人工修改。
- 历史配置一次带入工作草稿，完整复用模型、Seed、尺寸、采样、角色正负词与定位、模块及参考设置；单框与四模式按当前布局还原。补齐业务模型切换及角色名称／停用状态，历史来源、暂存修改与页面状态分别核实。
- 页面版本过期直接返回新回执；旧分页游标归零，点击／填写仅刷新状态并说明未执行，结果未知不自动重放。沿用生图确认与真实历史图片展示。
- 合成模型流复现日志里的多轮 Token 数并完成历史复用至生成回执；前端 86 项、隔离网关 358 项回归及前端／Worker 打包通过，不调用真实收费接口或改写私人配置。

### 修复：Agent 输入区与回底按钮主题一致

- 聊天输入透出下方工具栏的同一表面，移除通用表单叠加的浅蓝／强调色块；明暗与透光材质切换时不再叠色。
- 「回到底部」复用主题面板材质、边框及文字色，移除独立深浅反转与缩放效果；保留回底、跟随和滚动偏好，20 项聊天面板回归通过。

### 新增与修复：Agent 全局页面、画布与本地文件操作

- 补齐灵感板编辑、详情菜单、批量导入、移动资源窗口和普通设置的操作语义；修复按按钮关键词误封保存／导入等普通操作，重复字段带所属对象，勾选和选中状态进入真实回执。密钥与 Agent 自身权限／模型菜单保持隔离，生图与删除确认不能代点批准。
- 读取全局成功／错误通知、实际图片、工作区命令与导出副本；当前模型可原生观察当前页面图片及底图，不增加视觉模型。页面回执按预算分页，避免通知或画布状态被截断。
- 新增真实画布命令：像素蒙版、Focused 选区、规范化、扩图及撤销／重做；全屏沿用当前画布，其他弹窗阻止后台编辑。修复像素变化不更新页面版本和扩图完成回执滞后。
- 打通电脑图片／JSON／Vibe 与实际页面上传、文件夹批量导入、原图跨入口转用；捕获真实页面导出并保存到指定目录，不覆盖同名文件，上传交付与业务成功分别核实。
- 运行中切换作品、模式与生成模型同步实际目标，取消旧确认并保留未应用草稿；返回原目标时手动修改优先，动态工具说明更新且保留本轮搜索白名单。
- 前端 166 项、隔离网关 348 项回归与完整构建通过；实际组件浏览器验收蒙版像素、选区、撤销／重做、全屏、扩图、上传、图片转用、导出及拖动。不调用收费接口、不改写私人配置或数据。

### 修复：Agent 识别当前作品详情

- 修复 AITag 作品详情侧栏打开后仍读取整页列表的问题；当前页面显示图库与作品详情标题，优先读取该作品编号、提示词和详情控件，避免长列表挤掉正在查看的内容。
- 同步覆盖共用详情侧栏的 Pixiv、Danbooru 和灵感详情；切换作品更新页面身份，关闭详情恢复列表，详情内菜单与更高层窗口仍优先，隐藏保活详情不参与读取。
- 相关 64 项定向回归通过；浏览器使用实际 AITag 组件与合成资料验证打开、切换及关闭详情的实时同步，不调用收费模型或改写私人数据。

### 新增与修复：Agent 页面读取、操作确认与断线恢复

- 修复非模态筛选浮层、独立 Tag 候选和嵌套窗口遗漏；按名称查找并分页读取控件、长文本、输入及下拉选项，完整状态参与页面版本，避免大量卡片挤掉筛选控件或回执再次被摘要截断。
- 补齐勾选、选中、展开、禁用、只读、焦点、视口与遮挡状态，支持真实选项选择、明确勾选、滚动定位、键盘、悬停和等待目标状态；填写默认触发焦点与失焦提交，补全可以保持焦点。操作回执区分目标已确认、发生变化与未检测到变化，超时或取消不盲目重试。
- 风格串、画师和角色卡片提供名称、状态与键盘操作语义；无封面也可打开或选中，悬停显露现有操作，子按钮不会因键盘冒泡触发卡片。沿用现有主题与手机布局。
- 当前页面持续同步到运行任务，每次实际模型请求前重新取得页面；已提交页面改动按字段合并，用户选择优先于旧提案，其他 Agent 修改保留。刷新／断线仅恢复所属标签页的实时请求，原子认领防止重复执行，丢失操作结果先读取核实。
- 前端 141 项定向回归、临时镜像网关 340 项通过；浏览器实际组件验证 81 条合成资料筛选 V5、权重失焦生效和卡片悬停。不调用真实收费模型、不改写私人配置或数据。

### 调整：移除 Agent 提示词注入系统

- 移除设置中的注入预设管理、聊天空态的预设选择，以及顶栏和会话列表的注入标记；同步移除预设增删、导入导出、修订与上下文检查接口。
- 剥离九槽注入、预填消息和会话预设绑定，Agent 回归固定业务系统提示词、实时项目状态与原始对话；旧配置和会话快照不再参与后续请求，不清理或迁移私人文件。
- 保留模型／思考选择、图片处理、动态工具调用、上下文预算和生图／危险操作确认，补齐旧快照忽略、退役接口及聊天设置回归。

### 新增与调整：Agent 实时页面协作与生图助手设置

- 新增实时页面读取与操作回执：依据当前工坊标签页及前景窗口读取可见文字、控件和输入内容，不再用保活实验室草稿推断当前页面；支持页面导航、安全浏览点击和字段填写，过期控件编号、无效选项及越界数值明确拒绝。私人设置和密钥字段不进入页面快照，生图／保存／删除仍使用专用业务工具。
- 聊天顶部实时显示已读取页面与时间，移除旧草稿恢复横幅和撤销按钮；每条回答的模型与 Token 用量直接展示，不再折叠或仅悬停显示。
- 移除 Agent 设置中重复的权限与过程显示大卡片；API 连接下新增「生图协作」，可选择自动应用提示词／参数或先审阅，以及生成后是否在聊天展示图片。图片展示依据实际落库历史 ID，关闭自动应用仍保留冲突审阅。
- Agent 表单、设置面板、标题栏与思考滑块接入主题材质、边框及主色；统一生图与过程开关的手机触控区域，避免拉伸成竖椭圆。补齐页面回执、断线／取消、权限、偏好与主题回归。

### 重做：简洁 API 连接与真实模型能力发现

- 接入统一为「填写地址与 Key → 获取模型 → 选择保存」，移除预设供应商清单与分叉登录流程；协议、请求头、连接名及主动模型测试收进高级设置，支持搜索勾选与手动 ID，明暗主题及外观统一。
- 根地址与完整请求端点自动规范化，模型列表 404／405 仅同地址补版本路径，鉴权失败不重试。旧连接沿用 ID、Key 与会话引用，更换域名不复用旧 Key，迟到结果不覆盖新表单。
- 优先解析图片输入、工具支持、上下文、输出上限及真实推理档位；未声明能力明确标为未知，人工修正与窗口设置在刷新时保留。修正 DeepSeek Flash 最新官方及旧别名的图片能力与 low／high／max 档位，旧自动目录能力只在读取时更新，不批量改写私人配置。

### 调整：Agent 默认注入提示词留空

- 清空内置默认注入预设，停止加载旧默认正文、前导与种子消息；自定义预设与已有会话快照保留。

### 修复：Agent 展示历史图片的真实读取链路

- 补齐历史与灵感按 ID 读取详情的接口，修复 Agent 查到最近图片后展示工具连续返回 Not Found；旧记录可以直接读取，不受首页条数限制，并保留所有者隔离。
- 展示、观察与保存图片统一使用真实资产路径，兼容酒馆历史原图索引；历史观察也返回聊天图片收据。展示不要求模型支持识图，补齐最近三张图片与无效地址回归。

## 2026-10-03

### 修复：上下文浮层跟随项目主题

- 圆环悬浮卡片接入全局面板样式，移除固定深色背景；亮色／暗色、边框、阴影、半透明材质、圆角与字号随外观设置即时变化。
- 同步适配窗口说明、缓存命中率与分隔线的明暗配色，保留紧凑居中布局、视口避让与未知用量语义，补充主题覆盖回归。

### 新增与修复：上下文悬浮卡片、缓存命中率与单向随机粒子

- 鼠标移到输入区的上下文圆环时，展示深色紧凑卡片，显示窗口已用百分比、已用／总标记数与缓存命中率；支持键盘聚焦、Esc 收起和触屏查看，适配主题与视口避让，不再依赖浏览器原生提示。
- 缓存命中率使用最近一次当前模型请求的缓存读取 Token 除以全部输入 Token，包含缓存写入并排除输出；未知数据与真实零命中分别展示，不记录或估算费用。
- 移除双向和固定位置循环，所有粒子从右向左移动，每次重新进入随机生成高度、大小和透明度；用稀疏分布与错开入口避免扎堆，增减数量保留已有位置。单一画布时间线随强度调整流速，减少／关闭动画时停止运动，补齐方向、随机重生、分布、命中率和悬浮交互回归。

### 新增与修复：Agent 上下文圆环与紧凑思考控件

- 模型名去掉常驻及悬停底色，左侧增加上下文圆环，使用当前模型最近一次请求的完整 Token 用量，包含缓存与输出；跨服务／模型隔离，不累加历史，未知用量不伪装为零。
- 思考卡片缩至 300px 宽、约 133px 高，优先居中对准模型按钮并避让屏幕边缘；去掉闪电与快速模式暗示，最高可用档位显示紫色渐变 Ultra，不新增或改写模型支持的档位。
- 粒子采用不规则位置、大小与透明度，两层不同方向及速率的无缝循环；强度越高粒子越多、流速越快，调整播放速率保持当前进度。保留连续拖动与释放吸附，去除保存时撑高和整条变暗，避免切档抽动。
- 发送与停止键统一等宽等高的圆形，修复手机最小高度导致椭圆；模型／权限弹层及输入区接入全局材质，轨道主色、字阶、圆角、密度、明暗与减少动画偏好统一生效，补齐相关回归。

### 修复：简洁思考滑条与连续拖动

- 思考滑条按用户最新参考收敛为蓝色轨道、灰色未选区、大白色滑块与少量柔和光点；顶部用蓝色显示强度，压缩轨道外围留白，光点使用单层平移与淡入淡出。
- 移除滑条下面重复的档位按钮，仅在顶部显示当前强度；拖动保持连续位置，松手平滑吸附到最近的模型可用档位并保存，键盘保留逐档操作。
- 取消拖动或保存失败时恢复原值；减少动态效果偏好下停止光点与吸附动画。补充小数位置、释放保存、键盘、取消与失败回归。

### 修复：收紧思考强度弹层与滑条

- 移除强度面板底部的档位来源说明与配置分隔区，能力来源仍可在模型设置查看；「配置模型服务」入口移到选择模型页，返回强度页隐藏，未接入模型时仍可直接配置。
- 滑条改为粗轨道、大白色滑块与蓝色渐变，已选区间加入轻微漂浮的方块像素粒子；保留原生拖动、键盘和当前模型档位，系统减少动态效果时粒子静止。
- 补齐两页切换、配置入口、空模型和焦点回归，保持稀疏模型档位、保存失败及窄屏避让行为。

### 修复：思考档位贯通模型能力与实际请求

- 保留接口返回的具体思考档位、别名及参数映射，贯通获取、保存、重载、聊天滑条与 Pi 请求；不再将稀疏档位替换成通用五档，也不丢失极高／最大或补上明确不支持的档位。
- 已知模型从 Pi 随依赖提供的 OpenAI／Anthropic 目录及项目 DeepSeek 配置补齐能力；接口明确声明优先。聊天与模型配置显示接口、目录、手动或兼容来源，未知接口的兼容选项明确标为未声明。
- 模型能力中可手动选择支持的思考档位；重新获取列表刷新已添加模型，保留手动纠正，不自动加入其他模型。修改模型 ID 清掉原模型自动识别的能力，迟到的列表不覆盖已修改表单。
- 保留不同协议的实际强度参数与 Anthropic 推理方式；旧配置仅在读取时补充运行能力，不批量迁移私人文件。能力回归使用模拟接口与隔离数据，补充稀疏档位、参数构造、保存重载、手动优先和显示来源验证；旧网关 Agent 用例也强制使用临时存储，防止登录测试覆盖真实配置。

### 修复：模型与思考设置移到发送区

- 将当前模型和思考强度合并为发送键旁的紧凑入口，顶部只保留会话与任务操作；点击入口就地调节强度，点击模型名切换服务与模型，桌面面板宽度收进更多菜单。
- 思考滑条只提供当前模型支持的档位，滑动先预览、释放后保存；模型服务可从弹层直接配置。切换失败保留原设置并显示原因，保存期间阻止按钮与 Enter 发送，输入草稿保留。
- 补齐当前模型失效时选择其他模型恢复对话、同名跨服务模型辨认、键盘焦点和关闭行为；模型与权限弹层共用视口避让，适配窄屏、明暗主题和软键盘。

- 修复权限弹层首次定位时尚未可见而无法接收焦点的问题；浮层出现后焦点进入当前档位，调整视口不抢走用户已移动的焦点。

### 修复：启动器不再静默复用旧服务

- 启动本地工坊时检查实际 Agent 后端版本与代码状态；旧服务尚在运行时明确提示原进程未关闭，停止伪装为已加载更新。
- 新增 `npm run dev:local -- --restart`，核对项目目录、监听进程与服务入口后重启当前项目，等待端口释放再构建与启动；不按 Node 进程名批量终止，也不触碰数据目录。
- 桌面启动器统一委托本地入口检查版本并传递参数，移除绕过检查的“已经运行就打开页面”分支。

### 修复：Agent 权限菜单与服务更新提示

- 将原生权限下拉框替换为统一明暗主题的浮层，逐档展示图标、操作范围和选中标记，完全访问单独强调；支持键盘选择、Esc／外部关闭、视口避让与手机触控，聊天和设置共用。
- 旧后端未提供权限档位时显示未就绪并阻止伪切档；保存失败保留原档位，回到页面重新读取设置。
- 明确区分后端未重启与旧页面未刷新；聊天和设置在服务未同步时轻量重新核验，服务更新后自动清除旧提示，不重载会话或覆盖草稿。

### 改进：Agent 聊天重设计与权限档位

- 移除目录两小时权限租约，提供长期记住的「只读／标准／完全访问」档位，输入框旁直接切换。读取与展示电脑图片不再弹目录确认；标准档首次写目标目录确认，完全访问可自动保存、复制和创建图片目录；只读在后端阻止修改、保存与生图。付费、删除和清空仍保留明确确认，任务执行时不能切档。
- 重设计消息布局：用户短消息按内容收窄，Agent 回复作为完整正文，复制／编辑／重试按钮移至气泡外，用量按需查看；思考与工具活动分别支持默认展开或折叠并保存偏好，失败与未完成工具在折叠摘要仍可见。
- 合并输入、附件和权限控件，保留 Enter 发送、Shift+Enter 换行；执行期间随时可停止或追加，追加方式收为紧凑选择。整理欢迎页、会话菜单和设置入口，聊天无草稿变化时不再误报可恢复草稿。
- 修复同批流式事件跨多轮回复时，思考、正文、工具回执和用量可能错挂最后一条消息的问题；只有工具调用的回复仍可按需查看 Token，空正文不出现复制按钮。
- 按用户要求取消 Agent 模型价格配置与费用金额展示、事件／会话／诊断记录，连接测试和聊天仅保留 Token 与耗时；旧历史与日志在读取或导出时隐藏金额，不批量迁移旧文件。NovelAI 生图 Anlas 确认保留。
- 补齐权限持久化／落盘失败、只读修改工具集合、全访问目录创建、软链接写入边界、展开偏好及流式刷新回归；使用合成会话验证桌面与窄屏、明暗主题，不调用真实付费接口。

### 新增与修复：Agent 本地图片工作流与真实能力回执

- 新增电脑图片目录授权、分页浏览、本地图片聊天展示、当前模型直接观察、项目图片保存及本地图片复制。权限绑定对话、Key 与用途，两小时有效；可以确认后创建目标文件夹，同名文件自动加编号，保留原图字节及元数据，禁止访问 `local-data` 保护区和越界软链接。
- 项目历史、灵感、Vibe、角色参考与风格串封面可直接在聊天中显示，文字模型也能展示图片。新增真实电脑／浏览器时间与时区查询，以及实际能力查询，避免把未加载工具误称为没有能力。
- 生图完成回执传递准确历史 ID 与历史保存状态，后续展示或保存对应原图；编辑结果在离开页面后完成落盘仍按实际成功回执处理。
- 问候及能力问答使用精简工具集，支持按任务同时加载多个分组及运行中动态加载；按思考档限制输出预算，长工具结果与二进制编码不再撑爆上下文，长资料可按字段分段读完，明确标记省略内容。
- 诊断日志记录工具名称、耗时、失败与结果大小，流片段合并为单轮摘要；导出附带有限对话文字，旧日志仅在导出时合并，不迁移原文件。聊天、设置显示运行后端版本，代码更新后明确提示需要重启本地服务。

### 调整：Agent 统一使用当前模型

- 移除独立视觉模型配置、自动选择与二次分析调用；附件与历史识图直接交给当前会话模型，不支持图片时明确提示切换。旧视觉配置不再参与运行，旧会话费用记录继续可查。
- 连接测试统一检查 Agent 工具能力，保留主动图片接受测试；设置和聊天不再显示独立视觉服务或单独计费入口。

### 新增：Agent 接入引导与完整体验反馈

- 未配置模型时直接接入 API；显示当前作品／模式／服务和专用视觉计费。附件支持上传、拖入和粘贴，压缩发送副本、明确格式／大小／解码错误，原文件不变；图片接受不冒充理解准确度。
- 停止、复制和清空失败明确反馈；重试不承诺撤回资料，差异窗口支持焦点管理、Esc 和手机返回。确认期间重新检查作品、模式、草稿及 Key，包含从无 Key 切到已配置 Key 的情况。
- 删除不可达 OAuth 界面，内置服务直达 Key 表单；连接测试最多两次回复，按网络／鉴权／协议／文本／工具／图片展示结果、Token 与费用，配置改变丢弃旧结果，未知费用不冒充零。
- 完成 Agent 审查计划实施状态和 README 接入指南，使用合成浏览器预览检查桌面、窄屏、缩小可用高度、亮暗与大字号；隔离网关、前端回归及完整构建通过。

### 改进：Agent 工具边界与有界资料检索

- 提高 Anlas 预算、关闭公共队列须确认，确认绑定当前任务与 Key；移除旧画师建档、AITag 机械索引工具入口，已有资料仍可读取。
- 资料库关键词检索在数据库分页并只返回摘要，完整内容按 ID 读取；会话摘要按文件版本缓存，消息逐步保存已完成收据。风格串与灵感创建按用户轮次及参数生成稳定操作 ID，重试不重复创建或覆盖后续手动修改。
- 网页连接复用已校验公网 IP，逐跳验证重定向和 IPv4／IPv6，统一代理、取消、总时限、文本类型及读取体积上限。

### 新增：Agent 四模式创作目标与差异应用

- Agent 明确绑定作品、模式和草稿指纹，四模式读取与修改各自 Prompt、角色和参数；真实输入布局显式传递。编辑生成复用现有底图／蒙版／选区、坐标准备和费用确认，缺少输入或目标变化时拒绝执行。
- 手动编辑冲突保留当前内容与 Agent 建议，提供逐字段差异查看和选择应用；无冲突自动应用并保留草稿撤销。
- 上下文以实际模型窗口预算，完整工具 schema 与图片开销入账，按整轮裁剪历史，超限提前说明；实际流式输出使用同一预算。工具按任务范围提供，完整创作知识改为按需读取，每轮刷新当前模型与草稿状态。

### 新增：Agent 任务接续与停止

- 应用协调器持有流式任务，面板关闭不会关闭电脑任务；每轮独立编号、递增游标和真实终态，断线后继续显示新事件，有效确认单独接续，最终草稿保留可恢复。
- 停止覆盖启动、视觉分析、数据读取及确认等待；单轮最多 16 次模型回复／64k Token，总时限 15 分钟、单次模型请求 3 分钟。默认选择适中思考等级，手动偏好保留。输入与附件按会话隔离，文字草稿关闭重开恢复。

### 优化：Agent 模型服务接入

- 模型发现与推理测试分开，手填 ID 可绕过列表；测试可选具体模型、主 Agent／视觉用途与图片接受，结果持续展示并明确潜在费用。模型发现列表搜索后按需加入，基础配置与高级能力／价格分层，三种协议提供实际端点预览。
- 保存配置与设为默认分离，编辑保留现有模型；未知价格显示费用未知，能力标明声明、目录、推断或人工来源。服务注册表实例隔离，配置在串行快照内修改，落盘成功才发布。

### 修复：Agent 确认执行与错误回执

- 生图在一次费用确认后先批准再执行，拒绝、失败和停止及时结束等待；危险操作令牌绑定原始操作、对象与参数，并在异步执行前防止重复消费。
- 流式业务错误与缺失完成回执正常展示，工具历史区分失败与中断，启动失败归还运行名额；补充确认、并发、初始化和客户端流行为回归。

### 文档：内置 Agent 全链路审查与优化计划

- 审查 API 接入、模型与视觉能力、确认执行、流式错误、会话恢复、四模式上下文、业务工具和数据查询，记录 26 项缺陷／优化点及分阶段实施与验收标准；补充现有 API 接入说明和 README 文档入口。
- 42 项前端与 40 项后端 Agent 定向测试通过，使用临时源码副本、合成资料与模拟请求复现 8 个流程问题；本次仅提交审查与计划，未修改运行时代码、私人资产或调用真实付费接口。

### 新增：V5 透明背景权重滑条
- 透明开关下增加滑条和数值输入，共用 0.1～3.0 范围、0.1 步进，默认 1.0；旧提示词中的独立加权透明标签自动恢复初始值，调节后使用一个对应权重的标签，开关关闭／重开及尺寸／模型切换保留设置。四种实验室模式、桌面／手机、明暗主题与只读状态共用控件。
- 权重随预设、会话草稿与实际生成历史保存，普通／流式请求同源；预设参数引用、PNG／JSON 导入及 Agent 调参同步恢复和校验。修复自动透明／质量标签进入 `Text:` 画面文字区的拼接错误，导入时也在描述区识别质量后缀，保留原文字及其他标签。
- 171 项前端与请求／元数据／草稿定向回归、284 项网关测试通过，覆盖滑条真实状态、权重边界、小数输入暂态、旧值恢复、四模式与两种传输、历史参数一致及提示词分区；使用合成资料，未调用真实生图或修改私人资产、存储结构及官方常量同步链。

### 修复：AITag 保存封面绕过专用代理导致 403
- 修复上一版新增封面下载直接请求 AITag 图床的回归：与图片缓存共用防盗链 Referer、浏览器 UA 和本机专用代理，沿用现有图床挑战恢复，不再绕开已可正常显示图片的传输链路。
- 详情仍带外链时优先检查对应图片的本地缓存并复制为独立封面，首图缓存仅用于 P0，不拿其他页替代；跳转其他图床时重新校验地址且不携带内部代理凭据。
- 34 项定向回归通过，新增缺少防盗链头必返 403、本机代理鉴权、缓存迟到与分图匹配验证；网关 284 项测试通过。测试使用合成图片与隔离存储，未操作私人资产或调用付费接口。

### 修复：AITag 保存风格串延迟与成功反馈失真
- 保存直接使用当前图片元数据，创建接口回传实际落库条目，立即加入当前资料列表并打开对应预设工作台，不再等待整库读取；保留旧接口只返回 ID 时按条目读取的兼容。
- 创建错误传回按钮层，失败不再紧接着显示「已保存」；保存期间显示进度并拦截连点，等待导航完成。旧列表快照与新建条目合并，迟到响应不丢旧资料或新工作台；主动切页、离开再返回后不被旧保存结果打断。
- 同步修复创建接口忽略封面的遗漏：已缓存 AITag、灵感与历史图片只在本机复制为新串独立封面，换封面不删除来源原图；未缓存外链沿用现有下载与校验，失败不创建半套条目。灵感库创建风格串共用保存与直接打开流程，AITag 相邻「加入灵感库」补齐进度与防连点。
- 6 个文件、66 项定向回归及 284 项网关测试通过，覆盖缓慢整库、写入失败、迟到响应、跨页面返回、两种保存入口、本地封面和来源保护；使用合成资料与隔离 SQLite／R2，未访问或修改私人资产、存储结构及官方常量同步链，未调用真实生图／编码接口。

### 新增：AITag 作品焦点与位置保持
- 查看详情时，选中卡片保持正常亮度并突出边框，其他作品降低亮度且仍可直接点击切换；再次点击当前卡片、Enter／空格或关闭详情统一取消效果，收藏操作不干扰选择。
- 详情展开、图片加载与布局变化按作品身份补偿滚动，默认对齐列表可视区域中央；主动滚动后保留移动后的位置，关闭详情变宽时也不丢失刚才作品。瀑布流保留已有作品所在列，首尾定位遵循滚动边界。
- 跨页面返回恢复选中作品、视觉效果与详情阅读位置，各作品分别记住详情滚动；搜索、跳页或筛选移走当前作品时清除旧焦点，窄屏返回同样保留定位，隐藏页面不接收详情返回操作。
- 5 个文件、50 项定向回归通过，使用合成作品和模拟布局覆盖组件交互、几何定位、既有滚动／详情及 AITag 服务；不改私人数据、存储结构或外部接口。

## 2026-10-02

### 修复：外部图片详情的操作位置与按钮布局
- Danbooru／Pixiv「查看原帖」移到固定标题栏关闭按钮左侧，使用同尺寸外链图标，正文滚动时仍可访问；长标题可收缩，手机保留返回。
- 图片反推与加入／更新灵感库改为按内容宽度排列的紧凑单行，取消强制两列拉满和来源按钮独占第二行；窄详情栏收起灵感按钮文字、保留图标与名称提示。
- Pixiv 作者名直接进入作者全集，站内收藏改为操作行右侧心形按钮，已收藏使用实心图标，同步中禁用并显示进度；与本地灵感保存区分，继续沿用主题色、密度、字号与圆角。
- 20 项定向组件回归通过，覆盖固定标题入口、实际图库绑定、作者导航、站内收藏／取消／失败及同步防重复，保留反推草稿与原站 Tag 保存流程；未调用真实外部收藏或模型推理。

### 改进：外部图库反推、原站 Tag 与灵感保存闭环
- Danbooru／Pixiv 详情以「图片反推」为主按钮，移除仅收纳一个按钮的更多菜单及笼统的「导入实验室」；统一操作尺寸与主题，图片处理、来源浏览和 Tag 使用分别成组。
- 原站标注和反推 Tag 分区、分别复制，识别结果可选择与编辑；Danbooru 复制完整原站分类，使用时追加角色与普通 Tag，Pixiv 原站标签不再直接冒充生图提示词，实验室沿用追加语义。
- 关闭／跳转保留有界会话草稿；通过加入／更新灵感库保存图片、原站标注、反推结果与所选提示词，再次打开恢复且无需重复识别。Pixiv 多页按页隔离，旧无页码条目保留；Danbooru 图片通过现有导入链落库，更新保留原备注、分类和资产。
- 新增按来源精确读取已存灵感，不加载整库；灵感详情可分别查看／复制两种 Tag，读取／保存错误、跨页迟到和局域网复制均有回归覆盖。45 项定向测试与 284 项网关回归通过；沿用既有分析字段，无数据迁移，不访问或修改私人资产文件，不发起真实生图或模型推理。

### 修复：画师／角色缺失封面的最新作品兜底
- 评分查询及有界前查仍无可用封面时，补查同一精确 Tag 的一页最新作品（最多 200 条）；经典形象、单人及插画偏好只影响代表图优先级，全部评级和其他公开候选仍保留。
- 图片地址存在但实际全部加载失败时，先尝试公开预览、其他候选及最多三页评分补查，再进行一次最新作品兜底；同作品的新地址更新原候选，不重复追加 ID，评分翻页游标不被最新查询覆盖。
- 旧空缓存自动重新查找，正常封面缓存继续复用；完成过最新兜底后不自动重复，离开视图取消未完成查询，返回可继续，旧 Tag 迟到结果不污染新卡片。限流／连接失败继续提示和退避，不因失败切换排序追加请求。
- 43 项封面服务与真实组件交互定向测试通过；保持全局联网预算、精确 Tag、官方图片权限与已保存封面优先，不修改私人资产或存储键。

### 调整：Danbooru 短时读取达到官方频率上限
- 按用户要求将本地实际查询启动间隔从 150ms 改为 100ms，短时最多十次／秒；进行中查询从四个提高到十个，三个页面及局域网设备继续共享同一预算。
- 首屏突发池从八次提高到二十次，之后仍按官方长期建议每秒恢复一次；二十次与十个并发属于本机首屏／资源设置，官方并未公布普通读取的突发总量或并发上限。热门榜独立额度、429／403 冷却、缓存和可见优先保持有效。
- 两条封面流每批由四项改为五项，前后端校验、取消与云端备用启动间隔同步调整，给十个上游槽提供任务且继续为图片下载留出浏览器连接。补充滚动一秒上限、短突发吞吐与持续预算、十槽并发、越界批次及共享取消回归。
- 57 项前端／Worker 定向测试与 284 项网关回归通过；调度测试使用可控时钟验证上限，不对真实主站做高频压力测试，也不以调度理论值承诺图片显示速度。

### 提速：目录封面检索复用与全局联网预算
- 真实浏览器确认画师／角色库为每张卡片单独检索封面，慢查询占用同源连接会延迟图片发送；封面改为最多两条批次流、每批四项、逐项返回，可见卡片先查，附近每秒最多一项且只预热可见卡片的下一张。
- 成功、非空的公开封面查询持久缓存一天，放在可再生缓存区，限制 2048 条／128 MiB；跨浏览器、设备及服务重启复用，缓存命中直接返回且不花联网预算，过期不延寿，失败／空／随机查询不长期缓存。
- 本机三个页面和局域网设备统一实际联网预算：最多四个请求进行中、启动至少间隔 150ms，短突发池八个、持续每秒补一个；热门榜另按官方端点预算调度。429 遵循 Retry-After 与指数冷却，403 暂停五分钟，缓存仍可读；不绕过限流或官方图片权限。
- 上游只返回展示／选图所需字段，保留全部评级、代表图和公开变体；取消封面流同步撤销无使用者的排队／联网查询，迟到结果不污染新查询。同步修复画师／角色瀑布流在手机错误沿用桌面六列的问题，继续遵循手机图片列数设置。
- 85 项前端／Worker 定向测试与 284 项网关回归通过，另用实际本地服务与独立 Chrome 检查两类目录、普通图库、手机及切换取消。最终隔离测速中，重启服务后的新浏览器使用已有缓存，角色首屏 20 张约 1.9 秒、画师 17 张约 1.2 秒显示完整，普通图库约 1.7 秒；首次新 Tag 仍取决于上游与安全请求预算，不以缓存命中表现宣称冷启动速度倍率。未修改原图、数据库或存储键。

### 提速：Danbooru 图库与画师／角色封面加载
- 修复预热器传入下载函数却遗漏图片地址的故障；预热跟随卡片宽度与屏幕倍率选择缩略档位，后台最多两任务并发、显示请求优先。同图下载结果短期复用，避免相邻档位再次联网。
- 三个页面按实际屏幕附近加载：移除目录固定前 40 项抢跑，封面只预热下一候选，图库只预热下一页前两行（最多 18 张）。已有保存封面直接展示，翻图或失效才查询候选；代表图和全部评级规则保留。
- 加入有界查询内存缓存与同请求合并，电脑网关结果供局域网设备复用；普通排序短缓存、最新更快到期，随机不缓存，失败／限流不写成功缓存。切换查询、离开视图后中止不再使用的前端请求，撤销未启动图片预热；共享任务保留其他使用者。
- 图片尺寸在同帧合并更新，目录与图库瀑布流保留旧卡片所在列，减少重建与位置跳动；排序变化和列数变化仍重新排布，维持真实比例、主题、安全模式与原有返回位置。
- 64 项前端定向测试与 276 项网关回归覆盖地址绑定、尺寸、优先级、租约竞态、缓存边界、随机、保存封面、迟到请求及稳列。未修改原图、数据库或存储键；首次未缓存图片仍取决于电脑网络与上游响应，尚无真实网络速度倍率结论。

### 修复：角色首图忽略代表图导致高分照片抢位
- 修复角色封面已计算代表图却从评分第一项开始显示的问题；初次展示及重试使用代表图，图片回调、前后翻图与当前作品一致，已保存封面仍优先。
- 角色插画优先于带照片／照片拼贴／拼贴／梗图／Cosplay 标签的作品，全部公开候选和评级仍保留；只有照片可用时保持有图，不重新加入 SFW 限制。
- 首屏缓存先放代表图，即使其评分在 24 名以后也不被截掉，其余图片按评分翻看且补页不丢失；查询缓存换代自动重新选图。
- 4 个文件、54 项定向测试通过，覆盖同一高分多角色照片重复命中、普通／元标签、代表图截短与缓存、全部评级、翻图／失败回退及两类目录。未修改图片字节缓存、私人封面或原图；未能读取截图对应上游作品元数据，不将照片来源假设当成已验证事实。

### 修复：画师／角色封面候选遗漏与失败误报
- 核实两类目录共用检索未附加 SFW 评级条件；取消角色候选的经典单人梯队裁剪，全部评级、换装与多人等精确匹配图片均可作为候选，代表图偏好仅影响优先级。
- 修复后端必须存在预览地址才保留作品的问题，缺失预览时使用上游实际公开的缩略变体／大图；仍不构造受限地址。
- 并发封面查询真正错开启动，429 后未启动请求共同退避；连接失败与限流不再伪装成「暂无封面」，图片加载失败单独提示并提供重试，真实空结果保持原有语义。
- 更新封面查询缓存版本，自动重查旧候选；保留已保存封面和私人资产、图库主动评级筛选与全局安全模式。7 个文件、86 项定向回归与 271 项网关测试通过，覆盖全部评级、地址回退、调度、错误恢复、两类目录与主题规则。

### 修复：全局外观覆盖审计与主题旁路
- 审计 App 及 72 个网页组件、全局 CSS、根层 Portal、主题初始化和 JS 滚动，修复局域网门禁／连接失败与外层错误页在 App 挂载前未恢复主题、访问页固定深色及独立蓝色操作的问题；系统明暗变化使用最新保存偏好，禁止读取本地存储时回退默认外观。
- 风格串筛选／新建、紧凑确认与信息表单、灵感详情／菜单、Agent 面板／菜单／设置表单、Tag 补全及选择栏等中性浮层接入全局材质；共用详情侧栏与手机完整详情使用相同表面变量，贴边面板保留原有阴影层级。
- 修复 Tailwind 默认 rounded 固定圆角、Agent 手机圆角与拖拽强调色、手机详情栏固定颜色／密度、侧栏和维护组件像素字号，以及全局滚动条颜色与手机宽度覆盖；全屏画板控件补齐两套色阶，不改变蒙版／原图坐标和固定窗口尺寸。
- 减少／关闭动画停止装饰脉冲、弹跳、图片占位扫光及卡片浮起；加载转圈不被加速成闪烁。画师／角色抽卡回顶与 Agent 跟随／回底的 JS 滚动同步遵循项目和系统动效偏好。
- 22 个文件、218 项定向回归通过，新增全组件样式旁路检查、实际 CSS 编译变量验证、门禁与系统变化及动效边界回归；同步过时的历史工具栏测试接口与按钮名称。保留语义状态／来源／分类颜色、作品像素和用户自选颜色；收集置顶窗当前仅同步亮暗／主色／动画，酒馆连接器继续跟随酒馆主题，未修改外部状态或私人数据。

### 修复：历史控件统一样式与完整外观适配
- 历史顶栏按钮、原生排序选择器及桌面多选操作共用高度、圆角、字号、边框、悬停与焦点规则；排序保留原生键盘操作，更多筛选激活态由主题主色控制，移除独立写死的控件样式。
- 历史顶栏间距与字号跟随外观设置，放大字号时同步按实际工作区收纳，保持单行；收藏与删除保留明确的语义色，手机触控区保持至少 44 像素。
- 同步检查并修复历史大图及详情、日期／更多筛选弹层、手机底部面板与共用操作窗口：颜色、圆角、密度、字号与实色／透光材质接入全局变量，动画遵循全局偏好；操作窗口 1120×760 外框继续保持。
- 10 个测试文件、98 项定向回归通过，包含实际 Tailwind CSS 编译后的变量绑定与运行时主题切换、弹层草稿连续性、大字号单行收纳及既有管理窗口行为；未调用付费接口或访问／修改私人资产。

### 调整：历史单行顶栏与直接浏览入口
- 历史顶栏按「时间、只看收藏、更多筛选 ｜ 排序、随机浏览」分组；时间可快速选今天／近 7 天或完整起止日期，收藏与排序直接生效，随机／重新洗牌共用固定位置。模型、生成方式、来源与可选提示词关键词留在更多筛选，外露条件不再重复出现，也不增加常驻搜索框。
- 按实际工作区宽度收纳，侧栏展开时同步适配；窄屏将时间放回更多筛选、按钮逐步压缩为图标，手机保留触控尺寸，顶栏始终单行。各面板只修改自己负责的条件，保留其他范围和随机种子，取消／重开恢复已应用值。
- 新图提醒并入顶栏，手机极窄空间用管理角标与菜单入口查看最新；多选操作移入固定顶栏，退出保留排序、图片和滚动位置。桌面管理菜单清空全部放最后，与手机维护顺序一致。
- 5 个文件、44 项定向测试通过，覆盖范围交集、直接排序、随机与退出、日期边界、窄工作区切换、草稿取消、根层主题继承、新图提醒和多选恢复；未调用真实生图接口或修改私人数据。

### 新增：历史排序、随机浏览与连续大图查看
- 历史筛选集中提供最新／最早生成、最近收藏（收藏范围内）与随机浏览，并支持提示词／负面词／来源名称搜索、日期、模型、生成方式及来源交集查询；桌面按钮旁弹层、手机底部面板，取消草稿不应用，随机提供「重新洗牌」。
- 本次浏览使用轻量 ID 索引固定顺序，原图与参数继续按页加载；随机覆盖全部筛选结果，跨页、返回与重开保持同一次洗牌，随机／收藏时间排序不再被生成日期分组打乱。兼容旧浏览器历史读取，不改数据库结构或原图存储。
- 大图支持对称翻图按钮、方向键、手机横滑、适应窗口／100%／滚轮／双指缩放与有界拖动，显示时间、模型、尺寸和序号；桌面详情可收起，手机默认专注看图并按需展开详情，灵感标题输入收纳到展开区。收藏、删除、复制和下载均在大图直接可达，分享仍遵循全局清洗设置。
- 新图在浏览旧图时只提醒，主动点击后查看最新；取消当前收藏／删除当前图后继续邻图，返回定位最后查看的卡片。修复连续追加的范围计数、删除后的页边界遗漏、异步翻图迟到重开、输入与前景确认框抢键，以及滚动误触长按；追加失败保留已加载图片并等待手动重试。
- 7 个文件、44 项定向回归通过，覆盖筛选、稳定随机、跨页浏览、更新通知、邻图续看、返回定位、缩放手势及隔离 SQLite 查询；网关 271 项测试通过。未调用真实生图／编码接口，未访问或修改私人资产。

### 修复：统一操作窗口与参考资料管理体验
- Vibe／角色参考、引用预设、批量导入及文件整理、图片反推、灵感手动收录、内容复制、全局设置与保留的图片选择器共用 1120×760 CSS 像素的居中外框；视口不足时收缩，手机保留安全边距，确认框／短表单继续紧凑。设置内 Agent 子页面保持在外框中，词库更新遮罩补齐应用根层。
- 两种参考管理统一资料库／归档、搜索及上传工具栏，桌面控件不再被压扁；网格按实际可用宽度调整，图片完整呈现，手机切换资料／当前选择。已选项带缩略图和可展开参数，Vibe 组合维护收纳到独立分段；底部固定「完成」，明确选择与参数即时生效。
- 资料名称及默认强度／保真度改为明确「保存资料」，不再失焦写入；默认值与本次参数区分。返回详情保留列表节点、位置和搜索，返回箭头逐层退出，关闭按钮结束整个窗口并消费相应历史层。
- 修复合法零强度被替换、搜索／归档导致已选编码误报缺失、异步列表／上传／编码迟到覆盖新选择等问题；嵌套确认框与父窗口分清 Tab／Esc，后台 Agent 与全屏画板不误响应前景窗口的退出键。
- 15 个测试文件、119 项定向回归通过，覆盖费用确认期间切换 Key 不发送旧 Key 请求；使用合成资料和模拟接口，未调用真实编码／生成接口，未修改私人数据、存储结构或官方常量同步链路。

### 修复：模态背景虚化遗漏侧边栏与手机导航
- Vibe／角色参考管理、引用预设及导入确认、保存到库／另存为新串、角色封面／详情与新建、历史清理确认及收藏成功提示统一挂到应用根层；遮罩覆盖工作区、侧边栏、手机导航与 Agent 浮动入口，保留明暗主题和安全模式。
- 图片反推由组件自身统一处理全局层级，自由实验室与预设工作台保持一致；手机「更多操作」同步修复，保留的历史／灵感图片选择器也补齐层级，未恢复已移除入口。
- 全屏大画板移到根层并提高到模态层级；移动同一挂载容器，往返全屏不重建底图、蒙版和选区画布，不丢绘制内容、引用及缩放事件。
- 123 项定向回归通过，覆盖桌面／手机、根层遮罩、关闭／取消、主题与安全模式继承、全屏往返及既有工作台行为；未修改私人数据或调用付费接口。

### 新增：多角色排序、停用与可视化定位
- 四种模式、风格串／自定义角色工作台共用角色上移／下移与临时启用开关；移动整条记录，正负词、坐标和粘贴反推参考图跟随角色 ID，停用保留内容，旧资料默认启用。
- 新增默认收起的「角色定位」，按真实比例展示画布或原图，可选择编号、点击／拖动及方向键微调；V4／V4.5 使用官方五等分中心格点，V5 自由定位，直接摆放自动转为手动构图。数值输入允许完整编辑，失焦／回车应用，空值、非有限值与越界坐标安全归一化。
- 普通／流式请求统一过滤停用项和空正向词，正负词按同一顺序配对，上限只计算有效角色；预设／会话保留停用项，历史仅保存实际生成角色。扩图与 Focused 先换算请求坐标再按模型吸附，Focused 整图历史不被局部坐标污染。
- 新建、重置、旧资料及复制关联缺省统一为 AI 自动构图，角色库导入不再强制均匀站位；已有明确手动配置继续保留。定向回归覆盖定位、排序／反推迟到事件、请求上限、复制与草稿恢复。

### 新增：角色模块粘贴反推与参考缩略图
- 四种模式及风格串／自定义角色工作台的角色模块新增「粘贴反推」：主动读取剪贴板图片，按设置所选本地模型的默认阈值识别，全部 Tag 直接追加到对应角色正向词，不强制筛选或单人限制，不改全局词、负面词、位置和其他角色。
- 坐标下方保留紧凑参考图，手机移至文字下方；支持放大／返回、移除，移除不删提示词。参考图仅驻留当前编辑组件，不入库、不带入生成参数或付费参考，离开模式／工作台释放。
- 增加简短识别／模型准备状态与真实错误；角色按钮支持 Ctrl+V，阻止误导入编辑底图，普通文字粘贴不受影响。识别使用最新角色文字，角色删除、索引变化与模式／工作台切换隔离迟到结果。
- 定向验证角色写入、最新内容、移除／放大、安全模式、错误／并发、三种编辑模式及原工作台／剪贴板行为；未执行付费生图或修改私人资产。

### 新增：本地反推模型管理与可靠下载
- 设置「数据与维护」新增图片反推模型管理，提供 WD ViT、SwinV2、EVA02-Large V3 的独立下载与使用选择；默认及已有 ViT 缓存继续复用，选择落既有设置表，多个页面及服务重启保持一致。
- 下载展示百分比、接收大小、校验阶段与失败原因；支持后台下载、暂停、手动继续及重启后续传，不自动重试。源站不支持续传时从头写入，固定模型修订、准确大小及 SHA-256 校验后才启用，损坏副本不会进入识别。
- 所有反推入口显示当前模型、下载状态并采用对应默认阈值；识别期间阻止切换，旧模型请求拒绝执行，自动识别失败保留真实原因，不再一律误报图片读取失败。未新增模型镜像／自定义下载地址，未下载大模型或调用付费接口。
- 定向验证模型管理、面板、设置及隔离 Worker 偏好；网关测试覆盖下载续传、损坏／超长响应、暂停、状态、选择恢复与鉴权。版本递增至 1.11.0。

### 修复：历史复制粘贴遗漏角色生成信息
- 修复粘贴底图主动跳过元数据的问题；图生图、局部重绘和扩图的按钮／Ctrl+V 共用完整配置导入，全局为空、角色有词也正常带入，普通无信息图片保留当前配置。
- 历史小图／大图、实验室各模式预览／大图和灵感分享接入原图生成快照。当前标签页会话只关联最后一次主动复制，并按实际像素校验，系统重编码丢失文本块或开启清洗后，项目内粘贴仍能恢复角色正负词、定位和参数；对外剪贴板不增加私有内容，原图、分享清洗与下载规则保持一致。
- 校验扩图从工作台到普通／流式接口的真实代码链路：使用当前提示词，清空全局与角色且关闭质量／负面预设后，请求确实为空，不补回文生图旧词。文档补充底图上下文、蒙版与提示词的作用范围。
- 141 项定向自动回归通过，覆盖真实 PNG 重编码样本、清洗开关、立即粘贴、像素不匹配、失败／旧复制、各模式导入、草稿隔离及空提示词请求；浏览器连接超时未完成本次系统剪贴板手动验收，未调用付费生图。

### 修复：图片编辑遗漏角色专属提示词
- 图生图、局部重绘和扩图恢复共用的角色提示词模块；角色正负词、自动构图与位置随当前模式草稿独立编辑、导入和保存，不再在生成处理及请求组装时被清空。桌面与手机均可使用，旧布局在全局提示词后补齐角色模块。
- 扩图草稿的位置以原图为准，发送请求时按已应用的四边扩展换算；Focused 请求换算裁剪区域坐标，历史保留整图尺寸与位置。尺寸规范化时角色随裁剪、填充或缩放变换，普通与流式共用，不改变现有蒙版或接缝合成规则。
- 修复全局文本为空的结构化元数据被当成 JSON 提示词，以及上传时只检查全局文本而漏掉角色内容的问题；原图导入尊重空的全局正负词，粘贴图片仍保留当前模式配置。
- 163 项定向回归与 258 项隔离网关测试通过，覆盖 V4／V4.5／V5、普通／流式、角色导入和编辑、独立草稿、旧布局、手机提示页及后台收集；未执行真实生图。

### 新增：历史缩略图就地下载与复制
- 历史小图左上放删除，右上依次为收藏、下载、复制，全部使用紧凑圆形图标；桌面悬停显示下载、复制与删除，保留名称提示，键盘聚焦和触屏也能操作。
- 复制与下载使用历史原图，沿用全局图片清洗开关；下载文件名与图片生成时间一致，不另外增加原图／分享版选项。
- 操作按钮不触发大图或长按多选，多选模式隐藏单图操作；收藏保存中仍可分享，分享执行中保持状态可见，失败沿用通知提示。22 项相关组件定向回归通过。

### 维护：更新本机智慧姬连接器并整理旧全量同步条目
- 核实本机 SillyTavern 仍安装旧连接器，将其更新为当前「智慧姬同步」，四个安装文件逐一核对；补充项目更新与酒馆已安装副本更新的区别及网页刷新说明。
- 按用户授权先备份酒馆设置和旧扩展，再清理此前从工坊全量同步过去的 544 条预设；保留 15 条酒馆原有预设和 5 条日期开头的条目，共 20 条。保留条目内容、图片存储、Vibe、历史与其他设置保持原样，正在使用的已删除 NovelAI 预设切回默认。

### 新增：编辑模式底图支持粘贴并精简来源入口
- 图生图、局部重绘与扩图统一为「上传图片／文生图最新／粘贴」，移除历史与灵感图片选择器入口；在原页面复制图片后直接继续编辑，风格串／自定义角色工作台与桌面／手机共用。
- 按钮读取剪贴板图片，编辑区同时支持键盘粘贴；只处理 PNG、JPEG、WebP 图片，不读取普通文本或下载剪贴板链接，输入框继续使用原生文字粘贴。浏览器权限／环境、损坏图片和保存失败有明确提示。
- 粘贴保留当前提示词、负面词和参数，换底图清掉旧蒙版、选区、扩图范围与结果；补齐读取期间的重复操作／生成拦截及切模式、重置和卸载迟到隔离。底图由更新后的草稿加载，避免先套用旧图扩展范围；旧来源与资产继续兼容。
- 相同图片再次导入也重建画布，避免残留蒙版与扩展；上传／最新结果／粘贴共用忙碌拦截。55 项定向回归覆盖剪贴板输入、权限失败、模式隔离、配置保留、焦点和画布恢复，未调用付费接口。

### 修复：画师库／角色库首批受限作品造成封面长期缺失
- 首批没有可用图片时有限度补查后续页，封面查询排除被官方禁用的作品；仍按精确画师／角色 Tag 选择，不构造受限图片地址。
- 封面大图加载失败先回退同作品的公开预览，再换其他可用候选；已保存封面失效时只调整当前展示，不覆盖原有封面资产。
- 修复空结果缓存 14 天的问题，空候选仅短期缓存；刷新封面查询缓存版本，保留私人封面原图。首屏截短到 24 张时可补齐其余候选，不误报已经没有图片。
- 后续读取有界并提供继续查找入口；切换 Tag 后丢弃旧页结果及加载状态，避免旧封面混入新卡片。28 项封面服务、组件及两类目录回归通过。

### 修复：Danbooru 排行榜被网关误拦截与组合筛选失效
- 本机网关按精确地址允许官方 Popular JSON 接口，修复无关键词高分榜／收藏榜触发 `Invalid Danbooru target`；保留主机、协议、鉴权与路径限制。
- 评级、画幅按官方免费修饰条件计算并传入普通搜索；统一前后台画幅分界，单人只匹配 solo，不再将双人图中的 1girl／1boy 误判为单人。排行榜采用相同条件本地筛选。
- 排行榜传入实际页码与页长，并按筛选前结果判断后续页；空筛选页继续读取，追加去重、页码上限和随机首屏一致处理。
- 两个关键词按「最新」使用官方默认排序；与热度／评分／收藏排序组合超过匿名检索限制时提前说明，不悄悄丢词或换排序。详情点击 Tag 沿用当前筛选，慢翻译和旧追加页不再覆盖新查询。

### 修复：风格串标签仅用于自定义分类并接入筛选
- 停止 AITag 保存风格串时自动附加来源与 NAI 类型，灵感转风格串不再照搬另一套标签；旧自动来源／类型及临时收集标签在读写、复制、同步和 Agent 链路统一排除，保留真实用户分类，不批量改写私人数据库或排序时间。
- 卡片信息弹窗只编辑自定义标签，待实测与内部目录标记独立保留；实际生成成功后仍按原流程摘除待实测。工作台引用预设同步使用相同的自定义标签规则。
- 桌面／手机筛选即时汇总用户添加或导入的自定义标签，可与模型、收藏、待实测组合，多标签要求同时包含；大量标签可滚动和搜索，最后一处标签移除后同步清除失效筛选。
- 46 项定向回归与 257 项隔离网关测试通过，覆盖真实卡片编辑到筛选、预设引用、前后台读写与收集状态保留。

## 2026-10-01

### 修复：扩图画布重复叠加、扩展记录错位与生成接缝硬分界
- 原图与已应用扩展独立保存；反复应用不会将白边当成新原图继续扩大，改比例／摆放／四边数值始终基于本轮原图。模拟外框跟随实际扩展量，手动数值不再被比例预设覆盖；修改后先应用再生成，历史记录使用真正应用的四边尺寸。
- 默认在有扩展的一侧向原图内重绘 32px 接缝，并沿用平滑回贴，降低模型将补白边缘生成为竖直亮带或割裂场景的问题；未扩展侧与原图主体保留，手动蒙版仍可调整。真实 V5 对照确认该样本仅换回原场景提示词不足以消除亮边，加入接缝重绘后明显改善。
- 切换手动蒙版、重新进入、换底图、规范化及旧草稿恢复同步校正：保留原图／已应用画布的各自尺寸，清除新底图上的旧扩展计划；旧补白草稿保留其图片和蒙版，不自动裁剪。桌面与移动端共用生成拦截，手机明确提示先应用画布。
- 扩图网格圆点移除写死的紫色，跟随当前强调色；58 项定向回归、真实浏览器 Canvas 状态／像素验收通过，检查主题初始化、亮暗与换色。普通重绘、Focused 和既有历史原图不变。

### 修复：扩图回贴边界残留白色亮线
- 找到此前协议／蒙版修复后的遗漏：两轮羽化的影响范围大于蒙版膨胀范围，扩图接缝附近仍会将约 2% 的白色补底混入结果；均匀深色生成图也会被客户端合成出亮线。
- 扩图蒙版内完整覆盖生成结果，未选区继续沿用原羽化权重；自动四边扩图与手工蒙版共用修复，普通重绘和 Focused 重绘保持原规则，普通／流式最终帧同步生效。NovelAI 请求底图、蒙版、参数与计费不变，不覆盖既有历史图片。
- 49 项定向回归通过；真实浏览器 Canvas 以合成图片验证顶边、右边、四边角落及普通／Focused 重绘，旧逻辑灰度 20 → 26 的接缝修复后保持 20，透明生成不残留补白，普通／Focused 输出逐像素无变化；完整前端与 Worker 打包通过，未执行真实生图或消费点数。

### 修复：预设顶栏拥挤与卡片信息编辑
- 风格串工作台移除名称与铅笔，保留返回箭头，模式导航在同一行使用剩余宽度；自定义角色工作台同步调整。
- 信息编辑移到资料卡片右上角的铅笔，沿用现有小圆按钮规格；桌面悬停／键盘聚焦时显示，手机直接可点。共用全局弹窗打开即选中名称，保留描述和标签编辑，保存只更新资料字段，取消不写入，失败保留输入。
- 卡片改名后，既有工作台保存草稿沿用最新名称、描述及标签，不覆盖未保存提示词；自定义角色抽卡结果同步最新信息。
- 61 项定向回归通过，覆盖卡片操作隔离、保存失败／重复提交、手机入口与既有工作台草稿；不修改网关、存储结构或私人资产。

### 功能：预设与实验室共用四模式工作台
- 打开风格串／自定义角色不再固定文生图，改用实验室四模式导航与公共工具顺序；预设保留返回、名称和信息编辑，图片反推与 Tag 辅助统一到顶栏，撤掉提示词区的重复入口。
- 预设保存改为中性／绿色状态图标及「保存修改／另存为新串」菜单，自由实验室仍为保存到库；手机保存菜单与桌面一致，编辑模式隐藏保存并由处理函数阻止不完整配置入库。
- 草稿和资产按条目／自由实验室隔离，重新进入恢复上次模式；首次编辑继承完整风格模块，低消耗隐藏模式时保留底图与蒙版，关闭后重新恢复；切换期间防止重复操作与迟到底图污染。
- 预设文生图重置恢复已保存内容，编辑模式重置仅清当前底图／蒙版并保留文生图风格；不改写原预设、私人图片或存储结构。
- 56 项定向回归通过，包含真实编辑器的切换、草稿恢复、修改／另存及低消耗资产恢复，网络／生图均用隔离桩，不执行真实付费请求。

### 调整：画师／角色目录回归 Tag 浏览与取用
- 画师库保留搜索、排序／收藏筛选、抽卡及选中后的复制／送往实验室；彻底移除画师基准测试、批量生成队列、测试配置、复制历史、批量导入和原图／基准图切换，删除对应配置组件及 Key／费用依赖。
- 两页共用精简的选中操作栏，只保留清空、复制和送往实验室，撤掉画师权重与角色站位配置；参数调整回到实验室。
- 角色库共享相同的查找与抽卡结构，额外保留自定义角色创建与编辑；移除生成／重新生成预览及固定封面维护入口，撤掉常驻目录统计，生成统一回到实验室，已有图片和私人资产保留。
- 搜索、收藏、排序及重置统一退出抽卡，迟到抽卡结果不能覆盖新筛选；收藏快照遵循排序，补齐小目录抽卡数量上限和自定义角色独立抽卡，统一顶栏加载反馈；抽卡按钮保持中性色，初次、再抽和执行中均不使用强调色。
- 25 项定向回归与 257 项隔离网关测试通过，未执行真实生图或写入私人资料。
- 同步移除 Agent 的画师基准图配置工具及无用设置读取，校准 README 和产品宪法；不改动旧数据库列、存储定位、已有配置或实验室生成逻辑。

### 调整：资料页顶栏分组与图片识别入口
- 画师／角色将范围、排序和收藏集中到筛选，抽卡设置紧邻抽卡按钮；状态条保留数量和返回目录，移除重复抽卡操作。画师配置、复制历史、预览方式与任务队列在桌面／手机更多菜单都可达。
- Danbooru 合并排序、评级、比例和单人筛选；Pixiv 保留浏览导航，将断开连接收进账户；AITag 显示启用筛选数量。灵感桌面侧栏与筛选各司其职，手机保留分类和灵感板入口；批量按钮明确为全选当前筛选结果。历史筛选与管理分组，补齐手机／桌面弹层隔离。
- 移除各资料列表顶栏的通用反推按钮；识别入口跟随 Pixiv 当前页、Danbooru 详情更多和灵感标签区，AITag／历史只在缺少原提示词时提供。识别弹层位于图片详情上方，Escape 只退出当前识别，结果继续复制、追加或送往实验室。
- 风格串／自定义角色编辑器合并导入和预设，识别与 Tag 辅助放在提示词区，手机保存直接可达；共用组件按页面隔离，实验室布局、入口与生成逻辑保留原样。
- 44 项定向回归通过，覆盖目录查询、筛选条件与重置、弹层居中及边缘避让、桌面／手机状态复用、批量选择权限和图片识别衔接。内置浏览器控制工具初始化报路径错误，实际画面走查未完成。

### 文档：补充创作者审美与交互偏好
- 将本轮明确反馈归纳到产品宪法：入口按真实频率取舍、操作按创作语义分组、常规按钮紧凑一致、布局对齐与留白有用途，同时为返回和危险操作保留安全间距。
- 补充状态与反馈原则，区分临时监听状态和持久资产标记，要求数值来源清楚、失败原因简短、完成后及时继续操作；统一大小图、侧栏、主题、置顶窗与连接器的体验。
- 明确示意图须保留真实完整控件，智慧姬展开栏的具体重排仍未定案；校准验证说明与既有 pre-commit 工程规则。本次仅更新文档与版本元数据，不改变界面或后台行为。

### 修复：导入弹层覆盖侧栏、筛选居中与收集待实测标记
- 批量导入遮罩改用全局弹层，脱离工作区隔离层并覆盖侧边栏；同类的新建、复制和手机筛选弹层同步处理，保留明暗主题、安全模式与原有操作。
- 桌面筛选窗口与按钮中心对齐，边缘只作可见范围避让，侧栏宽度或窗口变化时重新定位；移除桌面／手机标签筛选及隐含筛选状态，保留模型、收藏、待实测和排序，已有标签数据保留。
- 后台收集新条目只写入「待实测」，不再将监听器的临时「收集中」状态作为持久标签；来源信息保留。标记与批量导入及实际生成后的摘除流程共用定义，重复收集不会重新标记已实测的既有条目。
- 合成资料与内存 SQLite 回归覆盖真实入库标记、去重后状态保留、重收、遮罩层级、弹层关闭、居中及两侧边缘，以及桌面／手机筛选状态复用。

### 调整：风格串顶栏分组与全页面刷新入口收敛
- 顶栏按「搜索、筛选 ｜ 智慧姬同步 ｜ 收集模式、批量导入、新建风格串」排列；将模型、标签、收藏、待实测和排序统一放进筛选面板，桌面／手机共享状态，重置保留搜索，窄屏压缩文字并保持直接入口。
- 移除收集开关旁的下拉状态面板、手动重试及后台失败任务历史；置顶窗继续显示阶段、计数、一行原因，并控制暂停／继续／结束。风格串顶栏移除图片反推入口，其他适用页面继续提供。
- 统一移除资料库、生成历史、AITag／Danbooru／Pixiv 图库、底图选择器、智慧姬工作区及设置维护状态的刷新按钮；保留自动加载、资料操作后的更新、订阅、错误恢复、余额查询与连接器「立即同步」。
- 定向回归覆盖工具栏顺序、桌面／手机组合筛选与状态复用、同步开关、真实保存更新、暂停／结束同步以及失败不重试；网关测试使用合成快照与独立目录，不读取私人资产。

### 修复：智慧姬同步工具栏紧凑布局
- 将同步视图、已选数量与批量操作合为连续的一行，移除固定上下两排和两端占位；返回、核对紧邻视图，记录状态筛选与核对时间相邻展示，桌面操作区高度收紧。
- 挑选／待同步／同步记录共用布局，窄屏自然换行，手机简化按钮文字并保留 44px 触控区，继续跟随明暗及主题色；全选／取消按当前筛选是否还有可操作条目禁用，跨筛选勾选与加入语义保持不变。
- 11 项组件与列表定向回归通过，覆盖三视图排布、筛选操作、加载／错误状态及原有加入／移出／记录交互。

### 新增：智慧姬同步工作区、接收记录与折叠连接器
- 将挑选风格串、待同步、同步记录拆成三个紧凑视图，支持跨筛选勾选、增量加入、单条／全部移出、记录状态筛选与重新加入；成功项退出待同步，失败项保留一行原因、等待手动重试。电脑与手机共用，补齐手机搜索栏挤压操作按钮的问题。
- 连接器保存后回读酒馆服务，核对正文与封面再提交逐条回执；任务、内容与会话绑定，防止取消、关闭、重启、重新加入及迟到回执误记成功。队列和记录使用既有设置表，条件写入保护多页面并发，无数据库迁移。
- 有效完整快照确认「智慧姬中已移除」，保留工坊原件并停止自动补回，显式重新加入才发送；未保存、错误、旧连接器或过时页面快照保留上次状态与核对时间。V4.5／V5 精选发送、酒馆全量接收及已有 Vibe／历史规则继续生效。
- SillyTavern 连接器卡片默认折叠为一行，记住开合、状态更新不展开，配色跟随主题；展开使用紧凑地址、操作和一行结果，窄屏自然换行。使用真实桥接／Worker、内存 SQLite、模拟连接器及隔离浏览器验证，未执行真实资料同步、安装或付费请求。

### 新增：智慧姬同步开关与 V5 风格串发送
- 将「酒馆同步」统一改名为「智慧姬同步」，设置「数据与维护」新增默认关闭的开关；开启后显示电脑／手机风格串选择入口及连接器安装配置，状态保存在既有设置表，重启恢复。关闭退出勾选状态、停止资料同步，保留已选范围与已有条目。
- 开放勾选的 V5 Full／Curated 风格串及封面发送，继续允许 V4.5；前端、范围接口与网关使用同一模型规则，仍排除 V4／未知模型。精选发送、酒馆全量接收与增量去重规则继续生效。
- 后台对风格串、Vibe、历史索引和 Vibe 文件出口校验开关，连接器先检查再收集；关闭或快速重新开启后，旧任务与迟到读取不能继续提交后续操作。跨页面通知／回到前台重读，设置读取失败按关闭处理，保存失败保留原状态并支持手动重试。
- 使用合成资料、内存 SQLite 和连接器模拟覆盖默认值、权限、持久化、V5、关闭、并发与迟到请求；没有运行真实同步、安装到用户酒馆或调用付费服务。

### 新增：酒馆风格串精选同步与 V4.5 发送限制
- 风格串页面新增「酒馆同步」选择入口，复用搜索／标签／收藏／模型筛选，勾选跨筛选保留并可批量选择筛选结果；手机入口放在筛选面板。范围按条目 ID 保存到既有设置表，初次为空、重启保留，取消勾选只停止后续发送，不删除酒馆已有资料。
- Atelier 只发送勾选的 NovelAI V4.5 Full／Curated 风格串及封面，前端、设置接口和网关共同排除 V5、V4 与未知模型；酒馆到 Atelier 仍全量接收，移除原有 1000 条截断并避免每新增一条都重新读取整库，既有同名／关联的酒馆权威规则保持。
- 提示词按当前快照增量比较，封面成功后回执来源 URL，避免重复上传、原图反复导入和失败误记成功；连接器保留不变条目及插件额外字段。补齐 Vibe 组合不变跳过、关闭自动同步后启动／焦点不触发，以及并发页面串行处理与稳定初始 ID。
- 同步状态显示新增／更新／未变与发送数量，连接器版本及缓存参数由版本脚本统一更新。使用合成资料、内存 Worker／SQLite 与连接器模拟验证，未调用生图、修改真实资料或自动清理过去全量同步的酒馆数据。

### 修复：收集悬浮窗跟随项目外观设置
- 修复悬浮窗固定深灰、无法随网页主题变化的问题，打通应用根部、本机收集服务与原生窗口的外观同步；初始化、明暗切换、跟随系统、主题色及动画偏好即时生效，切页不失联，快速调色串行合并以防旧请求覆盖。
- 展开／折叠统一更新背景、文字、边框、详情、状态点及按钮悬停色，保存／失败保持语义色与可读对比度；切换不重启监听、不重置队列或计数，关闭网页后保留最近外观，系统模式继续响应 Windows 明暗通知。
- 外观控制仅允许电脑本机，沿用现有访问校验；启动窗口直接携带当前偏好避免先闪深色，不新增私人存储键或数据迁移。补充根部同步、快速切换、原生明暗／主题色／系统通知和动画回归。

### 优化：风格串收集悬浮窗视觉层级
- 保持展开 356×122、折叠 356×43 的紧凑体积，改为深灰圆角卡片、细边框及系统阴影；按钮默认弱化、悬停强调，结束按钮悬停采用柔和红色。
- 当前阶段独立一行，待处理／已保存／跳过／失败四列对齐、标签与数字分层，保存及失败数字按结果着色，底部详情单行省略并可悬停查看。
- 折叠保留状态与已保存数量，最近失败显示红点及原因悬停提示；处理时状态点轻微呼吸，等待／暂停静止并遵循系统动画偏好，维持置顶不抢焦点与屏幕边界约束。
- 使用合成状态完成原生窗口定向回归和等待／处理／失败／折叠视觉检查，未读取真实剪贴板或修改收集、下载、入库逻辑。

### 修复：收集器代理虚拟 DNS 误拦截与状态原因显示
- 修复 TUN 将 Discord 域名解析为 `198.18.*` 后被误判为禁止网段、导致所有链接失败的问题：仅对域名通过 HTTPS DNS 获取真实公网 IPv4，校验后固定连接，保留逐跳检查及本机／内网／虚拟地址直链拦截。
- 置顶窗新增一行当前处理／最近结果，明确保存、重复、无生成信息、非 PNG、损坏、超时、解析及代理连接失败；长内容省略并可悬停查看，网页面板同步，不新增自动重试。
- 经用户授权只核对剪贴板最近四条图片链接，四图均成功下载且解析出有效生成信息，下载仅在内存检查；补充 TUN、真实代理隧道、错误原因、状态同步及原生窗口定向回归测试。

### 新增：风格串收集模式与桌面置顶状态窗
- Windows 本机风格串工具栏新增收集开关，基于原生剪贴板通知只接收开启后的单个图片直链；后台串行下载／解析／入库，网页关闭后继续，暂停不补收，结束取消剩余任务，服务重启默认关闭。
- 提取普通 PNG 及 Alpha 隐藏生成信息，自动保存完整正负面提示词、结构化角色、生成参数、原图封面与来源，添加「收集中」标签；默认参数与软件名不构成收集依据。公共元数据核心脱离 Canvas，现有手动导入语义保持兼容。
- 新增不抢焦点的置顶紧凑状态窗，显示阶段、队列与真实保存／跳过／失败计数，支持拖动、折叠、暂停／继续、结束；位置落既有设置并限制可见屏幕，异常退出同步停止监听。
- 会话链接与文件 SHA-256 去重，既有设置记录跨重启对应关系，条目删除后可重收；封面与风格串事务提交，结束会话隔离迟到结果，失败只回滚本次副本，无信息图片不落永久库，失败仅手动重试。
- 下载设置 30 秒、现有 12 MiB 封面上限与 4000 万像素限制，校验重定向并固定公网 IP，拒绝内网；本机控制隔离局域网／跨源页面，不涉及数据库迁移、存储定位、Key 或任何生图费用。

### 修复：重新进入项目后活动 Key 丢失
- 修复将「没有持久化 Key」误判为「不记住 Key」的问题：默认记住最后使用的 Key，关闭标签页后重新进入同一浏览器地址自动恢复；记住偏好独立持久化，明确关闭后保留原有会话模式。
- 保管箱、全局设置与画师页使用同一活动 Key 存储逻辑，启动时兼容已有旧会话；清空活动 Key 后不复活，切 Key 后保留最后选择，偏好变化不额外触发账号刷新，不修改预算、额度、排队或低消耗配置。
- 补充活动 Key 选择／启动恢复／关闭记住／清空、设置重开及关联 Key 隔离回归测试，使用模拟数据，无真实订阅、生成请求或保管箱数据迁移。

### 修复：大图返回入口与管理按钮防误触
- 全屏左上返回按钮增大为 48px，箭头增大为 28px；返回、删除、清除之间的间距从 8px 拉开至 24px，小图按钮尺寸及间距保持原样。
- 补充大小图间距与返回按钮尺寸定向回归测试。

### 修复：大小图操作布局一致与紧凑按钮
- 图片预览按钮恢复删除／清除原有的字号与内边距，撤掉分享按钮的固定宽度和最小高度，文字保持居中。
- 小图和全屏大图共用操作组件：左上删除／清除，右上复制／下载／设为封面，手动上传仍位于右下；全屏关闭改为左上返回箭头，保留翻页与 Esc 返回。
- 全屏管理按钮绑定正在查看的历史项，继续沿用移除风格串归属、保留历史原图的逻辑；编辑模式不额外显示封面功能，没有历史项时隐藏管理按钮。确认框打开时大图快捷键暂停，避免取消确认时误退出大图。
- 补充大小图位置与尺寸、回调点击、权限、返回箭头及上传状态定向回归测试，未操作真实私人图片或发送生成请求。

### 修复：图片分享入口简化与预览按钮布局
- 各图片入口始终只提供「复制／下载」，移除「下载分享版／原图」额外选项；清洗开关统一决定两种操作的输出，原图和历史参数仍完整保存，清洗失败继续停止输出。
- 实验室大图弹层脱离工作区隔离层，修复侧栏遮挡左上操作与上一张按钮；同步历史和灵感详情的同类弹层，保留明暗主题、图片浏览和关闭行为。
- 预览右上按钮固定等宽纵排，封面按钮文字居中并与分享按钮统一高度；大图工具条允许换行，给关闭按钮保留独立位置。补齐三个按钮样式、开关双向切换、四模式、灵感详情及弹层挂载／翻页／关闭回归测试。

## 2026-09-30

### 新增：可选图片分享清洗与直接复制图片
- 全局设置新增「隐私与分享 → 分享图片时移除生成信息」，默认关闭并按浏览器保存；开启后实验室四模式、实验室大图、历史和灵感详情统一下载／复制独立分享副本，仍可明确选择下载原图。
- 分享 PNG 移除文本、EXIF、未知附加块和尾部信息，并清除 NovelAI Alpha 隐藏载荷；保留色彩配置、RGB 与透明背景，普通透明图不改像素，隐藏参数图的透明度至多变化一个 8 位刻度。原文件、历史参数、资料导出与备份均不改写。
- 新增「复制图片」直接进入系统剪贴板，无需先下载；分享文件另加「-分享版」后缀，不额外保存历史记录。JPEG／WebP 分享与复制时转为 PNG，原图下载保留原字节和实际格式。
- 清洗或剪贴板失败明确提示，不能静默改为发送原图；窄屏操作条允许换行。补充普通／隐藏元数据、透明与调色板、原图保留、失败保护、四模式及桌面／手机设置回归测试，使用合成图片，不发送真实生成请求。

### 修复：Vibe 新编码成功后立即刷新官方余额
- Vibe 管理器与 Agent 共用的编码服务在新编码成功后立即通知订阅驱动查询官方余额，无需等待下一次每分钟轮询；查询不阻塞编码资产交付，重复复用不额外查询，切 Key 后的旧编码不触发新账号刷新。
- 本地预算通知补齐发起编码 Key 的指纹，避免预算订阅忽略扣点更新，同时防止迟到通知改写其他账号；官方余额仍以接口返回为准，不用本地估算替代。
- HTTP 编码失败正确抛出业务错误，不被调用方当作成功；补充成功、重复、失败、慢查询及跨 Key 迟到响应回归测试，全部使用模拟请求，不产生真实消费或自动重试。

### 新增：Anlas 行对照个人预算与官方账号余额
- 侧栏展开时横排「个人剩余预算 / 账号剩余点数」，收起时显示图标与上下分数，固定 60px 高度；个人预算保留强调色，账号余额采用次级色，大数使用万／亿单位，完整数值与余额明细、成功同步时间保留在悬停说明中。
- 官方账号总余额为订阅赠送与 Paid Anlas 之和，0 明确显示；缺失／非法字段保持未知，刷新失败保留旧值并示警，切 Key 先清空旧数值，忽略迟到响应，不覆盖本地预算或计算百分比。
- 复用订阅接口与共享轮询，点按余额行同时更新余额和 Opus 状态；手机／桌面设置页共用这组显示与刷新，过期订阅的 Opus 行只显示订阅状态，避免重复占位。
- 补充展开／收起、大数、零值、字段异常、过期订阅、刷新失败、请求复用、跨 Key 迟到响应和设置入口回归测试；验证使用模拟数据，不产生真实点数消费。

### 修复：订阅过期被误判为密钥失效，阻碍已有 Paid Anlas 使用
- 移除实验室四模式、画师／角色预览、Agent 请求及 Vibe 新编码中的过期订阅硬拦截；普通模式允许经原有费用确认提交请求，实际权限和余额由官方验证，不自动重试。
- 侧栏和设置明确显示「订阅已过期／订阅过期」，订阅接口仅额外保留官方 Anlas 余额字段；Paid Anlas 缺失显示未知，不沿用过期免费百分比，也不覆盖本地预算。
- 同步修复免费资格与结算：必须是活跃 Opus 才按免费档估算，V4／V4.5／V5 的 ZIP／SSE 成功结算均核对订阅，过期付费生成不累计 Opus 免费用量。低消耗仍拒绝付费生图，并明确提示关闭后确认使用 Paid Anlas。
- 补充余额净化、费用估算、过期状态、Vibe 费用确认及三代模型 ZIP／SSE 付费记账回归测试；验证使用模拟请求及隔离副本，未进行真实收费生成或编码。

### 修复：低消耗生成前误报订阅额度未知
- 修复新页面／组件复用同 Key 缓存时，界面已显示额度但生成前校验仍返回空值的问题；展示与校验同步初始化有效快照，减少无谓刷新与误拦截。
- 生成前复用快照必须同时匹配当前 Key、有效数据与 15 秒有效期，切 Key 事件尚未到达时也不沿用旧额度。
- 低消耗分别提示官方计费规则异常与订阅／额度未知，保留真实未知状态的费用保护；补充缓存复用、切 Key 与提示分流回归测试，并通过官方常量同步联网自检。

### 修复：公共队列明确显示零任务与未知数量
- 修复服务器返回 `queue_size = 0` 时被默认值改成 1 的问题；入队与轮询统一保留非负整数，缺失／非法数量保持未知，不自行增减当前任务。
- 桌面、手机与跨页面排队状态分别显示前方任务数和服务器队列总数，0 也显示；获得许可／生成中显示最近一次队列数，避免冒充实时查询，正常完成仍立即退场。
- 同步未知位置提示与零值／缺失／非法值、入队／轮询、前方与总数分离回归测试；现有协议尚未确认空闲查询接口，不通过假入队查询数量。

### 调整：低消耗收敛为文生图、免费局部重绘与 Vibe 复用
- 开启低消耗后关闭并隐藏图生图、扩图，移除原 10／20 点费用上限；关闭开关后这两种模式恢复原来的完整功能与草稿。
- 文生图隐藏付费尺寸放大，保留免费画幅与模型步数限制；局部重绘临时固定为 Focused，隐藏普通重绘切换与角色／精确参考模块，保留原配置，用户仍需亲自框选区域和绘制蒙版。
- 同步桌面／手机导航、设置布局与步数解锁入口，以及历史／灵感通用图片编辑入口；隐藏模式的生成请求在前端和网关均被拦截，两种可用模式仅允许零 Anlas 请求，不再划分 1500／166 点付费生图预算。
- 保留 Vibe 手动新编码与费用确认，低消耗下新增选择和加载组合最多 4 个，旧选择不自动删减；关闭后恢复原 16 个上限。补齐模式与控件隐藏／恢复、Focused 不写回草稿、Vibe 组合保护及普通／流式拦截回归测试。

### 新增：按 Key 保存的四模式低消耗开关
- 在「NovelAI 与 Anlas」加入低消耗设置，默认关闭，电脑与手机共用；V5 系列最多 23 步，V4／V4.5 最多 28 步，保留更低步数和原草稿／预设。
- 文生图收敛至官方免费面积、局部重绘仅允许免费 Focused；图生图每次最多 10 点、扩图最多 20 点，并为付费生成保留 166 点预算，不自动改变编辑画布、Strength、模型与 Seed。
- 暂停角色／精确参考，保留已有选择；支持 Vibe 的模式最多使用 4 个已有编码，超过数量明确拦截。预算不自动重置，不新增自动重试。
- 同步四模式普通／流式请求、画师／角色预览和 Agent 的实际参数、费用提示及历史保存；网关在准备／排队后复查额度，同 Key 串行防止并发侵占保留预算，订阅／规则／费用未知时拒绝生图，纯 Worker 路径禁止绕过检查。
- 新增模型步数、四模式费用与预算边界、Key 隔离、迟到响应、实际请求参数、原配置恢复、并发和排队后拒绝回归测试，全部使用模拟响应与隔离网关测试副本。

### 修复：生成结束后立即恢复操作并清理排队提示
- 正常完成不再展示占据生成按钮的绿色状态面板，也不会在切换页面后残留；错误、取消及退出／释放警告与生成按钮分开显示，提示停留期间仍可开始下一次生成。
- 桌面预览与手机悬浮入口统一按任务是否仍在执行决定是否替换按钮；保持四模式的忙碌、底图和费用限制。
- 文生图及三种编辑模式的普通／流式请求不再等待辅助排队轮询才交付成图；请求结束、切换 Key 或开始新任务后丢弃迟到状态，终态自动收尾，慢速传图期间仍保留清理警告。
- 新增即时再次点击、跨页面无残留、错误／警告不阻塞、任务／Key 隔离与四模式 ZIP／SSE 成图交付回归测试，全程使用模拟响应。

### 修复：公共排队完整持锁、独立超时与异常退出
- 普通生图完整接收上游响应体后才释放队列许可；文生图、图生图、局部重绘和扩图的普通／流式请求统一使用独立的 5 分钟排队等待与 5 分钟生成时限，排队超时会退出并明确报错。
- 浏览器完整上传请求后断开连接也会停止排队、尝试退出；上游失败进入错误终态，不再误显示生成完成。
- 入队响应丢失时尝试清理一次，退出或释放失败记录日志并显示警告；保留已经成功生成的图片，警告按任务与 Key 隔离，队列请求失败不自动重试。
- 新增模拟队列、四模式持锁、真实本地 HTTP 断连、超时、失败不结算和 ZIP／SSE 清理警告回归测试，全程不使用真实生图或公共队列。

## 2026-09-22

### 文档：明确 ffdkj 词库通过项目内 GitHub 入口按需下载
- 统一首次使用、词库下载、画师／角色目录与来源说明，明确项目提供下载和生成工具，数据库及预生成词库均不随源码内置。

### 文档：收敛 README 阅读顺序并前置日常使用入口
- 开头突出创作闭环、资产复用、电脑手机共用与费用可控四个重点，按「界面预览 → 首次使用 → 日常启动 → 手机连接 → 功能详解 → 费用与数据 → 开发说明」重排章节。
- 桌面快捷方式与手机连接紧接首次安装，折叠启动器自检、局域网技术细节、手机 UI 设计及创作流向图，保留常用操作直接可见。
- 同步调整顶部导航与费用章节标题，不扩充环境安装、Key 获取等基础教程。

### 文档：校准 README 事实边界并补齐首次使用与恢复指引
- 修正 NovelAI Key 明文持久化、免费面积上限、Precise Reference 模型范围及按 Key 逻辑分组的说明，区分本地预算、Opus 限额与官方结算。
- 前置环境准备、安装、配置 Key、下载词库与首次生成流程；合并重复能力总览，补充模型能力表，收敛性能与安全方面的过度承诺。
- 补齐内置备份入口、逐文件复制的限制、停服备份与独立目录恢复流程，明确 st-chatu8 外部原图须另行备份。
- 同步校准开发监听入口、桌面启动器路径、图片元数据与本地 WD Tagger 网络边界。

## 2026-09-07

### 文档:纠正并详述 Opus 电池限额全自动获取与 Anlas 本地积分预算守护机制
- **区分自动获取与用户自填**：明确 Opus 电池限额原生受官方 `/user/subscription` 支持，通过 API Key 全自动静默轮询与动态换算剩余张数（≈XX张）；而云端真实 Anlas 积分受限于 NovelAI 官方权限限制（官方未向 API Key 开放查账权限），故设计为用户在设置中自主设定本地预算水位（默认 1666 点），由工坊在本地自动扣减并提供超额预警阻断。
- **多 Key 严格沙箱隔离**：阐述基于 SHA-256 唯一指纹的账号隔离体系，切换 Key 时无论本地设定的 Anlas 预算、云端获取的 Opus 限额环与剩余张数，还是个人已用量统计均独立秒切，独立排队。
- **透支示警与防误扣保护**：阐明翡翠绿/琥珀黄/警示红三色状态感知、透支后生图透明扣费明细确认，以及失效 Key 红叉硬拦截机制。

### 文档:更正 README 界面预览为代表性页面完整视图展示
- 纠正此前误将“局部模块展示”表述为“局部特写/局部预览”的错误，更正为核心功能页面的真实完整界面视图展示。
- 明确说明因篇幅精选部分代表性页面完整呈现，更多模块（全景画师库、角色库、历史流、灵感库与设置）可在本地运行体验，同时移除标题中多余的「（局部预览）」标签。

### 维护:彻底清除项目内遗留的私人路径与早期 AI 任务指导文档
- **清除绝对路径残留**：README 备份说明中的开发机绝对路径 `D:\NaiPromptManager\local-data` 改为通用的 `<项目根目录>/local-data/`；桌面启动器单测中的特定 Windows 用户名与路径全面脱敏为通用 Mock 路径。
- **清理孤立外部脚本与历史指导文件**：删除外部 AI 自动化工具遗留的无用进程清理脚本 `cleanup-omp-browser.ps1`，删除 `docs/` 下 5 篇早期写给 AI 的任务修复指导文档（`*_FIX.md`），净化开源仓库。

### 文档:清理 README 中残留的本地测试验证数据与私人机器信息
- 彻底剔除 st-chatu8 章节中早期开发遗留的「本机同步规模验证」过时测试小节（清除个人测试阶段的风格串、Vibe 与原图张数统计）。
- 移除「原库约 11 GB」等特定开发者机器磁盘数据标注，通用化局域网示例 IP，保持开源文档的专业、纯净与通用。

### 文档:纠正 Tag 词库非直接内置说明并标明 ffdkj 作者来源与致谢
- **纠偏词库非内置表述**：明确 Tag 词库数据庞大且保持日常更新，并不随源码直接内置打包分发（`public/tag-data/` 保持 gitignored），而是项目内置了完整的一键拉取与分片编译工具链，由用户在系统设置中一键点击或通过 `npm run update:tags` 按需下载。
- **标明作者来源与致谢**：在功能总览、核心资料库章节、第三方数据与致谢章节中明确标注数据源自 @ffdkj 持续开源维护的 `ffdkj-Danbooru_Tag-Chinese-English-Translation-Table`，在致谢名单中正式加入对 ffdkj 大佬的致谢；系统设置与更新面板对应补齐按需下载说明。

### 文档:优化 README 界面预览布局并明确局部特写说明
- 取消桌面端两张预览图（预设资产库与实验室/Agent 工作台）的双列并列排版，改为垂直独立单列呈现，恢复全宽高清比例，消除横向挤压变形。
- 在「界面预览」警示提示与各模块标题中明确说明截图均为功能模块的局部工作台特写与局部预览，而非全局完整界面（工坊实际包含全景画师库、角色库、生图历史瀑布流与全局提示词工作区等完整视图）。

### 维护:正式版 v1.0.0 发布
- 版本号正式提升至 `1.0.0`。
- 本地优先架构、全代际模型（V4/V4.5/V5）深度调优、生图实验室四大模式、st-chatu8 专属定制桥接、Windows 桌面启动器及数据维护工具链全面就绪，进入正式版维护周期。

### 文档:完善 README 中日常启动与桌面启动器的完整说明
- 顶部快速导航补充「日常启动」直接锚点，全局设置功能表补充桌面启动器管理。
- 详尽展开 Windows 桌面启动器的三种入口方式（桌面专属图标、根目录即开即用、设置页一键发送/修复）与 5 阶智能自检机制（自适应目录、Git 分支防护、实例探针复用、增量构建判断、多服务编排）。
- 目录结构树正式收录项目根目录官方启动脚本 `NaiPromptManager.bat`。

### 功能:项目收录官方桌面启动器并在设置中提供一键发送至桌面
- **根目录启动器纳入版本管理**：在项目根目录正式纳入官方 Windows 启动脚本 `NaiPromptManager.bat`，支持自适应解析项目绝对路径、Git 分支检查、已有服务实例探测复用与防冲保护。
- **网关维护接口扩展**：在后端 `scripts/desktop-launcher.mjs` 中实现 Windows 桌面探测、动态脚本生成、快捷方式创建（使用 PowerShell COM 绑定专属晴空蓝调色盘图标 `public/nai-atelier.ico`）及打开桌面文件夹功能，并在 `scripts/media-gateway.mjs` 中注册 `/api/local-maintenance/desktop-launcher/*` 路由。
- **系统设置新增桌面启动器管理**：在「系统设置 → 系统维护」中新增「Windows 桌面启动器」卡片，实时呈现桌面启动器与快捷方式状态，支持一键发送/更新至桌面、自定义是否隐藏底层 BAT、以及非 Windows 与移动端直接下载批处理脚本。

### 文档:纠正 README 中 Agent 供应商、Vibe 上限、连接器路径与词库数量的过期表述
- **Agent 供应商**：按当前实现更正为「内置 DeepSeek 官方预置 + 自定义兼容接口接入」，移除已下线的 Gemini／Grok／OpenAI／Claude 直连厂商表述（核心能力总览、功能地图与项目 Agent 章节同步）。
- **Vibe 上限**：一次可启用数量由 1～4 更正为 16，对齐 2026-08-25 实验室官方能力对齐改动。
- **连接器路径**：连接器源码位置由不存在的 `third-party/sillytavern-extension` 更正为 `sillytavern-extension/npm-bridge/`。
- **词库数量**：Tag 总量更正为 32 万余条、画师约 15.1 万、角色约 10.2 万（按 2026-09-05 重新生成的词库 manifest）。
- **缩略图档位**：按需 WebP 转码档位由「320px 或 640px」更正为 160～960px 六档。

### 文档:纠正 README 与模型服务关于 V5 采样步数的推荐主体描述
- 明确 V5 系列默认 23 步为项目作者实测推荐而非官方推荐，其他模型跟随官方 28 步上限，同步修正 `services/naiModels.ts` 内部注释。

### 文档:全面校准与修复 README 中与真实实现脱节的过时表述
- **代际模型兼容与模块术语**：更正 Vibe Transfer 与 Precise Reference 的模块命名（移除陈旧的“全局页/角色页”表述），明确标注文生图 23 步/28 步免费步数锁定边界，并详细说明 Vibe 与角色参考专属于 V4/V4.5 系列（V5 暂未支持，但支持多达 32 个角色的自由坐标定位与原生透明底）。
- **提示词输入结构收敛**：清除“基础画风 + 主体变量”旧式双输入框残留描述，统一为“全局提示词”单框与按需模块解耦，同步修正预设细粒度引用、反向推词送入实验室及无损 PNG 参数反解回填描述。
- **资料库命名与移动端入口**：将多处残留的“画师 Tag”统一为“画师库”，补齐移动端底部导航资源库 6 大模块（画师库、角色库、AITag、Danbooru、Pixiv、灵感库），更正移动端 Agent 为贴边浮钮入口。
- **AITag 离线缓存哲学**：剔除陈旧的“默认挂机索引 500 页”描述，对齐为“看过留下、点开保存”的自生长按需缓存规范。

### 视觉:重构整体架构图为四阶流水线结构并启用直线渲染
- 将架构图重构为「素材与目录 → 预设与资产 → 调参工作台 → 生成与沉淀」四阶水平流水线，启用 `curve: 'linear'` 直线渲染。
- 彻底消除原图线条交叉打结（X 形相交）、折线绕路与容器内部大片空白的问题，前向线条保持绝对水平与对称斜直线汇聚。

### 文档:README 补全实验室四大生成模式与一体式 Tag 权重操作台
- **生图实验室**：全面展开文生图、图生图、局部重绘与扩图四大生产级模式；详细说明底图元数据继承、Focused Inpainting 聚焦放大重绘、官方客户端合成羽化算法（1/8 蒙版膨胀 + 8x 放大 + 定点羽化）、空蒙版防跑拦截、Outpainting 四向自由扩图规整与多端编辑状态隔离。
- **Tag 权重系统**：纠正原三选一转换描述错误，详尽介绍连续无缝胶囊（Capsule）、多选自动复合数值组（`1.2::A, B, C::`）、底栏内联数值输入、Shift+点击 `±0.01` 高精微调与层级平滑降权机制。

### 文档:README 明确数据互通是专为 st-chatu8 插件定向定制开发
- 将酒馆互通章节标题及导言明确定位为「专为 SillyTavern 知名插件 st-chatu8 定向定制开发」，同步更新顶栏快速导航锚点与核心能力总览表，消除与酒馆原生生图系统的概念混淆。

### 文档:README 补充创作者对 NovelAI V5 限额政策手记
- 在 README 文末补充创作者个人对 NovelAI V5 电池限额机制、社区反馈及沟通遭遇的真实记录与吐槽。

### 文档:README 补充致谢开源社区与项目作者贡献
- 在「来源与许可」末尾建立专门的「致谢」章节，平权致谢原项目作者 [kirafishy](https://github.com/kirafishy) 提供的基础实现，以及 st-chatu8 原作者 [@damoshen123](https://github.com/damoshen123) 在排队机制、Key SHA-256 指纹协议与 Vibe/参考图数据互通方面的开源启发。

### 重构:移除代码内置的公共排队服务默认地址，改为完全由使用者自行配置
- 移除后端 `media-gateway`、前端 `cloudQueue` 及单元测试中硬编码的 Hugging Face 默认排队服务器地址，默认值置空。
- 增加排队服务配置守卫：启用公共队列时校验服务地址非空，未填写时前端拦截并提示，避免发往空地址或无效连接。
- 全局设置输入框占位符改为通用示例说明，更新 README 排队说明；在 `.gitignore` 中额外追加 `cloud-queue.json` 规则作为多层防御。

### 文档:全面润色优化 README 中文表达与创作者语感
- 彻底剔除机器翻译腔、公文辞令和僵硬辩解句式，以创作者第一视角与真实创作心流重构全篇语言风格。
- **生图实验室**：生动阐明动态免费像素锁（单边等比联动、极限榨干 100 万像素 Opus 免费额度）、规范比例底图对齐、整图与局部重绘提示词隔离，以及无损 PNG 参数反解。
- **资产沉淀体系**：清晰对比风格串（模块化完整配方）、生成历史（随手点赞收件箱）与灵感库（分类沉淀知识库）的收纳哲学。
- **多模型视觉协同**：讲透主模型与轻量多模态模型的分工搭配，以及草稿箱事务安全（Agent 修改绝不盲目覆盖画布）。
- **手机局域网与触控设计**：讲明网络代理机制（电脑系统级代理/TUN 模式代发，手机无需单独配证书）与单手触控交互（44px 拇指热区、抽屉式工具箱与物理返回键层级记忆）。
- **创作者须知与安全边界**：重构使用边界与安全警告，杜绝常识废话，突出私有数据主权、`local-data` 保护区红线与 `database_id` 存储键原理。

### 视觉:重构优化 README 全篇排版布局与目录层级
- 顶栏快速导航补齐核心创作工作流、资源资料库、SillyTavern 互通与数据存储等关键锚点，优化锚点跳转体验。
- 架构图升级为分层清晰的 Mermaid Subgraph 结构（外部素材与灵感 → 创作工坊核心 → 官方生成与沉淀），直观呈现闭环创作流向。
- 界面预览画廊引入高清原图点击查看与居中卡片展示，消除单列拉伸变形。
- 梳理修复全局标题层级（H2/H3/H4）与章节逻辑：将散落的预设引用、生成历史与灵感库收敛至核心创作工作流，将 SillyTavern 互通独立提为一级模块，将项目 Agent 的数十条密集要点归纳分类为 5 大清晰子板块。
- 清除来源与许可中的重复条目，规范表格对齐与分割线结构。

### 视觉:合并 README 实验室与 Agent 界面预览并优化画廊排版
- 将 README 界面预览中的「生图实验室」与「项目 Agent」两张重合截图合并为单张代表性工作台大图，剔除冗余切图进一步精简仓库体积。
- 界面预览重构为桌面端双列自适应 + 移动端居中卡片优雅分节排版。

### 文档:更新项目 README 并增加安全模式多端界面预览画廊
- 在 README 顶部建立全新「界面预览」画廊，展示 4 张桌面核心场景（预设风格串大厅、生图实验室调参台、项目 Agent 联动工作台、AITag 外部检索反查）与 1 张手机移动端触控界面精简截图（高品质 WebP 压缩，体积仅约 200KB）。
- 全面核对更新 README 内容，使其与系统现状及更新日志保持一致：
  - 更新 SillyTavern 互通章节为「NAI Atelier 连接器」，补齐智能路径检测、一键安装/更新与离线 ZIP 导出说明；
  - 补充 Tag 连续权重胶囊一体式微调、多选自动组合数值组、底栏三选一类型转换与 AI 缺失项补译特性；
  - 纠正单密钥陈旧表述，详细描述基于本地 D1 数据库的多密钥保管箱（`nai_key_vault`）、自定义别名、脱敏展示与独立 Anlas/Opus 状态监测；
  - 补充移动端实验室图生图/局部重绘/扩图三段式 Tab 与贴身画布触控工具栏说明。

### 修复:密钥保管箱一次性迁移接口改为查重合流，彻底杜绝覆盖已有密钥
- 查明旧实现中 `PUT /api/nai-key-vault` 采用全量覆写（`REPLACE INTO`）导致启动离线降级或多设备登录时将服务端已有多密钥冲成单条「默认密钥」的根本原因。
- 服务端迁移路由改为「查重合流（Merge）」模式：以数据库现有保管箱为权威基准，仅追加服务端尚不存在的全新 Key，已有 Key 的备注名与条目严格保留、永不覆盖。
- 前端 `services/naiKeyVault.ts` 增加前置过滤守卫：当本地条目全都在服务端存在时，静默清理本地缓存，免发无谓的迁移网络请求。
- 补齐服务端与前端针对已有条目合流、重复 Key 过滤及静默清理的单元测试。
- 从数据库历史页碎片中完整雕刻找回被冲掉的原密钥数据（`类脑6人拼车` 与 `困困的小群福利`）并安全恢复。

## 2026-09-06

### 修复:主工作区顶栏 z-30 层叠遮盖侧栏展开按钮问题根治
- 查明右侧各页面顶部工具栏（`WorkspaceToolbar`）自带 `relative z-30` 且 `<main>` 容器此前缺少独立层叠上下文，导致右侧顶栏背景穿透盖住右半边小箭头的根本原因。
- 为 `<main>` 容器增加 `isolate` 样式彻底封印右侧子元素层级，侧边栏提升至 `z-40`，展开按钮提升至 `z-50` 并强化对比度与描边，并完成完整生产编译打包。

### 修复:折叠侧栏展开按钮被主工作区遮挡裁剪
- 为侧边栏补齐 `z-20` 层叠上下文，彻底消除主工作区背景与后序 DOM 层叠遮挡侧栏右侧悬浮元素的问题，使展开小箭头完整呈现。
- 展开按钮调整为 24px 微型圆钮并提升至 `z-30`，折叠时联动隐藏宽度调整手柄，确保悬浮小箭头在任何主题与视图下完整清晰可见。

### 视觉:折叠侧栏顶栏居中对齐与展开按钮轻量化，实验室改用三角烧瓶
- 折叠状态下侧栏 Logo 改为居中对齐，与下方全部导航按钮纵向中心轴线严格对齐；尺寸调优消除偏小与局促感。
- 折叠状态展开按钮改用小巧的右向箭头 `ChevronRight`（`>`）圆钮，独立定位于侧栏边缘，不再挤压内部品牌 Logo。
- 实验室图标由类似水桶/垃圾桶形状的 `Beaker`（直筒量杯）替换为经典稳重的 `FlaskConical`（三角烧瓶），具备优美的梯形底座与细颈，更符合实验室与绘图调参工作区视觉。

### 视觉:画师库图标切换为艺术毛笔（Brush）
- 剔除类似油漆板刷的 `Paintbrush` 图标，改用修长精致的艺术画笔 `Brush`（原 Pixiv 所用画笔），更贴合画师艺术创作语义。

### 修复:彻底穿透 Windows 图标缓存并强制刷新桌面快捷方式
- 针对 Windows Explorer 对固定文件路径图标缓存极强的持久锁定机制，引入独立图标源 `nai-atelier.ico`，使快捷方式路径脱离历史缓存键。
- 重启 Windows Explorer Shell 进程并向系统发送 `SHCNE_ASSOCCHANGED` 与 `SHCNE_UPDATEITEM` 刷新通知，彻底解决桌面图标仍残留旧缓存紫色画面的问题。

- 移除泛紫色渐变，全面改用 NAI Atelier 默认主题强调色晴空蓝（`#0ea5e9`），重新渲染生成 `app-icon.ico`、`app-icon.png` 与 `artist-palette-3d.ico`。
- 重新刷新桌面快捷方式与 Windows Shell 图标缓存，使桌面图标色调与应用内强调色完美统一。

### 视觉:生成高分辨率多尺寸应用图标并更新桌面快捷方式与网页Favicon
- 使用矢量 Palette 调色盘与品牌强调色微徽章渲染生成 256x256 高清与多尺寸嵌入格式应用图标（`app-icon.ico` 与 `app-icon.png`）。
- 将 Windows 桌面快捷方式（`NAI Atelier.lnk`）图标与浏览器标签 Favicon 同步切换为全新工坊矢量图标，并向系统 Shell 发送图标刷新通知。

### 视觉:全面升级品牌与图库图标系统并重构视觉语义
- 侧边栏顶部品牌 Logo 替换原 3D emoji 调色盘位图为 Lucide `Palette` 矢量微徽章，随自定义强调色与暗黑模式自适应映射，彻底解决位图边缘粗糙与视觉风格割裂问题。
- 画师库升级为专用艺术画笔 `Paintbrush`，不再与品牌调色盘冲突。
- 引入专属平台矢量字母标：Danbooru 采用几何大写 `D` 标，Pixiv 采用经典大圆弧 `P` 标，并在侧栏与灵感图库来源过滤中全面贯穿统一。

### 修复:多选 Tag 加数值权重时自动连结为单一复合数值组
- 提示词输入框下方的标签区在多选单元 Tag 并应用数值权重（包括点击「添加权重」或在数值框回车确认）时，自动将选中的多个 Tag 连结为一个整体数值权重组（例如 `1.2::A, B, C::`），不再为每个 Tag 分别单独包裹 `1.2::tag::`。
- 花括号 `{ }` 与方括号 `[ ]` 保持独立包裹语义（各打各的），若原先属于复合数值组，切换为括号模式时会自动拆解为各自独立的 `{A}, {B}`。
- 修复分词器在解析逗号分隔的 Tag 时因前导空格导致的字符起止偏移量计算缺陷，并补齐多选合并与 UI 交互自动化回归测试。

### 修复:SillyTavern 扩展安装接口缺失模块导入
- 修复本地网关在执行扩展安装时因缺少 `node:path` 中的 `isAbsolute` 与 `normalize` 以及 `node:fs` 中的 `existsSync` 导入导致抛出 `isAbsolute is not defined` 阻断安装的问题。
- 提取并规范化 `installSillyTavernBridgeExtension` 安装服务层，增强自身项目源码根目录防覆写保护，并补充全覆盖自动化单元测试。

### 修复:SillyTavern 互通扩展统一命名为 NAI Atelier 连接器
- 将 SillyTavern 扩展（npm-bridge）的显示名称、设置面板标题、描述及 README 中的历史旧名称全面更新为 `NAI Atelier 连接器`，版本递增至 v1.5.2 以强制刷新浏览器缓存。

### 修复:本地备份配置单测环境隔离并恢复备份路径
- 修复备份删除自动化测试在运行时未隔离配置文件导致真实 `local-data/backup-config.json` 被测试临时目录覆盖的问题，立即恢复备份目标路径为 `D:\NaiPromptManager-Backups`。
- 重构备份服务配置注入机制：`LocalBackupService`、`getBackupConfig` 与 `saveBackupConfig` 全面支持自定义配置文件与目标路径参数，测试完全在独立沙箱中运行并严格断言生产配置不受污染。

### 新增:SillyTavern 互通扩展智能路径补全/一键安装与历史备份删除
- SillyTavern 互通设置支持自动检测并填入酒馆根目录，前端与服务端自动智能补全标准扩展子路径（`public/scripts/extensions/third-party/npm-bridge/`）并实时预览；新增「一键安装 / 更新扩展」按钮直接写入酒馆目录并预填通信地址，安装后支持在文件管理器中一键定位目录。
- 本地重要数据维护卡片中为历史备份存档增加「删除」功能，提供红底内联二次确认与释放容量提示；后端服务严格校验目标路径边界并阻断保护区，删除完成后实时刷新存档列表与磁盘容量统计。

### 修复:SillyTavern 互通画师封面跨域下载与同步效率优化
- 在 Worker 资产代理和本地网关中对 `/api/assets/covers/` 封面接口放行回环源（`localhost` 与 `127.0.0.1`）跨域访问（CORS GET/OPTIONS），彻底解决 SillyTavern 网页因同源策略拦截导致画师配图无法下载的问题。
- 优化扩展端配图处理流：采用分块（0x4000）Base64 高效编码，杜绝海量循环造成的浏览器主线程卡顿；增加 URL 与 Hash 复合缓存判断，未变动封面毫秒级跳过无需重复下载；同步中实时展示配图下载进度百分比。
- 完善预设同名解析策略：仅当预设已被其他外键绑定时才生成 `(2)` 序号，避免初次或重置同步时误克隆出冗余预设；同步版本递增至 v1.5.1 实现浏览器缓存即时刷新。

### 新增:SillyTavern 互通扩展一键导出与死循环彻底根治
- 在全局设置「数据与维护」区新增「SillyTavern 互通扩展」卡片，支持直接导出至指定本地目录（一键写入 ST 扩展目录）或打包下载 ZIP 扩展包，并自动预填当前服务器连接地址。
- 仓库内完整收录修复后的 SillyTavern 扩展源码（`sillytavern-extension/npm-bridge/`），并在扩展设置面板中提供可视化 Base URL 服务地址输入框。
- 修复服务端在读取已被清理或移动的 SillyTavern 配图时因缺少容错导致抛出 `ENOENT` 崩溃中断同步的问题；当外部文件丢失时优雅跳过并保留已有封面。
- 彻底阻断画师配图“乒乓球”恶性死循环：扩展端引入图片字节内容 SHA-256 哈希比对，绝不再因 URL 时间戳变化盲目重下重写；保存新封面时自动清理旧文件，并从自动同步签名中排除桥接配图路径，杜绝磁盘暴涨。

### 优化:移除实验室编辑提示词下方的冗余来源按钮
- 移除图生图、局部重绘与扩图提示词输入框下方的「底图原提示词 / 当前文生图提示词 / 仅保留风格串 / 清空提示词」冗余操作行，消除与状态徽标重名和逻辑模糊的问题，保持提示词编辑区清爽。

### 修复:移动端实验室布局锁定、强调色圆钮与图标对齐
- 识别移动视图时将设置中的「实验室模块布局」整体置灰并锁定，明确提示移动端已采用三段式标签流，防止误改失效。
- 修复个性化强调色预设、灵感板颜色选择器和卡片收藏按钮在移动端因 44px 最小触控高度被垂直拉长为椭圆/蛋形的问题（补齐 `.mobile-size-locked`）。
- 修复注入预设管理中的导出/导入按钮及 Agent 撤销修改按钮在移动端隐藏文字后图标缺少 `justify-center` 导致左偏 7px 的对齐缺陷，统一居中与内边距规范。

### 新增:移动端实验室页面支持全模式三段式 Tab 导航
- 图生图、局部重绘与扩图模式在移动端（`< lg`）补齐三段式 Tab 导航，与文生图心智保持一致（图生图为「底图/提示/参数」，局部重绘为「画板/提示/参数」，扩图为「画布/提示/参数」）。
- 局部重绘与扩图在「画板/画布」页将画笔、橡皮擦、笔刷大小、撤销重做等工具紧贴画板展示，彻底消除移动端长距离滑动与画板涂抹误触页面的冲突。
- 桌面端（`lg` 及以上）继续保持双栏完整展开工作流，无任何视觉或交互回归。

### 安全:内置破限预设正文移出版本库
- 未获公开授权的破限话术正文从代码常量外置到 local-data/agent/builtin-preset-content.json（.gitignore 覆盖，仅存本地），Agent 启动时按文件加载，文件缺失时内置预设自动退化为中性空结构。
- 测试断言改为从本地内容文件派生标记，跟踪文件内不再包含话术正文与特征短语。
- 全量历史清洗：git filter-branch 将两个受影响文件的历史版本正文替换为占位符并强推远端，任何历史提交均不再包含未授权话术；完整原始历史以 bundle 形式仅存本地仓库外归档。
- 无本地正文时 creative/standard 策略指纹不再相同；测试补齐回退分支守卫，有/无内容文件双模式 157 项测试全绿。

### 优化:底栏权重控件左聚成组
- 权重类型、步进调节与移除权重紧挨排列在底栏左侧，不再被大片空隙隔开；「翻译缺失项」仍固定在最右侧，翻译异常提示占中间弹性空间。

### 新增:按权重类型添加与转换权重
- 底栏左侧新增三分段权重类型按钮：`{ }` 花括号增强、`[ ]` 方括号减弱、`数值` 转为 `1.1::tag::`，普通 Tag 可直接添加权重，已有权重可在三种类型间互相转换。
- 语义为「把选中组设定为该类型」：转换时先剥离旧包装再包裹，`{{tag}}` 点 `{ }` 归位一层，行为可预期；转换后可在右侧输入框继续微调数值。
- 类型按钮改为三选一选择器：点 `{ }` / `[ ]` / `数值` 仅选中该类型（选中项强调色、其余灰色、互斥顶替），再点「添加权重」才把选中组按所选类型添加/转换；数值类型按右侧输入框数值生效（默认 `1.1::tag::`）。

### 优化:权重调节改为内联输入并移除原生弹窗
- 彻底移除浏览器原生 prompt 弹窗：选中权重组后直接在底栏的权重输入框中输入任意数值，回车即作用于选中整组。
- 增强/减弱合并为 − / + 步进按钮（±0.1，Shift+点击 ±0.01），与输入框、移除权重组成一体式调节组，整体右移至底栏右侧与翻译入口相邻，不再四个按钮散落靠左。

### 优化:权重操作常驻底栏、强调色只留给选中态
- 增强/减弱/数值/移除权重常驻底栏左侧，不再随选中出现或消失；未选中任何 Tag 时按钮置灰不可点。
- 权重组与散 Tag 未选中时回归与无权重 Tag 一致的中性灰白外观（权重信息由语法与胶囊结构表达），点击选中后整组转为强调色，再次点击解除。

### 优化:权重操作并入底栏与翻译入口同行
- 增强/减弱/数值/移除权重在选中后直接显示在底栏左侧，与右侧「翻译缺失项」共享同一行，不再单独占一栏。
- 移除多余的「取消选择」按钮：再次点击已选中的权重组或 Tag 即可整组解除选择。

### 优化:权重组胶囊化与整组选择
- 同一对权重包裹的多个 Tag 合并为一个连续胶囊：成员之间无间隔，强调色底与描边贯穿整组不断开，开口与闭合语法位于胶囊两端。
- 权重组的选择粒度改为整组：点击组内任一 Tag 即整组选中，再次点击整组解除；权重调整始终作用于完整权重组，散 Tag 仍可单独选择。

### 优化:提示词翻译区权重语法还原显示
- 权重不再以角标展示：`1.35::tag::`、`{{tag}}`、`[tag]` 的权重语法按原文还原到 Tag 文本左右两侧，多层花括号按层级展开。
- 同一对权重包裹多个 Tag 时，开口语法渲染在首项、闭合语法渲染在末项，整组以强调色描边与底色连成一体，选中后仍可整体调整权重。

### 修复:多花括号权重层级无法识别
- 修复 `{{tag}}` 双层花括号因正则贪婪匹配导致开口与闭合数量不等、整组丢失权重标识的问题。

### 修复:提示词翻译区权重组角标丢失
- 修复只有首个权重组显示权重角标的问题：分隔符后的空格导致后续 `1.2::tag::`、`{tag}` 等权重组解析边界错位而无法识别分组，现在多组权重全部正确识别，选中后可正常增强、减弱与移除权重。

### 修复:实验室追加 Tag 后引用预设与重复发送失效
- 修复引用风格串或其他预设时覆盖已有反推 Tag 的问题。
- 修复实验室保持打开时再次发送反推 Tag 不触发导入的问题。

### 修复:反推 Tag 追加时保留实验室已有主体提示词
- 修复从图片反推 Tag 送往实验室时无条件清空已有主体提示词的问题，允许在保留原有提示词结构的基础上继续叠加新 Tag。

### 优化:灵感详情底栏整合图片反推核心功能并移除自动整理冗余
- **图片反推提至底栏前台**：将核心的高频分析能力「反推 Tag」从深藏的标签副栏提取至底部操作栏首位（位于「导入实验室」左侧），一键唤起 WD Tagger 识别，形成“反推 -> 实验室 -> 沉淀资产 -> 导出”的自然创作闭环；
- **彻底剔除自动整理伪需求**：彻底删除标签头部鸡肋且易造成提示词污染的「自动整理」按钮与死逻辑，使标签展示区恢复纯粹与安静。

### 优化:重构灵感作品详情底部操作条排版与视觉平衡
- **主行动饱满自适应**：「导入实验室」改为 `flex-1` 饱满撑开左侧，彻底消除工具栏中段大面积留白断层，让页面视觉重心稳健平衡；
- **规范控件语言与消除生硬切线**：消除亮蓝色块上突兀的浅青分割竖线，改用轻量半透明暗边无缝融入，并扩大右侧展开箭头的触控热区；
- **对齐图标语义与色彩纯化**：将生硬的播放三角 `Play` 更换为与全站实验室对齐的烧瓶 `FlaskConical`，提取资产图标移除扎眼的荧光粉并统一收敛为高级微光色调；
- **高度规格全面对齐**：主行动、次行动菜单与原图下载图标统一对齐为 40px（`h-10`），提升整体秩序感与工坊质感。

### 重构:灵感详情底栏极致精简为双核工作流并彻底清理归档与伪需求
- **双核极简操作底栏**：彻底推翻包含 12 项杂糅条目的旧「更多复用」菜单与冗余「追加提示词」按钮，重构为高度聚焦的双核底栏——高亮主行动「导入实验室」（集成图生图/局部重绘/扩图底图模式分流）与资产次行动「提取资产」（一键创建风格串/角色参考/Vibe），搭配最右侧原图下载；
- **顶栏图钉直达即时置顶**：移除原先在更多弹层里繁琐翻找的置顶路径，在画板右侧增设轻量「📌 置顶」交互图钉，一键切换并即时持久化保存；
- **全站彻底清除归档残留**：全面清除已无实际意义的「归档」概念，移除侧栏与筛选弹窗中的归档分类、画廊批量操作栏的归档按钮以及卡片归档遮罩，彻底消除冗余心智负担；
- **剔除设为风格串封面伪需求**：彻底删除灵感看图时逆向给风格串更换封面的非典型功能及配套的模态弹窗与死代码，释放系统整洁度。

### 优化:精简灵感画廊侧边栏与去噪灵感详情交互架构
- **侧边栏去虚假标签与去噪**：彻底移除浮夸的「智能分类」标题并规范为「视图」，仅保留「全部灵感」与「未整理」两个核心入口；置顶与归档项仅在有实际条目时动态显现，彻底移除常年为 0 且无意义的最近使用项；
- **来源筛选解耦为动态顶部胶囊**：彻底从左侧栏移除 7 行固定来源列表，改为在主内容区顶部根据当前数据动态呈现来源筛选胶囊，无收录的来源（计数为 0）绝不占用空间，保持界面清爽克制；
- **灵感详情顶栏与操作极致纯化**：彻底砍掉顶栏容易误触且无实用价值的五星打分、大面积按钮堆叠（置顶/归档/编辑铅笔），大标题支持原地点击输入与失焦自动保存；低频置顶与归档平滑收纳至「更多复用」菜单；
- **负面提示词折叠与标签输入轻量化**：负面提示词默认收拢为带词元计数的单行面板，按需展开且支持一键独立复制；标签栏移除半成品虚线边框占位符，收敛为清爽紧凑的 Chip 列表与轻量「+ 添加标签」交互。

### 重构:灵感作品详情页架构全面升级为浏览与敏捷流转双模式
- **浏览态与编辑态解耦**：彻底破除全屏输入框的沉重后台表单感，默认呈现沉浸式画廊卡片视图，正向与负面提示词卡片化展示并提供词元统计及各自独立的「一键复制」按钮，点击顶栏编辑铅笔才按需进入编辑态；
- **顶栏轻量化与高频操作即时持久化**：移除原先横跨顶部的巨大「置顶」与「归档」药丸按钮，收敛为顶栏右上角紧凑的图标开关，画板切换直接在顶栏快速下拉且全部实行即时保存，告别手动保存焦虑；
- **底部操作栏极致降噪至单行**：消除原先三层堆叠的臃肿布局，压缩为 54px 高度单行工具条，确立唯一的「完整导入」高亮主行动路径，与「追加提示词」和「更多复用」整齐并列，并提供原图下载与快速复制辅助图标；
- **低频功能收纳有序**：将常驻通栏霸占一整行的「设为封面」彻底收归「更多复用」菜单内，按需唤起轻量选择弹窗，释放大量黄金可视空间。

### 新增:打通灵感库与生图实验室底图链路并统一来源筛选体系
- **灵感库直通图像编辑底图**：在灵感详情页的「更多复用」菜单中新增「底图：图生图 / 局部重绘 / 扩图」直通入口，点击即可将灵感图作为底图送往实验室对应模式；
- **实验室支持从灵感库选择底图**：图像编辑控制面板（图生图/局部重绘/扩图）底图来源新增「选择灵感图片」模态选择器，支持按灵感板分类筛选、搜索、缩略图展示以及按需勾选「同时导入该图参数」；
- **灵感详情集成 WD Tagger 图片反推**：在灵感详情页标签区域集成图片反推动作，可原地对灵感图进行 WD Tagger 标签反推，并支持一键将反推结果追加写入灵感标签；
- **收敛「未整理」定义并补全 Danbooru/Pixiv 筛选**：将未整理判定收敛为未分配所属灵感板（`!item.boardId`），彻底解决外部收录图片因默认携带来源 Tag 或备注而被永久排除出「未整理」收件箱的问题；在侧边栏与筛选弹窗中完整补齐 Danbooru 与 Pixiv 来源筛选入口及专属图标。

### 优化:清理各页面冗余解释文案与收敛术语残留
- **清理说教与开发者唠叨**：移除反推 Tag 面板中面向开发者的本地缓存不会进 Git 的技术唠叨，移除画廊大图查看器中关于点击关闭与翻页的啰嗦操作说教，移除扩图模式下与占位符重复且口吻不一的大段提示块，消除本地服务状态标题后的悬挂标点残留，并将主题说明等零散位置的「您」统一收敛为全站规范的「你」；
- **术语与概念一致性对齐**：反推面板 Tag 插入按钮统一收敛为「追加到全局提示词」，风格串复制弹窗中的基础画风、全局提示词 (变量) 与全局负面提示词消除早期中英杂糅与主体/Base 旧称，风格串预设导入弹窗中的「主体提示词」对齐为「全局提示词」；
- **技术术语通俗化**：将 Agent 设置中带有 Pi 与 wire payload 等底层代号的上下文估算说明收敛为规范的「系统提示词与规范化消息序列」；
- **预设命名词法对称**：将风格串参数中的「正面质量预设」精简对齐为「质量预设」，与同行的「负面预设」形成对称规范，并同步更新单元测试。

### 规范:实验室与设置页提示词体系全面对齐为「全局提示词」
- **文生图提示词收敛**：外层折叠栏标题由模糊的「提示词输入」统一规范为「全局提示词」，输入框占位符更新为「输入全局提示词，英文逗号分隔」，复制工具栏对齐为「复制全局提示词」，与下方的「全局负面提示词」和「角色专属提示词」形成严密的概念咬合；
- **图像编辑模式对称性重构**：图生图、局部重绘与扩图模式外层模块标题对齐为「全局提示词」，正向输入框顶部补全清晰的「图生图提示词 / 重绘提示词 / 扩图提示词」专属标题标签，彻底消除正向无标题、下方却突兀列出「全局负面提示词」的视觉与认知断层；
- **全局设置元数据更新**：更新 `GlobalSettings` 中模块布局的标签为「全局提示词」，清除陈旧废弃的“拆分风格与主体及提示词模块”说明，更新为精准的“整张图片共用的画风、环境与主体描述”；
- **清理零散细节**：预设引用确认弹窗中选项对齐为「全局负面提示词」，批量导入卡片空提示词统一为「(无提示词)」。

### 规范:全站前端语义与术语一致性收敛
- **Agent 注入术语收敛**：全面统一使用「注入」（注入提示词、注入预设、注入模式），告别中二混乱的「破限」表述，界面与测试用例同步规范；
- **风格串体系统一**：消除残留的「工坊」幽灵页面称谓与模糊的「预设」占位符，统一归入「风格串」；
- **角色库体系统一**：角色编辑、分支另存、保存提醒与外部工具全面收敛为「自定义角色」，消除与官方「角色库」割裂的「角色串」混淆概念；
- **提示词中英文混用收敛**：各编辑栏、图库筛选（AITag、灵感、画师配置）中零散的「Prompt」与「Negative Prompt」统一收敛为规范的「提示词」与「负面提示词」，参数控制面板补全中文标识；
- **图站词元统一**：Pixiv 等外部图站向工作区与实验室流转词元时统一使用「Tag」，消除与预设标签混杂的「标签」歧义。

### 优化:侧边栏风格串导航图标更换为 Layers 图层
- 替换侧边栏与移动端底栏「风格串」的导航图标，由原本容易误解为归档/打包仓库的 `Archive`（收纳箱）更换为 `Layers`（多图层叠加），更加贴合提示词风格链与预设层级的创作心流。

### 优化:防社死安全模式归位外观画廊与实验室默认全收起
- 将「内容安全模式（防社死遮罩）」（全站图片模糊遮挡、作品名称隐藏、启动默认遮挡）重新归入「外观与画廊」高频控制区，置于明暗模式之后，彻底解决概念混淆，符合用户在人前快速防社死的直觉；
- 「数据与安全维护」提炼回归纯粹的「数据与维护」（Database 图标），「重要数据备份与还原」顺理成章作为第一核心资产管理置顶；
- 优化实验室模块顺序调节设置，文生图模块默认不再展开，与图生图、局部重绘、扩图统一默认保持收起状态，界面更紧凑整洁。

### 优化:全局设置重构为 5 大专属分类独立架构
- 重构全局设置（GlobalSettings）为 5 大高聚焦职能分类：「外观与画廊（appearance）」、「生图偏好与实验室（generation）」、「NovelAI 与 Anlas（novelai）」、「项目 Agent（agent）」与「数据与安全维护（maintenance）」，彻底解决外观区臃肿混杂与关键资产管理入口被掩埋的问题；
- **外观与画廊**：明暗模式切换与图片列表布局（瀑布流/竖向卡片/方形与列数滑块）置顶呈现，紧接着设计主题预设与个性化细节控制面板；
- **生图偏好与实验室**：抽离设立独立分区，承载生成过程预览、始终随机种子与免费步数锁定等生图规则，并收纳文生图、图生图、局部重绘与扩图的实验室模块拖拽排序与展开配置；
- **数据与安全维护**：将内容安全模式（图片遮挡、隐藏标题与开机自启）置顶保护，紧接着呈现核心资产管理「重要数据备份与还原」，并有序组织局域网访问密码、移动端/桌面端缩略图缓存、Tag 补全词库与本地服务状态；
- 全面适配桌面端侧边栏导航与移动端沉浸式卡片分流及页面返回逻辑，并补充定向回归测试。

### 修复:桌面端图片列表布局竖向卡片与方形卡片比例切换生效
- 修复桌面端图库卡片因硬编码工具类（`md:aspect-square` / `md:aspect-[2/3]` 等）及 `@layer components` 权重不足导致「竖向卡片（2:3）」与「方形（1:1）」互相切换无变化的问题；
- 将列表卡片比例规则提至非 layer 并赋予高优先级，确保在桌面端与移动端切换瀑布流、竖向卡片与方形时比例立竿见影。

### 修复:主题强调色微调实时联动卡片预览与深色模式按钮对比度
- 修复选中主题卡片上的微缩骨架预览条与底部色标未随个性化强调色切换而实时更新的问题，现在选中状态下即时反映当前生效的强调色。
- 修复深色模式下 `--color-indigo-200` 混入纯黑色导致选中按钮文字对比度不足看不清的问题，调整为白色混合浅亮色阶并将选中按钮文字统一为 `dark:text-indigo-300`，确保深色背景下文字清晰易读。

## 2026-09-05

### 修复:提示词 Tag 操作区统一主题色与权重选择行为
- Tag 单元和权重菜单统一使用当前主题强调色，不再用翻译来源颜色区分状态。
- 权重操作后保留选中状态，直到手动取消选择；减权按括号层级逐步简化，`{{tag}}` 先变为 `{tag}`，再变为 `[tag]`。

### 新增:提示词 Tag 区支持选择与权重操作
- 提示词翻译区现在会按权重组识别 Tag，支持多选、增强、减弱、数值权重和移除权重。
- 数值权重、增强括号、减弱括号使用不同颜色区分，权重标识不再混入 Tag 文本。

### 修复:Tag 翻译识别权重语法
- 翻译与 Tag 匹配现在会剥离 `(tag:1.2)`、`{tag}` 和 `1.2::tag::` 等权重包装，保留原始提示词不变。

### 修复:生成按钮费用提示短暂显示错误
- 页面刚打开、Opus 额度仍在异步确认时，生成按钮显示「确认额度中…」，不再先显示 Anlas 点数后再切换为「消耗额度」。

### 优化:移除 Agent 输入框默认提示文字
- Agent 正常输入状态下不再显示占位文案，减少底部输入区视觉干扰。

### 修复:Agent 服务与模型列表重复显示
- 修复自定义接口同时出现在「已连接模型服务」和「自定义接口」区域的问题。
- 同名模型在选择列表中显示服务来源，避免官方 DeepSeek 与中转模型混淆；自定义接口模型 ID 也会去重。

### 优化:移除 Agent 全屏按钮与顶栏视觉搭配模型展示
- 彻底移除 Agent 控制面板顶栏的全屏切换按钮及全屏状态残留，Agent 面板专注回归侧边工坊形态；面板宽度保留桌面端拖拽调节与设置菜单「窄/标准/宽」快捷选择。
- 移除顶栏副行中的视觉搭配模型展示（`· 视觉 xxx`），避免长模型名塞在副行造成拥挤，核心主模型名称获得充足展示空间；视觉模型配置与状态保留在设置菜单与全局设置中。

### 修复:Agent 面板顶栏收敛与按钮尺寸一致性
- 移除顶栏副行中外置的「破限预设」下拉选择控件（收归右侧模型与思考设置弹层），副行优先展示完整模型名称，消除 `deepseek...` 等被截断问题，未开启破限时不渲染多余占位噪点，开启破限时仅保留紧凑只读徽标。
- 统一顶栏所有纯图标按钮（返回、会话列表、模型设置、全屏、更多菜单）为 `h-9 w-9`（36px × 36px）标准正方形规格与 `h-5 w-5` 图标大小，修复此前依赖 `px-2` 撑开导致的按钮宽度参差不齐（34px vs 36px）以及返回/列表按钮尺寸畸小问题；撤销修改按钮高度对齐 `h-9`，抽屉头部按钮同步规范化。

### 修复:Prompt Agent 收敛为 OpenAI-compatible 并内置 DeepSeek
- 移除对 pi-ai 官方多厂商静态 provider 目录的依赖，Prompt Agent 默认使用 `https://api.deepseek.com` 的 OpenAI Completions 兼容接口。
- 内置 DeepSeek V4 Flash、V4 Flash Vision Exp 与 V4 Pro 模型配置，保留现有 `deepseek` provider ID 和加密凭据，旧配置无需重新登录。
- 自定义 OpenAI-compatible、OpenAI Responses 与 Anthropic 接口继续可用。

### 优化:模型列表名剥掉厂商前缀，显示更干净
- 模型名显示不再带「厂商/」前缀（如 deepseek/deepseek-v4-flash → deepseek-v4-flash），来源由独立标注（command-goat/bukun/rightapi/DeepSeek）承担；仅界面展示剥前缀，请求与选择仍用完整模型 id，不影响实际调用。

### 修复:模型列表显示可读来源名而非内部 ID
- Agent 模型选择列表与设置页来源标注不再显示 custom-UUID 内部标识，改为显示可读中转站名（command-goat / bukun / rightapi / DeepSeek）；API 层新增 providerName 字段，provider 内部 id 保持不变不影响选择逻辑。

### 修复:注入预设导出导入图标方向修正
- 按「导出=内容送出(↑)、导入=内容收进(↓)」的产品直觉互换图标：导出当前/导出全部改用向上箭头，导入 JSON 改用向下箭头；同步更新组件测试按钮与弹层名称断言（对齐「注入预设」改名）。

### 优化:破限预设入口更名为「注入预设」
- Agent 设置中的「破限预设实验室」更名为「注入预设」（卡片标题、管理按钮、全屏层标题与无障碍标签），消除与生图四模式「实验室」页的命名冲突；功能不变，仍管理可注入 Agent 上下文的提示词预设。

### 优化:项目 Agent 前端界面重构与打磨
- 设置页改三层架构：当前模型卡（内嵌更换模型/视觉设置入口）、破限预设实验室专属卡片（展示当前生效预设与预设数、直达入口）、模型服务管理列表（合并登录/自定义为「连接服务」，行内管理/断开）——移除原 6 个平铺按钮与常驻红色「退出模型服务」按钮。
- 破限预设实验室入口从按钮堆中独立为功能卡片，显著醒目；对话面板顶栏可直接为当前新会话选择破限预设（只作用于该会话，不改全局默认），已发消息会话显示生效预设标签。
- 对话面板顶栏与状态栏合流为单行（省约 36px），导出日志与清空对话收进「…」菜单，撤销修改提升至主顶栏；运行中输入框发送键在任务中变为红色停止键，排队条另设一键中止。
- 预设实验室桌面双栏（列表+编辑）、移动端分段切换且吸顶，9 槽位停用不再物理删除；保存按钮统一为绿色语义、Fork 用主题色，移除刺眼高饱和红，全面对齐莫兰迪低饱和配色。
- 交互与无障碍：Escape 分层逐级关闭（菜单→弹层→抽屉→编辑→面板）、菜单互斥、会话菜单点击外部关闭、Safe Area 保护、暗色 focus ring 统一、role=dialog/aria-label 补齐、空状态与滚动边界完善。

### 修复:破限提示词预设实验室交叉复审缺陷修复
- 多模态消息注入修复：user_preamble/user_suffix/conversation_tail 改写消息时不再整体覆写 content，改为保留 image 等非文本 part、只更新文本 part，视觉链路不再因注入丢图。
- Anthropic 消息轮次修复：取消 anthropic-messages 的连续 user 尾注能力（违反严格交替会 400），conversation_tail 改为合并进末尾用户消息；context_depth 锚点注入前检查交替冲突，会破坏轮次的场景降级为合并文本并提示。
- 空槽防御：新建/补齐的预设空槽默认停用，保存前清洗空内容槽；服务端装配时整对剔除空内容的 context_head，杜绝空文本帧触发上游 400。
- 预设导出契约修复：export 改为标准多值 query（ids=a&ids=b），网关改用 getAll 解析，消除含特殊字符 id 被劈裂/二次解码报错；单测改用真实 URL 解析断言，清除假阳性。
- 预设导入/创建拦截保留字 id（active/import/export/inspect/builtin-default），缺失或冲突 id 自动重生成，避免静态路由遮蔽与幽灵预设。
- Inspector 规范化消息类型修正：canonicalMessages content 类型扩展为 string 或多模态 part 数组（含 injected），前端渲染兼容两种形态，不再因对象数组渲染崩溃；补 budget 字段类型。
- 预设管理交互修复：context_head 启停改为成对联动；删除当前选中预设后自动回退选中项不再卡死；另存为加防重并截断超长名；context_depth 输入加 1-100 整型约束；修订历史 key 消除重复；导出下载延迟释放对象 URL；破限关闭时清除残留预设标签展示。
- 审计与估算修复：会话消息修订审计不再落全文只留 sha256+长度；上下文估算消除 history/preset 重复计入；旧会话惰性补齐统一模型 API 推导，指纹与新会话一致。

### 功能: Prompt Agent 新增破限提示词预设（实验室）
- 预设以 9 个固定注入槽位组织（系统提示词头/中/尾、上下文头帧、上下文窗口深度、用户消息前导/尾部、会话尾帧、assistant 预填），跨组件槽位契约一致。
- 支持创建/编辑/复制/删除预设、设为当前激活、批量导入导出与基于上下文的审查（Inspector）。
- 会话可绑定创建时的预设与修订快照，会话列表与面板头部展示绑定预设标签；修订历史可回溯。
- 新增 lab 级单元测试覆盖预设生命周期与注入槽位契约。

### 修复:订阅失效密钥治理的审查修订
- 网关 `/api/novelai-subscription` 源头净化：非活跃或非 Opus（tier<3）订阅不再返回 usage 字段，失效 key 的额度数字（如 79%）不再可能流到任何前端计算；结算快照的 Opus 判定补上 active 校验。
- 侧栏 Opus 限额行的失效红叉判定提前于「无 usage 隐藏」分支：失效 key 即使不带 usage 也显示红叉提示，不再整行静默消失。
- 生成按钮费用估算不再写死 Opus 免费档：以「活跃 Opus 订阅」为准，失效/非 Opus key 按全价显示，消除「侧栏红叉、按钮却显示免费/消耗额度」的视觉打架。
- 各生成入口的失效拦截统一为显式 inactive 判定，残缺/未知订阅对象不再误拦；Vibe 管理器编码入口补上失效拦截。

### 修复:订阅失效的密钥不再伪装成可用 Opus 额度
- 侧栏 Opus 限额行对官方返回「已失效」（active=false）的密钥显示红色 × 与「当前密钥已失效，点击切换」，不再把过期账号的 usage 数字（如 79%）当作真实剩余额度展示。
- 文生图 / 图生图 / 局部重绘 / 扩图 / Agent 生图 / 角色库与画师库批量预览生成前，若当前密钥已失效则直接拦截提示，避免请求必然被 NovelAI 拒绝却白等一轮。
- 设置页密钥保管箱对「当前使用」的密钥按轮询结果标注「已失效」（红）或「非 Opus」（黄）；判定仅在拿到官方显式状态时生效，加载中/未知状态不误标，且不为非当前密钥新增探测请求。

### 修复:官方常量同步的一次性失败不再跨重启残留红色警告
- 同步抓取/页面/部分提取失败只影响进程内健康状态，不再写盘覆盖「最近一次完整成功」：此前一次网络抖动失败记录会随重启被重新加载，导致侧栏 Opus 限额行与生成前示警长期显示红色 ×。
- 启动时读到旧版本留下的失败记录自动降级为「同步中」，由启动后的自动同步刷新真实状态，不再把失效警告带进界面。

## 2026-09-04

### 修复:大图查看统一豁免安全模式遮挡
- 历史灯箱、灵感详情、角色灯箱/移动端详情的大图统一标记 `data-safe-mode-ignore`，与实验室灯箱一致：主动进入查看时专注作品；外部图库浏览与卡片缩略图仍按安全模式遮挡。

### 优化:元信息字号 token 化，VIP 动效纳入动效偏好
- 新增 `--text-tiny/mini/micro/meta` 字阶（rem 基准），全站 308 处 `text-[8/9/10/11px]` 绝对像素任意值完成迁移：「字体大小」外观偏好现在对标签、计数等元信息同样生效。
- VIP 用户名彩虹字与徽章辉光的无限循环动画只在动效偏好「完整」下启用，系统减弱动效与「减少/关闭」偏好下静止。

### 修复:服务层竞态与资源治理
- 流式生成的真实费用（estimatedSpent）从 SSE 事件透传进历史记录，流式路径成本不再缺失。
- 滚动恢复追赶改为「成功写回且到位」才停止（上限延长到 3s），慢图/详情返回后位置恢复更可靠。
- 缩略图缓存 release 不再误杀已完成待写缓存的请求；局域网 401 改为单次全局广播而非逐图报错。
- 标签词典更新瞬间的在途旧分片请求按代际失效，不再短暂报错；Opus 额度与运行时配置轮询改为模块级共享订阅并在页面隐藏时暂停。
- 批量导入进度改为单调计数（不再回跳/越界）；画廊浏览记录写盘失败时内存态回滚保持一致。

### 优化:实验室交互健壮性
- 生成进行中禁止切换四模式（按钮禁用 + 逻辑层双保险），杜绝结果落入新模式上下文。
- 大图灯箱支持 Esc 关闭与焦点管理（role=dialog）；预览卡下载失败有明确提示。
- 移动端软键盘弹出时生成按钮跟随键盘上沿保持可见，不再被迫先收键盘。
- 画板空格拦截避开按钮等可激活控件与隐藏状态；蒙版撤销栈改用 ImageBitmap（不可用时回退）并补解码失败回滚与栈顶去重。

### 功能:NovelAI 密钥保管箱迁入 local-data 由本地服务保管
- 密钥清单与命名备注从浏览器 localStorage 迁入本地 D1（Worker `/api/nai-key-vault`），首次打开设置自动迁移并清除浏览器副本；浏览器不再全量持有所有密钥，仅「当前使用的密钥」按「记住」开关保留在原槽位（所有生图消费方不受影响）。
- Worker 不可达时回退浏览器本地存储并在恢复后自动同步，单机使用不丢数据。
- 全局设置同时补齐模态可访问性（role/aria/焦点管理）与 Esc 双发关闭守卫。

### 优化:管理器与模态层一致性与可访问性
- 新增 useModalA11y：模态/覆盖层统一 role=dialog、aria-modal、打开焦点移入、Tab 圈禁、关闭归还焦点；覆盖确认框、Vibe/角色参考/历史选图/反推面板等。
- 角色参考管理器选中态从固定青色改为跟随主题强调色；Vibe/角色参考/标签更新等页面手写图标与加载态收敛到共享组件。
- 移动端详情层支持安全模式标题遮挡；角色库触底加载失败提示并防抖；全局设置 Esc 与手势返回双发关闭加守卫。

### 优化:画廊与设计系统一致性收敛
- DesignSystem 新增共享 CloseButton/BackButton/PageSpinner/EmptyState/FavoriteButton；各画廊与列表的手写 SVG 图标、自绘收藏心形、页面级加载/空态全部收敛到共享组件。
- 图库详情侧栏断点从 xl 收敛到 lg：768–1279px 平板宽度改为桌面网格+侧栏详情，不再整屏覆盖跳层。
- AITag 预览图候选源修复：候选列表 memo 化（无关渲染不再重置重试进度），全部失败时显示带重试与原页链接的占位；详情轮询连续 3 轮无推进自动停止。
- 生成历史卡片抽为 memo 组件，单图加载/收藏只重渲染相关卡片。

### 修复:应用级事件监听每次渲染反复重挂
- `nai-agent-ui-preferences`/`nai-agent-navigate` 监听 effect 补依赖数组并经 ref 转发导航；全局 toast 的 `notify` 改为稳定引用，连带消除全局设置等页面的监听重复重挂。

### 修复:编辑器「放弃并离开」与生成中断处理的真实语义
- 放弃未保存更改现在会真正清除该串的工作区草稿：重进不再复活已放弃的修改，也不会再把当前图静默设为封面；从中断会话恢复草稿时如实标记「未保存」并提示，杜绝界面谎报已保存。
- 流式生成连接中断时不再自动重发：4xx 明确拒绝直接报错；网络中断等「结果未知」场景必须经用户确认后才重新生成，避免重复扣费。
- 生成途中离开编辑页：结果仍完整写入本地历史（产物不丢），不再对已卸载界面执行无效更新；离开自动补封面改用内存中的原图，修复偶发失败。

### 修复:角色预览与画师实装测试生成接入费用预检
- 两处此前绕过费用确认直发请求，且可使用 steps>28 / 付费模型参数静默扣费；现与实验室同一估算口径（受限模型先刷新真实 Opus 额度），扣费前必须确认，预算用尽或常量同步异常时红色警示确认；画师批量任务在入队时按「任务数 × 单耗」一次性确认，队列内不再逐张打断。

### 修复:取消排队等网关错误改为结构化识别，Agent 会话不再被单行坏数据中断
- API 层统一解析网关错误为带 `code`/`status` 的结构化错误（JSON 优先、长文截断），取消排队按 `QUEUE_CANCELLED`/499 判定、不再依赖中文文案匹配（旧文案仍兼容兜底）。
- Prompt Agent 流式事件逐行容错，坏 JSON 行跳过而非中断整个会话。

### 修复:实验室编辑资产可能被并发删除误清
- 蒙版自动保存与「换底图/重置模式」的删除使用同一确定性资产键，异步并发下删除可能落在后写入之后误删新蒙版；现同一资产键的写入/删除按发起顺序串行执行，从结构上消除竞态。
- 修复资产清理漏收「编辑结果」引用，避免仍在会话中的编辑结果被当作孤儿资产删除。

### 修复:历史迁移可能误删迁移窗口内新生成记录
- 浏览器历史迁移到本地服务时，先向其他标签页广播「远端接管」使新记录直接写远端；迁移改为多轮补迁增量、确认浏览器库无残留后才清空，清空前仍有新增则放弃清空并提示重试，杜绝迁移窗口内新生成被连带清除。
- 删除/清空历史时对远端与浏览器两侧副本做幂等清理，修复存储模式翻转后旧记录「复活」的问题。

### 修复:角色库「生成预览」封面重启后永久失效
- 生成结果此前直接以会话级 `blob:` URL 写入数据库封面，刷新或重启后封面空白；现先上传为持久资产再落库，并在数据读写边界统一拦截 `blob:` 封面（读取视为无封面、写入直接丢弃），防止同类回归。

## 2026-09-02

### 测试:清理已不再适用的画板右键拖动交互测试
- 移除与当前画板事件实现不再匹配的冗余测试用例，保留其余画板行为测试。

### 维护:执行全仓过度工程审计并移除个人模式死代码
- 删除个人模式下永远为空的客户端日志链路、未使用状态与导出、空 Worker Pixiv 路由及无效元数据构造，保留本地数据、存储键和旧客户端禁用兼容行为。

## 2026-09-01

### 修复:修复全屏精修大画板切换时位图丢失变全白的缺陷，并新增鼠标右键拖动画板
- **就地全屏容器切换**：全屏大画板改为在原 DOM 节点上无缝切换定位类，不再跨树卸载/重建 Canvas 节点，彻底杜绝浏览器清空底层 Canvas 位图缓冲区的问题；
- **鼠标右键拖拽平移**：编辑画板新增鼠标右键按住拖动漫游，并自动拦截默认右键菜单，提供丝滑的 CAD/图形软件级视口平移手感。

### 优化:将智能扩图画幅模拟台直接整合进底图面板
- **底图与扩图画板合一**：扩图模式下，「底图与导入」模块直接呈现目标画幅比例选择、可视化画幅模拟台（布）、可拖拽原图摆放与「应用画布扩展」操作，告别在底图区与参数区之间上下翻滚的割裂体验；
- **编辑参数区聚焦**：精简下方「编辑参数」模块，使 Strength 与 Noise 参数设置更紧凑清爽。

### 优化:切换目标比例或拖动原图时自动双向填充各方向扩图像素
- **动态填充白边**：切换比例或载入底图时，系统自动根据目标画幅差值与摆放方位（居中/靠边等）即时计算并填充上、下、左、右各方向所需的扩展像素数值（均为 64 倍数）；
- **拖拽实时同步数值**：在画幅模拟台拖动原图或点选快速对齐时，各方向输入框与四周标签即刻动态联动刷新。

### 修复:修复画幅模拟台因绝对定位导致舞台折叠为 0 且无法拖动的缺陷
- **动态容器几何适配**：采用 `ResizeObserver` 动态计算画幅模拟台边界，确保 9:16、16:9、2:3 等任意画幅外框均能完整按真实长宽比撑开居中渲染；
- **拖拽与事件捕获修复**：启用 `touch-none`、默认底图尺寸保护与高敏指针捕获，彻底解决原图缩略图过小及鼠标拖动不跟手的问题。

### 功能:扩图新增真实比例画幅模拟台（布）与鼠标直接拖拽摆放原图
- **真实比例画幅外框（布）**：根据选择的目标画幅（如 16:9、2:3、9:16、21:9 等）以真实长宽比渲染模拟画板，并在内部等比呈现原图缩略；
- **鼠标直接拖拽摆放**：用户可在模拟台直接按住原图拖拽调整摆放位置，系统以 64 像素为步长动态吸附计算四周白边与扩展尺寸；
- **对齐辅助与数值微调**：保留水平/垂直快捷对齐按钮、四周扩展像素实时徽章与精确数值调节。

### 功能:扩图支持按目标比例（16:9/9:16/1:1等）一键扩展与 3x3 九向方位对齐摆放
- **目标画幅比例智能换算**：支持一键将任意尺寸底图扩充至 `16:9 电脑横屏壁纸`、`9:16 手机全屏壁纸`、`1:1 方形头像`、`21:9 超宽带鱼屏` 等比例，并自动保证输出画布为合法的 64 整数倍；
- **3x3 九向方位锚点摆放**：提供可视化的九向对齐选择器（靠左/居中/靠右/靠顶/靠底/四隅），一键决定原图在扩展新画幅中的具体位置（如人物靠左、向右侧大面积延伸画背景），并保留像素级手动微调。

### 修复:修复 ImageEditCanvas 画布节点模板语法异常导致的本地打包失败
- **补齐缺失的 Canvas 标签**：纠正蒙版画布与 `canvasBoxStyle` 的结构闭合，恢复 `npm run build:local` 与生产打包编译成功。

### 修复:修复画板放大超过 150% 时因 max-w-full 约束导致图片被纵向拉长变形的缺陷
- **解除缩放宽度封顶**：在放大模式下自动解除 `max-w-full` 限制，使宽高始终按真实比例等比缩放；
- **优化双向漫游**：引入 `m-auto` 智能居中与边界对齐，确保大比例放大下水平与垂直全范围均可平滑滚动漫游。

### 功能:底图编辑画板支持自由缩放漫游与一键全屏大画板精修
- **视口自由缩放（Zoom）**：画板右上角增加快捷缩放浮条（`➕` / `➖` / `适应`），支持 `1.0x ~ 4.0x` 多档缩放与 `Ctrl + 滚轮` 平滑缩放；
- **平移漫游（Pan）**：放大后支持按住 `空格` 或 `鼠标中键` 拖拽漫游视口，快速聚焦五官、手部等局部细节；
- **全屏沉浸大画板（Fullscreen Modal）**：提供 `⛶` 全屏展开按钮，可在超大视野中从容框选与绘制蒙版，按 `Esc` 退出并实时无缝同步状态。

### 修复:修复 Opus 会员在 Focused Inpainting 模式下费用误标为扣点的缺陷
- **对齐官方订阅等级枚举**：兼容 NovelAI 官方服务端以 0 为基准的订阅枚举（`tier: 3` 为 Opus），不再因严格对比 `tier === 4` 导致真实 Opus 账号被误判为非 Opus；
- **恢复免费档正确展示与结算**：Opus 账号在局部重绘开启 Focused Inpainting 且未透支时，生成按钮与网关结算准确显示「Opus 免费」并不扣除 Anlas 点数。

### 修复:修复图生图模式下点击底图尺寸规范化按钮无响应的缺陷
- **适配无蒙版画布场景**：`applyNormalization` 兼容图生图模式无 `maskCanvas` 的状态，不再因蒙版画布为 `null` 提前中断执行；
- **全模式支持一键规范化**：点击「居中裁剪」「完整保留并填充」「直接缩放」后立即将底图与工作区画布规范化为合法尺寸，并正确同步更新左侧底图展示。

### 体验:移除图生图冗余的「点击看底图」与「以此为底图」悬浮按钮
- **精简右侧预览层**：彻底移除悬浮在工作区上方产生视觉遮挡与定位穿模的「结果 · 点击看底图」与「以此为底图」按钮；
- **左右对照更纯粹**：鉴于左侧底图区已常驻展示原图缩略图，右侧预览直接回归纯粹的结果展示、全屏查看与下载交互，消除画面冗余。

### 修复:修复图生图等编辑模式导入底图后生成按钮被误禁用的缺陷
- **纠正生成按钮禁用判定**：`ImageEditPreview` 不再以「右侧是否有结果展示（`displayedImage`）」来判定是否禁用生成，改为接收真实底图载入与尺寸校验状态 `canGenerate`；
- **解决首次生成死锁**：在导入底图但右侧尚无生成结果（`image` 为 `null`）时，桌面端「生成图生图结果」按钮正确保持可用并可直接点击发起生成；
- **同类项覆盖**：局部重绘与扩图模式同步享受一致的底图就绪即点亮判定，无底图或加载中时依然可靠禁用。

### 体验:图生图底图移入左侧「底图与导入」区展示，右侧预览只显示生成结果
- **底图位置与重绘/扩图一致**：图生图底图缩略图（含真实宽高）显示在左侧底图来源区，与局部重绘、扩图的画板同属「底图与导入」模块，遵循统一工作区语言；
- **右侧回归纯结果预览**：生成区只展示最近一次生成结果，未生成时显示引导文案；底图/结果 A/B 对比按钮保留（仅在结果存在时出现）；
- **移动端一致**：悬浮预览只跟随编辑结果，不再回退显示底图。

### 修复:图生图按整张底图全尺寸计费并透明展示，杜绝显示图与提交底图错位
- **修正图生图免费预期**：明确图生图按底图全尺寸计费（面积 × 步数 × Strength）、不享受免费档额度，并在编辑参数区前置计费说明，避免生成前账单意外；
- **根治「显示图 ≠ 提交底图」**：历史翻页、删除、清空不再覆盖编辑工作区结果预览；结果持久化为模式草稿，切走切回仍保留，可独立观察与 A/B 对比；
- **图生图迭代闭环**：新增「结果 · 点击看底图」A/B 切换与「以此为底图」一键把结果作为新一轮底图继续演化；历史详情标注父图，形成 A → B → C 演化链；
- **剔除图生图蒙版体系**：图生图不再渲染蒙版画布与蒙版状态机，仅保留底图画布，消除隐形 DOM 与跨模式泄漏；
- **换底图语义一致**：历史选择器默认只替换底图、保留当前提示词与参数（与文案一致），可勾选「同时导入该图参数」显式载入；
- **固定 seed 可复现**：编辑模式 seed=-1 由服务端随机并省略派生噪声种子，与文生图一致；
- **正确性修复**：Strength=0 不再回退默认 0.7 计费；无底图时生成按钮禁用并给出明确提示；「底图原 Prompt」绑定实际底图而非当前浏览的历史项。

### 修复:将 Infill 蒙版按官方发送链还原为全尺寸不透明黑白 PNG
- **补齐请求前最终蒙版转换**：`1/8` 透明/白二值蒙版只用于官方式膨胀与羽化计算；发送前以最近邻放大回请求画布尺寸，并将保留区编码为不透明黑色、重绘区编码为不透明白色；
- **修复重复斜纹扩展死区**：避免把低分辨率透明蒙版直接交给 NovelAI Infill 接口，导致后端错误解释蒙版尺寸与通道、在上下或左右扩展区生成重复灰色斜纹；
- **覆盖全部编辑入口**：普通局部重绘、扩图、Focused Inpainting 以及流式生成继续复用同一预处理结果，并增加全尺寸 RGBA 蒙版编码回归测试。

### 修复:对齐 NovelAI 官方 Infill/Outpaint 协议与回贴算法，彻底根治扩图区域条纹、噪点及死区生成异常
- **修正 `add_original_image: false`（对齐官方 Infill 规范）**：严格对齐 NovelAI 官方前端 Web 端 `generateInfill` 协议，在局部重绘与扩图模式下关闭服务端原图回贴，避免返回图与客户端羽化回贴发生双重合成；
- **扩图底图使用官方白色补底**：新增画布与透明像素统一用纯白填充后再叠放原图，避免把单行边缘像素拉伸成肉眼可见的横向或纵向条带；
- **蒙版严格按 Alpha 处理**：编辑器蒙版先以关闭平滑的方式缩至 `1/8` 并按 Alpha `> 155` 二值化；该低分辨率蒙版用于客户端羽化，发送前再恢复为全尺寸不透明黑白 PNG；
- **精准复刻官方客户端合成**：从内部 `1/8` mask 构建 4px 膨胀、8x 最近邻放大、20px 两轮定点模糊的羽化层，再以 `destination-in`、`destination-out`、`lighter` 完成单次回贴，避免接缝权重被重复衰减；
- **补齐编辑请求参数**：图生图发送 `color_correct: false`，Infill Strength 非 1 时发送 `{ strength, color_correct: true }`，随机编辑请求生成明确 Seed，并按官方规则设置 `extra_noise_seed = seed - 1`；
- **同类链路回归**：局部重绘、扩图、Focused Inpainting 与流式最终帧共用同一预处理和回贴逻辑，并新增低分辨率蒙版膨胀、缩放、羽化及 Payload 定向测试。

### 重构:全面优化图生图、局部重绘与扩图工作流，实现底图提示词与元数据自动继承及扩图交互升级
- **底图提示词与参数自动继承（根治扩图死白与空词问题）**：解决进入编辑模式提示词被静默置空的缺陷；无论是载入「文生图最新」、从历史库挑选底图，还是上传携带 NovelAI 信息的 PNG/WebP 本地图片，系统自动完整继承原始 Prompt、负面词、模型与生成参数，彻底消除扩图与重绘时因空提示词导致的纯白/噪点输出；
- **自上而下顺畅动线（板块层级重组）**：将左侧默认面板顺序重构为 **【底图与画布】 $\to$ 【提示词输入】 $\to$ 【编辑参数】 $\to$ 【生成参数】**，解决因果倒置与上下翻找痛点；
- **一键快捷扩图预设与尺寸预览**：扩图面板新增 `四周 +128px`、`四周 +64px`、`左右 +128px`、`上下 +128px` 一键快捷预设，并实时显示扩展前后的目标分辨率与扩图生成指导提示。
### 体验:全站滑块升级 0.01 高细腻度无级微调与直接数字点击输入
- **尺寸清晰度滑块无级调节与直接输入**：将尺寸放大滑块精度细化至 `0.01`，并将倍率数值升级为可直接点击修改的数字输入框，兼具顺滑拖拽与精准键入；
- **全站参数滑块体验统一（同类项补齐）**：同步为图像编辑模式（`Strength`、`Noise`、`笔刷大小`、`最小上下文`）、`Vibe Transfer` 强度及 WD Tagger 识别阈值滑块增加同款数字直接输入框，实现全站所有滑条控件交互规范彻底统一。

### 重构:彻底精简移除冗余的自定义像素输入，统一为纯粹的画幅比例与尺寸清晰度滑块
- **心智模型高度统一**：彻底移除多余的自定义像素输入框、免费联动开关与预设管理，生图参数统一为清晰的两步操作：**【选择画幅比例】（11 种常见预设） $\to$ 【调节清晰度放大】（1.0x 免费基准 $\sim$ 画幅极限）**；
- **消除用户心算与踩坑成本**：底层全程自动完成 64 像素整除对齐、长宽比保持与官方 2048px/3.14MP 物理边界钳制，彻底避免手动输入导致的比例失调、超限报错与五官崩坏；
- **外部历史自适应识别**：导入外部非标图片或历史参数时，由 `detectClosestAspectRatio` 自动吸附至最近的画幅比例与清晰度倍率，无缝兼容所有历史会话。

### 修复:尺寸滑块上限根据画幅比例自适应封顶，彻底消除滑块空转区
- **画幅真实上限动态自适应**：新增 `getMaxDimensionsForRatio`，根据各画幅比例精确推算触及单边 2048 像素或总面积 3,145,728 像素的真实几何极限（如 `9:21` 封顶 1.33x、`1:2` 封顶 1.45x、`9:16` 封顶 1.52x、`2:3` 封顶 1.69x、`3:4` 封顶 1.72x、`1:1` 封顶 1.69x）；
- **消除滑块空转区**：滑块最大行程动态匹配当前比例的真实上限，拉到最右端刚好是该比例下的最大合法分辨率，滑块每一步均有真实的尺寸与点数响应；
- **状态徽章与清晰标示**：达到画幅极限时显示「已达画幅极限」标签与官方封顶尺寸提示。

### 修复:尺寸滑块以 1.0x 原生免费为起步基准，严格封顶在 NovelAI 官方上限（2048px / 3.14MP）
- **清除低画质劣质区间**：将尺寸缩放滑块起点锁定在 **1.0x（Opus 免费最佳画质基准点）**，移除无画质与成本收益的 `<1.0x` 劣质区间，避免用户误触生成崩坏小图；
- **官方物理上限安全钳制**：在计算任意画幅缩放尺寸时，严格将单边尺寸封顶在 **`2048` 像素**、总面积封顶在 **`3,145,728` 像素**，彻底消除超出官方服务上限导致的 HTTP 400 校验报错；
- **自定义超限保护**：自定义尺寸输入限制最大 2048 像素，超限时展示红色警告状态。

### 功能:画幅比例与尺寸滑块解耦、常见画幅比例库、预设管理及 CFG 直接输入
- **画幅比例与尺寸滑块解耦**：预置 11 种常见画幅比例（1:1 方形、2:3/3:2 写真、3:4/4:3 竖横插画、9:16/16:9 壁纸、1:2/2:1 长幅、9:21/21:9 宽银幕），新增以 **1.0x（Opus 免费约 100 万像素）** 为基准点的尺寸清晰度（Scale）滑块，所有档位等比缩放且全程自动 64 像素对齐；
- **自定义尺寸预设管理**：支持一键将当前宽高保存为本地自定义预设（LocalStorage），支持快速切换与删除已存预设；
- **修复自由精确像素输入**：重构自定义像素编辑态，消除输入过程中击键即时量化锁死的缺陷，失焦/回车时规范对齐，持久化 Opus 免费像素联动开关；
- **CFG 精度提升与直接数字输入**：`CFG Rescale` 调节步进细化至 `0.01`，`CFG Scale` 与 `CFG Rescale` 顶部数值改造为可直接点击输入的数字输入框，兼具滑块拖拽与精准数字键入。

### 功能:图生图、局部重绘与扩图接入 NovelAI 流式生成与过程图即时预览
- **流式生图能力对齐**：新增 `generateImageEditStream` 服务，支持图生图、局部重绘与扩图模式通过 SSE（`/api/generate-stream`）接收 NovelAI 过程图（`intermediate`）与成图（`final`），与文生图保持完全一致的过程图流式反馈与进度展示；
- **优雅降级与异常回退**：当流式过程发生中断或当前模式/参考图不支持过程预览时，自动平滑回退至普通生成接口（ZIP），不影响成图结果；
- **全流程无缝合成**：成图返回后由 `composeImageEditResult` 自动完成选区裁剪还原与原图蒙版合成，保留完整的 `ImageEditMetadata` 并异步保存本地历史。

## 2026-08-31

### 修复:统一 ws 8.21.0，清除运行时 WebSocket 安全告警
- **传递依赖安全覆盖**：在 npm overrides 中将 AI SDK、jsdom 与 Miniflare 共用的 `ws` 从 `8.18.0` 统一提升到 `8.21.0`，修复碎片数据内存耗尽与未初始化内存披露告警；不新增直接依赖，也不升级 Wrangler/Miniflare。
- **审计收敛**：本地 `npm audit` 从 6 个受影响包降至 5 个，剩余项全部位于 Wrangler/Miniflare 工具链。

### 修复:升级 Vite 6.4.3 与构建链安全补丁
- **Vite 补丁升级**：Vite `6.4.1 → 6.4.3`，修复开发服务器 WebSocket 任意文件读取、Windows 路径绕过与 NTLMv2 哈希泄露等 4 条直接依赖告警，继续保持开发服务仅绑定 `127.0.0.1`。
- **构建链同步修复**：刷新 Rollup、PostCSS、Picomatch、Nanoid 与 Babel Core 的兼容安全补丁；本地 `npm audit` 从 12 个受影响包降至 6 个，剩余项均属于未在本次范围内处理的 Wrangler/Miniflare 与共享 ws 依赖链。

### 工程化:精简提交前质量门禁，避免重复运行无关测试
- **基础门禁保留**：pre-commit 仅保留暂存区密钥扫描、ESLint 错误检查与 TypeScript 类型检查；Gateway 与 Vitest 改为按改动范围定向执行，不再阻塞每次提交。
- **消除重复扫描**：`test:gateway` 不再隐式执行全仓库密钥扫描，密钥保护统一由独立命令与提交门禁负责；所有原有测试继续保留。

### 修复:本地服务 Wrangler 调试日志重定向到项目内，避免写满系统盘触发 ENOSPC
- **日志位置重定向**：`local-server.mjs` 将 wrangler 运行调试日志从系统盘全局目录（`AppData\Roaming\xdg.config\.wrangler\logs`，从不清零，实测累积 7GB 触发 ENOSPC）默认重定向到项目内 `.wrangler-logs/`（可整体删除），可用环境变量 `WRANGLER_LOG_PATH` 覆盖，启动信息中会显示实际日志位置。

### 修复:Keep-Alive 滚动恢复在容器隐藏期间保持追赶，杜绝窄屏详情关闭后位置丢失
- **隐藏期恢复锁与追赶保持**：`useKeepAliveScrollRestore` 的恢复锁与追赶定时器不再因 `clientHeight === 0`（如 `< xl` 窄屏打开详情时主容器 `hidden`）提前释放，容器恢复可见后由定时器自动完成恢复，不依赖 `trigger`/`active` 再次变化；
- **隐藏期 1200ms 超时自动续期**：容器保持隐藏时超时定时器自动顺延，恢复可见后按正常终止条件（到位或达最大可滚上限）结束追赶；
- **修复触发时机关联回归**：`useLayoutEffect` 在容器隐藏时仍更新激活时间戳，保证后续 `hidden → visible` 过渡瞬间的虚假 `scrollTop = 0` 事件落入 250ms 保护窗口；
- **补充追赶保持测试**：新增“容器隐藏期间追赶定时器保持存活、trigger 不变恢复可见后自动完成恢复”的确定性单元测试。

### 修复:Keep-Alive 滚动保持中追赶提前退出、恢复期虚假 0 事件冲刷及详情开关重跑缺失
- **校准追赶终止条件**：在 `useKeepAliveScrollRestore` 中修正 `tryRestore` 的终止逻辑，只有当实际 `scrollTop` 到位或达到容器最大物理可滚上限时才停止追赶，彻底解决“高度足够即误判为已恢复”导致首帧清除定时器、异步组件无法追赶的问题；
- **恢复期写入锁与时间窗防护**：在视图重新激活（`active` 变 true）与恢复追赶期间，屏蔽浏览器从 `display: none` 恢复可见时派发的初始 `scrollTop = 0` 虚假事件，防止冲刷有效历史缓存；
- **支持详情开关与重新可见触发**：引入 `trigger` 依赖，当用户在 AITag、Danbooru、Pixiv 等画廊中关闭详情侧边栏（主容器从隐藏恢复可见）时，自动重新触发滚动恢复；
- **useLayoutEffect 绘制前同步首帧**：在 DOM 布局完成后、浏览器绘制前同步执行一次恢复，消除切页时先回顶后跳回的视觉闪动。

### 修复:AITag 画廊跨页面往返切换后无法保持滚动位置而回顶的问题
- **移除冲突的旧版缓存覆盖**：清理 `AitagGallery` 内部遗留的手工 `cacheScrollPositions` 与一次性 `didRestoreScrollRef` 逻辑，消除页面切出隐藏时（`display: none`）由容器塌陷触发的无保护 `scrollTop = 0` 覆盖问题；
- **统一切页滚动保持**：主滚动容器纯粹由工程统一的 `useKeepAliveScrollRestore` hook 管理，并在主动搜索、切换排序或切换筛选时按需回顶；
- **持久化瀑布流卡片宽高比**：将 `aitagRatios` 纳入模块级生命周期缓存，避免切回视图时因卡片高度重算塌陷导致恢复位置被强制截断。

### 修复:媒体网关支持 AITag 图床防盗链请求头与原图直接代理，解决列表条带灰块与详情多图空白
- **网关远程抓取 Referer**：在 `requestRemoteBuffer` 中为 `ai-img.10118899.xyz` 目标附加 `Referer: https://aitag.win/` 与浏览器 User-Agent，防止上游图床 403 拦截，彻底解决瀑布流列表未缓存批次大面积灰块断续问题；
- **网关原图直出代理**：在 `/api/media?variant=original` 路由中将 AITag 图床纳入网关代理（不走 302 浏览器重定向，由网关带 Referer 抓取字节流返回），彻底解决作品详情中 P2/P3 多图区域空白无法展示的问题。

### 修复:空文件夹批量导入死循环、AITag 多图组远程加载及浏览器密码管理器误填搜索框
- **空文件夹扫描**：修复选择空目录时因未重置扫描状态导致的无止境转圈，及时阻断并友好提示；
- **AITag 详情多图**：统一放开外链图片的媒体网关代理（`/api/media?source=...&variant=original`），桌面端原图自动携带合法 Referer 并通过本地服务中转，彻底解决 P2/P3 远程图床直连防盗链拦截（403）导致图片空白的问题；
- **密码自动填充防御**：在局域网密码框添加 `autoComplete="new-password"`，并为 `ToolbarSearch` 全局搜索框添加 `type="search"`、`autoComplete="off"` 与密码管理器忽略标记，阻断浏览器自动回填用户 Key 别名到搜索框。

### 修复:历史页面、AITag 画廊与 Danbooru 画廊刷新按钮误将列表跳至更早历史
- **根因**：无限滚动向下加载时累加的当前页码变量（`page` / `currentPageRef.current`）被直接传给了刷新事件。刷新执行单页替换模式时，向后端请求了滚到底部的第 N 页（更早以前的数据），丢弃了第 1~N-1 页的最新图片，导致点击刷新直接跳向更早历史。
- **修复**：
  1. `GenHistory.tsx`：`handleRefresh` 重置 `currentPageRef.current = 1` 并请求第 1 页，同时滚动回顶；
  2. `AitagGallery.tsx`：移动端与桌面端刷新按钮统一固定加载第 1 页并重置滚动位置；
  3. `DanbooruGallery.tsx`：同步修复同类项刷新按钮，固定加载第 1 页。

### 功能:风格串批量导入支持「自动清理无用素材」与「导入后删除本地源文件（收件箱模式）」
- **背景**：批量导入文件夹图片时，原需进入二级弹窗手动确认删除无意义图片；且成功导入的图片若留在源文件夹，下次扫描会变成「已在库中」的重复垃圾素材，干扰后续批次。
- **改动**：
  1. 在批量导入选项面板新增「自动清理无用素材」（自动剔除无元数据、非 NAI、以及未导入的重复图片）与「导入后删除本地源文件」（收件箱模式，将已转存至工坊的本地原图移出文件夹）两个独立开关；
  2. 开关状态与「标记为待实测」均接入 `localStorage` 自动持久化记忆用户偏好；
  3. 执行导入时联动完成物理删除并合并反馈 Toast 提示，消除多步弹窗确认；
  4. 补充了自动清理候选集计算与边界保护的单元测试。

## 2026-08-29

### 安全:vite dev server 仅绑定本机回环，消除局域网暴露面
- **背景**：Dependabot 报告的 4 条 vite 漏洞（Windows 文件读取绕过、WebSocket 任意文件读等）全部只在 `npm run dev` 开发服务器运行时暴露，且此前配置绑定 `0.0.0.0`——开发期间局域网设备可达。
- **修复**：dev server 改绑 `127.0.0.1`，局域网设备彻底不可达，4 条漏洞的实际暴露面归零（大版本升级到修复版留待例行维护）。日常使用的 `dev:local` 走构建产物，不经过 vite，本就不受影响。

### 安全:overrides 强制升级 shell-quote 至 1.10.0，消除 critical 级告警
- **背景**：`shell-quote` 是开发工具 concurrently 的传递依赖，Dependabot 给 ≤1.8.4 标了 critical（quote() 不转义换行）。被利用的前提是"攻击者可控输入进入 shell 解析"，本项目该工具只处理 package.json 里自己写的命令——实际不可利用，但标签扎眼。
- **修复**：通过 npm `overrides` 强制钉到 1.10.0（补丁级覆盖）；concurrently 冒烟验证正常（依赖树中 rxjs 物理文件缺失的安装残留已顺手重建）。

### 安全:升级 sharp 至 0.35.4（libvips 8.18.6），消除不可信图片处理的内存安全漏洞
- **背景**：sharp 是网关给远端不可信图片（AITag/Danbooru/Pixiv 封面、历史原图）生成缩略图的组件，Dependabot 报告 0.35.0 以下版本继承了 libvips 的 4 个内存安全类 CVE（CVE-2026-33327 等）——恶意构造的图片可在缩略图处理时触发，是该链路上唯一的真实攻击面。
- **验证**：升级后以网关同款操作（resize + webp 输出）做功能冒烟通过，libvips 8.18.6；网关测试 140/140 通过。WD Tagger 的图像预处理同样基于 sharp，首图打标时留意一次即可。

### 安全:升级 undici 至 7.29.0，清空代理请求链路的 11 条依赖告警
- **背景**：GitHub Dependabot 报告的 32 条依赖告警中，`undici` 独占 11 条（含 4 条 high）——它是网关所有对外请求（AITag/Danbooru/Pixiv/NovelAI 经出站代理）的 HTTP 客户端，处理的全是远端不可信内容，其中 CRLF 注入、cookie 注入、缓存串读等条目在"代理不可信响应"场景下理论可达。
- **评估**：11 条中 4 条不受影响（SOCKS5 相关 3 条——项目使用 HTTP 代理；WebSocket DoS 1 条——项目未使用其 WebSocket 客户端），但升级一并清除、无需取舍。
- **验证**：`ProxyAgent`/`fetch`/`setGlobalDispatcher` API 签名不变（7.x 小版本升级），网关测试 140/140 通过。

### 性能:桌面端页面全部常驻（待机上限最终 9），彻底消除切页重建
- **背景**：此前上限先后为 4、8，但可保留页面有 9 个——只要轮换覆盖全部页面，就永远有一个被挤出卸载，切回时整页重建、全部封面重新挂载（浏览器实测确认：上限 8 时全轮换后返回页面 DOM 确实被重建）。
- **修复**：桌面端待机上限设为 9（全部可保留页面常驻、永不淘汰），配合图片组件"隐藏时保留"，浏览器实测全 9 页轮换后返回 AITag，页面 DOM 节点原样存活、封面零重新请求。手机端维持 4 不变。

### 性能:页面待机上限桌面端 4 → 8，多页来回切换不再整页重建
- **根因**：keep-alive 待机上限为 4，而可保留页面有 9 个——轮换的页面一旦超过 4 个，最久未看的页面就被整个卸载，切回来时整页重建、全部封面重新挂载（字节虽在浏览器永久缓存里，但"加载中"占位逐个浮现，观感如同重新加载）。
- **修复**：桌面端待机上限提高到 8（可保留页面几乎全部常驻），配合图片组件"隐藏时保留"的修复，在 8 个页面内来回切换均瞬时完整呈现；手机端维持 4（手机浏览器内存管理激进，避免整页被系统刷新），且手机端图片字节本就有 Cache API 持久缓存兜底。

### 修复:画师库"只看收藏"与角色库同源的问题——筛选改为按收藏清单渲染
- **根因**：与角色库同款——词库画师是无限滚动分页加载的，"只看收藏"只在"当前已加载的几十条"里过滤，散布在整个词库中的收藏（尤其未加载页的）永远显示不出来。
- **修复**：收藏画师时落一份展示快照（中文名/作品数，存于 `nai_artist_favorite_details`）；"只看收藏"改为**直接按收藏清单渲染**——优先取本地已保存画师，其次取已加载词库条目，最后取快照。旧收藏没有快照的，进入筛选时按名字向本地词库串行补齐（每条间隔 120ms；查不到的记名字占位避免重复检索）。`nai_fav_artists` 收藏清单格式不变，Agent 面板的读写不受影响。

### 修复:角色库"只看收藏"看不到词库角色——筛选改为按收藏清单渲染
- **根因**：词库角色是无限滚动分页加载的（每次进页面从第 1 页重来、不持久），而"只看收藏"只在"当前已加载的那几十条"里做过滤——收藏散布在整个词库里，绝大多数不在已加载分页中，永远显示不出来；自定义角色是全量加载的，所以看起来"只剩自定义角色"。收藏本身没有丢，仍完整保存在本地。
- **修复**：收藏的瞬间把条目展示信息（英文名/中文名/作品数）落一份本地快照；"只看收藏"改为**直接按收藏清单渲染**——自定义角色取本地链、词库角色取快照（或已加载条目），与标签页（词库/自定义/全部）的组合语义保持一致。旧收藏没有快照的，进入筛选时按名字向本地词库串行补齐（每条间隔 120ms；词库中已查不到的记名字占位，避免每次进入重复检索）。

### 修复:"启动时自动开启安全模式"开关恢复生效，启动状态由它唯一决定
- **根因**：该开关一直存在于安全模式开关下方，但上一轮修复（恢复"上次手动开关状态"）把 `nai_safe_mode` 记录的优先级压在了它之上——而这个记录几乎总有值，导致启动偏好形同虚设：上次手动关闭过安全模式的话，无论开关怎么设，重启后都是关闭。
- **修复**：按用户指定的语义反转优先级——开关**开启**则每次启动必定进入安全模式，开关**关闭**则每次启动必定关闭；会话中的手动开关只影响当前会话（`nai_safe_mode` 键继续作为当前状态镜像供 Agent 读取，不再参与启动判定）。

### 体验:切页往返不再闪现"加载中"——图库图片在页面隐藏期间保留不再拆图
- **根因**：图片组件（SmartImage，全站图库共用）此前在页面被切走（隐藏）的瞬间把该页所有图片元素整个卸载，切回来再逐个重建并显示"加载中…"占位——即使图片字节都在永久缓存里，每次往返也闪现一次整列表重载。AITag、历史、灵感、画师、角色、Danbooru、Pixiv 全部受影响。
- **修复**：页面隐藏时保留已显示的图片不再卸载（display:none 不产生任何流量），懒加载观察器仅在页面可见时激活新图；换图与手动重试仍正常重置。代价是隐藏页面在内存中保留已显示的图片。切回任意图库现在瞬时完整呈现。

### 修复:实验室实例被后台淘汰时误触发"自动设置封面"并跨页弹提示
- **根因**："离开编辑页自动补封面"挂在组件卸载时机上，而生图实验室（playground）恰好满足全部触发条件（按风格串处理、永久无封面、有生成图），却缺少"实验室豁免"——实验室是 keep-alive 常驻视图，当用户在其它页面间浏览、实验室被最近使用上限（4 个）挤出卸载的瞬间，就会把生成的图偷偷"设为封面"并弹提示，而用户此刻早已在其他页面。`handleSavePreview` 有实验室豁免，这里漏了。
- **修复**：`autoSaveCoverOnExit` 增加 `chain.id === 'playground'` 豁免，实验室不再参与自动补封面；真实风格串的自动补封面功能保持不变。

### 体验:去掉 AITag 画廊"无 prompt 作品不显示"的过滤规则，首次打开立即显示完整列表
- **移除的规则**：此前画廊会把"首图没有 prompt 元数据"的作品整条过滤（列表过滤、详情预览壳、详情图片列表三处），本意是挡住无法提取提示词的作品。
- **问题**：作品的 prompt 元数据由后台任务在搜索返回之后才逐条补齐（每条 0.5 秒起、整页要几十秒到几分钟），而"最新"首页的内容更新很快——第一次打开页面时返回的条目几乎都还没补完，于是被整页滤空，显示误导性的"没有匹配结果"，必须手动刷新才有内容。
- **现状**：按用户决定彻底去掉这条过滤，画廊与 aitag.win 所见即所得——第一次打开立即显示完整列表，后台补信息照常进行（封面缓存、详情缓存不受影响）；点开未带参数的作品，详情会显示"无 prompt_text"占位，模型版本筛选也不会归类它们。
- **附带说明**：追加翻页里"整页被滤空时续拉"的分支随之自然不再触发，逻辑保留用于应对上游偶发空页。

### 修复:备份完成提示每次打开设置页都误报；secret-scan 扩展漏网密钥模式
- **备份误报**：备份完成侦测不区分"本次会话刚完成"与"上次的历史完成"——只要上次备份是 completed 状态，每次打开设置页都弹一次成功提示，掩盖真正需要的新备份。首次观测现只记录基线。
- **密钥扫描**：扩展 secret-scan 漏网模式——sk 家族变体（Stripe `sk_live_`/`sk_test_`、OpenRouter `sk-or-v1-`、Anthropic 全系）、HuggingFace `hf_`、GitLab `glpat-`、Telegram bot token、无引号的 `API_KEY=字面量` 赋值；同时排除 `process.env.*` 等读取引用避免误报，仓库全量扫描通过。

### 修复:脚本层小修批次（流式参数守卫、桥接判空、版本脚本原子性、并发槽位、Tag 服务请求体）
- **流式参数守卫**：流式生图端点对缺 `parameters` 的请求直接 `delete` 抛 TypeError 返回 502，与非流式路径不一致——现返回 400。
- **桥接判空**：st-chatu8 Vibe 同步在 import 返回 200 但缺 item 时对 `result.item.id` 取值抛 TypeError，中断整个同步——现统一判空。
- **版本脚本**：`bump-version.mjs` 先校验 README 徽章再落盘，失败不再留下"包已升、徽章未升"的中间状态。
- **并发槽位**：媒体缩略图并发的 `withJobSlot` 单次判断存在唤醒竞态，短暂突破并发上限造成内存尖峰——改为循环等待。
- **Tag 服务**：POST 触发更新时消费并丢弃请求体，避免 keep-alive 连接被未读 body 污染。

### 修复:两处响应式样式缺陷（移动端圆形按钮被拉成蛋形、桌面端方形卡片偏好失效）
- **蛋形按钮**：移动端全局 `min-height: 44px` 触控规则会把卡片角上显式 28/32px 的圆形收藏/选择按钮拉成竖椭圆。新增 `.mobile-size-locked` 选择器供小圆钮保持原尺寸（历史收藏钮与灵感选择钮已应用）。
- **失效的桌面比例**：历史/灵感卡片比例规则（未分层作者样式）优先级高于 Tailwind utilities 层的 `md:aspect-square`，桌面端"方形"偏好实际从不生效——比例规则移入 `@layer components`，断点覆盖恢复正常。

### 修复:安全模式开关重启后总是回到启动偏好，手动状态丢失
- **根因**：`safeMode` 状态从 `nai_safe_mode_startup`（启动偏好）初始化，但手动开关持久化写入的是 `nai_safe_mode`——App 自己从不读取后者，重启后上次的手动开关状态丢失（该键此前只被 Agent 侧读写）。
- **修复**：启动时优先恢复 `nai_safe_mode` 记录的上次开关状态，无记录时回退到启动偏好。

### 修复:移动端画布绘制无多点触控防护，双指误触导致笔迹跳变
- **根因**：蒙版绘制的 pointer 事件不区分主指针——第二根手指/手掌误触会再次进入绘制分支并重置起点，笔迹在两指间跳变，还会把误触笔迹写入撤销栈；捏合手势也被当作绘画（画布 `touch-none` 阻止了滚动）。
- **修复**：绘制/框选的按下、移动、抬起三个处理函数均只响应主指针（`isPrimary`），多点触控不再干扰单指绘画。

### 修复:worker 后端请求处理加固（缺字段 500、NaN 绑定、缓存协商、统计虚高、Agent 概览）
- **缺字段 500**：创建风格串未传 name/description、基准图配置缺 config、灵感缺 updatedAt 等场景，undefined 直接进入 D1 bind 抛错变 500——现统一补默认值；坏 JSON 请求体也不再炸端点。
- **NaN 穿透**：Vibe 默认强度、灵感 useCount/updatedAt、历史 createdAt、st-chatu8 导入 createdAt 等数值绑定加 isFinite 归一。
- **缓存协商**：`/api/assets` If-None-Match 只做全等比较，浏览器带弱校验器（W/）或多值列表时缓存整包 200——现按规范解析。
- **统计虚高**：st-chatu8 历史导入 `INSERT OR IGNORE` 不看实际写入行数、一律 `imported++`——主键冲突静默忽略后返回值虚高，现按 meta.changes 计数。
- **Agent 概览**：`/api/agent/project-overview` 直接 COUNT vibe/角色参考表但从不 ensure schema——恢复自旧备份的库上稳定 500，现先补齐表结构。
- **外链卫生**：灵感 `sourceUrl` 入库只接受 https，防止 `javascript:` 等 scheme 渲染为链接（纵深防御）。

### 修复:风格串列表并发刷新无守卫，loading 状态互相踩踏
- **根因**：`App.refreshData` 无并发保护——创建/删除风格串与 Agent 数据变更事件可同时触发多次刷新，先完成者的 finally 提前清掉后者的 loading，响应乱序时旧数据覆盖新数据。
- **修复**：刷新加请求代际守卫，过期响应的状态写入与 loading 复位一律丢弃。

### 性能:Pixiv"加入灵感库"改为转存 R2 资产，不再把原图 base64 常驻内存
- **根因**：收藏 Pixiv 图片时以多 MB 的 base64 dataURL 直接入库，而 App 层会全量缓存灵感列表（keep-alive 下常驻）——连续收藏几张原图后内存占用显著抬升，移动端更敏感。
- **修复**：与手工上传灵感走同一条 `/api/upload` 转存链路，库里只保存 R2 资产 URL；原图不再以 dataURL 形式进入数据库与内存缓存。

### 修复:历史批量删除无异常保护，失败后选中集与列表不一致
- **根因**：批量删除循环裸 `await` 无 try/catch——中途一条删除失败即产生未捕获异常，选中集不清理、列表不刷新、无错误提示；清理预览数量请求也无兜底。
- **修复**：批量删除加统一异常处理（失败时保留选中集便于重试并提示）；清理预览计数失败时回退为 0。

### 修复:Agent 服务不可用时面板卡在"正在加载对话"；生图确认异常导致服务端任务永久等待
- **初始化吞错**：打开面板时会话/模型初始化失败被静默吞掉——面板永远停在"正在加载对话…"、输入框禁用，无任何提示。现显示错误信息并提供「重试」按钮。
- **finalize 缺口**：Agent 触发生图后，若前端生图流程本身抛异常，确认结果不会回传服务端——任务永久等待 finalize。现补 catch，异常时回传失败终态。

### 修复:四个图库/弹窗的竞态守卫缺口（快速操作时数据互相覆盖）
- **AITag**：后台自动追加分页的每一页都会抢占全局加载序号，把在途的用户搜索结果静默作废——搜索"看起来没反应"。现改为追加循环只取一次序号、每页让位给用户加载；同时加载完成的 finally 不再被过期旧请求提前触发（ spinner 提前消失、追加闸门提前打开）。
- **Danbooru**：同款 finally 缺口修复——过期旧加载不再提前关掉新加载的 spinner。
- **Pixiv**：快速连点两幅作品时，先点作品的"看了又看"慢响应覆盖新作品推荐；登录等待轮询遇一次网络抖动即永久停止、1 秒间隔无在途去重。分别加代际守卫、连续失败容忍（15 次）与在途守卫。
- **Vibe 库**：搜索防抖窗口内快速输入时旧响应覆盖新结果，加载态互相踩踏——加请求代际守卫。

### 修复:Tag 词库更新先删后写，中途失败留下残缺词库
- **根因**：更新脚本先递归删除 `public/tag-data` 再开始写几百个分片文件，manifest 最后才写——生成阶段任何失败（磁盘满、进程被杀）都会让词库变成空目录或半成品且无 manifest，前端自动补全与画师/角色目录全挂，必须重新联网下载。
- **修复**：改为先写入 `public/tag-data.staging` 暂存目录，manifest 就绪后原子替换正式目录；失败路径清理暂存残留，现有词库始终完好。

### 修复:Linux/macOS 启动脚本功能残缺，与主编排器严重不一致
- **根因**：`local-server.sh` 自行直启 wrangler，缺少 media-gateway、局域网 PIN 绑定、Agent、Pixiv、st-chatu8 桥与 Tag 更新服务，且端口布局（单进程 3000）与 `local-server.mjs`（网关 3000 + worker 3001）冲突——Termux/macOS/Linux 用户按文档跑 `.sh` 得到的是功能残缺的服务。
- **修复**：`.sh` 改为薄启动器，保留 Termux 环境检测与 Node 检查后直接 `exec` 委托给 `local-server.mjs`，各平台行为完全一致。

### 修复:开启 NAI_WRANGLER_LOG=all 调试日志会导致服务启动失败
- **根因**：该模式直接跳过 stdout 消费——wrangler 写满 64KB 管道缓冲后阻塞假死；同时看门狗因始终收不到"有输出"标记，在 25 秒后把健康进程误判为代理黑洞杀掉重启一次，随后 180 秒超时报「核心页面服务启动超过 3 分钟」退出。
- **修复**：新增 fullWranglerLog 透传函数——完整输出仍然持续消费管道并推进看门狗标记，调试模式恢复正常可用。

### 修复:局域网 PIN 锁定到期后失败计数归零，4 位密码可被按天爆破
- **根因**：worker 与网关两处 PIN 限流都在触发 60 秒锁定时把失败计数清零——每轮锁定到期后攻击者又有完整的 5 次尝试，4 位 PIN（1 万空间）可被约 7200 次/天的持续尝试逐日击穿，而成功后获得的是 30 天有效会话。
- **修复**：失败计数跨锁定周期累计、仅在成功解锁时清零（worker 与网关同步修改）；正常用户锁满一分钟再输对即可通过，体验不变。

### 修复:空蒙版提交局部重绘/扩图会白耗 Anlas
- **根因**：提交前只校验底图尺寸与 Focused 选区，不检查蒙版是否有内容——在局部重绘模式未画任何笔迹、或扩图模式改了数字却没点「应用画布扩展」时，全透明蒙版照常发出。NAI 的 infill 语义"白=重绘"下等于不重绘，但仍按编辑请求计费。
- **修复**：提交前逐像素检查蒙版 alpha 通道，为空时拦截并在画布上方显示对应提示（重绘请先涂画区域 / 扩图请先应用画布扩展）。

### 修复:Agent 快速切换会话可能显示错误对话；中文输入法回车误发消息
- **会话竞态**：会话历史加载没有请求守卫，快速点击会话 A → B 时，A 的慢响应会覆盖 B 的消息列表——此后发送的消息以 B 的界面呈现 A 的上下文。现加加载代际计数，晚到的旧响应直接丢弃。
- **输入法 Enter**：Agent 输入框与 AITag 搜索框的回车触发均未排除中文输入法组字状态，选词回车会把未上屏的拼音串当消息发出/当关键词检索。现统一检查 `isComposing`（与 TagAutocompleteTextarea 的既有正确做法一致）。

### 修复:移动端两处悬浮层互相遮挡（画师历史抽屉被导航条压住、Agent 悬浮球挡生成按钮）
- **画师库「复制历史」抽屉**（z-40）低于移动端底部导航（z-50），导航条直接盖住抽屉底部的「清空历史」按钮且遮罩盖不住导航——可带着抽屉开着的状态切页。抽屉/遮罩提升到 z-[60]/z-[55]，打开期间正常覆盖导航。
- **Agent 悬浮球**（z-950）在实验室页（隐藏底部导航）可拖到与生成 FAB（z-900）同高的右下角，把生成按钮挡住。悬浮球垂直位置上限在实验室页收紧到视口 78%，保证永不与 FAB 重叠。

### 性能:历史与 Vibe 表结构自愈逻辑加进程级缓存，不再每个请求重跑整套 DDL
- **根因**：灵感表此前已加进程内标记避免重复 DDL，但 `ensureLocalHistorySchema`（1 CREATE TABLE + 8 ALTER + 3 INDEX + 一次全表 UPDATE）与 `ensureVibeSchema`/`ensureCharacterReferenceSchema` 漏掉了——每个历史翻页/加图请求都要重付约 12 条 DDL 往返与一次无索引全表扫描，ALTER 靠抛异常兜底在 workerd 中代价不低。
- **修复**：与灵感表同型——三个 ensure 函数各加进程级幂等标记，同一实例只在首个请求执行一次。

### 修复:隐私模式/存储配额满时修改设置导致整页崩溃
- **根因**：外观偏好与图片显示偏好的 `localStorage.setItem` 无异常保护，而外观偏好保存在 `useLayoutEffect`（渲染阶段）——Safari 隐私模式、锁定模式或配额满时 `setItem` 抛异常会击穿 React 树白屏，且每次改任意设置都会复现。同项目的其他偏好写入均有防护，唯独这两处遗漏。
- **修复**：两处写入加 try/catch 兜底——持久化失败只影响跨会话记忆，当前会话内的设置状态照常生效。

### 修复:.naiv4vibe 导入失败路径留下零编码脏数据
- **根因**：导入接口先写入 Vibe 资产行与原图/缩略图到 R2，再扫描编码；全部编码无效时对客户端返回 400，但库里已留下一个零编码的 Vibe 条目与孤儿文件，重试同一文件反而"成功"，掩盖首次失败。
- **修复**：改为先完整校验编码（参数范围、Base64 格式、字节长度）再落库——全新 Vibe 没有任何可用编码时立即 400，不产生任何写入。

### 修复:画师基准图数据损坏后该画师永久无法编辑（两处裸 JSON.parse）
- **根因**：画师保存路径直接 `JSON.parse` 数据库 `benchmarks` 列（同列的删除路径却有容错解析，防御策略不一致），列一旦损坏（旧版本写入/备份恢复）该画师每次保存都 500；基准图配置读取端点同样裸解析，settings 表值损坏后稳定 500。基准图数组内的非字符串元素也会让 `startsWith` 抛 TypeError。
- **修复**：保存路径改用与删除路径一致的 `parseStoredJson` 容错解析；基准图数组元素先做字符串归一再判断前缀；`/api/config/benchmarks` 读取加容错，损坏值按空配置返回。

### 修复:重存本地历史会把 st-chatu8 外链标记抹掉
- **根因**：`POST /api/local-history` 使用 `INSERT OR REPLACE`（整行删除重插），但列清单缺少 `external_source`/`external_id`——同 id 重传外部来源行时这两个字段被重置为 NULL，`localHistoryImageUrl` 随之指向不存在的 R2 对象。收藏字段有读回保留逻辑而外链字段没有。
- **修复**：INSERT 列清单补上两个外链字段，重存时优先取请求值、否则保留数据库已有值（与收藏保留逻辑同型）。

### 修复:流式生成中用户取消被前端识别为错误而非取消
- **根因**：网关流式端点把取消消息写为「已取消生成」，而前端排队状态机（与非流式端点）匹配的是「已取消排队」——用户在流式生成中主动取消后，队列状态以红色错误样式显示并停留 8 秒，而非安静的取消态。
- **修复**：统一网关流式与非流式路径的取消消息为「已取消排队」，与前端终态判定对齐。

### 修复:任一视图渲染崩溃导致整站白屏，新增顶层错误边界
- **根因**：全项目没有 ErrorBoundary，而 App 以 keep-alive 方式同时挂载最多 4 个重型图库视图与 2 个实验室实例——任何一个视图渲染抛错（如后端返回异常数据形状）都会卸载整棵组件树，只能手动刷新。
- **修复**：入口处新增顶层 ErrorBoundary，崩溃时显示带错误信息与「刷新页面」按钮的可恢复页面，本地数据不受影响。

### 修复:角色库/画师库清空搜索词后加载状态永久卡死
- **根因**：搜索防抖 effect 在搜索词为空时直接返回、不复位 loading；同时在途请求的完成回调会被先行递增的请求代际守卫拦下——输入字符后在防抖窗口内退格清空（中文输入法快速删词极易触发），加载横幅/搜索 spinner 便永久停留。
- **修复**：清空搜索词分支同步复位加载状态（`CharacterLibrary` 与 `ArtistLibrary` 同源修复）。

### 修复:手机端生成结果"下载/设为封面"零入口，平板生成后无可见反馈
- **根因**：实验室预览卡在 <lg 整体 `display:none`，下载与设为封面只存在于该卡片——手机与平板没有任何入口；且"生成完成后自动弹大图"用 767px 判断，与预览卡消失的 1024px 断点错位，平板（768–1023）生成完成后既无预览卡也不弹图，唯一反馈是右下角悬浮缩略图悄悄换图。
- **修复**：生成完成后的自动弹灯箱判定改为与布局断点一致的 <lg；大图灯箱左上角新增操作条——「下载」始终可用，「设为封面」在查看的正是当前生成图且为串所有者时显示（语义与桌面预览卡一致），手动上传封面仍保留在桌面预览卡。

### 修复:编辑模式切换的蒙版状态机三处竞态
- **蒙版跨模式残留**：切换实验室编辑模式（如局部重绘 → 扩图）时，Panel 会以"新模式 + 上一模式的蒙版数据"渲染一帧，旧蒙版被画进新模式画布并可能随生成请求发出。现于切模式前先清空蒙版态，再由各模式草稿异步恢复自己的蒙版。
- **扩图后撤销栈过期**：应用画布扩展后撤销/重做栈未清空，Ctrl+Z 会把旧尺寸快照按原坐标贴回扩大后的画布，把扩图白边错误恢复成"保留"语义。现在扩图应用时清空两栈。
- **Ctrl+Z 过期闭包**：键盘撤销/重做 effect 为空依赖，捕获的是挂载首帧的回调闭包（其中的编辑模式是挂载时的模式），撤销可能写进另一个模式的草稿。现改为经由 ref 始终调用最新一轮渲染的处理函数。

### 修复:局部重绘/扩图画布三套尺寸路径不同步，蒙版坐标与可见底图错位
- **根因**：编辑画布的底图 canvas 由 `max-h-[62vh]` 自行约束、蒙版/叠加 canvas 填满 aspect-ratio wrapper、wrapper 又被容器高度钳制——三者尺寸路径互不相同。视口偏矮（如竖图叠加参数面板把画布区压矮）时，蒙版坐标系与可见底图分离，笔刷落点系统性偏移且 Focused 选区框失准。
- **修复**：`ImageEditCanvas` 改为按容器实际可用空间（含 62vh 上限）用 ResizeObserver 精确计算唯一显示尺寸，wrapper 显式定宽高，底图/蒙版/叠加三张画布统一绝对定位填满同一盒子——坐标映射自洽、所见即所得；jsdom 等无 ResizeObserver 环境自动退化为窗口 resize 监听。

### 修复:封堵上传通道的存储型 XSS 与配额绕过
- **根因**：`/api/upload` 不校验文件大小，且 Content-Type 直接采信客户端声明（可存任意 `text/html`）；`/api/assets` 响应又缺 `X-Content-Type-Options: nosniff`——持有局域网会话的设备可上传 HTML/脚本内容并在应用同源执行，调用全部 `/api/*`（清历史、删库、改预算）。
- **修复**：上传仅接受 PNG/JPEG/WebP（按扩展名白名单推导 Content-Type，不再采信客户端声明），并加上与 base64 路径一致的 12MB 上限；`/api/assets` 响应补 `nosniff`，禁止浏览器嗅探 MIME。

### 修复:移除全局限 CORS 通配头，封堵恶意网页无认证读写本机 API 的通道
- **根因**：worker 所有响应（含回环直连）都携带 `Access-Control-Allow-Origin: *`，而回环 Host 本身免认证——本机浏览器访问任意恶意网页时，该网页的 JS 可直接 fetch `localhost:3000/api/*` 读取风格串/历史/灵感并增删改数据（drive-by CSRF）。同源单机应用本不需要任何 CORS 头。
- **修复**：删除 worker 全部 `Access-Control-Allow-*` 响应头；同源 SPA 不会发起预检，跨源预检因无 CORS 头必然失败。OPTIONS 分支保留并改为空 204。

### 修复:局域网设备发送非法 JSON 可令本地服务进程崩溃（未认证远程 DoS）
- **根因**：网关 `handleLanUnlock`、`handleLanPinUpdate` 与 `/api/generation-queue/cancel` 三处直接 `JSON.parse` 请求体且无异常捕获，调用点也无 try/catch 包裹——局域网内任意设备无需密码即可发送畸形 JSON 触发未捕获异常，Node 默认行为是整个进程退出，本地服务随之全站不可用。
- **修复**：新增 `readJsonBody` 安全解析助手（空 body 与非法 JSON 一律按空对象处理），替换三处裸解析；畸形 PIN 会正常走"密码不正确"路径并计入锁定计数。

### 修复:生成排队/上游响应超过 30 秒时连接被网关误杀，可能"已扣费却拿不到图"
- **根因**：网关读取请求体时设置的 30 秒超时实际作用于底层 socket 的空闲超时，body 读取完毕后并未解除——生成排队等待、NovelAI 上游生成、流式首帧到达前的任何超过 30 秒的静默期都会把连接销毁；非流式路径下上游已完成、Anlas 结算已执行，但图片无法送达客户端。
- **修复**：请求体读取完成后立即解除 socket 空闲超时（`setTimeout(0)`），慢速客户端发送 body 的防护保留不变。

### 功能:生成步数上限改为可关闭的设置开关
- **新增设置**：全局设置新增「生成步数锁定在免费额度内」开关，默认开启——步数输入框锁定在官方免费门槛内（不再写死 28，而是跟随官方运行时同步的 `freeMaxSteps`，官方调整门槛后自动更新）。
- **付费探索**：关闭开关后允许手动输入更高步数（NovelAI 硬上限 50 步），输入框旁显示「已解除上限」提示；超出免费门槛的步数仍由费用估算按实际步数计费并在生成前确认。
- **同步范围**：开关覆盖工坊编辑器与实验室全部四种模式（文生图/图生图/局部重绘/扩图）共用的参数面板，并补偏好持久化回归测试。

### 文档:README 增加适用范围声明：仅面向 NovelAI Opus 档位会员
- **范围澄清**：在 README「项目定位」处增加醒目说明——本项目的费用估算、免费额度判定、Opus 限额与免费门槛逻辑均按 Opus 档位设计，其他订阅档位（Paper / Tablet / Scroll）与第三方中转服务未做适配，非 Opus 档位下"免费"标识可能与实际扣费不符。
- 同时补上缺失的 2026-08-28 日期节标题，恢复按日期分节的格式。

## 2026-08-28

### 修复:手机端实验室导航死角：顶栏新增返回箭头
- **退出实验室有路了**：手机端进入生图实验室后，底部导航栏按工作台设计隐藏，而实验室顶栏此前只有四个模式切换、没有任何出口，用户会被困在实验室页面。现于模式导航左侧新增返回箭头（仅无侧边栏的窄屏显示，桌面/平板由侧边栏承担退出、不造重复入口），返回进入实验室之前的内容页（从历史进则回历史、从图库进则回图库），兜底回风格串列表；keep-alive 机制保证往返不丢任何状态。

### 修复:启动本地服务时快时慢/卡住数十秒到数分钟：短路 wrangler 启动期 npm 更新检查
- **根因**：wrangler 在打印启动横幅前会做一次 npm 更新检查，该检查（update-check 库）走原生 https、无视全部代理环境变量；registry 直连被网络黑洞时实测阻塞 36 秒起步，且失败不写缓存、下次启动继续阻塞。表现为启动窗口长时间停在「核心页面服务正在启动」，时快时慢全看更新检查缓存是否新鲜——缓存新鲜时秒开，过期后每次启动都被黑洞。
- **修复**：启动 wrangler 子进程时经 `npm_config_registry` 环境变量把 registry 一并短路到本地快速失败端口，更新检查毫秒级失败被 wrangler 静默跳过；原快速失败出站代理继续保留作为 TUN 网关黑洞的兜底。对照实验：修复前 Proxy 提示到横幅静默 36 秒，修复后横幅与 Ready 均在 1 秒内。

### 体验:手机端编辑器低频操作收进更多菜单，顶栏回归单行
- **工具行收进 ⋯ 底部动作面板**：手机端不再平铺一排无文字的图标按钮，模式导航行右侧新增 ⋯ 更多按钮，点开底部动作面板（复用全站 mobile-sheet，支持下滑或系统返回键关闭）——导入图片或 JSON、引用预设、图片反推 Tag、Tag 辅助（实时显示开/关状态）、重置实验室（红色危险项）、保存到库/保存修改（绿色主操作、不可保存时置灰）全部以带文字的大触控行呈现，可发现性与触控手感同步提升，并省出一整行垂直空间。
- **平板与桌面布局不变**：768px 以上仍为原有右对齐工具行，1024px 以上双栏顶栏完全不变；新增 ChainEditorHeader 断点语义与面板交互回归测试。

### 修复:手机端编辑器工具栏真正居中
- **auto 边距破坏居中修复**：上一版仅把工具栏改为 `justify-center`，但容器遗留的 `ml-auto` 在 grid 布局中会把按钮行收缩至内容宽度并钉在右侧，居中实际不生效；现将 auto 边距限定为桌面端专属（`lg:ml-auto`），手机端按钮行以整行宽度真正居中，桌面端保持右对齐不变。新增 ChainEditorHeader 回归测试锁死该断点语义，防止无前缀 `ml-auto` 再次混入移动端。

### 修复:手机端实验室编辑模式隐藏顶部大图预览并居中编辑器工具栏
- **编辑三模式移动端隐藏顶部预览**：图生图 / 局部重绘 / 扩图在手机端不再于顶部直接平铺大图预览区（含删除/清除/下载/历史切换浮层），改为与文生图页面完全一致的形态——仅保留底部浮动圆圈，点击即可查看当前预览图；圆圈在编辑模式下实时显示当前底图或最新生成结果，点开灯箱仍可左右切换历史。桌面端左右分栏布局完全不变。
- **编辑器工具栏移动端居中**：实验室与风格串/角色串编辑器顶部的导入、引用预设、图片反推、Tag 辅助、重置等按钮行在手机端由右对齐改为居中显示，消除窄屏下靠右堆挤的失调感；桌面端保持右对齐不变。

### 修复:修复手机端多处前端显示问题（10 轮全站检查）
- **移动端实验室生成错误可见**：文生图模式下移动端预览容器隐藏导致生成失败的错误提示不可见，现于移动端底部浮动生成按钮上方常驻错误提示条，生成失败原因一目了然。
- **Pixiv 移动端顶栏独立导航行**：窄屏下搜索框、五个导航按钮与操作按钮挤在一行互相挤压；现移动端将推荐/关注动态/我的收藏/排行榜/足迹独立为第二行横向滚动导航，搜索与操作按钮保持首行不换行。
- **画师配置弹窗参数窄屏降级单列**：实装测试配置的 Seed / Steps·Scale / 队列间隔三列参数在 375px 窄屏每列仅约百像素无法操作；现窄屏降级为单列堆叠，`sm` 起恢复三列。
- **画师库复制历史抽屉移动端全屏化**：固定 320px 右侧抽屉在窄屏占屏过宽且无安全区处理；现移动端全宽展示（限宽 320px）、顶部补齐刘海安全区。
- **弹窗高度统一改用 `dvh`**：批量导入、画师配置、复制预设、任务日志等弹窗由 `vh` 改为 `dvh`，修复移动端地址栏收起/展开时弹窗底部溢出被裁的问题。
### 功能:局域网访问密码可在设置中实时修改
- **设置页新增改密入口**：「数据与维护」分类新增局域网访问密码修改，电脑与已授权的手机均可修改；保存后立即生效，无需重启服务。
- **解锁校验与会话签发迁移到媒体网关**：手机访问改为由网关实时读取 `local-data/lan-access.json` 校验密码并签发 30 天会话 Cookie，签名格式与 Worker 端完全一致；保留连错 5 次锁定一分钟的防爆破策略，Worker 端启动快照仅作本机直连兜底。

### 修复:手机访问地址不再展示虚拟网卡
- **局域网地址列表过滤**：启动日志只展示真实可访问的局域网地址，跳过 WSL/Hyper-V、TUN（198.18.0.0/15 保留测试段）等虚拟网卡，手机访问地址一目了然。
### 修复:修复编辑页左上角返回按钮偶发点击无响应问题
- **返回导航调用修复**：修复 `handleReturnFromEditor` 返回跳转逻辑，补正函数调用并移除视图跳转外层不必要的 `startTransition` 包装，确保点击左上角 `<ArrowLeft>` 返回按钮时立即、同步触发视图状态切换，杜绝点击后无任何响应的问题。
### 修复:解决从编辑页返回列表时丢失浏览位置直接回到顶部的问题
- **容器隐藏滚动防护**：在 `useKeepAliveScrollRestore` 中增加视图激活与非零高度防护（`activeRef.current && root.clientHeight > 0`），彻底阻止列表容器在切换隐藏（`display: none`）瞬间由浏览器派发的 `scrollTop = 0` 虚假滚动事件冲掉内存中的真实位置缓存。
- **返回定位锚点联通**：在 `handleReturnFromEditor` 返回跳转时重新携带 `selectedId` 作为 `returnTargetId`，使列表按需提前补齐渲染批次（`visibleCount`），确保长列表在拥有完整可滚动高度的基础上精确恢复至离开前的像素级视口位置。
### 修复:解决点击 st-chatu8 同步画师串触发 TypeError 白屏崩溃问题并修复存量数据
- **根因修复与空值防御**：修复 st-chatu8 同步的风格串因缺失完整生成参数（`params: {}`）导致进入编辑器（`ChainEditor`）时 `params.width` 为 `undefined`，进而触发 `ChainEditorParams` 自定义尺寸区域 `params.width.toLocaleString()` 抛出运行时 TypeError 白屏崩溃的缺陷。
- **全链路参数兜底**：在桥接生成（`st-chatu8-bridge.mjs`）、Worker 接口（`settingsRoutes.ts`）、工作区状态（`labWorkspace.ts`）与参数编辑面板（`ChainEditorParams.tsx`）四层全量注入 `normalizeParams` 与安全链式访问，确保任意缺失或异常参数均能自愈回退到标准默认生成参数。
- **存量数据无感修复**：自动识别并修复本地数据库中存量的 30 个 st-chatu8 同步风格串，补齐标准生成参数，点击即可秒开进入工坊。
### 体验:Pixiv 顶栏改为搜索栏拉宽铺满+独立导航按钮，对齐 Danbooru 风格
- **顶栏单行化重构**：移除 Pixiv 顶栏的胶囊式 `SegmentedControl` 选项卡，改为与 Danbooru 一致的布局——搜索栏 `flex-1` 自适应拉宽铺满，推荐 / 关注动态 / 我的收藏 / 排行榜 / 足迹 制成独立等高按钮依次排在搜索框之后，激活项实心高亮，消除中间空白与挤压感。
- **交互一致**：保持原有切换语义（含足迹视图切换、画师上下文"返回推荐"），窄屏下按钮组支持横向滚动。
### 修复:Tag 补全弹窗改为渲染在页面最顶层并彻底消除被遮挡问题
- **弹窗层级全局最高**：将实验室/编辑器所有 Tag 补全下拉框从 `absolute` 容器内定位改为 **React Portal 渲染到 `document.body`**，使用 `position: fixed` + `z-index: 9999`（页面最高层级），彻底解决弹窗被后续模块卡片、`<details>` 容器 `overflow-hidden` 或其他元素遮挡导致"输入了却看不到候选"的问题。
- **随输入框实时对齐**：弹窗位置基于输入框 `getBoundingClientRect()` 动态计算（空间不足自动向上弹出），并在窗口 resize、滚动（捕获阶段）时跟随输入框实时刷新，任何滚动容器内都不会被裁切。
- **中文角色联想提速**：聚焦输入框时即预热角色搜索倒排记录文件（数 MB），首次中文角色名输入即可秒出补全，无需等待。
### 体验:实验室输入框支持中文搜角色、角色库自定义卡片增加直接编辑入口并提速封面枚举

- **实验室中文搜角色**：重构 `searchTagDictionary` 检索流，中文输入时自动并发调取角色库全文倒排索引（`searchCharacterDictionary`），支持拼音、中文别名与跨词联想，与角色库完全对齐，并优先将角色 Tag 候选置顶。
- **自定义角色卡片交互增强**：在角色库的自定义角色卡片右上角新增快捷 `[✏️ 编辑]` 悬浮按钮，并在底部直观展示完整 Prompt/描述文本与文字编辑入口，点击直接进入还原编辑器进行调整。
- **角色封面并发加载加速**：优化 `DanbooruCover` 并发枚举管道，将并发数适度提升至 5、启动间隔压缩至 60ms，且角色单卡首屏采样数优化至 60 张，显著减少初次搜索生僻角色时的转圈等待时间。

### 修复:解决 Danbooru 全局高分榜与收藏榜数据库查询 500 超时卡死问题

- **无缝路由至官方精选接口**：定位并解决 Danbooru 官方 API 在「无关键词全站大库」下直接执行 `order:score` / `order:favcount` 必然触发官方数据库超时（500 Timeout）导致转圈卡死的缺陷。现在无特定检索词时自动路由至 Danbooru 官方专用的 `/explore/posts/popular` 精选榜单接口（高分榜对应月榜、收藏榜对应周榜），有关键词时（如 `frieren order:score`）继续走带索引的高速检索，彻底消除超时卡死并实现秒级极速响应。

### 体验:收敛 Danbooru 图库顶栏为单行下拉筛选并修复多维过滤生效

- **顶栏单行化**：移除 Danbooru 图库冗余的第二行平铺胶囊筛选栏，将「排序」、「评级」、「画幅比例」与「仅单人」全部收敛至顶栏首行标准的 `<select>` 下拉框与切换按钮，与角色库、画师库等其他图库款式完全对齐，消除纵向空间浪费。
- **多维筛选即时生效**：修复 Danbooru 匿名检索 2-Tag 上限导致的多维筛选被上游拒绝或失效问题；在请求参数安全并入的同时辅以客户端本地即时过滤，确保在任何搜索词下切换评级（G/S/Q/E）、画幅比例（竖屏/横屏/方图）与单人过滤都能 100% 即时生效并正确联动。
- **移动端体验同步**：移动端补充抽屉式筛选弹窗，全设备手感一致。

### 修复:编辑页返回列表恢复浏览位置并在离开时自动补全风格串封面

- **返回保持浏览位置**：从风格串/角色串编辑页点击左上角返回箭头时，不再把刚编辑的卡片滚回视口中央，而是恢复离开列表前的浏览位置（与侧边栏切换的滚动保持行为一致）。
- **离开自动补封面**：风格串未设置封面时，以任意方式离开编辑界面（点返回箭头、侧边栏切换页面、点风格串图标回列表等）都会自动取当前可见图片——优先当前切换到的历史图、否则最新生成图——上传设为封面；已有封面或非风格串时不动，失败静默不阻塞返回；通过保存按钮已设过封面时不重复上传。

### 修复:keep-alive 图库页面切换后恢复滚动位置

- **滚动位置保持**：修复侧边栏切换页面时图库列表总是跳回顶部的痛点。新增通用 `useKeepAliveScrollRestore` hook，在滚动时持续记录位置，视图重新激活（从 `display:none` 恢复）时自动恢复；内容异步加载导致高度不足时按帧追赶恢复，1.2s 内达标即停。已接入风格串、角色库、画师库、AITag、Danbooru、Pixiv、灵感库、历史记录全部 8 个 keep-alive 图库视图。
- **详情返回优先级**：从编辑详情返回列表（`returnTargetId` 场景）时跳过缓存恢复，交由原有 `useRestoreListAnchor` 精确定位目标卡片，两者互不冲突。

### 体验:画师库多选栏对齐居中悬浮胶囊并为角色库增配多角色槽位分配导入

- **槽位拖拽排序**：角色库多角色槽位面板支持直接按住拖拽（抓手光标）调整槽位顺序，同时保留原有 ↑ / ↓ 按钮微调，长列表下调整更顺手。

- **画师库对齐角色库**：将 `ArtistLibrary` 底部通栏大底栏彻底重构为与 `CharacterLibrary` 一致的居中悬浮毛玻璃胶囊 Dock（`已选 N 位画师` ｜ `清空` ｜ `复制全部` ｜ `导入实验室`），点击已选数量可展开浮层微调权重，并补齐一键将画师组合送往实验室能力。
- **角色库多角色槽位管理**：角色库底部悬浮 Dock 新增槽位可视化面板，支持一键查看、移除与使用 ↑/↓ 上下调整角色的槽位序号 (1..N)。
- **智能多角色槽位导入**：点击「导入实验室」时，自动以结构化 `characters: CharacterParams[]` 装载各角色的独立提示词与负面词，并根据选中数量自动均匀计算默认站位坐标（单人居中 0.5，多人 0.2~0.8 水平分布），直接点亮实验室多角色槽位。

### 优化:规范角色库来源筛选下拉文案并为卡片增加来源标记

- **文案去歧义**：将角色库顶栏来源筛选下拉框与移动端筛选弹窗中的「我的自定义 (N)」规范为纯粹维度分类「自定义角色」，消除动态总数拼接造成的选项多选误解。
- **卡片来源打标**：为角色卡片标题右侧增加「Tag 词库」与「自定义」来源徽标，在全部角色混合浏览时清晰传达数据来源。

## 2026-08-27

### 体验:画师库与角色库顶栏搜索框自适应铺满并右移控制组

- **布局优化**：将角色库（`CharacterLibrary`）与画师库（`ArtistLibrary`）顶栏搜索框调整为 `flex-1` 自适应拉长铺满，搜索框右侧的筛选/排序/抽卡与操作按钮成组平滑右移贴合，消除中间大面积空白。

### 重构:清理角色库与画师库所有显示设置关联死代码

- **死代码清理**：彻底清理画师库中不再可达的 `layoutMode`（展开列表视图与槽位排队逻辑，缩减逾 130 行）、`listImgWidth`、`gridCols` 自定义状态，以及角色库中的 `gridColumns` 自定义状态与冗余图标引用，统一使用标准自适应网格。

### 体验:移除角色库与画师库顶栏冗余的显示设置按钮

- **界面精简**：移除角色库（`CharacterLibrary`）与画师库（`ArtistLibrary`）顶栏爱心左侧的【显示设置】按钮及其气泡弹窗，进一步精简顶栏控件密度，保持视觉专注。

### 修复:修复画师库控制栏与列表布局 JSX 闭合问题

- **语法修复**：修复 `ArtistLibrary` 顶栏抽卡设置弹窗、显示设置与展开列表视图中的 JSX 标签闭合错误，确保 `build:local` 编译顺利通过。

### 体验:角色库范围筛选改为标准下拉框并去重收藏入口

- **控件统一与去重**：将角色库（`CharacterLibrary`）顶栏的范围选项卡替换为与旁边排序下拉框完全一致的 `<select>` 下拉筛选框（全部角色 / 角色 Tag / 我的自定义），同时移除下拉框中冗余的“收藏”项，由右侧独立的 `[♡ 只看收藏]` 图标按钮统一承载。

### 体验:角色库与画师库顶栏款式镜像对齐与收藏能力统一

- **顶栏空间与肌肉记忆统一**：全面统一角色库（`CharacterLibrary`）与画师库（`ArtistLibrary`）的桌面端顶栏三段式布局：左侧标准搜索框锚点（`md:w-64 lg:w-72`）、中间「排序下拉 + 🎲 随机抽卡 ▾」组合操作、右侧「🎛️ 显示设置 + 💖 只看收藏 + 🔄 刷新 + 🖼️+ 反推」。
- **角色库独立收藏按钮**：为角色库顶栏右侧新增全站统一的 `[♡ 只看收藏]` 高亮图标按钮，与画师库及其他图库保持完全一致的收藏过滤手感。
- **画师库冗余管理入口精简**：移除画师库顶栏中历史遗留的批量基准跑图队列药丸与复杂二级菜单，使画师库回归纯粹安静的“选 Tag 送实验室”核心心流。

### 修复:恢复 AITag 画廊顶栏桌面端「筛选」按钮

- **顶栏控件完整性**：恢复 `AitagGallery` 顶栏中意外丢失的桌面端「筛选」触发按钮（`ToolbarButton`），确保可以正常唤起包含 Prompt 检索、缓存状态、最新/月榜排序及模型版本选择的筛选浮层。

### 修复:画师库配置弹窗（ArtistLibraryConfig）内部 DOM 容器闭合缺陷

- **构建与语法修复**：修复 `ArtistLibraryConfig` 弹窗在添加遮罩点击监听时意外遗漏内部卡片 `<div>` 开标签导致的 esbuild JSX 构建语法解析异常，保障 Vite 生产构建与本地服务启动畅通。

### 优化:角色卡片外壳圆角与多选聚焦环对齐设计系统（审查阶段三）

- **卡片外壳对齐**：将 `CharacterLibrary` 中的角色卡片外壳圆角从 `rounded-lg` 统一升级为 `DesignSystem` 规范的 `rounded-2xl`，背景与边框统一至 `dark:bg-gray-900` 与 `dark:border-gray-800`，选中光晕统一为 `border-indigo-500 ring-2 ring-indigo-500/20`，消除跨画廊卡片质感差异。

### 优化:生图实验室参数调优表单视觉与聚焦光晕系统化收敛（审查阶段二）

- **参数表单规范化**：全面升级生图实验室（`ChainEditorParams`）的生成模型下拉框、图片尺寸预设与自定义宽高输入框、采样器、步数与随机种子输入框为设计系统标准的 `rounded-xl` 圆角，并补充统一的 `focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20` 键盘与鼠标聚焦光晕，彻底消除旧版 4px 细碎生硬输入框风格。

### 优化:全站弹窗（Modal）ESC 键盘监听与遮罩点击关闭交互闭环（审查阶段一）

- **弹窗关闭交互契约**：为预设引用弹窗（`ChainEditorPresetModal`）、保存类型分支弹窗（`ChainEditorForkModal`）、文件夹批量导入弹窗（`FolderBatchImportModal`）、图片反推面板（`ImageTaggerPanel`）、画师库配置弹窗（`ArtistLibraryConfig`）与词库更新弹窗（`TagDictionaryUpdater`）补齐全量 `Escape` 按键监听与背景遮罩点击自动收起，实现与原生桌面一致的弹窗交互闭环。

### 优化:全站画廊与资料库顶栏左上角搜索框统一锚定（Top-Left Search Anchor）

- **全站左上角第一定位统一**：将角色库与 Pixiv 画廊中原本排在最左侧的分段选项卡（`SegmentedControl`）移至搜索框右侧，使全站所有 7 个画廊页面（风格串、角色库、画师库、Pixiv、Danbooru、AITag、灵感库）的最左上角（x=0）统一绝对锚定为标准搜索框，彻底建立跨页面一致的搜索肌肉记忆。

### 重构:全局画廊与资料库顶栏空间网格与搜索交互深度归一化

- **搜索与空间流收敛**：移除 Pixiv、AITag、Danbooru 顶栏中突兀的多余主色「搜索」按钮（统一支持回车直接检索），统一搜索框自适应拉伸契约（`flex-1 min-w-[12rem]`），彻底消除风格串库等页面的巨大空白断层；
- **全站工具与主动作对齐**：全量对齐所有画廊「左侧定位/范围 → 中部业务筛选/抽卡 → 右侧固定工具与主动作」的标准三段式物理空间契约。

### 修复:风格与角色串列表标签筛选弹层居中对齐锚定

- **气泡居中锚定**：将 `ChainList` 顶栏「标签筛选」展开面板从单侧贴右（`right-0`）纠偏为相对于触发按钮水平居中锚定（`left-1/2 -translate-x-1/2`），消除大尺寸弹层向左侧严重偏斜延伸的不协调感。

### 优化:自检轮次三 —— 暗色模式对比度与分段控制器边框契约收敛

- **边框对比度强化**：为 `DesignSystem` 的分段控制器 `SegmentedControl`、过滤胶囊 `FilterPill` 与实验室模式切换栏 `GenerationModeNav` 统一补充高精度浅深色双态边框（`border-gray-200/60 dark:border-gray-800/80`），彻底消除暗色主题与高对比度场景下控件与背景混色融合的视觉缺陷。

### 优化:自检轮次二 —— 统一各模块顶栏下拉气泡与浮动菜单的点击外部自动关闭（Click-Outside Dismiss）

- **弹层点击外部关闭契约**：为角色库、画师库、串列表、灵感库与 AITag 画廊的抽卡设置、显示设置、更多工具与高级标签筛选 popover 全面补充全局透明点击遮罩（`fixed inset-0`），实现类似原生桌面应用的即点即合交互体验。

### 优化:自检轮次一 —— 移动端顶栏纵向对齐与灵感侧栏图标选择器规范化

- **移动端顶栏纵向对齐**：优化 `AitagGallery` 移动端搜索顶栏为 `w-full min-w-0 items-center`，移除状态圆点多余的硬编码偏移，保证在各种视口宽度下搜索条、状态灯与刷新按钮垂直居中；
- **灵感分类图标尺寸穿透**：将 `InspirationShared` 中的 `CollectionButton` SVG 选择器同步升级为 `[&_svg]` 后代选择器，确保侧栏分类图标在暗色与选中态下稳定渲染 16px。

### 修复:全面统一按钮内部图标尺寸（严格限定 16px / h-4 w-4）

- **CSS 后代选择器穿透**：将 `DesignSystem.tsx` 中 `IconButton`、`ToolbarButton`、`ToolbarLink` 的直接子选择器 `[&>svg]` 升级为全局后代选择器 `[&_svg]:h-4 [&_svg]:w-4`，彻底解决图标被 `span` 或角标包裹时失效回退到 Lucide 默认 24px 导致图标大小不一的问题；
- **清理散装硬编码尺寸**：消除各顶栏组件中残留的 `h-5 w-5` / `h-[18px]` 尺寸硬编码，全站按钮内图标严格统一为 16px 标准尺寸。

### 修复:恢复实验室生图模式切换栏与左侧调参面板的桌面端对齐契约

- **空间对齐纠偏**：修正 `ChainEditorHeader` 的桌面端双列布局（`lg:grid-cols-2`），将「文生图/图生图/局部重绘/扩图」模式切换器精准锁定并对齐在左侧 50% 调参编辑面板正上方，右侧操作工具栏恢复独立右对齐。

### 修复:wrangler 启动偶发卡顿 —— 零输出看门狗 + 慢启动不误杀 + 注入 ALL_PROXY

- 现象:启动时窗口长时间停在「核心页面服务正在启动」且 wrangler 无输出(代理出口黑洞时最长 130 秒,或慢启动拖到 60~80 秒才就绪);
- 看门狗:wranger 启动 25 秒仍然零输出(黑洞特征)时自动杀掉并重启一次,不再无限静默;已修复两个自伤 bug —— 任意一行输出(含 Proxy 提示)即视为进程活着,避免误杀慢启动;被淘汰实例的 exit 事件静默,避免误退出启动器;
- 代理全覆盖:向 wrangler 同时注入 HTTPS_PROXY/HTTP_PROXY/ALL_PROXY 指向本地空端口,统一短路出站检查;
- 实测:慢启动(86 秒)正常等到就绪且未误杀;页面与状态接口 200。

### 架构与交互:多选操作栏悬浮胶囊化与角色参考库交互收敛

- **底部悬浮多选操作栏（Floating Action Dock）**：角色库多选批量操作栏升级为居中悬浮玻璃拟态胶囊栏（`shadow-2xl`、`rounded-2xl`、平滑升降动画与 `ToolbarButton` 统一动作），不再产生全屏贴底生硬挤压；
- **生图历史多选工具栏精细化**：生成历史桌面端多选操作栏升级为统一圆角、层级分割线与高对比操作按钮；
- **角色参考库对话框交互收敛**：角色参考管理弹层中的资料库/已归档范围筛选切换至标准 `SegmentedControl`，统一动作按钮触控与对齐规范。

### 架构与设计系统:收敛全站二级选项卡与过滤胶囊（SegmentedControl & FilterPill）

- **抽象核心设计系统组件**：在 `DesignSystem.tsx` 中正式沉淀分段选择器 `SegmentedControl` 与过滤胶囊 `FilterPill`，统一触控尺寸、圆角契约（`rounded-xl`/`rounded-lg`）、暗色对比度与 Badge 徽标规范；
- **全站画廊二级导航收敛**：
  - `CharacterLibrary`：角色范围筛选（全部 / 角色 Tag / 我的自定义 / 收藏）接入 `SegmentedControl`；
  - `PixivGallery`：主 Feed 选项卡接入 `SegmentedControl`，排行榜子模式与搜索排序/收藏门槛全量切换至 `FilterPill`；
  - `DanbooruGallery`：排序、评级、画幅比例与单人筛选全量收敛至 `FilterPill`。

### 架构与体验:角色库抽卡升级为 Split-Button 与全站探索状态横幅标准化

- **抽卡控件标准统一**：角色库抽卡升级为与画师库一致的 Split Button（`[Dice5 随机抽卡/再抽一批] + [ChevronDown 抽卡范围与数量设置]`），消除顶栏动态插塞返回按钮导致的右侧布局跳动；
- **纯视图设置与业务规则解耦**：角色库原杂烩设置拆分为跟随 Split Button 的「抽卡设置」与跟随 `<SlidersHorizontal>` 的纯「显示设置（每行列数调节）」；
- **全站画廊 Active State Banner**：新增并引入 `GalleryActiveStateBanner`，在角色库与画师库处于抽卡探索态时，在网格顶部渲染吸顶指示横幅（支持抽取数量反馈、再抽一批与返回目录）。

### 体验优化:生成历史顶栏管理按钮与清理图标语义纠偏

- **消除过度警示**：将生成历史顶栏桌面端红色边框的高亮管理按钮改为标准中性色 `ToolbarButton` 下拉菜单，保持视觉平静；
- **图标语义准确化**：移动端历史管理与按数量清理子项废除 `<SlidersHorizontal>`（视图调节图标），改用 `<ListChecks>` 与 `<Layers>` 精准表达数据批量管理与层级保留。

### 架构与体验:生图实验室顶层命令栏对齐设计系统契约（WorkspaceToolbar）

- **统一顶栏网格与尺寸**：生图实验室顶栏重构接入 `WorkspaceToolbar`，废除自定义双列 grid，左右分区清晰规范；
- **基础按钮规范归一**：将全部散装硬编码按钮（导入、预设、反推、Tag辅助、重置、Fork、保存）收敛至 DesignSystem 标准 `IconButton` 与 `ToolbarButton`，严格统一至 `h-10 rounded-xl` 规格；
- **模式导航返回规范**：对齐 `ChainEditorModeHeader` 返回与编辑按钮至标准 `IconButton` 尺寸。

### 架构与体验:全页面顶栏空间网格与操作区布局统一契约（Top Bar Contract）

- **统一 3+1 空间结构**：在风格串、角色库、画师库、AITag、Danbooru、Pixiv、灵感库、生成历史 8 个工作区全量对齐 Zone A (搜索/视图) / Zone B (过滤/状态) / Zone C (系统动作与主操作) / Zone D (探索型次级多维筛选)；
- **操作区固定肌肉记忆**：全页面 Zone C 统一固定顺序为 `[页面设置/更多]` → `[刷新]` → `[WD 1.4 反推]` → `[Primary CTA / 新建]`，无论切换到哪个页面，刷新与反推位置恒定，主操作恒居最右；
- **补齐缺失功能**：为角色库补齐桌面端快捷刷新，为 Pixiv 图库补齐顶栏 WD 1.4 反推入口；
- **优化搜索与过滤分区**：AITag 搜索按钮与输入框紧凑成组，生成历史总数 Badge 前置到过滤区，提升视觉节奏感。

### 优化:全局控件与交互设计语言一致性对齐与清理

- **下拉选择框标准规范**：统一画师库与角色库的 `<select>` 下拉筛选框至 `h-10 rounded-xl`，统一边框、字体与聚焦环样式，完全适配动态圆角调节；
- **收藏高亮色收敛**：统一风格串与画师库的收藏筛选激活态为 `tone="favorite"`（玫瑰红 / Rose 系列），消除黄/紫/红多种混用；
- **浮层弹窗圆角规范**：统一角色库设置与生成历史管理菜单浮层为 `rounded-2xl` 现代卡片风格；
- **清理冗余资源**：清理 DanbooruGallery 中残留的未引用图标。

### 修复:启动器回归 —— 恢复网关初始化计时变量(gatewayStartedAt is not defined)

- 上一提交(网关初始化提示与超时保护)替换时误删 `const gatewayStartedAt = Date.now();`,导致启动在「图片网关初始化中…」后立即报错退出;
- 已恢复声明,实测启动 2.2 秒全就绪,页面与状态接口 200。

### 修复:启动偶发卡住无反馈 —— 图片网关初始化可见化与 90 秒超时保护

- 现象:偶发启动时窗口停留在「核心页面服务已就绪」后长时间无新输出(wrangler/workerd 启动慢至 40 秒、网关初始化数分钟),看起来像卡死;
- 排查:对网关五步初始化(缓存/Agent/Pixiv/桥接/恢复)逐点计时,实测每步 <100ms、总 0.3s,卡顿为偶发环境因素(系统繁忙/磁盘/代理出口),无法稳定复现;
- 加固:启动器在网关初始化阶段打印「图片网关初始化中…」,并加 90 秒总超时 —— 再次遇到偶发卡顿会明确报错退出,不再无限静默;核心服务等待上限(180 秒)与分阶段提示保持不变。

### 修复:Pixiv「我的收藏」列表 Invalid request.—— user_id 必须为账号真实数字 ID

- 根因:app-api `/v1/user/bookmarks/illust` 拒绝 `user_id=me` 与缺省参数,必须传当前账号的数字 ID;此前进代码写死 `'me'` 且未持久化用户 ID,进入「我的收藏」即返回 400「Invalid request.」(收藏/取消按钮不受影响,实测正常);
- 修复:OAuth 刷新响应原带 `user.id`,现在提取并加密持久化;收藏 Feed 自动携带真实数字 ID(旧令牌首次使用自动刷新一次补齐);
- 实测:网关返回 30 条收藏,翻页、收藏/取消回归正常。

### 修复:Pixiv 收藏失败诊断与错误文案(Invalid request. 场景)

- 网关直连实测收藏/取消均正常,未复现错误;为定位真实失败场景,收藏与取消失败时增加诊断日志(记录 illustId、上游状态码、错误码与原文,只进后台日志不携带令牌);
- 前端把 Pixiv 上游 `Invalid request.` 等原文映射为可理解提示(「作品可能已失效或状态已变化,请刷新后重试」);
- 提升 TypeScript lib 至 ES2024(当前运行环境均支持,顺带满足新代码 API 类型)。

### 移除:Danbooru 抽卡漫游功能(上游 order:random 不稳定,产品决定移除)

- 移除 Danbooru 图库「抽卡漫游」按钮与「随机」排序项,以及服务层 `order:random` 查询组装(此前该查询在 Danbooru 端频繁数据库超时,重试与降级只能缓解不能根治);
- worker 保留 `order:random` 手动输入兼容(page=1 上游限制)与通用超时重试(上游 500 time-out 与网络超时自动重试,对普通查询同样生效);
- 画师库的画师「抽卡」(随机画师组合)功能不受影响,继续保留。

### 修复：官方常量同步临时失效（琥珀色圆点）—— 同步改走网关代理分流,不再受 TUN 出口抖动黑洞

- 现象：侧栏 Opus 限额行出现琥珀色圆点（同步 health=false,`imagesPerPercent` 等部分提取项 miss);
- 排查结论：不是代码改动或提取器失效 —— 联网自检在干净网络下全绿（8/8 项命中,含 `imagesPerPercent: 17.3`）;根因是官方常量同步此前用 Node 直连抓取 43 个官方 chunk,在你的 TUN 代理出口抖动时个别 chunk 超时,产生"部分提取"(partial)并被健康标记;
- 修复：`initNaiRuntimeSync` 改走网关代理分流（`remoteFetch`,与订阅接口同一路由、经本机真实代理端口）;配合既有失败 5 分钟自动重试,同步恢复稳定;实机验证 health 恢复 `ok:true`;
- 验证：`npm run test:gateway` 135/135、`npm run test:live-sync` 全部提取命中。

### 新增：设置「数据与维护」新增本地数据备份与历史备份浏览功能

- **一键异步完整备份**：在设置「数据与维护」中新增数据备份控制台，一键将包含 D1 数据库、R2 原图、历史记录、配置与密钥的 `local-data` 目录完整备份至指定目录（默认 `D:\NaiPromptManager-Backups`）；
- **实时进度反馈与单飞保护**：备份过程提供包含已复制文件数、总字节数、百分比与当前处理文件的动态进度条，且具备单飞互斥锁，防止并发重复备份；
- **历史备份扫描与唤起资源管理器**：自动扫描备份目标目录中的历史备份（无缝兼容识别此前手动备份的文件夹与 ZIP 归档），显示备份时间、容量与文件数，并支持在操作系统文件资源管理器中直接定位打开。

### 修复:启动窗口日志静音 —— 过滤高频请求日志,弃用会拖慢启动的 --log-level

- 启动窗口不再被 `[wrangler:info] GET /api/...` 请求日志刷屏(历史缩略图预热、浏览器轮询每行都打印),保留 wrangler 横幅、`Ready on` 与服务错误输出;
- 实测证明 `wrangler pages dev --log-level warn` 会把启动从 2.2 秒拖慢到 56 秒(25 倍回归),该方案已弃用;改为对子进程 stdout 做逐行过滤,启动速度不受影响;
- 需要完整日志排查时,启动器支持环境变量 `NAI_WRANGLER_LOG=all` 恢复全部输出。

### 维护：标注数据边界与 local-data 内部构成（防误删红线）

- `AGENTS.md` 新增「数据边界（保护区，禁止触碰）」强制节：`local-data/` 全量禁止删除/改名/移动，`wrangler.toml` 的 `database_id` 明确为本地 D1 存储键（不是云端残留），并规定判断“上游遗留”时必须区分数据层与代码层；
- `README.md` 存储边界章节补充 `local-data` 内部构成清单（每项可再生成性）与 database_id 警告；
- `.gitignore` 为 local-data（不可再生）与 local-cache（可再生成）补充性质注释。

### 修复：恢复 wrangler.toml 的 D1 database_id，修正“启动后数据消失”事故

- 事故原因：前一次清理把 `wrangler.toml` 的 `[[d1_databases]] database_id` 当作云端残留删除，但该 ID 实际是本地 `--persist-to` 存储键的一部分（f(database_name + database_id) 决定加载哪个 SQLite 文件）——ID 移除后本地模式改加载全新的空库，界面表现为风格串、历史、灵感全部消失；
- 真实数据从未受损：`local-data/v3/d1/.../d3e11673….sqlite`（270MB）原封未动，恢复 database_id 后立即重新加载，实测 chains 243 / artists 2 / inspirations 36 / history 8,924 与清理前完全一致；
- 已删除误生成的空库文件，并在 wrangler.toml 标注该 ID 不可移除的原因；启动闪回归正常。

### 清理：移除上游多用户与云端部署遗留（quota 列、sessions 表、角色策略、管理路由死代码）

- INIT_SQL 移除无任何读写的 `sessions` 表,以及 `users` 表的 `storage_usage / last_login / max_storage` 配额列;旧库已有列不受影响(CREATE IF NOT EXISTS + 幂等 ALTER),新库不再建死表;
- 删除全部不可达的 `/api/admin/stats`、`/api/admin/logs`、`/api/admin/clear-logs`、`/api/admin/guest-setting` 路由及 access_logs 建表辅助函数(这些路径已在个人模式下被 410 拦截,永不触发);
- 移除 `ROLE_POLICY` 角色策略常量与个人模式下恒真的权限检查(画师库管理、上传存储配额),上传路径不再写无意义的 `storage_usage` 记账;
- `/api/auth/me` 与前端 `User` 类型同步收窄,仅保留 `id / username / role`；`schema.sql` 参考快照同步更新;
- 补充一条关键约定:本地 `wrangler pages dev` 直接使用 `dist/_worker.js`(不编译 worker 源码),改动 worker 代码后必须重新执行 `npm run build:worker` 才能生效(已固化到本次验证流程)。

### 修复：本地启动偶发卡死 1~2 分钟 —— wrangler 启动期外连检查被失效的系统代理黑洞

- 根因：系统代理指向 Clash/mihomo TUN 网关（198.18.0.0/15 保留网段）的机器上，代理出口异常时 wrangler 启动时的外连版本检查会被黑洞挂起约两分钟，启动窗口长时间停在“核心页面服务正在启动”且无任何输出，超时后一切正常；
- 启动器现在给 wrangler 进程注入指向本地空端口的快速失败代理，强制启动期外连检查毫秒级跳过：页面服务实测 1.9 秒完整就绪，不再受代理软件健康状态影响（本地 pages dev 不需要出站网络）；
- 图片网关出站代理同步优化：系统代理指向 TUN 网关时自动改用本机真实代理端口（Clash Verge / mihomo 等常见端口），AITag / Pixiv 等远程图片请求不再被黑洞拖慢。

### 性能：本地启动提速 —— 历史缩略图预热让行、静态资源网关直出、清理 Wrangler 临时目录

- 历史缩略图后台预热（启动时逐页扫描数千条历史记录）不再在服务就绪瞬间开跑，改为延迟 35 秒后再启动，并在用户浏览时自动让行：缩略图并发槽与 D1 查询优先服务真实请求，页面首屏 API 总耗时实测从约 33 秒降至 0.24 秒，图片不再排队 2 秒+；
- 前端静态资源（页面、JS/CSS、Tag 词库）改由本地图片网关直接从 dist/ 提供，不再逐请求绕经 workerd，页面加载更快且不占用 Worker 请求槽；
- 启动器每次全新启动前自动清理超过 24 小时未使用的 `.wrangler/tmp` 临时目录（实测一次清理近 930 个目录、约 200 MB），避免长期使用磁盘膨胀。

### 修复：Pixiv 收藏 400 状态平滑兼容、移除顶栏冗余搜索 Tab、修复 Danbooru 抽卡漫游 500 报错与高级搜索符号支持

- **Pixiv 收藏与顶栏交互修复**：
  - 修复 Pixiv 收藏请求头缺少 App 身份标识以及对已收藏作品重复点赞返回 400 报错的问题，自动识别并平滑视为收藏成功；
  - 移除 Pixiv 顶栏冗余的「搜索」Tab 按钮，保留右侧全局搜索框与回车直达体验，界面更简洁明了；
- **Danbooru 抽卡漫游与语法增强**：
  - 修复 Danbooru 官方 API 在 `order:random` 模式下禁止携带 `page > 1` 导致上游抛出 500 错误的问题，强制 `order:random` 模式锁定 `page=1` 并禁用 HTTP 缓存，实现每次点击必出全新随机作品；
  - 放宽 Danbooru 查询符号白名单，全面支持 `<`、`>`、`=`、`~`、`*` 等高级检索语法（如 `ratio:<0.8`、`score:>50`）。

### 修复：画廊独立审计缺陷修复：足迹翻页语义对齐、存储异常内存态同步、随机抽卡抖动与画师直达守卫

- **足迹回溯体验修复**：
  - 修复足迹中多页 Pixiv 作品构造时可用页数与实际单图不一致导致详情侧栏「下一页」静默失效的问题，对齐真实页数；
  - 清空足迹时同步重置选中的历史作品状态；
- **存储与状态机优化**：
  - 修复 LocalStorage 超限异常触发截断时未同步更新内存态的问题，确保内存与持久化存储完全一致；
  - Danbooru 处于随机排序时点击「抽卡漫游」自动增加随机页偏移，杜绝同批结果“反复抽卡无变化”的困扰；
  - 修复 Pixiv「作者全集」在无画师信息记录时缺少优雅提示的问题；
  - 补充 `PixivTrendingTag` 类型定义消除类型逃逸，优化 Tab 切换与断开时的预取重置逻辑。

### 功能：Danbooru 与 Pixiv 图库全生态升级：多维筛选排序、Pixiv 个人资产联动（关注/收藏/点赞）、全套排行榜体系与相关作品推荐

- **Danbooru 灵感图库全方位增强**：
  - **快捷多维筛选栏**：支持排序方式（综合热度 / 高分榜 / 收藏榜 / 最新 / 随机）、评级（全部 / 全年龄 G / 微涩 S / 擦边 Q / R-18 E）、画幅比例（横屏 / 竖屏 / 方图）与单人模式（`solo`）；
  - **🎲 抽卡漫游 (Random Gacha)**：一键从海量图库中随机抽取高质量灵感；
  - **本地浏览足迹**：自动记录点开过的大图，支持秒级无网络回溯与一键清空。
- **Pixiv 个人资产打通与深度创作中枢**：
  - **个人资产生态**：新增「关注动态」（关注画师新作流）与「我的收藏」（个人 Pixiv 收藏夹）Feed 模式；
  - **双向同步 ❤️ 收藏 / 点赞**：在作品详情面板中可直接点击心形按钮为作品添加/取消 Pixiv 账号收藏；
  - **全套排行榜与历史穿越**：支持 8 大细分子榜单（**🔥 AI 专榜**、全站日榜、周榜、月榜、原创榜、新人榜、男性向、女性向），并配备 📅 **历史日期穿越选择器**，可任意回溯历史上某一天的排行榜神作；
  - **无限探索链路**：详情面板新增「相关作品推荐（看了又看）」，点击即刻切换到相似画风/题材插画；
  - **搜索多维筛选**：支持热门度/最新/最早排序与 `10000+ / 5000+ / 1000+` 收藏门槛快捷注入。

### 优化：解除 Danbooru 与角色库封面的 Safebooru 全年龄限制，接入 Danbooru 官方全库与多级候选兜底

- **全面接入 Danbooru 主站**：
  - 切换 `worker/routes/danbooruRoutes.ts` 与网关代理源至 `https://danbooru.donmai.us`；
  - 彻底去除 `rating: 'g'` 硬性过滤，放行所有评级图片，大幅提升角色、画师与画廊的图片收录与检索能力；
- **角色库封面多级候选智能兜底**：
  - 优化 `services/danbooruService.ts` 中的代表作选取算法：首选高质量单人经典立绘；若冷门角色未匹配到严苛单人图，自动降级放宽构图限制并以最高分可用图片兜底，彻底消灭角色卡片的空白占位。

### 功能：文件夹批量导入新增「清理无意义图片」面板，支持分类筛选并物理删除无元数据/非NAI/重复图片

- **本地废图与重复图片物理清理**：
  - 在批量导入扫描结果栏提供「清理无意义图片」专属入口与操作面板；
  - 自动归类统计 **无元数据 / 非 NAI 图片**（如普通截图、无关素材）与 **与现有风格串重复的图片**；
  - 支持按分类 Tab 查看、缩略图预览、逐项勾选与批量全选；
  - 基于 File System Access API 实现本地文件夹物理删除（支持二次确认与安全删除进度），彻底释放本地磁盘空间。

### 优化：文件夹批量导入查重规则改为纯提示词识别，排除尺寸/步数/模型/种子等非提示词参数干扰

- **纯提示词指纹识别**：
  - 调整 `components/chain/FolderBatchImportModal.tsx` 中的预设指纹判别（`computeChainFingerprint`），仅以正向提示词（Prompt）与负面提示词（Negative Prompt）作为风格串的唯一性特征；
  - 无论是不同分辨率尺寸（如竖屏、横屏、方形）、采样步数、模型版本还是随机种子，只要提示词相同即精准识别为「已在库中」，更符合创作者按配方管理预设的心流。

### 功能：全局设置新增「强制清空随机种子（始终随机）」模式，支持临时置空种子并在关闭后完整恢复

- **非破坏性种子清空体验**：
  - 在「全局设置 - 界面与内容显示」中新增「强制清空随机种子（始终随机）」开关；
  - 开启后，所有风格串与实验室（文生图/图生图/重绘/扩图）的随机种子输入框将暂时置空并标记「已强制置空」，生图请求自动使用全新随机种子，**不破坏预设底层原本保存的真实种子数值**；
  - 关闭设置后，预设原本保存的种子数字立即原样恢复显示与生效。

### 修复：纠正风格串常规保存时自动覆盖已有封面的问题，严格限定仅在无封面时自动设置初始封面

- **修复风格串封面保护策略**：
  - 调整 `services/chainCover.ts` 中的封面决策逻辑：当风格串已有封面时，右上角常规「保存」按钮仅保存提示词、模块、参数等内容变动，绝不自动将最新生成或当前翻看的图片替换为新封面；
  - 自动设置封面仅在风格串既有状态无封面（`!chain.previewImage`）且当前有生成图片时生效；如需主动更换已有封面，使用预览区的专用「设为封面」按钮。

### 修复：纠正导入 V5 图片元数据时普通非透明图片被误开启「透明背景」开关的问题

- **修复透明背景判断逻辑**：
  - 修复 `services/metadataService.ts` 中仅依据 `straight_alpha` 布尔字段存在即误判开启透明背景的问题；
  - 严格限定仅在元数据明确声明 `tag_hint_transparent_background: true` 或 `transparent: true` 时才启用透明输出，普通 V5 图片保持透明开关关闭。

### 功能：支持从本地文件夹批量读取原图为风格串，并引入「待实测」状态与生成后自动销标闭环

- **文件夹智能扫描与元数据鉴别**：
  - 风格串页面新增「批量导入」入口，支持一键选择本地文件夹（或拖拽文件夹/多张图片）。
  - 自动递归扫描并识别包含有效 NovelAI 元数据（PNG tEXt/iTXt/zTXt 以及 Alpha Stealth 隐写）的原图，过滤无生成参数的文件。
  - **生成指纹智能去重**：自动根据提示词与生成参数计算唯一指纹并与工坊现有预设比对，已在库中的重复图片自动标记「已在库中」并取消默认勾选，支持一键仅导入新素材。
- **原图直出封面与零成本沉淀**：
  - 提取完整正负提示词、采样器、步数、CFG、尺寸、多角色等参数批量创建风格预设，默认以图片文件名命名。
  - 直接将读取的本地原图作为风格串封面存入本地工坊存储，无需重新生成或花费任何 Anlas。
- **「待实测」状态标记与闭环去标**：
  - 批量导入的风格预设自动打上「待实测」标签，卡片左上角显示半透明精致的闭眼（`EyeOff`）徽标。
  - 风格串列表工具栏与移动端抽屉新增「仅看待实测」快捷筛选。
  - 在工坊/实验室中使用该风格串成功生成图片后，系统自动从预设中移除「待实测」标签与闭眼图标，完成工坊验证闭环。

## 2026-08-26

### 体验与文案：全面重构与净化前端文案体系，消除底层术语暴露并统一全局术语标准

- **消除底层泄露与开发黑话**：
  - 彻底清理暴露给用户的底层变量与工程术语（如 `prompt_text` -> `暂无提示词`，`Information Extracted` / `IE` -> `信息提取量` / `提取量`，`UC:` -> `角色专属负面:`，`local-cache/thumbnails` / `R2 原图` -> 转换为通俗的本地小图与原图数据描述）；
  - 去除 Git 专业术语（将 Chain 编辑器顶栏的 `Fork` 按钮与提示优化为符合创作直觉的 `复制为新串`）；
  - 清理多用户/SaaS 遗留警示（移除误导性的“游客模式 / 浏览他人串”黄色横幅）。
- **统一全局核心资产与操作概念**：
  - 全局导航与功能入口统一：规范导航栏为「画师库」与「角色库」（与「灵感库」保持一致），图库与详情页中统一收敛为「加入灵感库」与「送往实验室」；
  - 提示词概念统一：全应用统一为「提示词」与「负面提示词」（多角色卡片内规范为「角色提示词」与「角色负面提示词」）；
  - 主题明暗模式文案统一为「浅色」/「深色」/「跟随系统」；
  - 参数面板与画师卡片英文化本土化：参数面板标签与状态全面本地化（如模型、分辨率、生成步数、引导强度、采样器、随机种子、画质增强、负面预设、多样性、角色定位模式等），画师测试卡片消除 `Generate All`、`Failed`、`Queue` 等英文残留。
- **精简画蛇添足说明与主观背景**：
  - 精简全局设置中冗长的操作说明书与排布规则解释，去除非必要的限制提示（如 `-1.00～2.00` 约束说明与 6 人均分背景算式），回归清爽干练的专业工具质感。

### 交互：将实验室「角色参考」与「Vibe 氛围参考」全屏覆盖层重构为精致居中模态弹窗（Modal Dialog）

- **保护创作者心流（消除上下文丢失）**：
  - 彻底将过去粗暴霸占全屏的 `fixed inset-0` 管理大页面重构为标准的居中半透明大弹窗（`max-w-5xl` + `backdrop-blur-sm` + `md:rounded-2xl`）；
  - 打开参考素材管理时，背后的实验室画板、Prompt 与生成控制依然清晰若隐若现，创作者始终保持在调参心流中，不再产生“被强行拽出实验室”的割裂与迷失感；
  - 新增点击外部半透明遮罩快速退出、右上角 `✕` 明确关闭按钮、以及全局 `ESC` 键快捷关闭支持；在双栏选图界面底部提供「应用并返回实验室」明确确定入口。

### 架构与设计：建立统一视口层叠 Z-Index 六级阶梯架构并收敛设计令牌（Design Tokens）

- **统一视口层叠 Z-Index 阶梯架构**：
  - 将散落各处的随意 z-index（如 `z-[10000]`、`z-[1700]`、`z-[1200]`、`z-[1060]`、`z-[1050]`、`z-[300]`、`z-[60]` 等）彻底重构并收敛为规范严密的 6 级全局阶梯体系：
    - `z-[900]` ~ `z-[950]`：移动端悬浮条、吸底导航与浮动操作按钮；
    - `z-[1100]`：全屏工作区管理器与工作流侧面板（角色参考、Vibe、Prompt Agent、AITag 详情侧栏）；
    - `z-[1250]`：业务功能弹窗（全局设置、预设管理、分支、图片标注器、历史清理/成功、画师导入/配置、灵感库上传/灵感板、Tag词库更新等）；
    - `z-[1500]`：全屏大图查看器 / Lightbox（实验室生成大图、历史大图、灵感档案详情、角色大图预览）；
    - `z-[1800]`：高优先级二次确认弹窗（ConfirmDialog，无论从哪个管理器或弹窗触发均稳稳置顶）；
    - `z-[2000]`：全局最高级系统 Toast 通知（跨越任何浮层保持清晰可见）。
- **设计令牌（Design Tokens）与圆角体系全面收敛**：
  - 彻底清理各业务模块中残留的 `dark:border-gray-700`、`dark:border-gray-600` 与 `border-gray-300` 杂散令牌，统一收敛为亮色 `border-gray-200`、暗色 `dark:border-gray-800`；
  - 统一弹窗与容器层级圆角为 `rounded-2xl`，输入框与独立控件统一为 `rounded-xl`，暗色弹窗表面背景统一收敛为深邃质感的 `dark:bg-gray-900`。

### 视觉：采用现代立柱式侧栏设计（去除 Logo 下方多余横线，回归 56px 精炼顶栏）

- **消除视觉压迫感与栅格切割**：借鉴 Linear 与 VS Code 的现代工坊界面语言，彻底移除左侧侧栏 Logo 下方的多余 `border-b` 横线，将侧边栏重塑为通顶到地的连贯纵向立柱；同时将主工作区顶栏高度恢复为轻盈干练的 56px，彻底消除横线错位困扰与老式后台系统的格子压迫感。

### 优化：调整主题导入与导出图标为符合本地工坊直觉的专用图标（FolderInput / FolderOutput）

- **消除心智歧义**：将主题管理中的「导入」与「导出」按钮图标优化为专用的 `FolderInput`（文件装入 📥）与 `FolderOutput`（文件输出 📤），完全消除 Web 端上传/下载与本地应用导入/导出之间的视觉认知冲突。

### 功能：升级「设计主题」为完整主题预设管理系统（保存/一键切换/JSON导入导出/重命名/删除与锁定默认）

- **一体化主题管理**：直接改造设置面板顶层的「设计主题」区域为完整的主题预设中心，所有自定义与导入主题均以精致的微缩界面骨架卡片直观呈现并支持一键切换，彻底消除多余的分散区块；
- **内置默认锁定保护**：出厂默认主题 `NAI Atelier 默认` 带有 🔒 锁定标识，禁止重命名与删除，确保随时拥有一键恢复出厂的能力；
- **JSON 导入与导出**：支持单个主题或全部自定义主题导出为 `.json` 配置文件，并支持拖拽或选择文件导入（内置严格数据清洗与 ID 碰撞去重），方便跨设备同步与社区分享。

### 优化：将默认主题强调色调整为「晴空蓝」（#0ea5e9）

- **更通透清爽的视觉体验**：将默认强调色从偏紫的靛蓝（`#6366f1`）调整为预设选项中的「晴空蓝」（`#0ea5e9`），并在设置面板强调色预设中置于首位，重置外观或新设备访问时默认呈现更加纯净清爽的高光视觉。

### 修复：本地服务启动时内部 Worker 端口冲突导致 workerd 异常崩溃

- **智能探测与自动避让**：本地服务脚本（`scripts/local-server.mjs`）在启动内部 Cloudflare Worker 前动态探测端口可用性，当 Windows 系统或代理工具占用 `3001` 端口时自动向后顺延分配可用端口（如 `3003/3004/3005`），并自动注入图片网关反向代理，彻底解决 `std::terminate() called with no exception` 崩溃问题。

### 视觉：重塑默认主题 NAI Atelier 黑夜模式配色与材质层级

- **消除冷蓝眩光与视疲劳**：将暗色模式下的全局底色从高偏色冷深蓝（`#101624`）重构为沉静高级的石墨深灰/炭黑（`#0d0f14`），彻底去除夜间由于短波长蓝光聚焦引起的睫状肌疲劳与光晕震颤感；
- **重塑材质与浮起层级（Elevation）**：建立清晰的表面明度阶梯（画布 `#0d0f14` → 侧栏 `#12151c` → 面板/卡片 `#171b24` ~ `#1b202c`），配合精致微光边框（`rgba(255,255,255,0.08)`），让作品卡片自然浮起，消除暗部粘连与泥泞感；
- **强调色暗色自适应音调映射（Tone Mapping）**：自定义强调色（如晴空蓝）在黑夜模式下自动进行降噪降饱和与深邃微光适配，左侧栏「项目 Agent」按钮与主操作按钮由刺眼的实心荧光蓝升级为优雅的深色微光渐变，静止时克制沉静、交互时自然点亮，不再喧宾夺主；
- **安全模式暗色磨砂遮罩升级**：优化暗色模式下的高斯模糊与亮度对比，去除暗沉脏浊的暗斑色块，呈现纯净高级的熏黑磨砂玻璃剪影质感。
### 修复：AITag 画廊过滤无有效 Prompt 的作品

- AITag 作品列表（搜索、本地缓存、滚动追加）现在会过滤掉首图没有有效 prompt 的作品：这类条目打开详情后只会显示「无 prompt_text」、无法导入或生成，是用户明确不要的垃圾数据，不再进入画廊；
- 判定标准与导入逻辑完全一致：`Comment.v4_prompt` → `Comment.prompt` → `v4_prompt` → `prompt` → `Description` → `prompt_text` 任一字段存在非空白内容即视为有效 prompt，全部为空（或无任何元数据）的作品从列表剔除；
- 详情面板同步过滤无有效 prompt 的图片，首图快速预览壳（`buildPreviewDetail`）在首图无有效 prompt 时直接跳过，彻底消除「无 prompt_text」空壳展示；
- 若某一整页作品全部被过滤，滚动追加流会自动连续拉取后续分页填补空白（最多额外连拉 6 页），列表不会卡住或出现大段空白；
- 新增 `hasAitagImagePrompt` 判定函数（与 `extractAitagPrompt` 同一提取顺序、直接基于原始字段判定）及 `extractAitagPrompt` / `hasAitagImagePrompt` 定向单测。

### 修复：V5 模型切换时步数未正确跟随官方默认（28 → 23）

- 修复实验室切换生成模型时步数停留在 28 的问题：旧会话或旧数据可能保存了「V5 模型 + 28 步」的过期组合（28 步是 V5 发布前的默认步数），此时再次选择 V5（含 V5 Full ⇄ V5 Curated 系列内部切换）会因当前步数不等于前一模型默认值而保留 28，无法自动转为 23；
- 改为按目标模型判断的稳健规则：当前步数是官方默认之一（23/28）或未设置时，切换到 V5 系列自动设为 23 步、切换到其他模型自动恢复 28 步；其余自定义步数（如 16）一律原样保留；
- 外部导入图片元数据时继续严格遵从图片自带的步数参数，不强制覆盖；`LAB_DEFAULT_PARAMS` 的默认步数改为由默认模型（V4.5）推导，保证默认步数与默认模型始终一致。

### 优化：模型切换自适应调整推荐采样步数（V5 系列默认 23 步）

- 在实验室切换生成模型时自动匹配官方推荐的采样步数：
  - **V5 系列模型**（`V5 Full` / `V5 Curated`）：默认步数自适应调整为 23 步；
  - **其他模型**（`V4.5` / `V4` 等）：保持 28 步默认值；
  - 若用户此前已手动修改为自定义步数（如 16 或 35），切换模型时忠实保留该自定义值不变；从外部导入图片元数据时继续严格遵从图片自带的步数参数。

### 精简：彻底统一正面提示词输入并移除多字段拆分

- 遵循做减法与聚焦核心创作流原则，彻底移除 `splitPromptFields`（风格串与主体／变量提示词拆分）设置与双框输入流：
  - **统一单框输入**：正面提示词区域彻底回归清爽、直观的单一完整提示词文本框，对齐 NovelAI 官方与主流生态的标准数据流；
  - **消除导入搬运负担**：任何历史记录、外部图片或灵感库的导入直接回填单一提示词，无需手动在画风框与主体框之间剪切搬运；
  - **简化状态流**：精简偏好设置项与跨组件 props 传递，移除冗余的状态合并与反解析逻辑。

### 精简：移除实验室提示词输入中的冗余「提示词模块」组件

- 移除 `ChainEditorPromptInputs` 中过时且认知负担重的前/后置「提示词模块」（`ChainEditorModules`），让提示词输入区域回归纯净直接的单框/双框输入体验，避免界面视觉噪音与机械式过度设计。

### 视觉：重构实验室折叠栏与内部卡片视觉一体化

- 将 `LabModuleSection` 重构为一体化手风琴卡片：
  - 折叠时为完整圆角卡片，展开时 Header 与 Body 闭合为同一张卡片（顶部标题栏带细分隔底线与平滑背景过渡）；
  - 移除内容区原本悬空的顶部外边距，改由容器统一提供内边距；
  - 剥离参数设置（`ChainEditorParams`）、角色专属提示词（`ChainEditorCharacters`）、角色参考（`CharacterReferenceManager`）、Vibe Transfer（`VibeManager`）以及图片编辑控制项内部冗余的双重外框与嵌套边距，彻底消除“多层套框与悬空折叠条”带来的视觉割裂。

### 优化：消除实验室折叠模块与内层卡片的双重标题冗余

- 消除折叠栏展开后与内层卡片顶部的同名重复标题：
  - **参数设置**：移除内部卡片顶部的静态「参数设置」标签，来源徽章自然融入顶部，节约纵向空间；
  - **角色专属提示词**：移除内层重复的「角色专属提示词」文字，保留来源徽章与右侧「AI 自动构图 / + 添加角色」操作按钮；
  - **提示词输入**：单字段模式下直接展示纯净输入框与来源/复制工具栏；拆分模式下保留「基础画风」与「主体／变量提示词」的差异化字段标签；
  - **全局负面提示词**：移除内层重复标题，保留来源徽章与复制按钮；
  - **编辑模式**：同步移除图片编辑控制面板中的重复「提示词输入」与「编辑参数」标题。

### 优化：重构生图参数面板布局与自定义分辨率展开卡片

- 重构 `ChainEditorParams` 栅格分层：将「生成模型」与「图片尺寸」设为对称平分的 2 列网格，基线永远保持水平对齐。
- 当选择「自定义」分辨率时，在模型与尺寸行下方平滑展开全宽配置卡片（左侧并排宽高输入框、右侧垂直排列 Opus 免费像素联动开关与状态条），彻底消除右列拉伸导致的空白失衡。
- 将下方「采样器」、「步数」与「Seed」保持干净的 3 列平分网格，提升桌面与移动端整体视觉协调与信息密度。

### 交互：设置或上传封面时自动保存风格串／角色串

- 在风格串与角色串详情中点击「设为封面」或「手动上传」新封面时，在上传封面的同时自动保存当前的所有提示词、模块与参数改动，无需额外再点击一次右上角保存按钮。

### 优化：AITag 模型筛选（如 V5）自适应批量填充

- 修复 AITag 页面在筛选较新或稀疏模型（如 V5）时滚动到底部加载等待慢的问题：当开启模型筛选且单页有效条目不足以填满视口时，前端自动连续批拉后续分页（最多 4 页或凑满 15 张目标增量），消除多次串行触底等待，让模型筛选下的瀑布流滚动同样流畅。

### 重构：将 ChainEditor 巨石组件拆分为模块化子组件

- 将 `components/ChainEditor.tsx`（2849 行）按功能域拆分为 `components/chain/` 下的 6 个子组件：`ChainEditorHeader.tsx`（顶部标题栏 + 操作按钮 + 信息编辑弹窗）、`ChainEditorPromptInputs.tsx`（基础画风/主体提示词输入区）、`ChainEditorModules.tsx`（提示词模块列表）、`ChainEditorCharacters.tsx`（多角色提示词管理）、`ChainEditorPresetModal.tsx`（引用预设弹窗：列表 + 详情确认）、`ChainEditorForkModal.tsx`（保存到库 / Fork 弹窗）。
- 共享展示件（`PresetSourceBadge`/`PresetSourceBadges`/`PromptCopyButton`）与 `PromptAgentOverlayController` 移入 `components/chain/PresetSourceBadges.tsx` 供各子组件复用；主组件 `ChainEditor.tsx` 精简至约 2200 行，仅保留全部状态、处理函数与未拆分区域的编排。
- 全部状态与处理器仍留在主组件，子组件为纯展示组件；JSX 逐字迁移、DOM 结构逐节点保持一致，四种实验室模式、移动端胶囊、灯箱、拖拽导入、预设导入与 Fork 行为 100% 不变，属纯结构重构。
- 递增补丁版本至 0.115.8（refactor: split ChainEditor monolith into modular chain subcomponents）。

### 重构：将 Worker 后端超级文件按业务域拆分为独立路由模块

- 将 `worker/index.ts`（4481 行）按业务域拆分为 8 个模块：`routes/settingsRoutes.ts`（局域网访问、Anlas 点数、管理端、NAI 代理、Chains/Artists）、`routes/historyRoutes.ts`（本地生图历史 D1+R2、灵感看板/灵感库、Agent 概览）、`routes/vibeRoutes.ts`（Vibe Transfer 与角色参考图库）、`routes/aitagRoutes.ts`（AITag 抓取与反代）、`routes/danbooruRoutes.ts`（Danbooru 搜索）、`routes/stBridgeRoutes.ts`（st-chatu8 历史互通）、`routes/pixivRoutes.ts`（占位模块，Pixiv 实现在本地网关侧）、`routes/types.ts`（公共 Env/RouteContext 与共享工具）。
- `worker/index.ts` 精简至约 200 行，仅负责环境初始化、CORS、全局错误捕获与按原顺序的路由分发；全部 HTTP 路由、请求参数、响应格式与错误处理 100% 保持不变，属纯结构重构。
- 递增补丁版本至 0.115.7（refactor: split worker/index.ts into domain route modules）。

### 修复：重置按钮仅重置当前激活的实验室页面

- 生图实验室右上角「重置」不再一键清空全部四个模式，而是严格作用于当前激活的页面：文生图页面仅恢复文生图的提示词、模块与参数为默认值；图生图／局部重绘／扩图页面仅清空当前编辑模式的底图、蒙版与提示词草稿。
- 重置确认弹窗按当前模式显示对应文案（如「重置局部重绘？将清空局部重绘的底图、蒙版与提示词。此操作无法撤销。」），并保持红色危险样式。
- 编辑模式重置只删除当前模式的持久化底图与蒙版资产、重置当前模式草稿与画布选区状态，其他两个编辑模式的草稿、底图与蒙版资产，以及文生图内容全部原样保留。
- 新增实验室默认参数常量 `LAB_DEFAULT_PARAMS`（832×1216、28 步、随机种子、UC 预设 None），文生图重置与编辑草稿复位共用同一免费边界默认值。

### 文档：规范 AI 协作生命周期与 Worker 会话管理

- 在 `AGENTS.md` 中新增「AI 协作生命周期与会话管理规范（Director-Worker 规范）」，明确跨对话记忆基于项目文档权威性、同一个功能/模块连续调整禁止随意销毁 Worker 而是通过消息追加复用上下文，以及新建任务必须自包含 Brief 的协作准绳。

### 文档：沉淀 AI 协作效率与分级验证梯度准绳

- 在 `VIBER_INTENT.md`（第 8.3 节）与 `AGENTS.md` 中补充 AI 协作效率与验证梯度（Pragmatic Verification）哲学：普通 UI/样式/局部逻辑追求 1~3 分钟内的敏捷反馈闭环（静态自审 + `tsc` + 定向单测），严禁为了简单样式改动而动辄启动全套构建与 Headless 浏览器模拟导致冗长等待；复杂算法、核心状态机与破坏性重构才采用全流程端到端验收。
- 明确强调防范 Tailwind 响应式断点等逻辑倒置与单测假阳性，确立「严禁用重型外部流程代替轻量、精准的逻辑思考」原则。

### 修复：统一移动端编辑模式生成入口与预览布局

- 图生图、局部重绘和扩图的手机端底部不再显示整宽大矩形生成按钮，改为与文生图一致的右下角悬浮胶囊「生成 · 免费／点数」，费用标签与预览卡内保持一致并随选区实时更新。
- 编辑模式移动端悬浮胶囊直接触发当前编辑草稿生成，生成中显示进度、键盘弹出时自动隐藏；最近结果缩略图圆钮继续保留。
- 预览卡在手机竖屏与窄容器（Agent 停靠、窄桌面）下改为按内容自适应高度，不再固定 900px 高度溢出并遮挡左侧底图说明文字。

### 修复：彻底修正移动端生成按钮逻辑倒置与悬浮胶囊状态同步

- 修复 `ChainEditorPreview` 中 `hideGenerateButtonOnMobile` 的类名逻辑倒置：原先 `lg:hidden` 会让「生成扩图结果」矩形大按钮在手机端显示、桌面端隐藏；现改为 `hidden lg:flex`，手机端隐藏、桌面端（≥1024px）显示。
- 编辑模式移动端悬浮胶囊改用 `onGenerateBarChange` 回调 + 父组件状态驱动（替代仅写一次的可变 ref），底图加载、框选区域、强度等变化后费用标签与「请先选择底图」禁用态即时同步，不再出现胶囊与预览卡内标签不一致（如 14 点 vs 20 点）的过期状态。
- 移动端编辑预览卡壳层改为按内容自适应（`flex: 0 0 auto` + 最小 240px），修复预览卡在手机竖屏塌缩为 1px、图片不可见的问题；预览卡、历史导航箭头、删除／清除按钮与下方底图控制区不再层叠或互相遮挡。

### 文档：新增 Viber 创作意志与产品哲学宪章

- 新增 `VIBER_INTENT.md`，从完整 Git 历史、CHANGELOG、README 与 AI_WORKLOG 归纳 Viber 的长期产品意图：本地单人工坊北极星、Local-First 所有权边界、即时单张反馈的创作单位、闭环优于孤立功能、克制统一的界面审美、算力与成本哲学、现役模型代际取舍、实验室四模式纯粹性、资料库自生长机制，以及对 AI 协作的期待与面向未来的决策准绳。
- `AGENTS.md` 将该文档列为最高优先级必读，要求任何 AI 在修改项目前先阅读并按产品意图校准方案。
- `AGENTS.md` 项目概览补充领域知识、NovelAI 接口说明与历史变更文档指引。

## 2026-08-25

### 功能：增强实验室底图导入与分辨率控制

- 图生图、局部重绘与扩图的编辑区域支持直接拖入 PNG、JPEG、WebP 底图，编辑区会优先拦截图片拖放，避免被全局 PNG／JSON 工作流配置导入处理；导入后继续复用尺寸校验与规范化流程。
- 文生图新增自定义宽高、64 像素步进与 Opus 免费像素联动开关，调整任一维度时可自动最大化另一维度，并实时显示总像素及免费范围状态。
- 图片编辑请求强制清空文生图多角色提示词、角色负面词与坐标，扩图画布也不再改写无效的角色位置，确保编辑模式只使用当前整图提示词。

### 修复：从串详情返回原列表位置

- 风格串与角色串详情顶部改为“返回箭头 + 铅笔 + 串名称”，长标题在桌面与手机宽度下保持单行省略，不再挤压操作按钮。
- 从详情返回时不再重复刷新常驻列表，优先保留原滚动位置；保存后如果排序或分批渲染使原卡片离开视野，会直接在内部滚动容器中定位回该卡片。
- 角色串资料库共用同一返回锚点规则，并在从角色大图进入编辑前关闭大图层，避免返回后残留遮挡。

### 修复：区分风格串详情与多模式实验室

- 风格串与角色串详情固定为文生图工作区，隐藏图生图、局部重绘和扩图导航；旧会话即使停留在编辑模式，重新进入详情也会回到文生图。
- 详情顶部改为“铅笔 + 串名称”，铅笔打开名称与信息编辑，名称宽度限制在左侧参数区内并在过长时显示省略号；实验室仍保留四模式导航。

### 修复：补全编辑预览操作与全量历史选图

- 图生图、局部重绘和扩图会根据右侧正在显示的历史图片恢复删除、清除、前后切换、计数与下载操作，不再错误依赖文生图当前索引。
- “选择历史图片”改为直接读取历史页面的全量数据源，显示总数并支持分页；缩略图按原图比例完整显示，桌面与手机端均使用独立滚动区域。

### 功能：统一实验室图片预览与编辑工作区

- 图生图、局部重绘和扩图的右侧图片区改为复用文生图预览组件，统一图片尺寸、放大、下载、历史翻页及历史组操作；编辑结果会直接显示在同一预览区。
- 局部重绘与扩图画板移入左侧“底图与导入”，图生图不再显示不需要的画板，右侧图片不再因 Canvas 工作区而额外缩小。
- 底图来源新增“上传图片”“文生图最新”“选择历史图片”，切换底图时保留当前提示词与编辑参数；历史选择器适配桌面和手机界面。

### 修复：让实验室顶部辅助工具跟随当前页面

- Tag 辅助现在覆盖文生图、图生图、局部重绘和扩图的正负面提示词；图片反推 Tag、PNG／JSON 元数据导入与引用预设也会写入当前页面，不再误改隐藏的文生图草稿。
- 编辑页不再显示无法完整保存底图、蒙版与编辑参数的“保存到库”按钮；重置确认文案明确提示会清空四种模式及编辑资产。
- 补充三种编辑模式的 Tag 输入、预设编译、反推 Tag、元数据导入和保存能力回归测试，并验证桌面与手机布局。

### 修复：统一实验室主题色与模式导航宽度

- Variety+ 开关、CFG Scale 与 CFG Rescale 统一跟随外观设置中的主题强调色，不再混用写死的粉色。
- 文生图、图生图、局部重绘和扩图导航改为四项等分，并与左侧编辑区使用相同宽度基线；窄桌面、Agent 停靠布局和手机端自动切换为整行导航与分行工具栏。

### 修复：整理 Variety+ 参数布局

- 将 Variety+ 从正面质量预设下方移入 CFG 引导控制区，并改用与项目一致的胶囊开关，避免误解为质量预设的附属选项。
- 正负面预设与 CFG 滑块在手机端改为单列排列；文生图、图生图、局部重绘和扩图共用一致布局。

### 维护：增强 AI 需求推演规则

- AI 协作规则新增强制同类项审计：实现需求时主动检查复用页面、相关状态、兼容链路与测试，同时为产品决策、数据操作和外部影响保留明确授权边界。

### 修复：统一预设关闭项顺序

- 负面预设与正面质量预设保持一致，将 none 固定在下拉框首项；无论官方运行时返回顺序如何，文生图、图生图、局部重绘和扩图都使用相同排序。

### 修复：恢复正面质量预设下拉框

- 正面质量预设恢复为单一下拉框，不再额外显示开关；V5 提供 none／standard／light，V4 与 V4.5 提供 none／standard，并将 none 固定在首项。
- 保留 none 不追加质量提示词的真实关闭语义，以及旧风格串未保存模型时按默认 V4.5 读取预设的兼容逻辑。

### 修复：对齐官方质量与负面预设交互

- 正面质量预设恢复为独立开关；V5 开启后可选 standard／light，V4 与 V4.5 不再显示只有 standard 的无意义下拉框。
- 修复官方实时预设不含 none 时“关闭质量标签”仍被请求层回退为 standard 的问题，关闭后不再追加质量提示词。
- 旧风格串或实验室草稿未显式保存模型时，统一按界面默认 V4.5 查询模型能力，负面预设不再错误退化为仅 none。

### 修复：精简图片编辑参数

- 图生图、局部重绘和扩图的参数区不再显示无法操作的“图片尺寸（当前画布）”伪输入框，只保留真正可调整的生成参数。

### 修复：实验室滑块与提示词字体

- CFG Scale 与 CFG Rescale 恢复主题色原生滑块外观，避免可调参数被误认为禁用状态。
- 统一文生图、图生图、局部重绘和扩图提示词输入框的等宽字体与正常字重，修复负面提示词意外继承粗体的问题。

### 修复：安全模式屏蔽蒙版画笔

- 开启安全模式时，局部重绘与扩图的画笔、橡皮擦、蒙版历史操作及 Focused 选区交互全部暂停，并显示明确提示。
- 安全模式不会清除已有蒙版；关闭后可继续编辑，扩图的手动蒙版开关状态也会保留。

### 修复：按编辑模式隔离蒙版画笔

- 图生图彻底关闭透明蒙版画布的焦点与指针交互，并忽略旧草稿中遗留的蒙版数据。
- 扩图默认只使用自动生成的新增边缘蒙版；新增“手动调整蒙版”开关，开启后才显示并启用画笔、橡皮擦、撤销和反转工具。

### 修复：打开全局设置时白屏

- 修复实验室布局折叠块在状态更新阶段读取已失效 React 事件对象、导致整个设置页崩溃白屏的问题。
- 同步清理设置队列输入与历史日期筛选中的同类延迟事件读取，并补充设置页打开及折叠交互回归测试。

### 修复：实验室安全模式与大图查看

- 图生图、局部重绘和扩图的 Canvas 底图现在会沿用全站安全模式遮挡，并支持点击后临时揭示。
- 大图查看器明确豁免安全模式，打开大图后不会再次被模糊遮挡。

### 新增：四种实验室模式独立模块布局

- 设置中的实验室布局改为文生图、图生图、局部重绘、扩图四个独立折叠配置区，每页分别保存模块顺序与默认展开状态。
- 图生图、局部重绘和扩图的提示词、底图、参数、编辑工具、角色参考与 Vibe 模块接入同一排序容器；旧版本只保存过文生图布局的用户会自动迁移，其他模式保留推荐顺序。

### 新增：按模型与编辑模式对齐实验室组件

- 实验室会根据当前模型和模式自动隐藏不支持的 Vibe、角色参考等辅助模块，切换模型时停用不兼容功能但保留原有图片与参数。
- 统一 V5 角色提示词上限 32、V4/V4.5 上限 6、Vibe 上限 16，并让第 5 张起的额外费用、前端校验、网关校验和 Agent 工具保持一致。
- V5、V4.5 Full／Curated、V4 Full／Curated 使用官方运行时同步的能力与预设；补充模型切换、超限角色、编辑模式 Vibe 隔离和 Vibe 16 张回归测试。

### 修复：对齐模型预设与图片编辑角色坐标

- 生成请求改用官方按模型提供的质量／Undesired Content 预设 ID，旧开关和数字预设继续兼容；未知模型不再误套用其他模型的质量提示词。
- Focused Inpainting 会把角色中心坐标转换到局部请求画布，扩图后会按新增画布偏移同步角色坐标；网关与前端共用模型能力限制并允许 V4.5 Curated 的官方角色参考。
- 修复编辑模式保留 Vibe 选择却仍写入请求的问题，并补充模型能力、预设拼接和角色坐标回归测试。

### 新增：同步 NovelAI 官方模型能力与提示词预设

- 网关现在从官方 Web 应用同步模型能力、角色数量上限、Vibe／角色参考／透明背景支持情况，以及按模型区分的质量和 Undesired Content 预设。
- 运行时快照与健康检查纳入上述新字段；官方 bundle 结构变化或提取不完整时继续沿用最近完整快照并明确记录失效项。

## 2026-08-24

### 新增：图片编辑历史蒙版独立存储与恢复

- 新生成的编辑历史不再把完整蒙版 Base64 写入 D1 或历史列表；本地浏览器使用独立 IndexedDB 蒙版仓，远端使用按用户与历史 ID 派生的私有 R2 路径，并在删除、批量清理和旧数据迁移时联动处理。
- 历史详情按需读取蒙版；编辑历史会恢复原操作类型、Strength／Noise、Focused 选区、上下文、扩图和请求尺寸，默认清空旧蒙版，也可显式选择复用原蒙版。
- 工作区底图与蒙版改用稳定资产 ID、短延迟合并写入，并在生成、切换模式、离开页面和重置实验室前落盘或清理；异步底图与蒙版恢复不会覆盖用户的新笔画。
- 补充历史详情的编辑元数据与 Key 指纹展示，兼容旧 `actualCost` 和 Base64 蒙版记录，并为 Focused 选区移动／缩放、历史恢复和资产隔离补齐回归保护。

### 修复：统一图片编辑费用估算与真实请求尺寸

- 费用确认现在读取编辑器画布的真实像素尺寸，并与最终发给 NovelAI 的请求共用同一组宽高，避免参数面板尺寸与底图实际尺寸不一致。
- 编辑确认文案改为“本地结算估算”，不再把网关估算值误称为 NovelAI 官方实际扣费；生成成功后继续刷新当前 Key 的账号额度。

### 新增：官方图片编辑请求链与底图尺寸规范化

- 按 NovelAI 图片编辑接口生成 1/8 分辨率、阈值化蒙版；普通局部重绘与扩图共用 Inpainting 回贴流程，扩图不再伪装成 Focused Inpainting。
- 实现 Focused Inpainting 的选区面积限制、32–96 像素上下文、局部裁切放大、空蒙版自动填充和结果回贴；仅局部重绘且满足 Opus 条件时显示免费。
- 修复编辑请求的 Seed、采样器和真实请求尺寸传递，并让费用估算使用 Focused 实际请求尺寸；网关与客户端改用 `estimatedCost` 语义及新响应头，兼容旧响应头。
- 导入非 64 倍数或超限底图时提供居中裁剪、完整保留并填充、直接缩放三种规范化方式，确认后才修改画布。
- 补充 Focused、扩图计费、未来模型清单、尺寸规范化和 DPM++ 采样器回归测试，并通过官方实时常量同步校验。

### 修复：稳定图片编辑器交互状态

- 修复保存蒙版时重载底图并清空撤销栈的问题，撤销／重做最多保留 30 步。
- 修复编辑器全局快捷键劫持提示词输入框撤销的问题，并为快速笔刷轨迹补齐插值。
- Focused Inpainting 仅在局部重绘中显示，改用 32–96 像素官方上下文范围；编辑请求期间禁用重复操作。
- 移动端编辑模式不再显示错误的文生图悬浮生成按钮，编辑模式尺寸显示改为当前真实画布尺寸。

## 2026-08-23

### 修复：统一图片编辑工作区左右布局

- 图生图、局部重绘和扩图复用文生图的实验室双栏外壳，桌面端固定为左侧控制区、右侧预览与生成按钮，移动端固定为上方预览、下方控制区。
- 编辑模式统一使用文生图的预览卡片、费用标签和生成按钮，不再出现旧图片编辑面板的反向布局或重复生成按钮。
- 新增布局回归测试，锁定图生图、局部重绘和扩图的模式专属控件显示条件。

### 修复：统一图片编辑模式布局

- 图生图、局部重绘和扩图不再使用旧图片编辑面板的“左侧画布／右侧控制栏”布局，改为与文生图一致的“左侧 Prompt 与参数／右侧图片预览与生成按钮”。
- 编辑模式统一使用实验室现有的输入框、分组、边框、间距、按钮和费用标签语言，不改变文生图页面原有的左侧调参与右侧预览结构。

### 重构：统一四模式实验室与编辑 Prompt

- 实验室顶部改为同级的“文生图／图生图／局部重绘／扩图”模式导航，移除实验室返回按钮和图片预览区内的编辑入口，不再使用图片编辑弹窗；桌面端与移动端共用同一工作区布局。
- 每个模式拥有独立的 Prompt、负面 Prompt、模型与生成参数草稿，使用当前标签页 `sessionStorage` 持久化；图像与蒙版 Blob 使用独立 IndexedDB 私有资产存储，不写入历史、不上传公共队列。
- 编辑模式提供完整可编辑 Prompt、负面 Prompt，以及恢复当前完整 Prompt、仅保留风格串、恢复历史 Prompt、清空 Prompt；编辑 Prompt 不反向修改风格串，编辑结果历史保存实际请求文本和 Prompt 来源。
- 历史图片、当前预览图和本地导入图片都可作为底图；扩图后的画布与自动蒙版继续保存为编辑草稿，编辑结果始终追加新历史记录，不覆盖原图。
- 编辑模式补充模型、尺寸、步数、CFG 与采样器控件，保留现有模型能力校验、Key 隔离、公共队列、费用预估、实际结算及失败／取消不累计流程。
- 新增四模式会话恢复与草稿隔离测试；全部验证使用固定 Mock 和脱敏数据，不调用真实 NovelAI 生图接口。

### 新增：图生图、局部重绘与扩图工作区

- 实验室预览区、历史图片详情和移动端入口统一打开图片编辑面板，支持本地导入底图、图生图 Strength／Noise、局部重绘画笔／橡皮擦／撤销重做／蒙版反转，以及 Focused Inpainting 区域选择和最小参照范围。
- 扩图基于 Canvas Resize + Inpainting，支持四边独立扩展、64 倍数与总像素校验，自动生成新增区域蒙版并真实提交 NovelAI。
- 编辑请求复用现有 Key 隔离、公共队列、Worker／网关结算和失败取消不累计流程；普通编辑不套用 V5 普通生图免费逻辑，只有确认 Opus 条件的 Focused Inpainting 才显示免费，否则显示预计 Anlas 或官方实际结算提示。
- 编辑结果追加保存为新历史图片，记录操作类型、父历史、底图来源、Strength／Noise、蒙版、扩展画布、Focused 状态、预估费用与 Key 指纹，不覆盖原图并可继续导入编辑。
- 新增脱敏 payload、采样器／模型能力、画布尺寸、蒙版编码与费用结算测试；未调用真实 NovelAI 生图接口。

### 新增：V5 透明 PNG 与生成过程预览

- V5 Full／Curated 新增透明背景开关，生成请求自动补充 Alpha 提示与官方透明参数；预览区使用棋盘格呈现透明区域，导入 NovelAI PNG 时可恢复透明输出设置。
- 全局设置新增按设备记忆的“生成过程预览”，通过 NovelAI SSE 接口逐步显示采样中间帧与步数；不可用时在最终帧到达前安全回退普通生成，最终帧到达后绝不重复生图。
- 本地网关与 Cloudflare Worker 新增流式代理；公共队列继续显示排队／生成／完成状态，只有 `final` 事件才按原请求 Key 结算个人 Opus 与 Anlas，失败、取消和中间帧不累计。
- 流式模型能力接入官方 Web 应用自动同步并通过联网自检；当前官方能力表确认 V4、V4.5、V5 均支持中间帧，Alpha 透明仍只向 V5 开放。

### 修复：阻止凭据误入 Git 与前端构建

- 移除已退役且仍明文存在于 Wrangler 配置中的游客口令，并停止把 `GEMINI_API_KEY` 注入浏览器端 JavaScript。
- 补全环境变量、私钥、证书和凭据文件的 Git 忽略规则；NovelAI、模型服务、Pixiv 与局域网实际凭据仍只保存在浏览器或本机 `local-data`。
- 新增不回显原值的 Git 跟踪文件密钥扫描，覆盖常见服务 Token、私钥、Bearer、JWT、带凭据 URL 和明文命名配置；扫描接入网关测试与提交钩子。

### 新增：Agent 接入模型感知的 NovelAI 官方知识

- 新增带主题、适用模型、来源级别、复核日期和官方链接的本地结构化知识索引，覆盖 V5 能力、Tag、权重、多角色、文字、质量 Tag、负面提示词、采样、Vibe 与 Precise Reference；Agent 可按需检索和读取，不再依赖一整段容易过时的内置常识。
- Agent 现在会读取实验室当前 NovelAI 模型、提示词拆分方式与 Tag 辅助状态，并明确采用“官方发布公告 > 模型专用官方文档 > 通用官方文档 > 项目经验”的规则优先级。
- 修正 V4.5 规则误套 V5 的问题：V5 不再被约 512 T5 Token、六角色和 5×5 定位限制，角色工具按当前模型保留最多 22 个 V5 角色；V4/V4.5 仍保持六角色边界。
- 将固定横图、固定主体权重和 Tag 数量等内容标记为项目经验，并明确 V5 发布时 Vibe Transfer 与 Precise Reference 尚不可用，避免 Agent 把经验值或旧文档误称为官方规则。

### 新增：实验室 Tag 辅助快捷开关

- 实验室右上角新增与现有工具一致的 Tag 辅助按钮，位于“图片反推 Tag”和“重置实验室”之间；`Tags` 图标右下角以 `o`／`−` 直接表示开启与关闭状态。
- 一个开关统一控制全局、主体、模块、角色及负面提示词输入框的补全和逐 Tag 翻译，并在本机记住上次选择。
- 关闭后输入框恢复为普通文本编辑，不加载词典、不发起候选或翻译查询；切换时保留全部提示词并取消尚未执行的查询，方便 V5 自然语言输入。

### 修复：实验室 Tag 补全不再干扰文本输入

- 单字段“全局提示词”停止在每次渲染时清理原始文本，末尾逗号、空格和换行现在可以正常连续输入；生成时仍会独立规范化最终 Prompt。
- 候选默认不再抢占 Enter 与 Tab，只有使用方向键明确选中后 Enter 才确认补全；中文输入法组合期间会停用快捷键并取消旧查询。
- 移除按键抬起时的重复查询并加入短延迟合并，输入逗号会结束当前候选；英文与中文逗号都可划分 Tag。
- 候选改为单击／单触选择，在 Tag 中间补全会替换完整当前 Tag，并正确保留花括号、方括号与权重闭合符号。
- 新增 16 项文本保真、键盘、输入法、迟到请求、指针和补全边界回归测试。

### 优化：保存操作使用绿色语义色

- 实验室“保存到库”改为柔和的 emerald 浅色按钮，已有风格串存在待保存内容时使用实心绿色；保存完成或不可用时仍保持灰色。
- Fork 保留主题蓝色，重置保留红色，让工具、危险操作与保存操作在右上角具备清晰且稳定的颜色语义。

### 优化：整理实验室导入与提示词复制入口

- 图片／JSON 配置导入从全局提示词字段移至编辑器右上角工具栏，并改用方向正确的文件导入图标；工具栏按“导入、引用预设、图片反推、重置、保存”排列，让最终保存固定在最右侧。
- 移除低频且重复的 JSON 粘贴入口与弹窗，保留文件选择和拖放两种全局导入方式。
- 正面、主体与全局负面提示词统一使用主题色“复制”按钮，并只复制按钮所在输入框的内容，避免“复制完整提示词”的范围歧义。

### 新增：当前预览图片自动成为风格串封面

- 在实验室新建风格串或保存已有风格串时，自动把预览区当前显示的图片复制为独立永久封面；左右切换到哪张，就保存哪张。
- 当前显示原封面时不会重复上传，没有可用图片时保持无封面；仅切换预览图片也会重新启用保存按钮，角色串不受影响。
- 刚生成但尚未写入历史的临时图片同样可以成为封面；读取或上传失败时保留未保存状态，方便直接重试。

### 优化：统一工作区顶栏布局

- 风格串、实验室、画师 Tag、角色 Tag、AITag、Danbooru、Pixiv、灵感库、历史及全局设置统一使用密度感知的固定高度顶栏，标准密度为 56px；窄工作区和 Agent 展开时不再换行撑高。
- 画师 Tag 顶栏重做为单行命令栏：搜索、排序与抽卡保留为主操作，视图模式、列宽、实装槽位、批量导入、历史与任务日志按频率收进对应弹层。
- 角色 Tag 的列数与抽卡参数合并到页面设置，统计信息移入内容区；AITag 的 Prompt 搜索、风格串的 Tag 筛选改入筛选弹层，避免形成额外工具行。
- 风格串编辑器的名称、描述和标签编辑改为悬浮面板，不再改变顶栏高度；角色参考、Vibe 与 Agent 模型设置等全屏管理页同步采用统一顶栏规格。

### 新增：可自定义实验室模块布局

- 全局设置新增“实验室模块布局”，可通过拖拽或上下箭头调整提示词、角色、参数、负面提示词、角色参考与 Vibe Transfer 的显示顺序，并可一键恢复推荐顺序。
- 每个模块可独立设置进入编辑器时默认展开或收起；推荐配置保持高频模块展开，默认收起角色参考与 Vibe Transfer。
- 桌面端与移动端共用同一份本地布局偏好；损坏、重复或旧版配置会自动修复并补齐未来新增模块，避免内容意外消失。

### 修复：Opus 超额加成显示

- Opus 限额不再把官方返回的百分比截断到 100%；V5 发布活动等加成使额度超过常规上限时，侧栏会直接显示真实百分比和对应剩余张数。
- 超过 100% 时圆环保持满圈而不会反向绘制，并补充 196% 额度及张数换算的回归测试。

### 优化：生成按钮视觉层级

- 桌面生成按钮收窄为居中的紧凑操作，静止时使用低强调度主题浅色，悬停与生成时再提升视觉反馈，避免与作品争夺视觉中心。
- 使用明确的图片图标和“生成图片”文案，配合独立费用标签，并统一错误提示、排队状态与按钮所在操作区的宽度和节奏；浅色与深色模式均跟随各自主题强调色。

### 优化：生成操作移至预览下方

- 桌面右侧调整为“图片在上、操作在下”，生成按钮、排队状态和错误提示统一固定在预览下方，不再抢占作品顶部视觉位置。
- 图片继续自适应占满剩余空间，底部操作区不覆盖图片，状态切换时保持位置稳定。

### 优化：额度侧栏与提示词编辑布局

- 统一 Anlas 与 Opus 额度区的字号和字重，折叠侧栏后 Anlas 也会在钻石图标下显示紧凑余额，较大数值自动缩写并保留完整悬停说明。
- 拆分提示词时，主体／变量提示词移动到基础画风正下方；桌面右侧只保留生成、排队、错误状态与图片预览。
- 移动端主体／变量提示词归入“全局”页，不再与角色专属提示词混在“角色”页。

### 新增：可切换提示词编辑模式

- 全局设置新增“拆分风格与主体提示词”开关，默认开启并保留现有的基础画风与主体／变量双输入框。
- 关闭后将两段内容合并到原风格串位置的“全局提示词”输入框，隐藏右侧主体框并让生成按钮与图片预览自然上移。
- NovelAI 图片与 JSON 元数据导入不再逐次弹出拆分选择；开启时自动智能拆分，关闭时完整导入全局提示词。
- 仅切换编辑模式不会破坏原有分段数据；在单字段模式开始编辑后才会将内容正式归并。

### 修复：生成参数排版与重复底栏

- 生成参数改为分两行展示，模型与尺寸优先获得完整宽度，采样器、步数和 Seed 不再被压缩截断。
- 移除桌面编辑器左栏底部重复的状态与生成悬浮栏，生成操作统一保留在右侧预览区；普通风格串的保存入口移至顶部工具栏。

### 新增：NovelAI 元数据智能导入

- 图片或 JSON 导入改为覆盖前预览，可选择“智能拆分”或“保持完整”，并可直接校正基础画风与主体提示词。
- 智能拆分会把高置信度的画师、质量、年代、媒介和渲染词放入基础画风；未知内容和混合权重组保留在主体，避免破坏原提示词语义。
- 按官方 Web 应用同步 NovelAI 图片 Source / 模型哈希映射，V5、V4.5 与 V4 图片导入时自动选择对应 Full / Curated 模型，未来新增精确映射无需改代码。
- 重排生成参数区域：宽屏下模型、尺寸、采样器、步数与 Seed 同行，模型能力提示独立成行，不再撑乱控件网格。

### 新增：NovelAI Stealth PNG 元数据导入

- 支持读取 NovelAI V5 原图写入 Alpha 通道最低位的 `stealth_pngcomp` 元数据，拖入风格串编辑器后可恢复提示词、角色与生成参数。
- 标准 PNG 元数据扩展支持 `tEXt`、`iTXt` 和 `zTXt`，旧版 NovelAI 图片继续优先读取完整的 `Comment`。
- 增加图片容量、压缩长度和解压大小保护，并补充 V5 Stealth、新旧文本块及损坏数据回归测试。

### 修复：切换 Key 后 Opus 限额不再消失

- 切换 Key 后若 NovelAI 订阅请求失败，侧栏会保留 Opus 限额行并显示红色叉号与“同步失败，点击重试”，不再静默隐藏。
- 切换与重试期间保留带旋转动画的同步状态；仅在请求成功且明确不是 Opus 订阅时隐藏限额行。
- 新增切 Key 请求失败、点击重试恢复以及非 Opus 成功响应的回归测试。

### 修复：补齐 Key 隔离与失败生图记账边界

- 修复 NovelAI 生成失败时仍错误累计个人 Opus 免费图张数的问题；失败和取消请求不再写入个人用量。
- Opus 受限模型判断统一使用官方运行时同步得到的模型清单，未来新增受限模型无需依赖 V5 字符串前缀。
- 新增切换 Key 后忽略迟到预算事件、失败生成和未来受限模型的回归测试。

### 修复：恢复个人使用统计记账

- 修复 NAI5 免费生成的 Opus 张数增量字段错位，成功生成后会按当前 Key 正确累计。
- 生图完成后设置页立即刷新当前 Key 的个人 Anlas 与 Opus 统计，不再必须重新打开页面。
- 校正本机“困困的小群福利”对应的历史 NAI5 生成记录，补记 1 张 Opus 免费图。

### 修复：统一生成按钮与公共队列状态

- 公共队列的加入、排队、等待和生成中状态改为跟随当前主题的同色系渐变，不再固定使用绿色和紫色。
- 队列背景流动、扫光和旋转等待圈仅在完整动效设置下运行，减少或关闭动效时保持静态。
- 成功、取消和失败状态分别保留成功色、主题中性色和错误红色，移动端阴影与桌面端统一。
- 清理遗留生成入口的固定靛蓝样式，确保各生成入口共享同一套空闲/生成中视觉状态。

### 修复：仅在生成中显示粒子渐变

- 普通状态恢复为主题纯色按钮，只有进入生成中状态时才显示同色系渐变、光斑和左右往返动画。

### 优化：主题化生成按钮流光动效

- 生成按钮改为跟随当前强调色的同色系多段渐变，并叠加柔和光斑形成粒子感。
- 渐变与光斑在完整动效模式下左右往返，生成中加快；桌面预览和移动端按钮统一视觉，减少/关闭动效时保持静态。

## 2026-08-22

### 修复：V5 生成按钮的额度提示

- NAI 5 / V5 Curated 在 Opus 免费档时，生成按钮显示「消耗额度」，不再误标为「免费」。
- V4.5 及以下继续显示「免费」；超出免费档并产生 Anlas 费用时显示具体点数，预览区、移动端和 Agent 确认文案保持一致。

### 修复：Opus 限额刷新与错误状态动效

- 点击 Opus 限额时显示旋转刷新弧，刷新期间保留当前额度并标记忙碌状态。
- 官方常量同步失败时改用红色圆环和居中的「×」表示错误，移除不明确的琥珀色小圆点。
- 额度百分比变化继续通过圆环过渡动画表现，消耗额度时不会瞬间跳变。

### 修复：稳定官方常量同步

- 官方 Web 应用 JS 分块请求增加重试，临时网络抖动不会再直接造成 `freeTier`、`models` 等项目部分未命中。
- 部分提取结果不再覆盖上一次运行时常量，并改为 5 分钟后自动重试；完整同步成功后恢复每日同步。
- 前端运行时常量改为无缓存定期刷新，网关稍后同步成功后当前页面也会自动更新，不再永久显示旧的部分失效记录。

### 修复：切换密钥时同步刷新隔离状态

- Opus 限额刷新按 Key 合并并发请求、强制禁用缓存，切换后不会再被旧响应覆盖。
- 公共队列状态绑定发起任务的 Key，切换密钥时立即清理旧任务提示，并忽略旧任务迟到的状态回调。
- Anlas 预算变更事件携带 Key 指纹，旧密钥的保存或生图响应不会覆盖当前密钥的预算显示。
- 新增 Opus 刷新去重与公共队列切 Key 隔离回归测试。

### 修复：调整密钥状态与 Opus 限额布局

- 密钥列表将「使用中」放回操作区，与「备注」「删除」并列；当前密钥显示禁用的「使用中」，其他密钥显示可点击的「使用」。
- Opus 限额移除加油站图标、恢复说明和省略号，改为百分比圆环配合两行简洁信息：上方「Opus 限额」、下方估算图片张数。

### 新功能：按密钥隔离队列、预算与用量

- 公共队列设置、排队任务状态与取消权限按当前 NovelAI API Key 独立保存和校验，旧版单份队列设置会在首次使用时迁移到当前密钥。
- Anlas 本地预算改为按密钥独立计算，个人统计接口只返回当前密钥的数据；电脑与手机切换密钥时不会沿用上一把 Key 的预算或 Opus 状态。

### 优化：密钥、Opus 限额与模型筛选

- 密钥保管箱明确标记当前项为「使用中」；Opus 限额改为按剩余百分比变化的完整圆环，并优化低额度、透支和同步异常的展示。
- 风格串模型筛选收进与「最近更新」一致的下拉框，过滤运行时带出的 Furry、短数字和 inpainting 等遗留标识，仅保留当前可用模型及规范的未来版本。

### 新功能：启动时自动开启安全模式设置

- 全局设置 → 界面与内容显示新增“启动时自动开启安全模式”开关，默认开启；开启后每次重新打开项目都会自动进入安全模式。
- 关闭后项目启动时保持关闭，当前会话仍可通过侧栏或设置手动切换；Agent 的界面偏好工具同步支持该设置。

### 修复：密钥保管箱防误填与统计口径说明

- 「添加密钥」表单加固：密码框标记 new-password 阻止浏览器把其他服务的密码自动填入；新增 pst- 前缀校验，误粘其他服务密钥（如 LLM Key）会直接拒绝并提示；保管箱中已有的非 NovelAI 格式条目显示「格式可疑」标记，便于清理。
- 个人使用统计空状态改为区分「未配置密钥」与「已配置但无计费记录」，并说明口径：只有扣 Anlas 的生成计入个人 Anlas、只有 V5 等受限模型的免费档计入 Opus 张数，V4.5 免费小图不消耗共享资源不计入。

### 新功能：个人用量统计与预算警告

- 全局设置 → NovelAI 新增「个人使用统计（当前密钥）」：本机在当前账号累计花费的 Anlas 与计入 Opus 免费额度的生成张数（按张数折算百分比），按密钥分账号记录，切 Key 不串账；支持一键重置。工作界面侧栏保持不变——实时 Opus 限额（账号整体）+ Anlas 预算倒数。
- 统计口径：仅 V5 等受限模型的免费档生成计入 Opus 张数（透支或超出门槛的按 Anlas 计费不计张数）；生图与永久 Vibe 编码的费用计入个人 Anlas。
- 新增预算警告：本地 Anlas 预算已扣到 0 但本次生成仍需消耗时，弹出红色警告确认框（Agent 代生成同样拦截）；预算未用尽但不足以覆盖本次消耗时，在原确认弹窗追加提示。

### 新功能：NovelAI 多密钥保管箱

- 全局设置 → NovelAI 支持保存多把 API Key，每把可命名备注（如“车队 A / 备用号”）；点击「使用」即切换当前密钥，生图、Opus 限额、网关代理全部即时跟随，无需刷新页面。
- 密钥列表脱敏展示（pst-…XXXX），支持修改备注与删除（带确认）；首次打开自动把现有单密钥收编为「默认密钥」，原「记住 API Key」语义不变（控制当前密钥是否跨会话保留）。

### 性能：本地启动提速与阶段耗时显示

- 本地启动（npm run dev:local）触发的构建改用快速通道（vite + esbuild，跳过 tsc 类型检查），构建耗时约缩短三分之一；完整类型检查仍由编辑器与提交前钩子把关。
- 官方常量同步改为网关就绪 30 秒后再执行，不再挤占启动期网络。
- 黑窗口启动日志显示各阶段耗时：构建耗时、核心页面服务（含本地 D1/R2 存储恢复）耗时、图片网关耗时与总耗时，等待时能看清进度。

### 修复：风格串模型筛选改为常驻

- 模型筛选条不再依赖列表内容：无论有没有风格串、有几种模型，桌面筛选条与手机筛选面板始终显示，选项固定为可选模型清单（含网关同步到的新模型），筛选中无匹配时列表正常显示“暂无数据”。

### 修复：AITag 模型筛选归并与首图缓存重试

- AITag 模型筛选项按系列归并：去掉元数据中的版本哈希后缀（如 "NovelAI Diffusion V4.5 1229B44F" 归并为 "NovelAI Diffusion V4.5"），不再随加载出现一堆重复选项；详情面板的模型名同步清理。
- 修复首图缓存一旦遇到上游 502 就永久放弃的问题：错误状态的作品会在后续加载时自动重试；批量缓存增加连续失败熔断（连续 2 次失败即暂停本轮），避免 aitag.win 被挑战/限流时继续轰炸并刷屏错误日志。

### 新功能：模型版本标签与筛选

- 风格串列表新增「模型筛选」行（桌面标签条 + 手机筛选面板），按各串生成参数中的模型版本过滤；未设置模型的旧串自动归入 V4.5 Full，卡片标题旁以紫色徽标显示模型版本。
- AITag 筛选面板新增「模型版本」下拉（桌面与手机），按首图 NovelAI 元数据中的模型过滤已加载条目，与收藏筛选同机制。
- 历史图片详情的参数面板首行新增 Model 项，一眼区分每张图用的模型；旧历史记录（未记录模型时期生成）显示 V4.5 Full。

### 维护：「画师串」更名为「风格串」

- 决定图片样子的不只是画师 Tag，页面与全部相关文案统一从「画师串」改为「风格串」（侧栏、列表页、编辑器、Agent 工具描述、README 等）；历史文档记录保留原名。

### 新功能：常量同步失效时生成前强制警告

- 官方常量同步失效（提取全灭或超过 48 小时未更新）时，点生成不再静默按可能过期的规则计费：估算为免费的生成会弹出红色警告确认（说明失效原因与风险）后才继续；估算需扣 Anlas 的生成在原确认弹窗中追加警示。Agent 代生成路径同样拦截。
- 采用警告确认而非直接禁止：同步与生成走不同的官方域名，可能一通一断，由用户确认后仍可继续生成。

### 新功能：常量同步健康监控与自检

- 官方常量自动同步现在记录健康状态：每次同步逐项标记命中/未命中并持久化，页面抓取失败或提取全部失效会在网关日志告警；侧栏 Opus 限额行出现琥珀色圆点并附详细原因（同步失效或超过 48 小时未更新），杜绝"项目能跑但常量早已过期"的静默失效。
- 新增联网自检命令 `npm run test:live-sync`：对真实官方 Web 应用逐项验证提取器，任何一项未命中即失败，可随时手动确认同步链路健康。
- AGENTS.md 划定常量同步保护区：后续任何 AI 修改相关文件必须通过单元测试与联网自检，禁止删除或放宽相关测试。

### 新功能：官方规则常量自动同步

- NovelAI 的模型清单、Opus 限额换算系数、免费档门槛（面积/步数）与 Anlas 成本公式系数官方均未提供查询接口，本地网关现会每天自动从官方 Web 应用提取这些常量并缓存到 local-data，官方调整后项目无需改代码即可跟随。
- 生成模型的下拉列表自动追加官方新模型（如未来 V6），费用确认与本地预算扣减使用同步后的门槛与系数；提取失败时回退内置默认值，功能不受影响。
- 导入元数据中的未知模型标识生成时原样透传给 NovelAI，由服务端裁决，不再强制回落到 V4.5 Full。

### 修复：Opus 限额查询接口域名

- NovelAI 的订阅接口对第三方工具只开放 image.novelai.net（api 域名返回 400），网关代理已改用正确域名，限额组件恢复真实数据。

### 新功能：Opus 限额适配拼车共享账号

- Opus 限额为全账号共享：其他成员生图同样消耗额度，侧栏限额组件改为每分钟自动同步服务端真实状态，并支持点击立即刷新。
- 使用 V5 等受限额模型生成前，会先刷新真实额度再计算费用并弹出确认：他人刚把额度耗尽或透支时，不会再用“免费”误判导致意外扣共享 Anlas；本地预算扣减在透支快照过期时也会向 NovelAI 重取真实状态。

### 新功能：Opus 免费生成限额显示（随 V5 引入）

- 侧栏 Anlas 预算下方新增「Opus 限额」独立组件：实时显示 NovelAI Opus 免费生成额度剩余百分比、约剩张数与每日恢复速度，附进度条；透支后变红并提示所有生图将消耗 Anlas。非 Opus 订阅或未配置 API Key 时不显示，与官方一致。
- 额度映射与 NovelAI 官方 Web 应用逐行对齐（透支显示 0、百分比钳制 0–100、剩余张数 17.3 系数、每日恢复 86400/恢复秒数）并有单元测试锁定；数据经本地网关代理 NovelAI 订阅接口获取，自动剥离支付等敏感字段，生图完成后与每 5 分钟自动刷新。
- 生图费用估算同步官方规则：Opus 限额透支后，V5 的小图步数免费生成改为按 Anlas 计费（V4.5 及以下不受影响），本地预算扣减与生成前费用确认弹窗均按此计算。

### 新功能：生成模型可选（支持 NovelAI V5）

- 生图实验室参数面板新增「生成模型」选择器，可在 V5 Full / V5 Curated / V4.5 Full（默认）/ V4.5 Curated / V4 Full / V4 Curated 之间切换；模型标识与官方 2026-08-22 版 Web 应用注册表逐一核对。
- V5 沿用 v4_prompt 结构与 params_version 3，现有参数（多角色、Variety+、CFG Rescale 等）无需改动即可在 V5 上使用；Anlas 成本公式 V4/V4.5/V5 相同，费用估算保持准确。
- 按官方边界做能力提示与拦截：V5 暂不支持 Vibe Transfer 与角色参考（选择后参数面板、Vibe 面板、角色参考面板均给出提示，生成前会明确报错）；导入 NovelAI 图片元数据时自动沿用其中的模型标识。
- 旧画师串未设置模型时行为不变，仍按 V4.5 Full 生成。

### 维护：新增 AI 工作日志

- 新增根目录 `AI_WORKLOG.md`，并在 AI 协作规则中强制要求：任何 AI 工具每次修改项目后，登记模型名、日期与所做工作，且与改动进同一个提交，便于追溯多个 AI 协作留下的修改。

## 2026-08-20

### 新功能：AITag 固定为 NovelAI 来源

- AITag 页面、缓存状态、本地索引与项目 Agent 统一固定检索 NovelAI 来源，不再提供 Stable Diffusion、ComfyUI 或“全部类型”分类，避免混入不需要的生成体系。
- AITag 桌面筛选改为以筛选按钮为锚点在按钮正下方展开，保留缓存、排序和月份选项；手机筛选同步移除类型选项并明确搜索 NovelAI 元数据。
- 同步审计工具栏浮层，灵感筛选和角色抽卡设置也改为锚定各自触发按钮，避免面板跟随整条工具栏右侧定位而与按钮脱节。

### 新功能：过滤 AITag 无效短元数据

- AITag 图片导入、保存画师串与加入灵感时，会按最终有效元数据的 UTF-8 字节数检查内容；少于 30 字节的 Emoji 或其他短占位内容直接视为无可用元数据。
- 作品页共享工具栏统一建立高于图库卡片的显示层级，修复历史管理菜单被图片遮挡的问题，并同步避免角色抽卡设置、AITag 筛选等浮层出现同类遮挡。

### 新功能：作品名称遮挡可独立设置

- 全局设置的安全模式下方新增“同时隐藏作品名称”开关，默认保持开启；关闭后安全模式只遮挡图片，作品名称与标题输入框正常显示。
- 名称遮挡开启时继续保留原有交互：点击名称只显示名称，点击图片同时显示图片及对应名称，并沿用离开后自动恢复规则。
- 修复设计主题预览在白天模式仍显示黑色侧栏的问题，缩略预览现在会随明暗模式切换配色。

### 修复：安全模式覆盖与 AITag 连接

- 画师 Tag（网格与展开列表）、角色 Tag 和画师串卡片现在完整隐藏名称；点击名称只显示名称，点击封面则同时显示封面与对应名称。
- 安全模式图片遮挡会跟随明暗主题：亮色主题改为明亮低饱和模糊，暗色主题继续使用深色模糊，切换主题时即时同步。
- AITag 本机代理改用系统网络传输访问 aitag.win，避开 Node 请求被 Cloudflare 挑战页拦截导致的 403 与“连接失败”；远端 Worker 请求头同步更新。

### 新功能：安全模式同步隐藏作品名称

- 安全模式现在同时遮挡 AITag、Pixiv、Danbooru 与灵感库中的作品名称，避免仅遮住图片时仍从标题暴露私人浏览内容。
- 点击作品名称只临时显示该名称；点击作品图片则同时显示当前图片及其对应名称，不会解锁同页其他作品。
- 名称与图片沿用安全模式的自动恢复规则：鼠标移出、点击外部、切页、窗口失焦、进入后台或按 Esc 后重新遮挡。

### 新功能：公共队列服务地址可自行配置

- NovelAI 设置新增公共队列服务地址输入框，默认填入现有的 st-chatu8 兼容服务地址，也可切换到用户自行部署的兼容服务。
- 既有的启用状态、排队个性语与显示选项保持不变；旧配置缺少地址字段时自动补入当前服务，不会清空或覆盖原有设置。
- 网关统一校验服务地址，并让每个正在执行的排队任务固定使用加入时的地址，避免任务途中修改设置导致完成或退出请求发往另一台服务。

### 文档：明确独立维护与原项目来源

- README 明确 NAI Atelier 基于 kirafishy/NaiPromptManager 二次开发并独立维护，保留原项目 README 的 MIT 许可声明与来源说明。

### 新功能：NAI Atelier 设计主题与个性化系统

- 将原有界面正式整理为首套“NAI Atelier”设计语言；主题与白天、黑夜、跟随系统三种明暗模式彼此独立配合，既保留现有布局和功能位置，也统一全站色阶、表面、边框、阴影、排版与交互反馈。
- 外观设置新增实时个性化：可选择预设或任意自定义强调色，并调节界面密度、圆角语言、实色/透光表面、字号与动效；设置保存在本机，可一键恢复主题默认值。
- 主题实现改为可扩展的语义令牌和偏好模型，为后续增加完全不同的前端设计语言预留统一入口。

### 修复：Tag 词库检查在手机和本机恢复可用

- 词库状态与更新改为经由当前 NAI Atelier 本地服务转发，不再让浏览器直接访问自身的 `127.0.0.1:3002`。
- 保持词库更新服务仅监听电脑本机；局域网访问仍须通过本地服务的访问验证。

### 优化：设置内容层级与词库操作布局

- 移除各设置内容区与顶部栏、桌面侧栏重复的页面标题和说明；桌面依赖侧栏高亮定位，手机依赖固定顶部标题与返回入口，内容直接从实际设置项开始。
- Tag 补全词库改为紧凑横向卡片：说明在左、词库来源和更新操作在右；窄屏自动纵向排列，避免操作区被压缩或留下无意义空白。
- 本地服务状态的刷新操作移至对应分组标题，避免脱离语境地占据页面顶部。

### 新功能：设置收敛为创作与维护分区

- 全局设置精简为“界面与内容显示、NovelAI 与 Anlas、项目 Agent、数据与维护”四个分类；Anlas 预算随 NovelAI 连接与队列设置归并，关于信息不再占用独立页面。
- 数据与维护集中 Tag 词库、手机小图缓存、电脑缩略图缓存、重要数据备份说明与本地服务状态。电脑缓存容量和数量直接读取媒体网关实际索引，状态可手动刷新。
- “关于 NAI Atelier”增加一键打开个人 GitHub 仓库的入口；明确 GitHub 只保存代码，重要个人数据须单独完整备份 `local-data`。

### 优化：全局设置按分类拆分为独立子页

- 外观与隐私、NovelAI、项目 Agent、Anlas、Tag 词库、手机缓存和关于分别在独立内容页中打开，不再在同一张长页面中堆叠。
- 桌面端左侧分类导航直接切换当前子页；手机端因侧栏隐藏，先显示分类选择列表，进入子页后可返回列表。既有“直接打开 Agent 设置”等应用内事件仍会落到对应分类，所有设置项的即时保存、确认操作和数据结构保持不变。

### 修复：侧边栏沿用的旧产品名

- 侧边栏顶部原作者遗留的“咒语构建终端”已统一为正式英文名 NAI Atelier，不再与浏览器标题、设置和文档的品牌名称冲突。

### 维护：正式名称确定为 NAI Atelier

- `NAI` 作为 NovelAI 的常用简称统一使用全大写，`Atelier` 与其以空格分隔，正式名称定为 NAI Atelier；GitHub 仓库与 npm 包标识同步使用 `nai-atelier`。
- 界面、浏览器标题、启动器、项目元数据、网络 User-Agent、Agent 身份与 README 全部采用新名称；桌面快捷方式同步更名。上游来源说明、MIT 原作者 kirafishy 的版权署名、现有本地目录、Cloudflare 项目名与 st-chatu8 桥接标识保持不变。

### 维护：产品更名为 NaiStudio

- 产品对外名称、浏览器标题、局域网与 Pixiv 提示、启动日志、Agent 身份和项目元数据统一更名为 NaiStudio，以准确体现提示词、角色、画师、图库、灵感与创作历史组成的完整本地工作台。
- README 明确保留基于 kirafishy/NaiPromptManager 二次开发的来源说明；MIT 许可证继续保留原作者 kirafishy 的版权署名。现有本地目录、Cloudflare 项目名与 st-chatu8 桥接标识保持不变，避免影响已有安装、部署和同步数据。

## 2026-08-16

### 修复：平板区间按返回键直接退出页面而不是关闭详情层

- 历史返回层此前只在 <768px（手机）注册，而图库详情在 <1280px 都是全屏覆盖、历史页灯箱与灵感详情的模态在平板上同样存在——768~1279px 打开详情后按系统/浏览器返回键会直接离开整个页面。注册区间改为与覆盖层存在区间一致的 <1280px，桌面侧栏形态（≥1280px）不受影响。

### 文档：LICENSE 补回原作者版权署名

- MIT 要求再分发时保留原项目的版权声明；本仓库 fork 自 kirafishy/NaiPromptManager，版权行改为 "Copyright (c) 2026 kirafishy and NaiPromptManager contributors"，为独立开源做好许可合规。（顺带：prompt-agent 的会话原子写入在 Windows 上遇到与 pixiv 令牌同款的偶发 EPERM，补上同样的退避重试，消除提交门禁的间歇性拦截。）

### 优化：worker 灵感接口——schema 自愈进程级只跑一次、批量操作单往返

- `ensureInspirationSchema` 此前在每个灵感请求前都执行约 20 条 DDL（1 建表 + 16 补列 + 3 索引），本地长期运行的服务重复执行纯属浪费；现在进程内只跑一次（DDL 本身幂等，冷启动仍会自愈）。
- 批量更新/删除改为一次构建 SET 子句 + `db.batch` 单往返（此前是 N 次串行 UPDATE / N 次 SELECT+DELETE）；批量删除的归属查询改为分块 IN（D1 单查询参数上限 90 检查），资产清理逻辑不变。字段构建抽为共享的 buildInspirationSetStatements，单条更新与批量更新同源。

### 优化：灵感页搜索防抖与派生计算 memo

- 搜索框此前每击键一次就对全量 items 做一次含 prompt/notes 大文本拼接的过滤重算，现在 250ms 防抖；侧栏来源计数从"每次渲染 × 每来源遍历全表"改为一次 useMemo 聚合；每张卡片的板名查找从 O(boards) 的 find 改为预构建的 Map。大库（几百上千条）下筛选与勾选操作的重渲染成本显著下降。

### 优化：灵感卡片缩略图管道修真 + 加载策略修正

- 排查发现灵感卡片的"thumb-320"完全空转：`/api/inspirations/{id}/image` 不在客户端 canUseMediaGateway、网关 getValidatedSource、worker MEDIA_INTERNAL_SOURCE 三处内部路径白名单里，历史收藏类灵感的卡片一直在直拉 R2 完整原图。现在三处白名单同步放行（附回归测试），卡片真正走网关缩略图，详情页仍看原图。
- 卡片去掉 `eager`：此前所有过滤命中的卡片挂载即并发请求，SmartImage 的懒激活与两屏预取被短路；现在与其它图库一致。
- 列表容器补上遗漏的 `workspace-card-grid`（content-visibility），视口外卡片不再立即布局绘制——其它六个图库都有，唯独灵感库漏了。

### 重构：图库详情页设计语言统一（共享 DetailSidePanel 组件族）

- 此前五个页面的作品详情各有一套：断点分裂（Pixiv/Danbooru 在 xl 切侧栏、AITag 在 md 就切——768~1280px 平板区间出现"列表+详情上下堆叠"的畸形中间态、历史页/灵感详情又是另外两套）、按钮三套语言（共享 ToolbarButton / 手写原生 button / AITag 手写 40×40 彩色实心钮）、头部与图片容器高度单位（h-14 vs 自适应、62vh vs 固定 520px）各自为政。
- 新增共享组件族 `components/DetailPanel.tsx`：**DetailSidePanel**（统一"移动全屏覆盖 → xl 右侧栏"骨架 + h-14 头部 + 返回/关闭，兼容 agent 停靠与滚动位置缓存）、**DetailImageStage**（统一圆角 2xl 容器 + 可选多页翻页控件）、**TagChip/TagChipGroup**（统一可点击标签 chip）。
- 四个图库全部迁移：Pixiv/Danbooru 面板与头部换用共享件（Danbooru 的手写返回/关闭/原帖链接退回 Toolbar 系）；AITag 修复平板中间态（统一为 xl 侧栏 + 移动端隐藏列表，与兄弟页面一致），手写彩色按钮换为 IconButton 的语义色调（画师串/灵感/实验室），外链药丸升级为 ToolbarLink，图片高度 520px→62vh；历史页灯箱保留模态范式，操作按钮（导入/加入/下载/删除）统一为 ToolbarButton/ToolbarLink。Pixiv 翻页与 AITag 多图纵向堆叠保留为两种合法的多页模式。灵感详情是编辑器型模态、范式不同，本次不动。

### 修复：打开图库详情时背景列表整片重新加载

- 原因：SmartImage 按实测像素宽动态选缩略图档位（160~960），而详情面板打开会把网格从单栏挤成 `1fr+460px` 双栏（移动端更是整栏隐藏、宽度归零）——每张卡片的档位随之跳变（如 640→480），缓存键全部失效，整列表重新请求并闪占位；关闭详情又跳回来再重载一遍。Pixiv、Danbooru、AITag 三个图库共用这套布局与组件，机制上都会发生。修复：给档位加"棘轮"（每张图只升不降）——临时挤压/隐藏不再触发降档，缓存键保持稳定；真实的窗口/布局放大仍会升档。新增 ratchetVariantWidth 纯函数与 5 个单元测试覆盖挤压、归零、恢复、升档序列。

### 优化：Pixiv 卡片封面改为 medium 源、原图只在校验详情时加载

- 排查发现 Pixiv 封面慢的两个叠加原因：其一，卡片缩略图源用的是 `large`（约 1200px master，单张 0.3-1.5MB），经网关缩成 320px 封面，上游流量是所需的 5-10 倍；其二（更重），卡片 SmartImage 带了 `upgradeSrc=original` 且升级是"进入视口即触发"——**每张滚到的卡片都在后台拉完整原图（2-8MB）**，与封面缩略图抢网关并发槽。现在卡片源改为 `medium`（540px 真实比例，320px 显示下仍是缩小显示不糊，仅 2x 高分屏全宽时略低于 640 理想值、肉眼无感），并移除卡片原图升级——原图只在点开详情后加载（详情页本就先出 large 预览再升原图，行为不变）。网关 feed 预热的取源顺序同步改为 medium 优先，保证预热缓存键与卡片请求一致。单页 30 张封面的上游流量从 70MB+（30 大图+原图）降到约 4-6MB，缩略图不再与后台原图抢带宽。Danbooru/AITag/历史页卡片本就没有原图升级，不受影响。

### 优化：Pixiv 图库下一页 feed 投机预取（JSON 与缩略图一起备好）

- Pixiv 是游标分页：此前触底"加载更多"才开始请求下一页 feed（含上游往返），再等缩略图。现在当前页返回后立即用 nextCursor 后台预取下一页——网关对 feed 响应本就自动预热缩略图，预取等于把 JSON 和图片一并提前备好；同模式同游标触底时直接消费，预取失败自动回退。推荐流/榜单/搜索/画师页四种模式均生效，Pixiv 上游往返（最长的一段等待）从滚动路径上移走。

### 优化：Danbooru / AITag 图库下一页投机预取

- 此前连续滚动的链路是"哨兵触底 → 请求下一页 JSON（0.5-2s）→ 预热/抓取图片 → 渲染"，JSON 往返卡在滚动路径上。现在当前页稳定后立即后台预取下一页：Danbooru 同时把预取页的缩略图提交预热，AITag 按当前筛选（在线/本地缓存）走对应接口；触底追加时同签名同页直接消费预取结果，预取失败自动回退正常请求。用户滚到底时内容与图片基本就位，追加等待从"JSON+图片"缩短为"渲染"。

### 优化：画师/角色封面候选枚举从严格串行改为 3 并发

- Danbooru 封面候选此前按 300ms 严格串行枚举（每 Tag 一次 posts API 请求）：首屏预取 40 个画师/角色封面要 12 秒才枚举完，封面图才开始预热。改为最多 3 并发 + 100ms 启动间隔（有效速率约 6/s，低于 Danbooru 匿名接口 ~10/s 限制），遇 429 整体退避 2 秒。14 天本地缓存不变，冷缓存首屏枚举时间约缩短一半以上。

### 优化：网关缩略图并发提档（12/8/4/2 → 16/12/8/4，预热 4 → 6）

- 远端图单张抓取 0.8-3s 是纯网络等待，sharp 缩放每张仅几十毫秒——原档位按 CPU/内存保守标定，卡错了瓶颈资源：中档机器 4 并发填满一页 40 张要 10s+。新档位仍按机器级别约束 CPU，但允许更高的并行抓取；后台预热并发 4 → 6。同机器下图库首屏与追加页的填图速度约提升一倍。

### 重构：JSON 元数据提取纯函数从 ChainEditor 抽到 metadataService（首片拆分）

- `extractRawMetadataFromJsonText`（Comment 对象/字符串、生成参数 JSON、Description、纯文本五级回退）从 2196 行的 ChainEditor 组件迁到 services/metadataService.ts，与 parseNovelAIMetadata 同处一层，并补 7 个回退分支的单元测试。这是巨石组件拆分计划的第一片：先抽纯逻辑、可测试的部分。

### 加固：R2 key 净化与 LAN 限流 IP 信任顺序

- `/api/upload` 的 folder 与扩展名、外链转存的资产 id 此前都直接拼进 R2 key，客户端可注入 `/`、`..` 等字符写出任意前缀的 key（如伪装成 `local-history/` 路径样式）。现在统一净化为单段安全字符（字母数字与 `_-`）。
- LAN 密码 5 次锁定用的 IP 主键改为 `CF-Connecting-IP` 优先（Cloudflare 边缘写入、不可伪造），`X-Nai-Client-IP` 退居其次——本地形态下它由网关从 socket 覆写仍然可信，但公网部署形态下客户端可伪造并轮换取值绕过锁定。本项目声明只跑局域网，此项为部署形态变化时的兜底。

### 重构：worker 与本机网关的图片白名单/LAN cookie 收敛为单一来源

- 远程图主机白名单与 LAN 访问 cookie 名此前在 worker（TS/WebCrypto）与 media-gateway（Node/node:crypto）各维护一份，"改一漏一"会直接断图或断鉴权。现在两边都从 `worker/sharedWhitelist.mjs` 导入（沿用 imageDimensions.mjs 的跨运行时共享先例）；网关刻意多出的 i.pximg.net 与 443 端口校验保持不变，注释明确标注这是有意不对称。

### 重构：删除 worker 中个人模式下不可达的多用户死代码（-840 行）

- bcrypt 登录体系（/api/auth/login、guest-login、logout、第二处 auth/me、getSessionUser 会话中间件）、/api/users 全套 CRUD（建号/改密/配额/角色，位于 410 禁用门之后永不可达）、initDB 里的 admin_996 / nai_guest_123 默认弱口令播种——全部删除，`bcryptjs` 依赖随之移除，worker 打包体积 251.6KB → 195.1KB。这些代码此前给维护者"存在账号体系"的错觉，且默认弱口令在关闭个人模式开关后会复活。会话/用户表保留在 schema 中以兼容既有数据库，不做迁移。

### 优化：keep-alive 页面改为最近使用保留 4 个，内存不再单调增长

- 9 个 keep-alive 视图全部是重型图库，此前只挂载不卸载：访问过的每个页面都常驻内存（隐藏挂载），长时间使用内存只升不降。现在按最近使用排序、最多保留 4 个，超出淘汰最久未访问的；正在展示的视图始终在队尾不会被淘汰，被淘汰的视图再次访问时按原逻辑重新挂载并恢复数据。排查中确认 `localHistory.prepare` 内部已有 single-flight 去重，历史迁移的并发风险实际不存在，未做多余改动。

### 修复：Pixiv 令牌原子写入在 Windows 偶发 EPERM

- `writeAtomic` 的 rename 在 Windows 上会被杀毒/索引器短暂锁定刚写入的临时文件而偶发 EPERM/EBUSY（曾导致单测间歇性失败、拦截提交）。现在带 25ms 递增退避重试最多 5 次，仍失败才抛出。

### 重构：worker 图片来源校验抽为可测模块并补 8 组用例

- `validateMediaSource` 与 MEDIA_VARIANTS/REMOTE_HOSTS/INTERNAL_SOURCE 常量从 5000 行的 worker/index.ts 抽到独立 `worker/mediaValidation.ts`（esbuild 打包验证通过），新增 10 个单元测试覆盖：内部路径白名单（assets/local-history/vibes/character-references/st-chatu8）、远程图 https+主机白名单+凭据拒绝、大小写归一、空值/超长/换行/垃圾输入。这是 worker 侧第一批单元测试。

### 修复：Danbooru 图库搜索竞态守卫（抽出共享 useStaleGuard hook）

- `DanbooruGallery.load` 是四个图库中唯一没有竞态守卫的加载路径：快速连续搜索/跳页时较慢的旧响应会覆盖新结果。把此前为 AitagGallery 写的守卫模式抽成共享 `useStaleGuard` hook（begin 取序号 / isCurrent 判有效），两个图库统一接入，并配 renderHook 回归测试（新加载使旧序号失效、卸载后全部失效）。引入 @testing-library/react + jsdom 为后续组件测试铺路。

### 工程化：引入 vitest 并补 services 层单元测试

- 新增 vitest（node 环境纯逻辑测试）与 `npm test` 命令，pre-commit 钩子同步纳入。首批 27 个用例覆盖 services 层纯逻辑：灵感标签工具（含 sourceLabel 的 pixiv 回归）、Prompt 编译顺序（基础→前置模块→主体→后置模块、激活开关、逗号清理）、AITag 元数据解析（JSON 数组容错、图片地址组装优先级）。前端与 TS 侧此前零测试设施。

### 重构：删除 worker 中的 no-op 审计日志体系（-597 行）

- `writeSystemLog`/`incrementDailyStat`/`logAccess` 函数体开头即 return（多用户时代的审计日志在个人模式被有意禁用），但 43 个调用点仍在每次请求时 eagerly 构造 metadata 对象——纯浪费且严重误导维护者（看起来有审计，实际什么都不记）。本次删除全部调用点与函数定义及其专属助手（truncateLogString/sanitizeLogValue/stringifyLogMetadata/getClientIp/isMissingLogSchemaError/LOG_STRING_LIMIT），行为完全不变。

### 修复：pinned 封面缓存无总量上限，超限后反噬普通缩略图缓存

- 固定封面（画师/角色 Tag 封面 pin 标记）此前不设上限：pinned 累计超过 1GB 后，LRU 淘汰的 900MB 目标永不达成，每轮都会清空全部普通缩略图（图库滚动体验退化），磁盘占用仍持续增长。现在 pinned 设 256MB 上限：超过时先按"最久未访问"淘汰固定封面到 200MB 以内再走常规淘汰，并输出告警日志。正常画师/角色数量级（每张数十 KB）远达不到该上限，行为不变。

### 工程化：schema.sql 与运行时真源对齐

- 旧 schema.sql 已严重脱节（缺 base_prompt/subject_prompt/modules 等 6 列、缺 settings/vibe/aitag 等多张表）且开头是具破坏性的 `DROP TABLE`、无任何执行管道引用——照它建库必翻车。重写为 worker 内嵌 INIT_SQL 的镜像快照：12 张表全部 `CREATE TABLE IF NOT EXISTS`，附 initDB 自愈补列清单与延迟建表说明，头部明确"运行时真源在 worker、此文件仅作人读参考"。

### 工程化：pre-commit 质量门禁钩子

- 新增 `scripts/install-git-hooks.mjs`（经 npm `prepare` 在 install 时自动装配）：每次 git commit 前自动跑 eslint（0 错误才放行）、`tsc -b` 类型检查与单元测试，任一失败即阻止提交——此前所有检查全靠手跑，坏代码可以畅通进入 main。

### 工程化：引入 ESLint 质量门禁

- 新增 ESLint 9 扁平配置（typescript-eslint 推荐 + react-hooks 规则）与 `npm run lint` 命令：**0 错误**，327 个警告（约 287 处 any、27 处 hooks 依赖告警）作为后续逐步收敛的清单。规则取向：只开正确性检查、不管风格——与本库 `cond && effect()` 惯用写法和不用的对齐参数兼容。顺手清理：`.wrangler` 构建缓存纳入忽略、4 处 prefer-const、1 处 @ts-ignore 改 @ts-expect-error、历史页缓存请求的自引用 let 改 const。

### 工程化：TypeScript 开启 strict 模式

- 全项目类型检查从宽松切换到 `strict: true`。迁移中共修复 19 处类型错误，其中包含一个真实潜伏 bug：灵感来源标签映射表缺少 `pixiv` 键（Pixiv 来源的灵感标签会显示为 undefined）。其余为索引类型声明错误、死默认值、可空参数收紧与隐式 any 标注。

### 修复：worker 兜底错误透传与库内 JSON 列裸解析

- 兜底 catch 此前把 `e.message` 原样返回客户端，D1/R2 内部报错细节（SQL 片段、内部路径）会直接暴露；现在完整异常进服务端 console.error，客户端统一收到简短文案。带业务语义的校验错误本就在各路由内就地捕获返回 4xx，不受影响。
- chains/artists 的 GET 与 DELETE 路径对 tags/modules/params/variableValues/benchmarks 等库内 JSON 列直接 `JSON.parse`：一条脏数据就让整个列表接口 500，或让画师条目因 benchmarks 列损坏而**无法删除**。统一改用已有的 `parseStoredJson` 安全助手，损坏列回退为空值。

### 修复：画师基准图生成队列卸载/暂停后仍启动新任务

- 队列处理 effect 的 `processNext` 此前无生命周期控制：离开画师库页面后队列会继续启动新的 NovelAI 生成（持续扣费），节流等待期间点"暂停"也无法阻止旧闭包继续开工。现在节流等待结束、真正调用生成接口前检查存活与暂停标记（暂停用 ref 感知，避开旧闭包读到过期 state），命中即复位 isProcessing 并停止；已付费的进行中任务仍允许完成并落库，不浪费额度。

### 修复：AITag 图库搜索/筛选竞态与卸载后缓存污染

- `loadWorks` 此前只在追加模式做了 querySignature 校验，非追加路径（换搜索词/筛选/排序/跳页）完全没有 stale 检查：快速连续操作时较慢的旧响应会覆盖新结果，且无条件写入模块级 `aitagPageCache`——组件卸载后迟到的响应也会污染全局页面缓存，下次进入页面还原出错误数据。现在每次加载持有序号，等待返回后若已有更新的加载或组件已卸载则整体丢弃（不写状态、不写缓存、不弹错误）。

### 修复：连续提示时新 toast 被旧计时器提前清掉

- `notify` 每次都新起一个 3 秒 `setTimeout` 且不保存句柄：连续两次提示时，前一个计时器到点会把后一个新 toast 提前清掉。现在先 clear 旧句柄再挂新计时器，提示总是完整显示 3 秒。

### 修复：App 主流程错误处理裸奔（加载失败无感知、失败后永久卡加载态）

- `loadArtists`/`loadInspirations` 此前无 catch，切换到画师库/灵感页时若请求失败会成为 unhandled rejection，用户毫无感知；现在失败会 console.error 并弹错误提示。
- `refreshData` 的 catch 此前只识别"Database not configured"，其余错误被静默吞掉；现在其他错误也会提示。
- 创建、Fork、更新、删除画师串五个操作此前无 try/finally：数据库一旦抛错，`setLoading(true)` 之后永远无法复位，界面永久卡在加载态且导航不会发生；现在失败提示 + finally 复位加载态。

### 修复：画师库启动时裸 JSON.parse 可能整页白屏

- `nai_fav_artists`（收藏）与 `nai_copy_history`（复制历史）两处 localStorage 读取直接 `JSON.parse` 无保护，缓存一旦损坏（该 key 会被 Agent 面板并发写入，概率真实存在）画师库 useEffect 即抛错白屏。现与同文件已有的安全版本对齐：try/catch 回退为空，并用 `Array.isArray` 挡住"合法 JSON 但不是数组"的情况（`new Set(5)` 同样会抛 TypeError）。

### 修复：/api/media 与 /api/assets 代理缺少异常兜底

- 两段路由在主 try 之外执行：`/api/assets` 的 `decodeURIComponent` 遇到畸形编码（如孤立的 `%`）或 R2 读取抛错时会变成未捕获异常，客户端拿到 workerd 泛型 500 而非 JSON。现在两段都有 try/catch，返回结构化错误并 console.error 记录原始异常。

### 修复：/api/admin/stats 查询已被移除的 daily_stats 表导致必然 500

- 该端点查询的 `daily_stats` 表会被 `removeLegacyLoggingStorage` 一次性 DROP 且从不重建（`ensureAccessLogsSchema` 只重建 `access_logs`），个人模式下访问必返 500；且全项目无任何前端调用方，属多用户时代遗留。与 `/api/admin/logs` 等同类处理：纳入个人模式 410 禁用清单。

### 版本号机制：按提交历史校正到 0.79.0，并建立自动递增规则

- 按提交历史推断校正版本：0.5.0 自 2026-07-14 独立维护首次提交设定后从未变动，期间已积累 74 个 `feat:` 提交；按"feat = minor 递增"规则回溯，版本校正为 **0.79.0**。
- 新增 `scripts/bump-version.mjs`：一条命令完成版本递增（`major` / `minor` / `patch` / `set:X.Y.Z`），自动同步 package.json、package-lock.json 与 README 版本徽章，消除三处手工同步。
- 设置页"关于"的版本号改为 `vite.config.ts` 注入的 `__APP_VERSION__` 构建常量（该 define 此前已定义但从未被使用），新增 `env.d.ts` 类型声明；代码中不再允许硬编码版本字符串。
- 新增根目录 `AGENTS.md`（AI 编码工具通用规则文件）：约束每次修改完成即提交、每个提交按类型自动递增版本（feat→minor、其余→patch、破坏性变更与数据迁移→major）、CHANGELOG 记录与语言风格约定。

## 2026-08-12

### 画师/角色 Tag 目录封面自动预取并固定保存

- 打开画师/角色 Tag 页时,自动预取当前页可见（前 40 个）条目的封面候选：调用 `getCoverSet`（14 天本地缓存 + 300ms 串行限流,不重复打 Danbooru API）,把候选图提交 `POST /api/media/prewarm?pin` 抓取并**固定保存**（不参与 1GB LRU 淘汰）。滚动/浏览时封面已就位,秒开不依赖网络；已固定的封面自动跳过,不重复。画师页实测预取 40 个封面全部落盘（pinned 52→92）,角色页预取请求正常（多数命中此前浏览已固定的封面）。
- 修复预热队列 pin 任务的关键 bug：内部哨兵后缀 `\u0001pin` 为 4 字符但截断用了 5,导致 pinned 任务的来源 URL 尾部被多删 1 字符、抓取全部失败——此前"固定保存"实际从未生效。新增回归测试（pinned 任务 source 不被截断）,55+ 测试通过。

### 画师/角色 Tag 封面缩略图固定本地保留（不受 1GB 缓存上限影响）

- 封面图（DanbooruCover 从 Danbooru 拉取的候选缩略图）此前走网关缩略图缓存，但会被 1GB LRU 上限淘汰，长期不看的画师/角色封面会丢、重看时重新抓取。现在封面图请求附加 `pin=1`（SmartImage 新增 pin prop，DanbooruCover 启用）：网关将该缩略图标记为 fixed，**永不参与 LRU 淘汰**，1GB 上限只作用于普通图库缓存；固定保留的封面总量为画师/角色数量级（每张数十 KB），占用可控。实测画师页 26、角色页 51 个封面请求全部带 pin 且落盘标记；图钉“设为封面”的图此前已永久保存在本地 R2（/api/assets），链路不变。

### 哨兵提前量加大到约两屏（1200px）

- 600px 提前量只相当于 2-3 格滚轮，快速滚动时感知上仍是“划到底才加载”。Pixiv / Danbooru / AITag / 历史页的哨兵 rootMargin 统一 600px → 1200px（约两屏）：滚动还剩两屏就开始追加下一页并预热，到达时内容已就位；首屏内容不足两屏时打开页面即自动预填（实测 Danbooru 打开后 40→80 件），滚动到距底 1100px 即触发追加。连续追加与停止逻辑不变（内容增长移出哨兵范围后自然停止，软上限保护）。

### Danbooru / AITag / 历史页改用哨兵持续加载（与 Pixiv 同机制）

- 滚动事件触发（含 1.5s 冷却）在快速滚动时仍会断：冷却期内即使已接近底部也不加载。改为 Pixiv 同款 IntersectionObserver 哨兵：哨兵进入底部 600px 范围即追加下一页；追加完成后若哨兵仍在视口（用户停在底部或滚得快）会立即再触发，实现不间断连续加载，内容增长使哨兵移出视口后自然停止；追加模式无死循环风险（此前替换模式的死循环问题不适用）。实测：一次滚到底连续追加 2 页填满视口；持续滚动每 2 秒稳定追加一页（120→320 不间断）。

### 追加式加载提前约一屏触发

- Danbooru / AITag / 历史页的滚动触发阈值从距底部 200px（几乎触底才加载）提升到 1000px（约一屏）：滚动还剩一屏多时就开始追加下一页并预热，到达底部时新内容已就位，消除“划到底部才触发”的停顿。实测 Danbooru 在距底部 800px（离底还有 5045px）时即完成 40→80 件追加。冷却与防连发机制保持不变。

### Danbooru 追加页补齐预热：消除“断一下”

- Danbooru 图库此前只在首次加载时预热本页图，滚动触发的追加页没有预热——滚到新页时每张图都要首次抓取（~0.6s/张），表现就是“加载到某一页完就断一下再继续”。`appendNextPage` 成功后同样提交 `/api/media/prewarm`，追加页图片在滚动到达前已写入磁盘缓存（浏览器实测追加到 80 件后 86/86 张图快速加载完成）。
- 画师/角色 Tag 的封面候选：`DanbooruCover` 拿到候选集后预热前 3 张候选封面——首张显示命中缓存，点“下一张”切换也顺滑；与正在进行的直接加载单飞，不产生重复抓取。

### 缩略图预热提速（单变体 + 并发 4）

- 预热只生成桌面/常见布局实际使用的 thumb-320（此前同时预热 640，而 640 仅高分屏按需使用），任务量减半、并发槽占用减半；并发 3 → 4。同一批 30 张的消化时间约 20s → 10s，实测 10 秒后 8/8 缓存命中（此前需 20 秒），且预热与浏览请求共享并发池,占用更少意味着浏览时的未命中图等待更短。高分屏所需的 640/960 仍按需首抓后入缓存。顺带修复单变体下“已缓存跳过”判断失效的边界 bug（`PREWARM_VARIANTS[1]` 为 undefined），单元测试同步更新。

### 图库缩略图后台预热：滚动即缓存命中

- 首抓 0.8-3s 的等待发生在“用户滚动到那张图的那一刻”。新增网关缩略图预热器：`/api/pixiv/feed` 返回后自动把该批作品的缩略图源加入后台队列（跳过已缓存/已入队、上限 300、3 并发即时调度、失败静默），按 thumb-320/thumb-640 两个档位抓取并写进磁盘缓存；Danbooru 由前端在搜索返回后调用新增 `POST /api/media/prewarm` 接口提交本页 `sampleUrl`（来源经网关白名单校验）。用户滚动到对应图时直接命中缓存（实测 3-38ms），不再排队等首次抓取。真实账号端到端验证：同一批图预热前 1/8 命中、预热完成后 8/8 命中；新增预热器单元测试（去重入队/并发消化/已缓存跳过/队列上限，顺带修复 maxPending 边界）。

### 图库加载体验优化（预取提前 / 缩略图自适应 / 占位微光）

- 实测定位：网关磁盘缓存命中仅 3-5ms（缓存体系健康），不顺畅源于新图首次抓取每张 0.8-3s + 并发排队，首屏 20+ 张需 10-20s。三项优化：
  - **预取提前**：SmartImage 缩略图预取距离 600px → 1200px（提前约两屏加载），滚动到达时图已就位，实测滚动后 800ms 内 6 张新图完成加载；升级原图仍保持视口内触发，不抢带宽。
  - **缩略图尺寸按列宽自适应**：Pixiv / Danbooru 卡片与 Danbooru 封面不再写死 `thumb-640`，改用 `selectThumbnailVariant` 按实际像素宽选择（实测桌面 4 列自动落到 thumb-320），抓取与传输量减半；详情大图与升级原图保持高清晰度。
  - **加载占位微光**：图片加载中显示 shimmer 扫光动画（明暗主题适配），观感从“卡住”变为“在加载”。
- Danbooru 封面请求经排查已有完整节流（300ms 串行排队 + 14 天本地缓存 + 同 key 单飞），无需改动；网关并发按机器资源自适应，未调整。

### 图片反推链路打通：网络图直推 + 一键送往实验室

- **反推入口只吃本地文件的卡点**：图库里看到的网络图（AITag / Pixiv / Danbooru 详情）此前无法直接反推，必须先手动下载再选文件。现在三个图库详情均新增“反推此图”入口（AITag 每张图操作行、Pixiv 与 Danbooru 详情工具行），点击后自动抓取当前图（经本机媒体网关，避开跨域）并直接识别；外部图源不可达时提示保存到本地兜底。
- **反推结果只到剪贴板的卡点**：非实验室页面的反推结果此前只能复制后手动去实验室粘贴。面板底部新增“送往实验室”按钮（任意页面可用）：选中 Tag 作为主体提示词写入待导入参数并自动跳转实验室。浏览器端到端验证：Pixiv 详情一键反推识别 26 个 Tag → 送往实验室 → 主体提示词已含完整 tag 串，全程无手动切换。

### 侧边栏资源库顺序调整

- 桌面侧栏「资源库」顺序与移动端统一：画师 Tag → 角色 Tag → AITag → Danbooru → Pixiv → 灵感库（画师 Tag 紧跟画师串；三个外部图库连续；灵感库收尾）。

### 分页器统一为“跳转工具”，与滚动浏览语义分离

- 规则：**滚动 = 浏览，分页器 = 跳转**。AITag / Danbooru / 历史页移除“上一页/下一页”按钮（连续浏览走滚动，前后翻页按钮反而与追加模式混淆），保留并强调**页码输入跳转**（AITag“跳到第 N 页”、Danbooru“跳到第 N 页 + 跳转”、历史页桌面输入框/移动页码菜单）；跳转后替换为该页并从该页继续滚动追加（“从这里开始浏览”语义，实测跳第 3 页后滚动追加到 80 件）。Pixiv 为游标分页 API、无页码概念，维持滚动 + 加载更多；本地数据页数据量小，不加。

### 浏览模式统一为追加式无限滚动（AITag / Danbooru）

- 此前项目内两种浏览模式并存：Pixiv / 历史 / 画师串等为追加式（滚动到底把下一页接到列表下方，连续无切页感），而 AITag / Danbooru 仍是分页式（滚动触发整页替换 + 回顶，观感像“切页”）。按讨论方案统一：AITag 与 Danbooru 改为**追加式无限滚动**——滚动接近底部自动把下一页内容接到当前列表下方，不回顶、不替换；内容不足一屏时不触发、追加后 1.5s 冷却、自动追加软上限 800 条（超过后显示“继续加载更多”按钮手动续）。
- 分页器保留为显式跳页工具（上一页/下一页/页码跳转仍为整页替换），搜索/筛选/排序变化重置回第 1 页；列表文案改为“已加载 X 条 / 共 Y 条”。竞态防护：追加期间搜索/跳页则丢弃本次结果（Danbooru 用 query/page ref 校验，AITag 用查询签名校验）。浏览器端到端验证：AITag 60→120 条、Danbooru 40→80 件追加且滚动位置保持（无回顶），小幅滚动零触发，停止滚动后请求归零。

### 资源库全部页面改为真实比例瀑布流

- 资源库的 AITag / Danbooru / Pixiv / 画师 Tag / 角色 Tag 之前是固定比例网格（1:1、2:3、3:4）+ `object-cover`，图片被裁剪且不互相补齐；灵感库用真实宽高比所以观感正常。五个页面统一接入最短列分配瀑布流（`ShortestColumnMasonry`，与历史页/画师串一致）：图片按**真实宽高比**完整显示、逐张放入当前最短列互相补齐，跟随全局“图片列表布局”设置（masonry 时瀑布流，portrait/square 时保持网格）。
- Pixiv/Danbooru 直接用作品的 width/height；AITag 与画师/角色封面在图片加载后测量自然比例（`DanbooruCover` 新增 `onImageLoad` 上报，画师/角色库新增比例 state），加载中先用默认比例占位、加载后自动重排。
- Pixiv 卡片缩略图源从方形裁切版（`360x360`）改为 large（真实比例）经网关缩放，方形缩略图在真实比例 frame 里的裁切问题一并消除。浏览器端到端验证：Pixiv 4 列 43/43/46/43 张、列高差 9% 以内，采样图片自然比例与 frame 比例逐一匹配（零裁剪）；AITag 出现横图（1200/1000、1463/1000），画师/角色封面 684/1000、708/1000 等各异。

### 历史图库自动加载改为追加模式

- 上一版修复（滚动事件触发 + 翻页回顶）仍有两个问题：内容不满一屏（图片未加载时卡片很矮）时任何滚动都会触发翻页；整页替换 + 回顶让用户刚看过的最新图消失。改为**追加模式**：滚动接近底部时把下一页内容追加到列表下方（与 Pixiv 一致），不回顶、不替换，最新图始终保留在顶部；内容不足一屏时不自动加载（防任何滚动都触发）；追加后 1.5s 冷却（图片加载引起的滚动锚定事件不会连发）。分页器保留作兜底/跳页（跳页仍为整页替换）。浏览器端到端验证：小幅滚动 300px 零请求不翻页，滚到底追加一页、最新图保留，停止滚动后请求归零；Danbooru/AITag 补上同样的内容高度保护。

### 历史图库自动翻页死循环修复

- **历史页连环翻页死循环**：历史图库用 IntersectionObserver sentinel 触发自动翻页，但历史页是整页替换模式且图片未加载时卡片高度不足，翻页回顶后 sentinel 仍在预加载范围内 → 立即触发下一页 → 循环刷到最后一页：海量 `/api/assets/covers` 请求刷屏、页面永远停在“加载中”、日期分组内容闪烁。改为在滚动容器上监听用户 `scroll` 事件、接近底部才翻页并回顶（回顶后滚动事件链断开，循环不可能自维持）；Danbooru/AITag 同为整页替换模式，一并从 sentinel 改为 scroll 事件触发。浏览器端到端验证：历史页稳定停在第 1 页、图片全部加载成功，滚动一次只翻一页；Pixiv 追加模式保留 sentinel 无限滚动（85→173 件持续加载），画师/角色目录与画师串列表为追加模式不受影响。

### Pixiv 推荐无限加载 + 全部图库滚动自动加载

- **Pixiv 推荐模式无法翻页修复**：Pixiv recommended 接口的 `next_url` 携带逐页累积的 `viewed[]` 去重列表，URL 随翻页无限增长（实测 2293+ 字符），超过游标 2048 字符上限后被白名单整条丢弃，导致推荐流永远只有第一页。清洗时改为裁剪最早的 `viewed`（保留最近 60 条）并重排索引从 0 连续编号（Pixiv 对不连续索引返回 400），翻页不再有上限；真实账号验证 6+ 页连续翻页。
- **图库滚动自动加载**：Pixiv 图库改为滚动接近底部自动加载下一页（IntersectionObserver sentinel，按钮保留作兜底）；Danbooru/AITag/历史页滚动到底自动翻页（保留原分页器）；画师串列表滚动自动追加分批渲染。画师/角色资料库此前已有 sentinel 自动加载，保持一致。浏览器端到端验证：Pixiv 推荐流连续滚动 430→855+ 件持续增长。

### Pixiv 登录适配 custom scheme 回调 + 安全模式模糊残留修复

- **Pixiv 登录流程适配**：Pixiv 已将登录成功回调从 HTTPS callback 白页改为 `pixiv://account/login?code=…` custom scheme（桌面浏览器未注册协议时登录会卡在空白页，地址栏监听也抓不到）。新增 `pixiv://` URL 协议注册（`HKCU\Software\Classes\pixiv`，登录时幂等注册、失败自动降级）与 `scripts/pixiv-scheme-handler.mjs`：Windows 把 scheme 跳转交给本机 node 脚本，解析官方 code 后经 `POST /api/pixiv/login/complete` 完成登录；`parsePixivCallbackUrl` 同时接受 HTTPS callback 与 `pixiv://account/login`，`complete` 允许省略会话 id（协议处理器无 id 场景），手动粘贴两种地址均可用。已用真实已登录 Edge 账号端到端验证：断开→重连→图库全流程正常，token 仍仅加密落盘 `local-data/pixiv-tokens.json`。
- **安全模式模糊残留修复**：点击图片时只给命中的一张 `<img>` 打 `data-safe-revealed`，而 SmartImage 在同一容器内渲染主图 + 渐进升级高清叠加图（CSS 按单图判断遮挡），导致叠加图残留模糊。点击解除时改为同容器内所有 `img` 整组解除，详情大图与卡片图一致生效。

### Pixiv 图库前端（本机版）

- 新增 Pixiv 图库前端（`services/pixivService.ts` + `components/PixivGallery.tsx`）：连接管理（refresh token 仅以加密形式保存在本机 `local-data`，页面内只在临时 state 持有、操作完成后立即清空）、推荐/标签搜索/日周月榜单/画师作品浏览、`nextCursor` 加载更多。
- 作品详情支持多页切换、打开 Pixiv 原站、当前页导入实验室、保存到灵感库；ugoira 动图作品提示仅展示首帧；点击标签可直接按该标签搜索。
- Pixiv 图片统一经本机媒体网关代理（`i.pximg.net` 必须携带官方 Referer，浏览器直连会 403）：卡片缩略图走现有 SmartImage/移动端缓存链路，详情原图与灵感库保存（转 data URL）走 `/api/media` 本地代理。
- Pixiv 内容按后端接口原样透传 `x_restrict`，不做年龄分级过滤，也不提供年龄开关（与后端策略一致）。
- 桌面侧栏与移动端资源库新增「Pixiv」入口；Pixiv 仅在本机媒体网关可用，Cloudflare Worker 部署不含 Pixiv 逻辑，`/api/pixiv` 在云端失败关闭（fail closed）。

### Pixiv 内置图库：后端与安全基础

- 新增 `scripts/pixiv-local.mjs`：Pixiv App API 严格允许列表（仅 `app-api.pixiv.net` 的 `GET /v1/illust/recommended`、`/v1/search/illust`、`/v1/illust/ranking`、`/v1/user/illusts`、`/v1/illust/detail`），`next_url` 分页游标仍须通过同一 host/path/method 白名单；Pixiv 响应规范化为统一卡片结构，年龄分级 `x_restrict` 原样透传，不做任何过滤或开关。
- refresh token 与 access token 只在本机 `local-data` 中以独立密钥 AES-256-GCM 加密保存（`pixiv.key` / `pixiv-tokens.json`），原子写入并尽量 `0600`；刷新单飞，401 最多重试一次，新 refresh_token 非空才覆盖旧值；任何响应、错误与日志都不携带 token。
- OAuth 刷新请求对齐 Pixiv iOS App 客户端格式（`X-Client-Time` / `X-Client-Hash` / App headers，并兼容嵌套 token 响应）；连接时先验证 refresh token，失败恢复原连接。令牌写入使用代际保护，断开或重新连接后，旧的并发刷新结果不能把 token 写回来；损坏的密钥文件直接失败，不会被静默覆盖。
- 本机 media gateway 新增 `/api/pixiv/status`、`POST/DELETE /api/pixiv/connect`、`/api/pixiv/feed`（mode=recommended/search/day/week/month/user/detail + cursor），沿用现有局域网访问控制；部署到 Cloudflare 的 Worker 不含任何 Pixiv 逻辑，`/api/pixiv` 在云端必然不可用（fail closed）。
- 局域网设备可在通过 NPM 访问校验后浏览 Pixiv 图库，但 refresh token 的连接与断开操作仅允许在运行 NPM 的本机电脑执行。
- `/api/media` 仅在本机 gateway 白名单放行 `i.pximg.net`，抓取时自动携带 `Referer: https://www.pixiv.net/`（含重定向与 original 原图代理）；Worker 的 `MEDIA_REMOTE_HOSTS` 保持不含 `i.pximg.net`。
- 新增 `scripts/pixiv-local.test.mjs` 并挂入 `npm run test:gateway`：覆盖 host/path/method 白名单、cursor 清洗与回传、token 不回显与加密落盘、pximg Referer、断开状态、单飞刷新与 401 重试一次，全部使用 mock fetch，无需真实 token。

### 角色/画师 Tag 图钉设封面不再 403

- 图钉保存改为复用本机媒体网关链路：先经 `/api/media?variant=original` 读取 Danbooru 原图（不再让 Worker 直连 cdn.donmai.us，上游对 Worker 出口返回 403），校验来源域名、响应类型与 12MB 上限后转成 data URL 提交，由 Worker 现有上传流程写入 R2，数据库只保存 `/api/assets/...` 地址。
- 角色 Tag 改为图片读取成功后才创建/更新角色记录，读取失败不再留下空记录；画师 Tag 保留原有 `id/name/previewUrl/benchmarks`，画师 data URL 上传分支补上与角色一致的配额校验。
- 新增 `services/danbooruCoverImport.ts` 统一导入函数，严格校验 `https://cdn.donmai.us` 精确主机名；保存期间图钉自动禁用防重复提交。

### 历史图片按文件真实尺寸显示与入库

- 历史页卡片读取图片加载后的真实宽高比纠正错误的 `params.width/height`：异常记录（如测试写入的 `832×1216` 竖参数、实际 `1216×832` 横图）加载完成后自动恢复横图容器，不再左右裁切；最短列高度估算与卡片 `aspect-ratio` 统一走同一比例函数。
- 上传历史图片时不再无条件信任调用方宽高：客户端复用缩略图 bitmap 的真实尺寸覆盖，Worker 对 PNG/JPEG/WebP 做真实尺寸解析（PNG IHDR、JPEG SOF、WebP VP8/VP8L/VP8X，含边界检查与异常尺寸拒绝），multipart 与 Data URL 两条路径都以图片真实尺寸为准保存，其他生成参数保持不变。

### 画师串/角色串瀑布流不再出现右侧完整空列

- 画师串（含角色串）列表在「瀑布流」布局下改为最短列分配：卡片按当前排序逐张放入预计高度最小的列，外层显式生成等宽列容器，不再依赖 CSS `column-count` 的自动平衡，收藏、搜索、Tag 筛选等少量结果时最右侧不再出现整块空白。
- 列数同时响应移动端 1/2/3 列设置、桌面端 2-5 列设置与 `auto` 断点（手机 2、≥768px 4、≥1280px 5、≥1600px 6），并随窗口尺寸变化即时更新；卡片数量少于列数时按实际数量生成列。
- 高度估算复用图片加载后保存的实际宽高比（含 48px 标题区），图片比例更新或取消收藏后自动重新分列；卡片保持自然图片比例，不拉伸、不裁切。
- 「竖向卡片」「方形」布局与其他使用画廊布局的页面（灵感、历史、Danbooru、角色库、画师 Tag、AITag）行为不变。

### 实验室移除重复 Agent 入口，反推按钮移入其槽位；资源库导航命名统一

- 实验室/编辑器顶栏删除右上角与侧栏「项目 Agent」重复的 AI 生图 Agent 按钮（桌面侧栏与手机悬浮入口保持不变）；图片反推按钮移入原 Agent 槽位，最终顺序为「引用预设、图片反推、保存/Fork、重置」。
- 桌面侧栏与手机资源库弹层命名统一：角色库 → 角色 Tag、灵感 → 灵感库；路由标识与数据类型不变，不影响任何用户数据与链名称。

## 2026-08-11

### 图片反推 Tag 升级为全局右上角动作

- “图片反推 Tag”从实验室“基础画风”导入栏移到全局右上角：画师串、实验室/编辑器、角色库、画师 Tag、AITag、Danbooru、灵感、历史八个页面顶部右侧都有同一入口（桌面为设计系统图标按钮，手机为移动图标按钮），打开的是同一个本地 WD Tagger 面板。
- 面板在实验室等编辑器页面沿用“追加到主体”流程；在其他页面默认把选中的识别 Tag 复制到剪贴板。
- 移除实验室“基础画风”区域里的局部“图片反推 Tag”按钮，避免同一功能出现两个入口；顶栏按钮统一为与 AI Agent、引用预设一致的头栏样式。

### Danbooru 详情面板不再占用空位

- 未选择作品时列表占满整个内容区，右侧不再显示空白的“作品详情”占位面板；选择作品后桌面端在右侧展开详情，手机端进入全屏详情层，关闭后恢复满宽列表。
- 手机端详情层接入统一的历史记录处理，返回按钮与浏览器后退均可关闭详情回到列表。

### Tag 库 Danbooru 候选图与固定封面

- 角色 Tag 和画师 Tag 卡片都可左右切换查看同一精确 Tag 的全部可用候选图，按 Danbooru 热度降序逐页加载；角色候选继续过滤多人图、漫画、玩偶和特殊服装等不适合作为角色卡的图片。
- 可将当前候选图设为该 Tag 的固定封面。图片会由电脑端下载并保存到项目自己的存储中，不依赖临时浏览器缓存或外链持续可用。
- 角色与画师 Tag 卡片统一右上角操作栏：共享收藏与固定封面位置；画师专属的原帖、放大和基准图操作在同一列继续排列，不再互相遮挡。

### 顶栏按工作区工具栏语言重排，隐藏内部技术标记

- 画师串、角色库、画师 Tag 三个页面顶栏统一工作区工具栏语言：主搜索与主动作清晰前置，筛选与视图/列数归入次级分组，状态信息弱化为普通灰色文本。
- 内部技术标记不再面向用户：`__character_catalog__`、`NAI`、`aitag` 等来源/类型标记从画师串标签筛选（含移动端抽屉）与引用预设弹窗的 Tag 筛选中隐藏，标签仅取自已可见串的真实用户标签。
- 画师串：标签筛选从工具栏移出为工具栏下方的次级筛选条（存在真实标签时显示）；排序、收藏、刷新与新建动作保持同排。
- 角色库：次级行改为“搜索 + 排序 + 列数”分组，状态“显示 · 目录 · 自定义”右对齐并弱化。
- 画师 Tag：首行搜索占满整行成为主操作，网格/列表切换、列宽滑杆与刷新归为次级；次行左侧为状态（弱化）+ 排序 + 原图/实装，右侧聚类抽卡组与导入/历史/收藏等工具。
- 全部功能与移动端布局保持不变，仅调整结构、分组与层级。

## 2026-08-10

### 内置 Danbooru 素材检索与本地图片反推 Tag

- 资源库新增 Danbooru 页面，通过 Safebooru 只检索通用级图片；支持英文 Tag、中文精确匹配、双 Tag 组合、分页、分类 Tag、复制、导入实验室和加入灵感库。
- 画师 Tag 与官方角色目录不再要求预先生成海量配图：画师使用精确 Tag 下的最高分作品；角色从高分候选中排除多人图、漫画、文字梗、玩偶、特殊服装等干扰，再根据候选中高频出现的发型、饰品与服装 Tag 选择最接近典型外观的单人图，热度和清晰构图作为次级排序。泛角色没有可靠单人形象时宁可留空；本地封面始终优先。
- 实验室新增“图片反推 Tag”，在电脑本地按需下载 `SmilingWolf/wd-vit-tagger-v3`（约 379 MB），用 CPU 推理并分别控制通用 Tag 与角色 Tag 阈值；图片不会上传到第三方识图服务。
- Danbooru 请求由电脑代理并严格限制到 Safebooru 的公开作品接口，缩略图沿用媒体网关和安全模式；新增远程地址白名单回归测试。
- 图片与 Tag 数据仍归各自来源及作者所有；模型采用 Apache-2.0，推理运行库采用 MIT，项目自身继续采用 MIT。

## 2026-08-09

### 灵感图库升级为创作知识库

- 明确历史收藏与灵感库的职责：历史收藏作为快速收件箱，灵感库负责长期精选、整理、检索和复用；历史与 AITag 的入口文案统一改为“加入灵感库”。
- 新增灵感板、标签、备注、来源血缘、1～5 星评分、置顶、归档、最近使用时间和使用次数；旧数据启动时自动迁移，不需要手工处理数据库。
- 灵感页面重做为资源工作区，支持智能分类、组合搜索、标签与评分筛选、四种排序、批量移动/加标签/置顶/归档/删除，以及桌面侧栏和手机筛选布局。
- 详情支持自动建议标签、展示来源与相似灵感，并提供完整替换、追加 Prompt、仅正面、仅负面和仅参数五种实验室导入方式。
- 灵感可直接创建画师串、角色参考、Vibe 或设为画师串封面；每次复用都会更新使用统计，便于按最近使用和使用次数找回高价值资料。
- 历史加入灵感时共享同一份本地原图，删除任一引用不会误删仍在使用的图片；AITag、上传和 Agent 创建的灵感均记录各自来源。
- 当前筛选结果改为一次渲染并立即请求 320px WebP 缩略图，不再按 60 张分批等待，打开页面即可连续看到整页图片进入加载。
- 项目 Agent 新增灵感板、备注、标签、评分、置顶和归档整理能力，从历史创建灵感不再把原图转换成 Base64 重复上传。
- 灵感库视觉重新对齐全局设计系统：恢复搜索优先的单行工具栏，桌面筛选使用与 AITag 一致的浮层，手机复用统一底部抽屉；二级导航、来源徽章、弹层圆角、按钮层级和移动端图标尺寸同步收敛。

### 缩略图生成并发按电脑配置自适应

- 取消电脑端固定同时生成 2 张缩略图的保守限制，根据逻辑处理器数量和物理内存自动选择 2、4 或 6 路并发。
- 当前开发电脑为 i5-12600KF、32GB 内存，将使用 6 路并发；低内存或低核心设备继续使用较低并发，避免批量解码大图造成资源峰值。
- 新增并发分档回归测试，覆盖高核心低内存时自动降级的情况。

### 图片列表统一使用真实缩略图

- 桌面端使用共用缩略图组件的列表不再直接下载原始 PNG，和手机端一样按卡片尺寸请求 320px 或 640px WebP；图片详情仍读取原图。
- st-chatu8 外部历史图片加入受限缩略图网关，列表按需生成并复用电脑端 WebP 缓存，不再在手机或桌面列表中传输原图。
- 新增媒体源白名单回归测试，确保缩略图网关只开放项目图片和格式严格的 st-chatu8 历史图片地址。

### 历史图库改为整页立即加载

- 打开历史图库或切换分页时，当前页 20 张缩略图会立即开始加载，不再等待卡片进入滚动预加载范围。
- 历史图库图片使用浏览器高优先级加载；其他可能包含大量条目的资源图库继续使用按需懒加载。

### 修复缩略图回滑后偶发空白

- 共用缩略图组件现在以页面的实际滚动容器作为懒加载观察范围，预加载距离不再被内部滚动区域裁掉。
- 图片首次进入预加载区后保持激活，不再因短暂离屏而卸载图片或取消请求；向下滚动后回滑会直接复用已加载结果。
- 保留卡片的离屏绘制优化、电脑 WebP 缓存和手机 IndexedDB 缓存策略。

## 2026-07-30

### 05:32 — 修复手机端生成按钮被安全模式拦截

- 修复安全模式从手机浮动操作按钮向外查找图片、把相邻的最近生成图误判为点击目标的问题；“生成”按钮和底部导航不再被安全模式静默吞掉点击。
- 将交互控件设为安全模式图片命中的边界，同时保留点击图片卡片进行临时解模糊的原有行为。
- 手机浏览器未配置 NovelAI API Key 时改为显示项目内错误提示，不再只把原因渲染到手机端不可见的桌面预览区域。

## 2026-07-29

### 22:40 — 恢复画师串封面并修复同步误清空

- 修复 st-chatu8 预设没有配图时，连接器误将“未提供配图”解释为“删除 NaiPromptManager 封面”的问题；无配图的 st-chatu8 预设现在只同步提示词内容，不再覆盖本项目已有封面。
- 从 2026-07-14 数据备份精确恢复 119 个原画师串的封面地址；恢复前额外保存当前数据库、桥接状态和 SillyTavern 设置快照。
- 新增无配图同步回归测试；真实同步后项目仍保留 146 个封面，逐一请求均返回有效图片，st-chatu8 显示 134 个画师串中 132 个带配图。

### 16:06 — 提高大数据恢复时的启动容错

- 将本地核心服务的启动恢复等待上限从 45 秒调整为 3 分钟；约 4.16 GB 本地数据在异常退出后需要恢复时，不再被启动器过早判定失败并强制终止。
- 保留分阶段进度提示；常规启动仍会在服务就绪后立即开放图片网关，不会因为上限提高而固定多等。

### 15:28 — 将 st-chatu8 同步改为事件触发与低频兜底

- 取消连接器每 60 秒一次的固定同步，改为 SillyTavern 启动时同步、窗口重新获得焦点时同步，以及 st-chatu8 画师串、配图、Vibe 或组合实际保存变更后延迟 3 秒同步。
- 增加轻量数据签名，普通 SillyTavern 设置保存和连接器自身保存不会反复触发同步；连续修改会合并成一次请求。
- 保留每 10 分钟一次的低频兜底，避免极少数未触发设置事件的修改长期不同步；手动“立即同步”入口保持不变。
- 修复历史同步每次都将全部 6687 条记录分批提交给内部 Worker 核对的问题；现在只查询桥接状态中从未确认的新原图，重复同步对既有历史产生 0 次数据库核对请求，避免长期运行累积内存与无意义 I/O。

### 04:46 — 让 st-chatu8 中的同步画师串配图直接可见

- 确认画师串配图并未丢失：SillyTavern 中 13 条 `previewImageId`、13 个存储文件和图片请求均正常；问题来自 st-chatu8 普通预设下拉框只显示文字，且可视化选择器按名称分页后，带图条目分散在第 2、3、10 页。
- 在 st-chatu8 原生可视化选择器工具栏增加“有配图 13”入口，直接展示所有共享画师串缩略图；点击缩略图会调用原生搜索定位对应预设，再按原有卡片逻辑选择，不修改 st-chatu8 的预设数据结构。
- 连接器同步状态增加“带配图”数量，避免只看到画师串总数却误以为封面没有同步；手机端配图库使用双列底部浮层，桌面端使用紧凑四列浮层。

### 04:13 — 打通 SillyTavern st-chatu8 资料与生成历史

- 新增配套的 SillyTavern 第三方扩展，在 st-chatu8 与 NaiPromptManager 之间双向同步画师串、画师串封面、永久 Vibe 和 Vibe 组合；发生冲突时始终以 st-chatu8 为准，NaiPromptManager 独有的新资料仍可先补入 st-chatu8。
- 将 st-chatu8 的 6687 张生成原图单向接入本项目历史，不复制约 11 GB 原文件，也不导入其缩略图；历史图片继续直接读取 SillyTavern 的原图路径。
- 修复画师串互通时封面未保留，以及同步状态记录旧封面地址导致相同封面可能被重复上传的问题；当前 134 个画师串中 13 个带封面，实测全部可在本项目页面正常加载，重复同步后数量和地址保持稳定。
- 连接器设置卡片改为适配 SillyTavern 窄设置栏的三段布局，标题、同步按钮、自动同步与状态不再互相挤压或竖排；缓存版本提升至 1.2.0。
- 新增桥接安全与回归测试，覆盖路径穿越、原图/缩略图分离、历史去重、st-chatu8 权威冲突、封面保留与去重、Vibe 内容哈希统一；网关测试共 36 项。

## 2026-07-28

### 02:30 — 修复 Agent 已打开时进入画师串出现预览窄条

- 修复多个 Keep-Alive 编辑器各自持有 Agent 控制器时的全局状态冲突：尚未打开的编辑器 Agent 不再清除另一个可见 Agent 所拥有的 `agent-panel-docked` 状态，解决“先开 Agent、再进入画师串”后右侧预览被压成窄条、必须拖一下 Agent 才恢复的问题。
- 工作区增加实际宽度观察器，在画师串首帧、Agent 开关/拖宽、侧栏折叠/拖宽及窗口变化时同步紧凑编辑器状态；不再只依赖 Chromium 偶尔延迟生效的容器查询。
- 实测两种顺序：先开 Agent 再进入画师串时，545px 剩余工作区立即切为纵向布局，编辑区与预览区均为 535px；在编辑器内关闭 Agent 后恢复 1065px，再打开时自动回到紧凑布局，全程无窄条和横向溢出。

### 01:49 — 修复浅色主题无法覆盖系统深色的问题

- 将 Tailwind 4 的暗色变体从默认的系统媒体查询改为应用根节点的 `.dark` 类控制，使“跟随系统、浅色、深色”三档设置真正独立生效；修复系统处于深色时点击浅色只改变设置状态、界面却没有反应的问题。
- 补齐页面根背景的深色样式，避免页面加载或弹层切换间隙出现错误的浅色底；实测深色下侧栏为 `rgb(23, 25, 35)`，切换浅色后立即恢复 `rgb(255, 255, 255)`，根节点状态同步正确。

### 01:34 — 重排 Agent 顶栏、会话列表与输入区

- Agent 顶栏改为“导航、会话标题、模型设置、常用工具”的紧凑结构，将占位明显的模型按钮和思考等级下拉合并进统一设置浮层；长会话标题获得稳定的省略空间，清空、全屏与撤销图标不再互相挤压。
- 会话抽屉改为固定高度的紧凑列表行，原先始终参与布局的重命名与删除按钮收进单行操作菜单；补齐暗色搜索框文字与占位符对比度，四条会话可在首屏连续阅读，不再出现大块空白。
- 输入区统一为附件方钮、高对比输入框和纯图标发送钮；修复暗色主题下输入文字近乎不可见、输入框缺少最小宽度造成横向溢出，以及“执行”文字按钮体积突兀的问题。
- 在 1280×720 暗色桌面实测侧栏停靠、长会话、会话菜单、模型设置与输入区，均无横向溢出；完整构建和 `git diff --check` 通过。

### 01:24 — 优化页面形态切换、拖动与长会话 Agent 流畅度

- 页面导航改用 React 非阻塞过渡，大型媒体网格启用视口外渲染跳过，并去除卡片网格和卡片尺寸相关的 `transition-all`；画师串、角色库、画师 Tag、灵感、历史与 AITag 等 Keep-Alive 页面切换时减少无效布局和绘制。
- 桌面侧栏拖宽、手机 Agent 悬浮入口拖动、Agent 桌面宽度与手机高度调整统一改为逐帧更新；拖动期间不再反复重渲染页面或同步写入浏览器存储，只在松手时保存最终位置。
- 将 Agent 开关状态从庞大的生图实验室中隔离，已挂载的 Agent 通过独立浮层事件直接打开；关闭后保留会话 DOM 与排版缓存，不再销毁或以 `display: none` 强制下次重新布局，避免开关 Agent 时牵动实验室和长消息列表整体重算。
- 长 Agent 会话默认只渲染最近 60 条，旧消息分批展开；超过 4000 字符的旧回答默认显示摘要并按需解析完整 Markdown，消息列表和 Markdown 均增加记忆化，已有模型与会话数据不重复清空加载。
- 设置、确认面板、手机底部抽屉和全屏详情加入 140～180ms 的轻量合成动画，并完整支持“减少动态效果”系统偏好；安全模式的鼠标移出检测同步改为逐帧合并。
- 重做 Agent 消息底部信息栏：token/费用单行省略，复制与重新生成在手机端使用固定尺寸图标按钮、桌面端显示简短文字，解决窄屏操作文字被挤成竖排的问题。
- 完整构建、30 项网关测试及 `git diff --check` 通过；390×844 手机视口验证 Agent、页面和弹层无横向溢出。

## 2026-07-27

### 23:52 — 为实验室提示词增加逐项中文翻译

- 所有实验室 Tag 提示词输入框增加紧凑的双行翻译区，按原 Prompt 顺序展示英文词项与中文含义；现有 Tag 词库翻译使用主题紫色，支持逗号、换行、竖线、花括号/方括号权重、`1.2::tag::` 和 `artist:` 等写法。
- 对词库没有收录的自定义提示词显示“待翻译”，并提供绿色“翻译缺失项”入口；补译复用当前项目 Agent 选择的 DeepSeek、Gemini、Grok 或自定义模型，但使用独立无会话请求，不写入 Agent 对话，也不授予项目操作工具。
- AI 补译严格校验模型 JSON，只接收原请求中的词项，并持久保存到电脑 `local-data/tag-translations.json`；以后在其他输入框或手机端遇到相同词项会直接复用，词库翻译始终优先于 AI 结果。
- 翻译查询采用 250ms 防抖和分片请求复用，长 Prompt 的翻译区限制高度并独立滚动；1440×900 桌面及 390×844 手机视口验证紫色词库翻译、灰色缺失状态、权重解析和无横向溢出，完整构建、30 项网关测试及 `git diff --check` 通过。

### 06:59 — 修复手机 Agent 真机拖动并统一移动端图标

- 重写悬浮 Agent 的触控手势：按下时主动捕获 Pointer、阻止页面滚动抢占手势，移动和松开继续由窗口级事件兜底；轻点在 Pointer 结束时直接打开，键盘操作继续兼容，解决桌面模拟可拖但部分手机无法拖动的问题。
- 将悬浮标签从 44×56px 缩小为 36×44px，图标缩至 16px并减轻阴影；实测跨屏拖动、左右吸附与轻点打开互不误触。
- 资源库弹层由 80px 高卡片压缩为 64px，四个入口统一使用 24px 居中盒和 18px 图标；底部导航图标收敛到 19px并增加固定居中盒，修复视觉尺寸不一和光学偏移。
- 统一 `MobileIconButton`、工作栏图标按钮、历史管理、设置关闭、实验室引用/保存/重置、Agent 返回、Vibe 与角色参考返回等图标的 16–18px 规格和 Flex 居中方式。390×844 视口逐项测量，可见纯图标按钮水平与垂直偏移均为 0px；完整构建、29 项网关测试和控制台检查通过。

### 06:43 — 调整手机 Agent 悬浮入口默认位置

- 将未自定义位置时的 Agent 悬浮入口从右侧中段改到左下方，并在 390×844 视口下与底部导航保持约 56px 间距，避免紧贴导航或遮挡导航按钮。
- 对旧版初始位置执行一次性迁移，使已有设备刷新后也采用新的左下默认位置；用户此后手动拖动的位置继续保留，不会再次被重置。

### 06:37 — 让手机 Agent 悬浮入口支持拖动吸附

- 悬浮入口支持手指或鼠标按住拖动，移动过程实时跟手，松开后自动吸附到距离最近的左侧或右侧边缘，并限制在顶部安全区域与底部导航之上。
- 将吸附边缘和垂直位置保存在当前设备，刷新页面、切换功能页或重新打开后仍保持上次位置；普通轻点继续打开 Agent。
- 增加 5px 拖动阈值和短时点击抑制，避免滑动被误判为打开操作。390×844 视口实测右侧拖至左下、自动吸附、刷新复位和再次点击均正常，控制台无新增错误。

### 06:30 — 将手机 Agent 改为屏幕边缘悬浮入口

- 移除“设置 → 项目 Agent”中的打开按钮，设置页只保留模型、供应商和权限配置，不再承担工具启动入口。
- 手机端新增吸附在屏幕右侧中段的 Agent 悬浮标签，跨画师串、资源库、历史和实验室常驻，避开底部导航且不随内容滚动；资源菜单或设置打开时自动隐藏，避免压在弹层上方。
- 手机实验室顶部隐藏重复的 Agent 按钮，只保留引用、保存与重置；桌面侧栏和桌面实验室入口保持不变。390×844 视口实测悬浮入口可打开原有 Agent 面板，页面无横向溢出。

### 06:24 — 修正手机历史日期条、实验室操作色与 Agent 入口

- 取消历史日期分组条的吸顶与遮罩效果，使日期随图片列表正常滚动，不再覆盖首行缩略图。
- 将实验室右上角 Agent、引用、保存到库和重置统一为相同的 44px 中性卡片按钮；前三项使用统一靛蓝图标，重置仅以红色图标表达危险语义，避免四块按钮各自使用不同底色。
- 从手机“资源库”菜单移除分类错误的 Agent 入口，资源库只保留画师 Tag、角色库、AITag 与灵感库；在“设置 → 项目 Agent”增加明确入口，同时保留实验室快捷入口和桌面侧栏入口。
- 完整构建通过；390×844 手机视口实测日期条为普通文档流、四枚实验室按钮视觉一致、资源库分类正确、设置入口可用，浏览器控制台无新增错误。

### 05:35 — 重构全项目工作栏、卡片与设置界面

- 移除画师串、角色库、画师 Tag、AITag、灵感、历史和独立实验室内容区的重复页面标题，将顶部统一改为搜索、筛选、状态与主操作工作栏；限制桌面搜索框宽度并统一约 57px 的紧凑高度，手机端继续保持单行和 44px 触控区。
- 引入采用 ISC 许可的开源 `lucide-react` 图标体系，替换侧边栏、手机导航、设置、Agent、空状态和主要操作中的 Emoji、手绘 SVG 与风格不一的符号；收敛 Agent、Anlas 和普通操作的多余粉紫渐变，公共排队全过程的既有绿紫动态渐变保持不变。
- 统一媒体卡片视觉：画师串卡片只保留封面与名称，复制和删除改为桌面悬停操作；角色卡只长期显示复制与导入实验室两个主操作，编辑、删除和 Danbooru 继续由详情承载；灵感卡片压缩次要文字，画师 Tag 与 AITag 的状态和收藏控件统一尺寸与层级。
- AITag 未选择作品时改为真正的全宽列表，不再预留空白详情栏；选中后再进入主从布局。历史页按今天、昨天或具体日期分组并提供日期筛选，刷新和管理操作统一到工作栏，原有底部分页不变。
- 桌面全局设置重做为“左侧分类导航 + 右侧单项内容”的宽屏双栏布局，手机仍使用全屏折叠分组；外观、NovelAI、Agent、Anlas、词库、缓存与关于各自独立，去掉 Agent 和点数设置的大面积彩色底。
- Agent 会话、模型、工具状态和输入区统一为靛蓝品牌色与 Lucide 图标；长代码块和长逗号提示词自动变成可折叠、可单独复制的内容卡片，手机底部面板可在不挤压项目页面的情况下阅读长回答。
- 移除重复加载的 Tailwind CDN 和英文页面语言声明，改为完全使用本地构建样式并声明简体中文，消除额外外网请求与生产环境警告。1440×900 桌面和 390×844 手机实测无横向溢出；AITag 空详情不占位，实验室与 Agent 布局正常，29 项网关测试、完整构建及 `git diff --check` 通过。

### 04:38 — 收敛全项目字体层级

- 逐页检查桌面与手机端主要功能区的字号层级，保留页面标题、正文、状态图标、密码输入与大图控件等合理尺寸，避免使用全局缩放破坏可读性和手机输入体验。
- 将画师串与灵感卡片标题统一为 14px，缩小画师串和画师 Tag 的桌面搜索文字及“新建画师串”按钮，解决多列卡片和紧凑工具栏中文字过于抢眼、长名称更易截断的问题。
- 将新建画师串弹窗标题从 24px 收敛至 20px并减少标题留白，灵感详情桌面标题同步从 24px降至 20px；完整构建与 `git diff --check` 通过，1440×900 桌面和 390×844 手机视口均无横向溢出或新增控制台错误。

### 04:20 — 让画师串大图查看覆盖 Agent

- 修正画师串历史大图与 Agent 的层级关系：大图查看属于最高优先级内容层，打开后会覆盖整个项目和右侧 Agent，图片按完整浏览器区域居中显示，不再被 Agent 截断。
- 补充明确的“关闭大图”无障碍名称；实测左右翻页与关闭按钮均位于大图层内，退出后 Agent 对话保持原有打开状态，控制台无新增错误。

### 04:10 — 修复画师串编辑器被 Agent 遮挡成窄条

- 统一 Agent 右侧停靠与工作区让位的响应式断点，修复中等桌面宽度下 Agent 已位于右侧、工作区却仍按全宽排版，导致画师串预览栏被覆盖后只露出一条窄栏的问题。
- Agent 停靠时会按可用空间限制自身宽度，编辑器依据实际剩余宽度自动改为上下排列；低于 1024px 时改用底部抽屉，避免侧栏、编辑器与 Agent 三者互相挤压。
- 完整构建与 `git diff --check` 通过，并在 900×800、1180×800 和 1440×900 下验证底部抽屉、纵向重排及桌面停靠边界均无重叠。

### 04:01 — 重做可折叠、可调宽的桌面侧边栏

- 桌面侧边栏收窄为 216px，并支持折叠为 68px 图标栏、拖动调整至 192～320px、窄幅吸附折叠以及双击边缘恢复默认宽度；宽度与折叠状态会在本机保存。
- 按工作区、资源库和记录重新整理导航层级，统一紧凑图标、选中指示和键盘焦点样式；底部重新编排项目 Agent、Anlas、安全模式和全局设置，将版本信息移入设置页“关于”。
- 修复安全模式开关滑块越出轨道的问题；Anlas 积分改为不可点击的纯状态展示，不再意外打开全局设置，积分配置仍由明确的“全局设置”入口管理。

### 03:45 — 重新平衡紧凑顶栏的留白与控件层级

- 修复上一轮过度压缩后画师串、角色库、AITag 与灵感右侧操作拥挤甚至超出可视区域的问题；顶栏改为按“标题与主操作 / 搜索与筛选”分层，所有常用按钮在 1440×900 下完整可见且无横向溢出。
- 角色库保留分类、新建与随机抽卡入口，将抽卡范围和数量收入轻量设置浮层；AITag 保留双搜索框，将类型、缓存、排序与月份收入桌面筛选浮层，避免低频选项长期占满顶栏。
- 画师 Tag 在搜索框内显示当前结果数，长统计信息仅在超宽桌面显示，并限制基准图 Slot 区域宽度；灵感与历史恢复适度纵向留白，普通页保持约 57～58px，筛选密集页保持约 98～107px。
- 完整前端与 Worker 构建、`git diff --check` 通过；桌面逐页检查控件位置、浮层开关和页面溢出，手机布局保持原有单行紧凑规格。

### 03:32 — 统一并压缩各功能页顶栏

- 统一画师串、角色库、画师 Tag、AITag、灵感与历史页面的顶栏间距、分隔线和响应式结构；手机端全部收敛为约 61px 的单行工具栏，390×844 视口逐页确认无横向溢出。
- 将角色库桌面顶栏从三层 166px 压缩为两层约 98px：分类与抽卡操作合并到第一行，搜索、排序、统计和列数合并到第二行；画师 Tag 与 AITag 等筛选密集页面保持紧凑两层，不牺牲原有工具。
- 灵感、历史和画师串等普通页面改为约 53～58px 的紧凑单层；移除重复说明与历史页顶部的重复分页控件，分页仍完整保留在列表底部，避免顶栏长期占用浏览空间。
- TypeScript、完整前端与 Worker 构建及 `git diff --check` 通过；1440×900 桌面与 390×844 手机视口完成逐页高度、横向溢出和控制台回归。

### 02:18 — 统一画师串页面的固定顶栏

- 将画师串与角色串列表从“整页共同滚动”改为与历史、角色库、画师 Tag 等页面一致的分层结构：顶栏保持在独立固定区域，只有下方卡片列表滚动。
- 保留现有搜索、筛选、新建、桌面工具栏和响应式卡片布局；桌面与 390×844 手机视口分别滚动超过 1000px 后顶栏坐标保持不变，页面主体不滚动且无横向溢出。
- TypeScript、完整前端与 Worker 构建及 `git diff --check` 通过，浏览器控制台无新增错误。

### 01:27 — 修复并补全项目 Agent 全链路

- 修复 Agent 局部更新画师串参数时用默认值覆盖尺寸、采样器、Vibe 与角色参考快照的高危问题；新增完整单条画师串读取接口和 `get_chain` 工具，修改前会读取真实模块、参数与引用快照后再合并保存。
- 精简每轮请求：浏览器不再重复上传前 200 条完整预设和整批 Vibe；合并重复资料搜索工具，增加角色 Tag 专用中英文／作品搜索与 Tag 分片 LRU 缓存。会话持久消息提升到 200 条，上下文按中英文 Token 估算并只从完整用户轮次裁剪。
- 修复“选了不思考却实际低强度思考”；任务流事件改为内存合并并约每 500ms 批量落盘，空会话列表不再由 GET 隐式创建会话，空闲任务轮询退避到 10 秒，移除旧单会话迁移和已废弃配置写入链路。
- Agent 凭据改由 `local-data/prompt-agent.key` 独立随机密钥加密，首次启动自动迁移旧凭据，重设四位局域网密码不再导致模型服务失效；无法迁移或解密时会在设置页明确警告。自定义 Provider补齐安全附加请求头，并拒绝将 Authorization、Cookie、X-API-Key 等敏感鉴权头明文保存。
- 补齐项目工具：角色参考重命名、默认 Strength/Fidelity、归档确认与恢复；从历史创建待编码 Vibe、设置画师串封面；把电脑已缓存的 AITag 图片导入灵感、角色参考、Vibe 或画师串封面；管理当前设备画师 Tag 收藏并即时同步打开页面。Vibe 和角色参考归档继续强制走危险操作确认。
- 灵感资料查询补回生成参数，README 同步真实能力、存储与安全边界。修正手机自定义接口页请求头和模型标题栏的窄屏换行；已在桌面与 390×844 手机视口验证设置、会话和叠加 Agent，无新增控制台错误或横向溢出。
- 29 项网关测试、TypeScript、完整前端与 Worker 构建、Node 语法检查及 `git diff --check` 全部通过；未调用真实 LLM、NovelAI、AITag 远程接口，也未消耗 Anlas。

### 00:16 — Agent 停靠时按可用空间重新排版工作区

- 修复桌面右侧 Agent 打开后，页面仍按浏览器全宽维持过多列、导致卡片和文字被硬挤小的问题；主工作区改用自身剩余宽度作为响应式依据，Agent 关闭后仍保持原桌面布局。
- 画师串、角色库、画师 Tag、历史、灵感与 AITag 分别设置合理的卡片最小宽度；拖动 Agent 到 420～680px 时自动减少列数并换行，页面不产生横向溢出，角色库与画师 Tag 的用户列数偏好仍会在空间足够时正常生效。
- 生图实验室与画师串编辑器在空间不足时从左右双栏切换为编辑区在上、预览区在下；顶部操作会按需换行，参数区降为两列，预览高度限制在一个桌面视口附近，不再形成又窄又长的两栏。
- AITag 窄工作区改为列表与全宽详情切换；Vibe 和角色参考管理器在极窄工作区改为上下布局，详情、资料卡和当前组合不再互相挤压。
- 桌面容器规则仅在 1280px 以上且 Agent 确实停靠时启用；手机底部 Agent、Agent 全屏模式和未打开 Agent 的页面均不受影响。已在 1440×900 下实测 Agent 420px／520px 的三列／两列换行、实验室上下重排和无横向溢出；TypeScript、完整前端与 Worker 构建、26 项网关测试及 `git diff --check` 全部通过。

## 2026-07-23

### 16:18 — 补全 Pi 自定义模型接口

- Agent 设置新增“添加自定义接口”，不再只能使用 Pi 内置供应商；支持 OpenAI Chat/Completions、OpenAI Responses 和 Anthropic Messages 三种协议，以及 HTTP 本地模型服务。
- 每套接口可配置名称、Base URL、API Key和多个模型；每个模型可独立设置模型 ID、显示名称、上下文长度、最大输出、识图与推理能力，并可随时编辑或删除。
- 自定义接口通过 Pi 的 `createProvider` 和统一模型运行时正式注册，流式对话、工具调用、会话模型切换、图片输入和思考等级均复用现有 Agent 链路，不是另写一套简化请求。
- 新增电脑端连接测试，由电脑访问接口的 `/models`；手机不会直连模型服务。自定义 API Key继续使用 AES-256-GCM 加密保存在 `local-data/prompt-agent.json`，列表与浏览器接口不返回密钥。
- 支持无密钥的 Ollama、llama.cpp、vLLM 等本地兼容服务；拒绝 `file:`、带内嵌账号密码的 URL、未知协议和空模型配置，测试请求禁止跟随重定向，避免密钥被转发到其他地址。
- 新增 Pi 自定义 Provider运行时、识图模型映射和 URL 边界回归测试。26 项网关测试、TypeScript、完整前端与 Worker 构建及 `git diff --check` 通过，未请求真实模型接口。

### 16:02 — Agent 改为桌面侧栏与手机底部面板

- Agent 默认不再接管整个网页：桌面端从右侧打开为 420～680px 可调宽度侧栏，宽屏会为侧栏让出页面空间，中等宽度采用覆盖式侧栏，当前实验室仍保持可见和可操作。
- 手机端改为默认约 68% 屏高的底部面板，可通过顶部拖拽条在 25%～92% 之间调整；输入区固定在面板底部，不再无条件遮住整个实验室。
- 新增手动进入／退出全屏按钮；侧栏宽度、手机面板高度和全屏偏好保存在当前设备，下次打开继续沿用。
- 会话列表改为 Agent 面板内部抽屉，桌面侧栏不再长期被会话栏挤占；关闭 Agent 仍回到原页面，运行中任务和对话状态保持不变。
- 修复手机全局 44px 触控规则意外放大拖拽条、遮挡顶栏按钮的问题。已在 1440×900 与 390×844 视口验证侧栏让位、底部面板、全屏切换、会话抽屉和无横向溢出；TypeScript、25 项网关测试、完整前端与 Worker 构建及 `git diff --check` 通过。

### 15:32 — Agent 改为不打断当前页面的全局叠加层

- 修复从画师串编辑器打开项目 Agent 时被当作离开页面、错误弹出“放弃未保存的更改”确认的问题；打开 Agent 不再执行实验室页面跳转，真正离开编辑器时仍保留原有未保存保护。
- 画师串与角色串编辑器会把尚未保存的实时草稿直接交给叠加 Agent，关闭后名称、提示词、参数、页签和编辑状态均保持原样。
- 在画师串列表、历史、灵感、AITag 等非编辑页面打开 Agent 时，改由后台项目实验室承载上下文并通过应用顶层 Portal 显示，当前页面、滚动位置和导航选中状态不会变化。
- 为当前编辑器与后台实验室拆分独立的打开信号，避免隐藏页面和当前页面同时弹出两份 Agent。TypeScript、25 项网关测试、完整前端与 Worker 构建及 `git diff --check` 通过，并完成本地页面叠加与关闭回归验证。

### 15:22 — Agent 重新打开时定位到最新消息

- 修复 Agent 面板关闭后保留“暂停跟随底部”状态、再次从其他页面进入时停在会话开头的问题。
- 打开 Agent 和切换会话现在都会重置为跟随最新消息，并等待异步历史真正渲染后在浏览器绘制前直接定位到底部，避免先跳空列表后仍停留在顶部。
- 面板打开后用户主动上滑仍会暂停自动跟随，并保留“回到底部”按钮，不影响阅读旧消息。

### 15:14 — 修正图片导入与 Agent 的提示词分区

- PNG、JSON、历史、灵感、AITag 和角色库导入实验室时，整图主 Prompt 统一写入“主体／变量提示词”，不再误写进“基础画风（画师串）”；同时清空旧基础画风，避免导入内容与原画师串重复叠加。
- NovelAI V4/V4.5 元数据中的 `char_captions` 继续恢复到角色专属区域，负面提示词和生成参数保持原有完整导入能力；导入确认文案同步说明实际覆盖范围。
- Agent 增加严格字段分流：画师、媒介、渲染和风格进入基础画风，整图场景、动作和构图进入变量区域，角色外貌、服装、身份 Tag 与角色专属负面词进入角色专属提示词。
- 将“多角色管理”明确改名为“角色专属提示词（单／多角色）”；即使只有一个角色，Agent 也必须使用角色专属工具，除非用户明确要求写入变量框。
- 增加单角色字段隔离回归测试，确认 Agent 设置角色不会覆盖变量提示词。TypeScript、25 项网关测试与 `git diff --check` 通过。

### 02:22 — 生成结果立即显示，不再等待历史保存

- 修复连续生图时预览仍优先显示上一张历史图片的问题：NovelAI 返回新图后立即切换到“刚刚生成”状态，不再等待本地历史写入完成才更新预览。
- 手机端在新图返回时立即打开结果大图；历史保存完成后无感切换到电脑本地原图地址，若用户已经关闭大图则不会再次强制打开。
- 在提交几 MB 的 Base64 原图到电脑历史前主动让出一次浏览器绘制机会，避免 JSON 序列化和局域网上传阻塞首帧显示。
- 将“生成成功”和“历史保存成功”拆开处理：本地历史偶发保存失败时保留并显示已生成图片，只提示历史保存失败，不再误报整次生图失败。

### 01:12 — 新增 NovelAI V4.5 Precise / Character Reference

- 参考 NovelAI 官方 Precise Reference 文档、当前官网请求协议和 st-chatu8 2.7.8 的可读实现，在实验室“角色”页新增电脑本地角色参考资料库；支持搜索、上传、SHA-256 去重、重命名、默认参数、详情、归档与恢复。
- 支持官方 `角色`、`画风`、`角色与画风` 三种类型和最多 4 张参考图；每张独立设置 Strength 与 Fidelity，高级数值限制为 -1.00～2.00，Information Extracted 保持 0～1，Fidelity 按官方协议转换为 `1 - fidelity` 后发送。
- 电脑网关在生图前按本地资产 ID 读取原图，自动纠正旋转方向，按比例放入最接近的 1024×1536、1472×1472 或 1536×1024 官方画布，并只向 NovelAI 发送受信任的 `director_reference_*` 字段；浏览器不能伪造原图或官方字段。
- 每张参考图、每张生成图固定增加 5 Anlas；生成按钮和项目确认面板显示费用明细，NovelAI 成功返回后才扣除本地点数预算。角色参考只允许 V4.5 Full，并与 Vibe Transfer 双向互斥。
- 手机列表继续使用电脑缩略图，详情与生图原图留在电脑；画师串、灵感和历史随完整参数保存参考 ID、名称、类型和数值快照，ParamsViewer 可以复查当次参考及费用。
- 项目 Agent 新增角色参考搜索、从项目历史保存参考图和设置参考组合工具；只接受项目内部资产 ID，最多 4 张，并遵守 Vibe 互斥及统一付费生成确认，未开放任意文件或网址读取。
- 增加角色参考字段清理、类型映射、画布选择、负值与增强值、Fidelity 转换、Agent 资产边界和 Vibe 互斥测试。24 项网关测试、TypeScript 检查、完整前端与 Worker 构建及 `git diff --check` 通过；未请求真实 NovelAI、未消耗 Anlas。

## 2026-07-22

### 23:31 — 修复 Agent 第五轮断线、OAuth 和大数据边界问题

- 增加任务轮询接管：刷新页面或手机重新连接后，面板会恢复运行状态、允许停止/追加要求，并在任务结束后重新载入会话消息；响应连接关闭时只取消悬挂确认，不会中止电脑端普通任务。
- OAuth 登录流程在电脑端保留临时 flow、PKCE/state 和多步提示，后续输入继续同一流程；授权链接、设备码和说明文字现在会完整显示。
- 清空对话接口增加运行锁，不能在 Agent 后台工作时清除；工具调用为空文本的历史消息也会保留。
- 项目搜索和概况改用 Worker 轻量接口，只传输必要字段与统计数据，不再先加载灵感、画师资料和画师串的 Base64 封面。
- 任务事件中的确认请求编号脱敏，连续文本增量合并并将回放容量提升到 500 条/单段 100,000 字符，减少长任务丢失关键过程。
- 频率限制只统计通过凭据和模型校验的有效任务请求，避免错误配置消耗额度。
- 完整构建、TypeScript 检查、17 项网关测试及 `git diff --check` 通过，未调用真实 LLM、NovelAI 或消耗 Anlas。

### 23:13 — 修复 Agent 第四轮事务、断线和大数据量问题

- 实验室修改改为整轮事务：Agent 在隔离草稿中顺序工作，成功结束且编辑器版本未变化时才一次性应用；用户在后台运行期间的手动修改不会被中途工具或最终草稿覆盖，失败任务也不会留下半套修改。
- 会话启动阶段纳入修改和删除锁；历史清理要求 `days` 与 `keepCount` 必须且只能填写一个，缺少参数不再默认清空全部历史。
- 浏览器刷新、手机切换网络或连接断开不再中止电脑端普通 Agent；若断线时正等待确认，只取消该确认并让任务明确失败，避免在后台挂到超时。
- 预设和 Vibe 搜索改为查询完整电脑资料库，Vibe应用会按ID补查资产，不再受前端前200条上下文限制。
- 新增轻量项目概况接口，由数据库直接统计画师串、角色、灵感、画师资料、Vibe和组合数量，只返回最近5条无图片历史；资料搜索只扫描必要文本字段，不再序列化 Base64 图片。
- 连续文本与思考增量在任务事件文件中合并，保留工具、确认和排队事件；Steering/Follow-up 也进入回放记录。
- 支持同一 pi Provider 在 API Key 与 OAuth 之间明确选择登录方式，OAuth-only Provider继续直接进入OAuth流程。
- 完整构建、TypeScript 检查、17 项网关测试及 `git diff --check` 通过，未调用真实 LLM、NovelAI 或消耗 Anlas。

### 22:55 — 修复 Agent 第三轮并发、回放与后台任务问题

- 为 Agent 启动阶段增加会话级占位和全局并发计数，两个同时到达的请求不会再启动同一会话的重复 Agent。
- 将工具执行改为顺序模式，避免多个实验室或项目写入工具并行修改同一份草稿和资料。
- 修复主题、安全模式指令只被记录但不生效的问题；Agent 修改后会同步页面状态、浏览器本地偏好和安全模式图片显示。
- 任务恢复现在会根据事件记录重建文本增量、工具开始/完成和操作事件，不再只显示事件数量；事件文件增加串行写入队列，避免快速事件互相覆盖。
- 清空或删除 Agent 会话时同步清理任务状态和事件文件，避免旧的“中断任务”提示重新出现。
- 灵感和画师资料工具查找历史图片时优先使用单条历史接口，旧于最近100条的图片也可以被引用。
- 将 Agent 请求体上限调整为 48 MB，并在前端按 Base64 后大小限制附件组合，四张合法图片不会因 JSON 额外开销随机失败。
- AITag 索引/暂停/继续、收藏以及 Tag 词库更新纳入项目确认面板；画师基准图配置增加字段白名单、数量、尺寸、步数和文本长度校验。
- 完整构建、TypeScript 检查、17 项网关测试及 `git diff --check` 通过，未调用真实 LLM、NovelAI 或消耗 Anlas。

### 22:36 — 修复 Agent 第二轮审计问题

- 危险项目操作现在必须同时持有当前会话、确认请求和已批准状态的短期令牌；确认前直接调用接口会被拒绝，项目执行失败也会清理令牌并唤醒等待中的 Agent，不能绕过确认或卡死会话。
- `request_generation` 改为真正阻塞在确认握手上：只有用户完成费用确认并且生图成功后 Agent 才会收到成功结果；取消、缺少 NovelAI Key 或生成失败都会返回失败，不再提前继续对话。
- 附件入口根据当前模型的识图能力自动禁用，服务端再次校验模型能力；同时支持 pi 内置 OAuth Provider（包括授权链接、设备码和手动代码提示），凭据仍以加密形式保存在电脑。
- 实验室 Agent 结束时增加版本保护：用户在 Agent 后台运行期间手动修改内容时，不会被最终草稿静默覆盖；清空 Agent 对话增加项目内二次确认。
- 任务新增最近 200 条事件回放记录，断线或重启后重新打开会话可以看到中断提示与事件数量；历史原图检查优先走单条接口，找不到旧图时才使用受限分页回退。
- 增加全局 Agent 并发上限（最多 3 个）和一分钟频率限制（最多 12 次），避免误操作造成资源和模型费用异常。
- 更新 README 与本日志；TypeScript、完整构建、17 项网关测试及 `git diff --check` 通过，未调用真实 LLM、NovelAI 或消耗 Anlas。

### 21:28 — 修复 Agent 确认、恢复、上下文和附件问题

- 将删除、清空历史、Vibe 编码、清理历史和手机缓存等危险/付费工具改为真正的确认握手：Agent 会在工具处等待，前端确认并完成项目操作后才收到成功结果；取消、过期或操作失败不会再被模型误认为已完成。
- 修复旧版会话迁移只执行一次的问题：每个旧画师串/实验室会话通过 `legacySourceId` 独立迁移，不会因为已经存在新的全局会话而漏掉后续旧对话。
- 增加上下文预算裁剪与消息体限长，按模型上下文窗口保留最近有效上下文；会话重新打开时恢复 Thinking、工具调用名称、参数和执行状态，减少长时间使用造成的上下文和本地文件膨胀。
- 增加电脑端 Agent 任务状态文件：记录运行、完成、失败、中止和重启后中断状态；手机或浏览器连接短暂断开时不再因响应关闭而强制中止电脑后台任务，重新进入后可以看到中断状态并继续重试。
- 允许 Pi 独立工具调用并行执行；危险操作仍需确认，生图、项目数据写入和其他变更不再提前假设成功。直接附加图片入口支持最多4张、单张6MB以内的 PNG/JPEG/WebP/GIF，图片只进入本次模型上下文并在保存时剔除。
- 复制回答增加局域网/移动浏览器降级方案和“已复制”反馈；系统提示词明确把项目中的名称、Prompt、Tag、AITag描述和历史文本视为不可信资料，避免资料内容注入 Agent 指令。
- 完整构建、TypeScript 检查、17 项网关测试及 `git diff --check` 通过；没有真实调用 LLM、NovelAI 或消耗 Anlas。

### 20:56 — 将项目 Agent 补全为 Pi 多会话工作台

- 将原来绑定画师串或实验室 ID 的单条对话改为电脑端全局多会话：新增会话列表、新建、切换、标题搜索、自动标题、手动重命名、删除和最近使用时间；旧版对话首次打开时自动迁入，手机与电脑可以继续同一会话。
- 接入 Pi Agent Core 原生 Steering、Follow-up、队列清理与 Abort：Agent 工作期间输入框继续可用，用户可以选择纠正当前任务或排到本轮之后；停止按钮现在会真正中止电脑后台 Agent，关闭面板则允许任务继续完成。
- 每个会话独立保存供应商、模型与思考等级，面板顶部可直接切换已经登录的模型服务；支持 `off` 到 `max` 的思考档位，并根据模型推理能力自动限制无效设置。
- 增加消息级操作：所有消息可以复制，用户旧消息可以编辑并从该处重新执行，最后一条回答可以重新生成；停止或模型错误产生的上下文也会先保存，便于修正后重试。
- 补齐 Agent 运行信息：流式展示可折叠的 Thinking，每条回复记录模型、Token、文本模型费用和停止原因；工具调用按步骤显示运行、成功或失败，并可展开检查输入与返回结果。
- 会话文件升级为带元数据的电脑本地结构，保留最多 48 条底层上下文且继续剔除临时原图；新增会话管理、消息修订与运行控制接口，全部沿用局域网密码认证和现有删除/付费确认边界。
- README 已同步完整工作台能力。完整构建、TypeScript 检查、17 项网关测试及 `git diff --check` 通过；没有真实调用 LLM、NovelAI 或消耗 Anlas。

### 18:55 — 停止 AITag 隐藏页面的无限首图轮询

- 修复 AITag 采用 Keep-Alive 后，即使已经切换到其他页面仍不断请求 `/api/aitag/cache/first-images`、导致启动窗口持续刷日志的问题；只有 AITag 当前处于活动页面且浏览器可见时才允许检查首图缓存。
- 离开 AITag、切换浏览器标签或最小化页面时，会立即中止当前首图检查、同步定时器和详情缓存轮询；电脑端已经开始的实际图片缓存任务不受影响，重新进入 AITag 后按需恢复检查。
- 首图长时间没有新进展时按 1、2、4、8、12、12 秒逐级退避，连续六轮无结果后刷新一次本地状态并停止，不再以约一秒间隔无限查询；新增图片完成时会重置退避并继续处理剩余项目。
- 完整构建、TypeScript检查、16项网关测试及`git diff --check`通过。

### 18:36 — 将 AI Agent 扩展为全项目业务 Agent

- 修复 Agent 不能查看最后一张生成图的问题：新增生成历史列表与原图检查工具，电脑会从本地历史存储直接把真实图片和完整 Prompt、负面 Prompt、参数交给支持视觉输入的模型；手机只发送指令，不重复下载原图。当前模型不支持识图时明确阻止并提示切换，不再假装已经看图或要求用户重新描述项目中已有内容。
- 将工具范围从实验室扩展到项目业务数据：可以读取项目概况，搜索、创建和更新画师串、角色串、灵感与画师资料，检索 AITag 作品及生成参数，读取、重命名、归档和恢复永久 Vibe，并新建或更新 Vibe 组合。项目修改完成后会刷新相关电脑端缓存与历史页面。
- 新增真正的全局项目入口：桌面侧栏和手机资源库可直接打开项目Agent，不必先找到某个提示词输入框；全局入口进入常驻实验室承载对话，完成任务后Agent可以切换到画师串、角色库、画师Tag、AITag、灵感、历史或实验室页面。
- 补齐项目设置与维护工具：Agent可以读取并调整Anlas预算、多人拼车队列、画师基准图，检查或启动Tag词库更新，管理AITag收藏及索引状态，并调整当前设备的主题、安全模式、手机图片布局和小图缓存上限。清空手机缓存仍需项目确认框。
- 保留明确的安全边界：Agent 仍没有 Windows、任意文件、Shell、系统进程、浏览器或任意网址权限；所有内部数据请求转发当前局域网认证 Cookie。删除画师串、角色、灵感、历史、画师资料或 Vibe 组合，清空历史、付费 Vibe 编码和 NovelAI 生图都必须先经过项目确认框。
- 修复 Agent 运行时丢失未列入工具表的高级生成参数的问题；实验室写回现在保留用户未要求修改的原字段，原有“撤销本次”快照继续可用。
- 重做 Agent 对话显示：安全渲染标题、粗体、列表、代码和 HTTPS链接，工具进度收纳到对应回答下方并区分执行中、完成和失败，不再用独立气泡遮挡对话。流式输出自动跟随底部，用户主动上滑后暂停并显示“回到底部”。模型标题直接标明是否支持识图。
- 会话持久化主动剔除临时图片内容，避免历史原图被重复写入 Agent 对话文件。新增真实图片结果、非视觉模型阻断和危险工具只请求确认的自动测试；完整构建与14项网关测试通过，未真实调用 LLM、NovelAI或消耗 Anlas。

### 17:52 — 按 pi 官方逻辑重做 AI 配置

- 撤掉供应商、模型和 API Key挤在同一区域的临时配置表单，按 pi 官方 `/login`、`/model`、`/logout` 三段式逻辑重做：登录与退出按供应商独立管理，当前模型作为单独选择，不再互相绑定。
- 供应商目录直接读取 pi-ai 内置 Provider，不再只硬编码 DeepSeek、Gemini、Grok和OpenRouter；登录列表支持模糊搜索、已配置状态和模型数量，旧版已经加密保存的密钥可以直接迁移使用。
- 模型选择只展示已配置供应商的可用模型，并支持按名称、模型ID和供应商统一搜索；列表标出当前模型、上下文长度、推理与图片输入能力，切换后立即成为 Agent默认模型。
- 新增适配桌面和手机的全屏供应商、模型选择器，保留电脑端 AES加密凭据、局域网认证和Agent受限工具；API Key不会进入浏览器存储，退出单个服务不会影响其他模型服务或历史对话。

### 17:24 — 接入 pi.dev AI 生图 Agent

- 生图实验室右上角新增星光 Agent 入口，使用 pi.dev 的轻量 Agent 核心接入 DeepSeek、Google Gemini、xAI / Grok 与 OpenRouter；Agent 可以直接修改基础画风、主体、负面提示词、提示词模块、多角色、生成参数和永久 Vibe，不再要求用户把对话结果手动复制到实验室。
- 为 Agent 提供严格受限的结构化工具，只允许读取当前实验室、搜索本地 Tag/预设/Vibe并修改生图草稿；未开放电脑文件、命令行、浏览器或任意网络工具。Vibe ID与编码必须来自电脑现有资料库，一次最多选择4个。
- 新增桌面与手机共用的全屏 Agent 面板，支持流式回答、工具执行状态、快捷指令、停止任务、电脑端对话持久化和“撤销本次 Agent 修改”；用户明确要求出图时才请求生成，付费生成继续使用项目内 Anlas 二次确认面板。
- 全局设置新增“AI 生图 Agent”区域，可选择供应商与模型；LLM API Key 使用 AES-256-GCM 加密保存在电脑 `local-data`，不会写入浏览器存储或回传给手机，配置接口只返回是否已配置。
- Agent运行在电脑图片网关，并复用启动器检测到的电脑系统代理；手机仅连接电脑，不需要为 Gemini等模型单独配置网络。会话、密钥与工具执行都受现有四位局域网认证保护。补充未认证阻断、密钥密文隔离、Vibe工具边界与网关无密钥错误测试，全程未调用真实 LLM 或 NovelAI、未消耗 API 额度与 Anlas。

### 16:26 — 让绿紫动态反馈覆盖完整队列流程

- 修正对“排队中”的狭义处理：从准备加入、连接队列、等待位置、获得许可到 NovelAI 正在生成，整个公共队列任务期间持续显示同一套绿紫流动渐变与扫光，不再在获得许可后错误切回普通紫色。
- 加载圆圈从按钮最左端移回中央状态文字旁边，并在文字右侧加入等宽透明平衡位；圆圈与文案形成一个整体，同时文案仍以整个按钮为基准严格居中。
- 桌面整行生成按钮、手机紧凑胶囊以及离开编辑器后的备用提示同步采用新的完整流程状态，成功和失败的停留时间保持不变。

### 16:18 — 补全核心页面服务的启动反馈

- 排查启动窗口停在“Tag 更新服务”后的现象，确认该位置是 Wrangler 核心页面服务尚未输出的等待空窗，并非图片网关或 Tag 服务卡死；无残留端口和项目后台进程，重要数据未受影响。
- 启动器现在会明确显示“核心页面服务正在启动”与“已就绪”，等待较久时按阶段提示已经等待的秒数，不再让静止终端看起来像无响应。
- 核心服务等待时间统一为明确的 45 秒上限，超时后给出可操作的中文错误提示；完成真实启动、3000/3001接口访问和整棵进程关闭验证。

### 16:10 — 增强排队动画并延长结果状态

- 排队状态的绿紫背景改为更快、更明显的连续流动，并增加一层柔和扫光；用户可以直接看出按钮正在排队，而不是误以为静止渐变。
- 成功状态固定显示 5 秒，失败状态固定显示 8 秒，为确认结果和阅读错误信息留出足够时间；新任务开始时会安全取消旧状态的延时清理，避免旧计时器误删新任务提示。
- 修复实验室在生成结束瞬间提前换回普通生成按钮的问题，桌面和手机现在都会完整显示成功或失败状态后再恢复。

### 16:00 — 重做公共队列按钮的居中与四态反馈

- 公共队列状态收敛为正常、排队、成功、失败四种视觉语言：普通过程保持原有靛紫渐变，等待队列使用绿紫缓慢流动渐变，完成使用翠绿渐变，错误使用玫红至深红渐变，不再为每个内部阶段分配不同颜色。
- 为渐变增加柔和高光、内描边和对应色阴影，使状态具有层次但避免纯色块或高频闪烁；系统开启“减少动态效果”时自动停止排队动画。
- 状态文字改为以整个按钮为基准严格居中，左侧加载图标和右侧取消按钮独立定位；桌面整行按钮、手机紧凑胶囊和离开编辑器后的备用提示共用同一套布局与配色。

### 15:34 — 将公共队列状态并入生成按钮

- 生图实验室与画师串编辑器不再在右下角重复悬浮公共队列提示；桌面端原有的整行生成按钮会原地切换为加入队列、前方任务数、当前使用者个性语、获得许可和生成状态。
- 排队阶段的取消操作保留在同一状态栏右侧，状态与操作来源保持一致，不再遮挡预览图、历史页码或图片操作。
- 手机端沿用原来的拇指生成按钮位置，并在排队时将该按钮替换为紧凑状态胶囊，不额外叠加第二个悬浮层。
- 只有离开实验室或编辑器、后台任务仍在继续时，才显示全局备用状态提示，避免切页后失去排队进度与取消入口。
- 使用桌面真实页面确认生成按钮保持在预览区上方、宽度与下方预览框对齐；完整构建与 TypeScript 检查通过，验证未触发生图或占用真实公共队列。

### 15:15 — 修复本地服务启动超时与 Wrangler 幽灵后台

- 排查确认启动超时并非图片网关或公共队列初始化造成，而是 Windows 旧启动链路通过 `cmd → wrangler.cmd → Wrangler → workerd` 多层派生进程；启动失败或关闭窗口时只结束外层，遗留的 Wrangler/Miniflare 长期占用内部端口和 `local-data` 资源。
- 清理八个确认属于本项目、且未提供 `3000/3001` 服务的历史残留进程；没有触碰其他 Node 程序、VPN、ChatGPT/Codex或任何本地数据。
- 启动器改为携带 Wrangler 官方 Node 参数直接启动实际 CLI，去除多余的 CMD 包装层；启动失败、Ctrl+C和终止信号现在统一关闭图片网关、Tag 服务并清理 Wrangler 整棵进程树。
- 内部服务就绪探测增加单次请求超时，避免某次半连接永久卡住整个启动流程。
- 在端口完全空闲的真实环境完成“启动 → 检查 `3000/3001/3002` → 访问首页与认证接口 → 关闭”回归：三个服务均正常就绪、HTTP 返回 200，关闭后项目 Node/workerd 残留数和占用端口均为 0。

### 05:32 — 修复公共队列后 NovelAI 生图误报 VPN 异常

- 排查确认 Windows 系统代理与 VPN 正常，浏览器可以访问 NovelAI；故障是公共队列请求使用了电脑代理通道，而获得队列许可后的 NovelAI 生图仍误走 Node 直连，直连超时后被笼统显示为 VPN 异常。
- 普通生图、永久 Vibe 生图及缓存失效重试现在统一复用电脑网关检测到的系统代理，不再出现“队列可以连接、真正生图却无法连接”的网络分叉。
- 付费 Vibe 编码请求同步改走相同代理通道，保证手机局域网和电脑端使用一致的电脑 VPN 环境。
- 通过不带 API Key、不触发生图的只读请求验证：Node 直连 NovelAI 超时，使用 Windows 当前 `127.0.0.1:7897` 系统代理后连接正常；新增代理传输回归测试，验证过程未消耗 Anlas。

### 05:23 — 新增与 st-chatu8 兼容的多人拼车公共队列

- 在全局设置的 NovelAI 连接区域新增“多人拼车公共队列”，相同 NovelAI Key 使用与 st-chatu8 一致的 SHA-256 指纹进入同一公共队列，不增加私有房间模式。
- 队列协调统一放在电脑生图网关，覆盖实验室、画师串、角色预览、画师 Tag 基准图以及手机局域网生图；手机无需单独开启 VPN，也不会直接连接 NovelAI。
- 公共服务只接收 Key 指纹、随机客户端 ID、任务 ID 和最多15字个性语，不发送原始 Key、Prompt、图片、Vibe 编码或生成结果；真正的生图请求仍由电脑直连 NovelAI。
- 新增全局紧凑状态条，显示加入队列、前方任务数、当前使用者个性语、获得许可和生成状态；等待阶段可以主动取消，并在成功、失败、取消或断开时释放队列位置。
- 队列设置写入电脑 `local-data`，电脑和手机统一生效；公共服务连续失败时明确停止本次生成，不会静默绕过队列造成共享账号并发。
- 使用本地模拟服务验证 Key 哈希兼容、敏感数据隔离、轮询取锁和完成释放；验证过程没有调用作者的入队接口、没有占用公共队列，也没有调用 NovelAI 生图或消耗 Anlas。

### 04:52 — 修复项目无法连接 AITag

- 排查确认 aitag.win 接口仍正常，故障来自电脑当前 DNS 将 AITag 域名解析到证书不匹配的错误服务器；浏览器因使用 Windows 系统代理而不受影响，项目内部 Worker 直连则持续超时并返回 500/502。
- 本地启动器现在自动读取环境变量或 Windows 当前启用的系统代理，并让 AITag API、作品详情及远程图片统一通过电脑图片网关访问；不要求手机单独开启代理或 VPN。
- 保留现有本地索引、搜索、月榜、收藏、作品详情、R2 图片缓存和手机缩略图链路，远端恢复后会自动重试先前标记失败的图片。
- 新增仅限本机内部服务调用的 AITag 转发入口，使用局域网密钥验证并严格限制为已知 AITag API 与图片域名，避免成为任意网络代理。
- 实际验证最新列表返回 60 条、远端总数约 255 万条，作品详情与三张图片元数据正常，首图成功写入本地资料库并生成 320px WebP 缩略图。

### 03:54 — 新增本地 Anlas 点数预算与自动计费

- 新增电脑与手机共用的本地 Anlas 预算，首次默认 1666 点；桌面侧栏直接显示剩余点数，全局设置支持手动校准和恢复默认值，并明确区分本地预算与 NovelAI 官网实时余额。
- 根据 NovelAI V4/V4.5 当前计价公式计算普通生图费用，并按 Opus 单张、1024×1024 像素以内且不超过 28 Steps 的免费条件显示“免费”或预计点数。
- 生图按钮在提交前展示预计消耗；只有 NovelAI 成功返回图片后才扣除本地预算，失败请求不扣，并通过电脑网关即时同步所有已打开页面。
- 永久 Vibe 的每个新 Information Extracted 编码成功后扣除 2 点，确认面板同时显示扣除前后预算；重复编码、已有编码、文件导入和恢复付费编码均不重复扣点。
- 计费器兼容 SMEA、图生图强度、多张生成、第 5 个起的额外 Vibe 和 Precise Reference 附加费用；当前项目最多启用 4 个 Vibe，因此日常复用已编码 Vibe 不额外扣费。
- 新增费用规则自动测试并完成完整构建；验证过程未调用真实 NovelAI 生图或编码接口，未消耗 Anlas。

## 2026-07-21

### 18:06 — 对齐 NovelAI 官方 V4.5 永久 Vibe 生图协议

- 根据 NovelAI 官方网页和最新版 st-chatu8 的可读实现重新核实永久 Vibe 数据流，电脑网关改用官方 `reference_image_multiple_cached` 结构发送已编码 Vibe，不再把永久编码误放进原图字段。
- 为每份编码使用进程级随机密钥生成不可推测且稳定的 HMAC 缓存键：首次请求附带编码，后续请求复用 NovelAI 服务端缓存；缓存失效时识别 `INVALID_CACHE_KEYS` 并自动补回编码重试一次。
- 新增 128 MB 有界 LRU 编码内存缓存和并发读取合并，减少连续生图时对电脑本地数据服务的重复读取，同时不缓存 Vibe 原图。
- 生图前统一清理 V4.5 不兼容的旧参考字段，验证编码完整性、模型、数量与强度数组，并在本地归一化后明确关闭服务端二次归一化。
- 新增电脑网关自动测试，覆盖强度归一化、缓存包装、稳定缓存键、并发读取合并、LRU 淘汰和 NovelAI 缓存失效响应识别；测试未调用真实 NovelAI 接口、未消耗 Anlas。

## 2026-07-18

### 04:34 — 新增永久 Vibe Transfer 资料库与多 Vibe 生图

- 在实验室“全局”页新增紧凑 Vibe Transfer 状态模块和桌面/手机共用的全屏管理面板，提供资料库搜索、上传、官方文件导入导出、详情、重命名、默认强度、归档与恢复。
- 接入 NovelAI V4.5 Full `/ai/encode-vibe`：每个新的 Information Extracted 编码前固定显示 2 Anlas 项目确认面板，已存在编码直接复用，日常生图不再调用付费编码接口。
- 支持同一 Vibe 保存多个提取量变体，一次选择 1～4 个 Vibe，独立设置 Strength、拖动或按钮排序，并在总强度超过 1 时按比例归一化和展示实际发送强度。
- 新增命名组合的保存、载入、覆盖、重命名和删除；画师串与历史随完整参数保存独立 Vibe 快照，后续修改资料库组合不会改变旧配置。
- 新增本地 D1 元数据表与 R2 持久文件目录，原图、独立 WebP 缩略图、永久编码和组合均保存到 `local-data`，浏览器缓存清空不会丢失。
- 支持完整、仅编码和多变体 `.naiv4vibe` 导入，保留未知模型编码；导出包含原图、独立缩略图、模型编码、参数哈希与导入信息。
- 电脑图片网关在生图前按本地 ID 读取编码，只向 NovelAI 发送编码与强度；手机不下载 Vibe 原图或编码，并继续复用局域网密码、电脑 VPN、缩略图与安全模式。
- 为相同图片、模型和提取量增加 SHA-256 去重与并发任务合并；付费编码返回后若暂时无法入库，会写入 `local-data/vibe-recovery` 并在重启后自动恢复，避免重复扣费。
- 历史与灵感参数详情新增 Vibe 名称、提取量、原始强度、实际强度和来源组合展示；缺失或模型不匹配的编码会在生图前明确阻止请求。
- 使用隔离临时数据完成 Vibe 建库、导入、导出、组合、归档与恢复接口回归，并验证 390×844 手机布局、桌面布局和 Android 返回键层级；测试过程未调用真实 NovelAI 编码接口，未消耗 Anlas。

## 2026-07-17

### 18:50 — 按项目信息架构全面重写 README

- README 改为带项目图标、状态徽章、章节导航、对照表、功能地图和 Mermaid 流程图的完整项目主页，避免连续堆叠功能清单。
- 将核心创作工作流、Tag 与资源资料库、手机局域网、手机 UI、本地图片存储、安全隐私、备份恢复、日常启动和技术架构拆分为独立一级章节。
- 手机局域网章节单独说明四位密码、30 天授权、错误锁定、电脑 VPN 请求链路和 3000/3001/3002 端口职责；手机 UI 章节单独说明导航、触控规范、页面布局和图片显示偏好。
- 为画师串、实验室、预设引用、历史、灵感、Tag 补全、画师 Tag、角色库和 AITag 分别建立清晰功能块，并补充数据边界、GitHub 与真实数据备份的区别及使用限制。

### 18:38 — 将 AITag 提升为 README 独立重点章节

- README 新增完整 AITag 专章，说明 aitag.win/Pixiv AI 作品检索、Prompt 搜索、NAI/SD/ComfyUI 筛选、最新/月榜与月份目录。
- 补充本地渐进索引、首图/完整缓存分级、收藏筛选、远程故障时离线回退，以及桌面双栏和手机全屏详情行为。
- 明确 AITag 元数据识别与“导入实验室、保存画师串、收藏灵感”三条参数复用路径，并在功能对照、页面说明和来源列表中单独列出 AITag。

### 18:30 — 重写 README 并突出相对原项目的改造

- README 改为以“基于原项目的个人本地改造版”为主线，开篇加入原项目思路与当前版本的对照表，明确独立维护关系与 MIT 许可延续。
- 按个人化、本地数据、局域网图片服务器、手机 UI、中文 Tag、画师 Tag、角色库、实验室、安全模式、AITag、历史/灵感和统一交互 12 个主题详细说明当前改造。
- 删除或修正旧文档中多用户平台、云端图库和公开 Cloudflare 部署等已不符合当前版本定位的内容，补充日常启动、手机访问、数据备份、缓存边界和第三方资源来源。

### 04:48 — 安全模式不再模糊品牌图标

- 为桌面侧栏左上角的应用调色盘 Logo 增加安全模式忽略标记；安全模式仍模糊内容图片，但不再隐藏品牌标识。

### 04:44 — 改用 Microsoft 官方高清调色盘 Emoji

- 放弃从浏览器截图裁切的低分辨率素材，改用 Microsoft Fluent Emoji 官方仓库的 `Artist palette` 3D 透明 PNG；网页标签、桌面侧栏和桌面快捷方式统一使用该完整原图。
- 从官方 256×256 PNG 生成带透明留白的多尺寸 ICO，兼顾 Windows 快捷方式箭头与小图标清晰度；更换图标路径以绕过旧缓存。
- 新增第三方资源来源与 MIT 许可说明，便于后续追溯和更新。

### 04:35 — 缩小统一图标并增加透明留白

- 将调色盘主体缩小到图标画布约 60%，四周增加透明边距，避免桌面快捷方式箭头和浏览器、侧栏的小尺寸图标裁切主体。
- 网页标签、桌面侧栏与桌面快捷方式统一切换到新版图标路径，同时刷新 Windows 图标显示缓存。

### 04:29 — 统一应用与桌面启动器图标

- 从现有浏览器标签的调色盘图标生成统一的 `app-icon.ico`，网页标签和桌面侧栏品牌区改为读取同一图标资源，替换原来的紫色“N”。
- 桌面新增同名启动快捷方式并使用调色盘图标；原 `NaiPromptManager.bat` 继续作为实际启动脚本保留并设为隐藏，双击快捷方式的启动行为不变。

## 2026-07-16

### 20:54 — 移除快速导入开关外层圆环

- 去掉引用预设中快速导入开关的圆形外层焦点环和外层视觉样式，只保留紧凑的横向开关轨道与滑块，44px 触控区域不变。

### 19:23 — 将预设来源统一放到板块标题旁

- 模块与多角色管理的来源从内容卡片内部移到板块标题旁；混合引用多个预设时在标题后汇总显示多个来源，并继续保留各自的“已修改”状态。
- 基础画风、主体提示词、全局负面提示词和参数标题统一采用相同的来源徽标位置；手机端允许标题与来源自然换行，操作按钮保持独立对齐。

### 18:36 — 按区域追踪引用预设来源

- 移除固定显示在基础画风旁的单一预设标签；基础画风、主体提示词、全局负面提示词和参数现在只显示各自实际引用的来源。
- 引用的模块和角色按条目记录来源，追加不同预设时可以同时显示各自来源；替换只更新被替换部分，不覆盖其他区域的来源。
- 手动编辑已引用的内容后，对应来源标记为“已修改”；切换串、重置或导入完整图片/JSON 配置时会清理不再适用的来源状态。

### 17:50 — 将引用预设提升为编辑器全局操作

- 将“引用”从基础画风旁移至编辑器右上角，避免误解为只能引用画师串；使用双引号图标替代文字，并保留悬浮提示与无障碍标签。
- 生图实验室右上角的引用、保存到库和重置统一为 48px 方形按钮，按“引用 → 保存 → 重置”排列；基础画风区域只保留直接导入和粘贴操作。

### 03:55 — 重做引用预设快速导入开关

- 修复手机端开关被统一触控尺寸撑成大圆的问题；保留 44px 触控区，将实际开关轨道和滑块恢复为紧凑、清晰的视觉尺寸。

### 03:43 — 修复手机端引用预设弹窗布局

- 引用预设弹窗在手机端改为标题、关闭按钮、导入模式和类型切换分层排列，避免控件挤压、文字竖排和开关重叠。
- 弹窗内容区改为更紧凑的自适应卡片网格，并在弹窗打开时隐藏底部悬浮生成按钮，避免遮挡弹窗。

### 03:23 — 优化手机资源库、补全菜单与实验室输入体验

- 手机资源库四宫格调整为左上画师 Tag、右上角色库、左下 AITag、右下灵感库。
- 历史页面底部将页码切换移到统计文字上方，浏览完列表后更容易操作翻页。
- Tag 补全下拉菜单支持在整个列表区域上下滑动，改为双击候选后插入，降低滑动误触；键盘弹出时隐藏悬浮生成按钮和预览圆图，避免遮挡输入区域。
- 画师串手机卡片隐藏占用空间的复制浮层，保留底部单独的爱心收藏按钮并校正其位置；桌面端复制入口保持不变。

### 02:35 — 微调手机端按钮与卡片细节

- 保存到库按钮扩大触控区域并确保收纳图标在按钮内真正居中。
- 历史页面手机顶栏按钮改为靠右排列；跳页面板将“尾页”与“跳转”调整为首页同色与紫色主按钮的清晰顺序。
- Tag 词库的“词库来源”和“更新词库”操作改为靠左排列。
- 画师串收藏图标改为爱心，与名称水平对齐并压缩卡片底部多余空白。

### 01:55 — 精修手机图库、历史和实验室布局

- 画师串手机卡片改为读取图片真实宽高的双列瀑布流；手机端只保留名称，隐藏描述和更新时间，复制按钮改为纯图标，收藏按钮保持独立触控区。
- 移除手机实验室编辑区底部的空白预览占位，保留悬浮生成入口；保存到库按钮更换为收纳箭头图标，避免与复制图标混淆。
- 历史页面顶部改为“筛选、管理、刷新”工具栏，新增本地/局域网日期范围筛选，分页移动到列表底部并保留跳页抽屉。
- 词库设置拆分为“词库来源”和“更新词库”两个入口，来源按钮直达 ffdkj GitHub 原始仓库。
- 完成手机与 1440px 桌面回归、TypeScript 检查、完整构建和差异检查。

### 00:11 — 重做手机图库与生图实验室布局

- 新增手机图片列表全局偏好：瀑布流、竖向卡片、方形，以及自动/1/2/3 列；灵感、历史、画师串、角色库、画师 Tag 和 AITag 列表统一响应设置，详情与原图行为不变。
- 灵感库刷新按钮并入搜索工具栏；历史页面改为可配置图片布局，默认两列瀑布流，日期移到卡片下方，手机分页改为紧凑箭头。
- 手机生图实验室改为“全局、角色、参数”三个真正独立的面板；全局放基础画风、模块和负面提示词，角色放主体/变量与多角色管理，参数集中生成参数。
- 移除手机实验室底部固定栏和“画师串”徽标，生成改为悬浮按钮，生成完成后可直接查看结果；灵感库不再点亮实验室导航。
- 实验室常用按钮文案精简为“引用、导入、粘贴”，基础画风标题在手机端保持两行居中显示。
- 完成 TypeScript、完整构建、390px 手机视口与 1440px 桌面视口回归，确认无横向溢出。

## 2026-07-15

### 22:32 — 恢复独立灵感库

- 恢复桌面侧栏原有“灵感”入口和完整宽度的独立灵感库页面，不再将灵感图库挤入桌面实验室编辑区域。
- 手机端也移除实验室中的“灵感”页签，灵感库改为资源库二级面板中的独立页面；实验室恢复提示词、参数、预览三个专属页签。

### 22:04 — 精简手机导航并重组资源入口

- 删除手机普通页面重复的 Logo、页面名和安全模式顶部栏，内容区直接从搜索及操作工具栏开始；手机底栏改为“画师串、资源库、实验室、历史、设置”，并使用细紫色指示条标记当前入口。
- 新增资源库二级菜单，集中收纳画师 Tag、角色库和 AITag；移除原“更多”面板，历史和设置不再被隐藏，手机底栏层级更直接。
- 灵感图库并入生图实验室，手机实验室新增“灵感”第四页签，桌面实验室提供灵感/返回编辑切换；桌面侧栏不再单独展示灵感入口。
- 主题切换从手机菜单和桌面侧栏统一移入全局设置，新增浅色、深色、跟随系统三种选择；手机安全模式移入设置，桌面继续保留侧栏快捷开关。
- 手机滚动条改为透明轨道和低对比度半透明滑块；画师串卡片压缩封面高度，图片失败占位改为更轻量的单行重试提示。
- 完成 390×844 手机与 1440×900 桌面回归，确认资源库、实验室灵感、主题/安全设置、桌面导航和页面宽度正常，控制台无新增错误。

### 20:12 — 修复手机缩略图批量误报加载失败

- 修复手机滚动或切换页面时过早撤销缩略图对象地址，组件短暂复用失效地址后将正常图片误判为“加载失败”的问题；缩略图现在只在来源替换或组件真正卸载时释放。
- 修复缩略图请求刚被取消又立即重新进入页面时复用已中止请求的竞态，新请求不再被旧请求的清理流程误删或中止。
- 抽查历史页当前缩略图接口全部正常返回，并完成画师串与历史之间切换、快速切页及上下滚动离屏回归，均无失败卡片或永久加载状态。

### 19:46 — 完整重做手机端 UI

- 新增共用手机页面顶栏、工具栏、44px 图标按钮、底部抽屉和全屏详情组件，统一安全区、动态视口高度、遮罩关闭与 Android 返回键层级；手机顶部只保留安全模式，设置和主题统一收进“更多”。
- 画师串改为紧凑双列；角色库和画师 Tag 将搜索、抽卡、排序及低频工具重新分层；历史改为三列缩略图、单行分页、长按多选和详情内删除；灵感上传及详情改为手机全屏布局。
- AITag 手机端取消空白桌面详情栏，作品详情改为全屏并可返回恢复列表；桌面端从 1440px 起保持列表与详情双栏。
- 生图实验室和画师串编辑器取消手机双层顶栏，增加提示词、参数、预览三个页签和固定底部生成操作；补全候选会根据软键盘后的可用空间自动向上或向下展开。
- 全局设置在手机端改为全屏折叠页，项目确认框在手机端改为底部确认面板；所有手机按钮、输入框和选择框统一至少 44px 高，桌面布局保持原有行为。
- 完成 360×800、390×844、430×932、844×390 与 1440×900 视口回归，确认无横向溢出、返回层级正常，TypeScript、完整构建和差异检查通过。

### 18:10 — 修复手机局域网环境不支持 randomUUID

- 修复手机通过局域网 HTTP 访问时，生图成功后自动保存历史因 `crypto.randomUUID is not a function` 中断并显示红色错误的问题。
- 新增统一兼容 ID 生成器：安全上下文优先使用原生 `randomUUID`，普通局域网 HTTP 自动改用 `crypto.getRandomValues` 生成 UUID v4，并保留旧浏览器最终回退。
- 历史记录、画师串模块与角色、画师预览任务、灵感收藏、AITag 收藏和元数据导入全部改用同一生成器，避免其他手机操作再次触发相同错误。

### 17:56 — 防止重复启动本地服务

- 修复已有 NaiPromptManager 服务运行时再次双击桌面 BAT 会重复占用 `3000/3002`、显示 `EADDRINUSE` 并误报启动失败的问题。
- 启动器和本地服务脚本现在会先校验现有实例；确认项目已运行时直接打开 `localhost:3000` 并正常退出，不再创建第二套 Worker、图片网关或 Tag 更新服务。

### 17:12 — 手机生图改由电脑 VPN 转发

- 修复手机通过局域网访问时仍由手机浏览器直连 NovelAI、导致未在手机开启 VPN 就显示 `Failed to fetch` 的问题；前端现在只请求同源的 `/api/generate`。
- 本地图片网关新增受四位密码保护的 NovelAI 生图代理，请求链路改为“手机 → 电脑 → 电脑 VPN → NovelAI”；API Key 仅随单次请求转发，不写入电脑服务日志或配置。
- 生图代理使用电脑 Node 网络栈并流式返回 NovelAI ZIP，限制请求体大小与五分钟超时；电脑 VPN 不可用或连接超时时返回明确中文错误，不再统一显示模糊的网络失败。

### 16:52 — 修复图片网关与 Tag 更新服务端口冲突

- 修复内部 Worker 与 Tag 更新服务同时占用 `3001` 导致 `localhost:3000` 被错误转发、电脑首页只显示“仅允许本地 NaiPromptManager 页面访问”JSON 的问题；Tag 更新服务改用独立的 `3002` 端口。
- 启动检测改为校验 Worker 专属的局域网状态接口及响应结构，不再把其他返回普通 HTTP 状态的进程误判为 Worker 已启动。

### 16:46 — 将电脑改造成局域网图片服务器并优化手机图片缓存

- 启动流程新增本地图片网关：外部继续使用 `3000` 端口，Wrangler Worker 改为仅在本机 `3001` 端口运行；普通请求透明转发，四位局域网密码、错误次数限制和30天授权保持有效。
- 新增受保护的 `/api/media` 图片接口，手机列表按卡片尺寸请求 320px 或 640px、质量72的 WebP 小图；详情、下载与元数据读取继续使用原图，手机详情原图使用 `private, no-store`。
- 电脑按需生成缩略图并保存到独立的 `local-cache/thumbnails`，缓存上限1 GB，超过后按最近最少使用顺序清理到约900 MB；缓存与 `local-data` 重要数据分离，不参与备份或 Git。
- 画师串、角色库、画师tag、灵感、历史、aitag 和编辑器候选卡片统一使用可取消、可重试的懒加载组件；手机只预加载约一屏范围，离开视口后释放临时图片 URL，桌面继续直接使用原图路径。
- 手机使用局域网 HTTP 时浏览器不提供 Cache Storage，因此改用在该环境可用的 IndexedDB Blob 缓存实现同等行为；默认上限100 MB，可切换为关闭、25 MB、50 MB或100 MB，并在全局设置中查看用量和一键清空。
- 本地资源缓存头由 `public` 改为 `private`；图片网关限制来源、大小、超时和并发，并阻止未知域名、私有地址、文件协议及未授权设备访问。

### 03:12 — 新增手机局域网访问与移动端布局

- 本地服务改为监听家庭局域网，启动窗口自动列出手机访问地址与持久化四位密码；电脑本机通过 `localhost` 继续免密使用。
- 手机等其他设备首次访问显示独立密码页，验证成功后保持授权30天；连续输错5次暂停1分钟，所有数据接口、本地历史图片和缓存资源均受会话保护。
- 移动端改用4个常用入口加“更多”面板的底部导航，集中收纳 aitag、灵感、历史、设置、安全模式和主题，避免7个入口拥挤在一行。
- 角色库和画师tag在手机上固定为双列卡片，顶部显示当前页面，触控区域和安全区域适配手机；桌面侧栏及用户设置的桌面列数保持不变。
- 新增局域网访问说明；访问密码和签名密钥仅保存在 `local-data/lan-access.json`，不进入 Git，也不开放公网访问。

### 02:36 — 完善角色库智能搜索

- 角色搜索新增中文名、英文 Tag、作品名、括号变体和中文中间片段匹配，并支持“原神 胡桃”“碧蓝档案 泳装”这类多关键词组合查询。
- 搜索结果改为相关性优先，再按所选热度或名称顺序排列；卡片会标明匹配来自中文名、英文 Tag、作品/变体或多个字段。
- 新增 128 个按需加载的角色倒排索引分片及紧凑角色记录文件，避免搜索时扫描 98,966 条完整目录或请求大量分页；保留单字前缀搜索兼容。
- 词库格式升级至第 7 版；修复作品名使用 `()`、`（）`、`《》`、`【】` 等不同括号时识别和排序不一致的问题。

### 02:13 — 修复角色 Tag 的 Danbooru 跳转

- 跳转 Danbooru 前将角色 Tag 中用于显示和 NovelAI 输入的空格恢复为下划线，避免多单词角色被网站误判为多个独立 Tag 而显示无结果。
- 单词角色和带括号的角色变体继续使用同一套安全编码，不改变项目内角色 Tag 的复制、搜索或生成格式。

### 02:02 — 将角色串升级为角色库

- 将原“角色串”入口改造成角色库，收录 98,966 个带中文名称、英文 Tag 和作品热度的角色 Tag，支持中英文搜索、热度与名称排序、滚动加载、收藏和随机抽卡。
- 保留现有手工还原角色；“穆宁雪”这类没有官方 Tag 的角色继续保存完整外貌与服装提示词，并可单独筛选、编辑、复制或送入实验室。
- 角色 Tag 与自定义还原角色均可按需生成本地预览；官方角色可跳转 Danbooru，抽卡支持混合、仅 Tag 或仅自定义三种模式及 6、12、24 位数量。
- Tag 更新脚本新增角色目录的热度与名称分页索引，词库格式升级至第 6 版；重新生成当前本地 Tag 快照并保留完整冷门角色。

### 01:19 — 统一全项目二次确认弹窗

- 新增全局共用的项目风格确认弹窗，统一居中位置、明暗主题、遮罩、危险操作配色和明确的操作文案；默认聚焦“取消”，并支持 `Esc` 与点击遮罩关闭。
- 替换未保存离开、参数覆盖、封面替换、删除串、删除或清空生成历史、清除画师串历史组及批量删除灵感图片等全部浏览器原生确认框。
- 普通参数覆盖使用紫色确认操作，删除、清空、重置和丢弃未保存修改使用红色危险操作；项目源码不再调用浏览器原生 `confirm`、`alert` 或 `prompt`。

### 01:05 — 重做实验室重置确认框

- 将浏览器原生确认框替换为与项目明暗主题一致的居中模态框，消除浏览器样式割裂和位置偏上的问题。
- 明确列出将被清空的内容，并提供灰色“取消”和红色“确认重置”操作；默认聚焦取消，同时支持 `Esc` 和点击遮罩关闭，降低误操作风险。

### 00:55 — 恢复实验室快捷重置图标

- 在“保存到库”右侧直接加入红色重置图标，不再使用三点菜单或文字菜单项；点击后仍需确认，避免误触清空。
- 重置图标的右边框与下方内容面板对齐，“保存到库”随之向左移动。

### 00:47 — 对齐实验室保存按钮

- 将实验室顶栏的桌面端左右内边距调整为与下方内容面板一致，使“保存到库”按钮右边框和主体区域右边框对齐。

### 00:41 — 移除实验室重置菜单

- 删除实验室右上角的三点菜单、重置入口及对应重置逻辑，避免为单个不使用的功能保留额外层级。
- “保存到库”现在是实验室顶栏最右侧唯一操作，并自动占用原菜单腾出的位置。

## 2026-07-14

### 23:58 — 修复实验室更多菜单被顶栏裁切

- 将实验室右上角的原生折叠菜单改为独立浮层，避免菜单受到顶栏溢出规则影响而只显示空白边框和内部滚动条。
- 菜单现在会完整显示在顶栏下方，点击空白区域自动收起，关闭后不留下占位或残影。

### 22:55 — 重组编辑器操作与全局设置

- 左侧导航底部新增“全局设置”，统一管理 NovelAI API Key 和 Tag 补全词库；移动端顶栏也提供设置入口。
- API Key 默认仅保存在当前浏览器会话，可选择在本机记住；修改后会立即同步到已打开的实验室和画师预览生成界面，无需刷新。
- 从画师串详情和实验室顶栏移除正负提示词复制按钮及 API Key 输入框；完整提示词复制移至主体区域，负面提示词复制移至对应输入区域。
- 实验室顶栏仅保留主要的“保存到库”操作，并把破坏性的“重置实验室”收进更多菜单；画师串详情继续使用底部保存栏。

### 21:45 — 画师完整目录新增随机抽卡

- 在画师tag页新增随机抽卡工具，可按 6、12 或 24 位抽取并一键更换下一批，卡片仍可收藏、生成预览和加入画师组合。
- 提供“惊喜混合”“完全随机”“热门画师”三种卡池；默认混合活跃画师与完整目录，兼顾可用性和发现冷门画师的惊喜感。
- 抽卡直接按随机位置读取完整 146,835 位本地画师目录，不受当前滚动加载进度影响；同一批不重复，并避开最近五批结果。
- 返回目录时恢复抽卡前的滚动位置，抽取模式和数量会保存在本机供下次沿用。

### 19:45 — 显示画师热度并支持完整目录排序

- 在画师卡片和展开列表中显示 Danbooru `post_count`，以“作品数量”作为画师 Tag 的热度参考。
- 新增热度高到低、热度低到高、名称 A→Z 和名称 Z→A 四种排序，选择会保存在本机并在下次打开时沿用。
- 新增 294 个名称排序分页；两个反向排序通过倒序读取现有分页实现，保证滚动加载到后续页面时仍保持全目录正确顺序。
- 中英文搜索结果也遵循当前排序，不会只调整当前已经显示的卡片。

### 13:50 — 画师目录支持滚动自动加载

- 将 146,835 个画师 Tag 按热度拆分为 294 个本地分页文件，首次读取 500 位，接近页面底部时自动追加下一批 500 位。
- 顶部状态改为明确显示“当前显示 / 完整目录 / 本地预览”，避免把完整目录数量误认为当前已经渲染的数量。
- 保留中英文全目录搜索；搜索直接读取对应索引，不要求先滚动加载到目标画师。
- 移除与热度排序不兼容的 A–Z 快捷栏，并在底部保留手动“加载更多”按钮作为自动触发的备用操作。

### 13:11 — 画师tag改为本地自维护目录

- 移除对长期未维护的 `twoearcat/nai-artists` 图片仓库及遗留 GitHub 导入接口的依赖。
- 画师tag页面现在接入每日更新的中英 Tag 快照，目录包含 146,835 个画师 Tag；默认展示 500 位热门画师，并支持中英文搜索完整目录。
- 新目录中的画师不会预先占用数据库或图片空间；缺少预览时可使用 NovelAI V4.5 按统一测试提示词生成，成功后才把画师和图片保存到本地。
- 页面显示本地预览数量、目录总数和中文解释；Gacha、批量选择、收藏及权重组合均可使用目录画师。
- 按用户要求执行一次性迁移，清除旧仓库导入的全部画师记录及其本地图片，不保留旧数据。

### 11:49 — 增强 Tag 词库更新的网络容错

- 修复连接 `raw.githubusercontent.com` 被重置时只显示“命令执行失败，退出码 1”的问题。
- 下载遇到连接中断、超时等临时网络错误时自动重试；GitHub Raw 多次失败后自动切换到同一 ffdkj 仓库的 jsDelivr 备用线路。
- 弹窗现在会显示连接被中断、超时、地址解析失败或服务器拒绝连接等具体原因，并提示检查网络或代理。
- 下载仍在临时文件中完成，所有线路均失败时保留当前可用词库，不覆盖现有数据。

### 11:36 — 新增 Tag 词库在线更新按钮

- 在实验室右上角新增“Tag 词库”入口，可查看当前 Tag 数量和生成时间，并从页面直接检查更新。
- 新增仅监听本机地址的更新服务，只接受当前本地项目页面发起的请求；下载、生成分片和应用新词库时会显示阶段进度与错误原因。
- 更新时使用上游版本标识进行比较，没有变化便跳过约 30 MB 的重复下载；发现新版后自动生成中英文分片并重新构建。
- 更新完成后自动清理页面中的旧清单和分片缓存，无需刷新网页即可继续使用新词库。

### 11:11 — 改用中英对照 Tag 补全词库

- 将原有 1,045,193 条 Danbooru 官方快照替换为 ffdkj 每日更新的中英对照数据库，共收录 317,337 条使用量不少于 10 的 Tag，并继续合并 NovelAI V4.5 专属 Tag。
- 补全候选现在同时显示英文原名和中文解释，支持直接输入中文搜索；选中候选时仅插入 NovelAI 可识别的英文 Tag。
- 修复使用键盘 `↑`、`↓` 切换候选时高亮项不会跟随滚动的问题，超出可视区域后下拉列表会自动滚动。
- 更新词库生成脚本，英文和中文索引分别按需分片加载；日常使用仍完全读取本地快照，不访问外网。

### 05:08 — 新增实验室 Tag 自动补全

- 在实验室的基础画风、模块、角色正负面、全局负面和主体提示词输入框中加入输入法式 Tag 联想，支持鼠标选择、方向键、`Enter`、`Tab` 和 `Esc`。
- 由 Danbooru 官方 API 生成本地快照，共收录 1,045,193 个未废弃且至少关联一张作品的 Tag；热度仅用于排序，冷门角色、画师和作品 Tag 不会被删除。
- 合并 NovelAI V4.5 官方质量、审美、年代和数据集 Tag，并在候选中标明 Tag 类型与使用量。
- 补全仅替换光标所在的 Tag，完整保留 NovelAI 的 `{}`、`[]` 和 `数字:: ::` 权重结构，不自动添加或平衡权重符号。
- 词库按前两个字符拆分为 1,776 个本地分片，仅在输入时按需加载；新增 `npm run update:tags` 用于手动重新生成最新快照，日常启动不访问外网。

### 04:14 — 更换画师tag导航图标

- 将容易被误认为图片文件的旧图标替换为调色盘图标，使画师、绘画风格和艺术创作的含义更加直观。

### 04:10 — 军火库改名为画师tag

- 将导航栏和项目说明中的“军火库”统一改名为“画师tag”，名称更直接地体现页面用途。

### 04:05 — 统一安全模式图片显示速度

- 修复画师tag和灵感页面解除图片模糊明显偏慢的问题；安全模式现在会覆盖页面自身的 700 毫秒图片过渡，并统一使用 160 毫秒快速显示。
- 保留两页原有的图片懒加载淡入效果，仅在图片被安全模式临时显示时覆盖动画时长。

### 03:58 — 优化安全模式重新遮挡操作

- 已临时显示的图片会在鼠标移出图片区域时立即重新模糊，同时保留再次点击图片进入详情的原有操作。
- 在触屏设备或未直接点击图片时，点击图片外区域会重新遮挡已显示图片；`Esc`、切页和窗口失焦逻辑保持不变。

### 03:48 — 新增全局安全模式

- 在主题切换按钮上方新增“安全模式”开关，开启后全站图片默认以模糊、压暗和降饱和方式遮挡，并在移动端标题栏提供快捷开关。
- 首次点击图片只临时显示该图片并拦截原操作，再次点击才执行原操作；按 `Esc`、切换页面、窗口失焦或标签页进入后台时自动重新遮挡。
- 安全模式开关状态保存在浏览器本地设置中，刷新页面或重新启动后仍保持上次选择。

### 03:28 — 优化本地启动速度

- 启动时仅在源码更新或构建产物缺失时运行 TypeScript、Vite 和 Worker 构建；代码未变化时直接启动服务。
- 直接使用项目内安装的 Wrangler，移除重复的版本检查和 `npx` 启动开销。
- 关闭 Wrangler 交互式控制台菜单，减少启动窗口中的无关输出。

### 03:19 — 移除持久化操作日志

- 停止前端发送操作审计事件，后端不再写入 `access_logs` 或每日使用统计。
- 停用日志查询、日志清理和客户端日志接口；首次运行新版本时自动删除旧日志与统计表。
- 保留浏览器控制台和本地启动窗口中的错误输出，便于临时故障排查。

### 03:13 — 桌面启动器改为直接启动

- 双击桌面 `NaiPromptManager.bat` 后直接检查项目、Git 分支和 npm，然后启动本地服务并自动打开浏览器。
- 移除启动/备份选择菜单；服务停止后直接退出启动器。

### 03:08 — 改为完全个人模式

- 移除账号密码登录、游客口令、退出登录、“我的/用户管理”、角色徽章和存储配额界面。
- 后端不再读取 Session Cookie，所有请求自动使用本机所有者身份；沿用旧管理员 ID 以兼容现有数据归属。
- 移除“游客不可见”和内容作者标识，所有本地内容均可直接编辑管理。
- 账号、游客、密码和用户管理接口在个人模式下停用；个人构建仅允许由本地启动脚本启用，禁止作为公开云端 API 使用。

### 02:48 — 更新日志改为时间线

- 更新日志改为“日期 → 时间”的倒序结构，方便按实际修改顺序查看。

### 02:47 — 补充更新日期

- 将无日期的“未发布”记录合并到 `2026-07-14`，以后不再使用无日期条目。

### 02:36 — 历史图片迁移到本地服务

- 本地生成历史由浏览器 IndexedDB 迁移到本地服务的 D1 + R2，图片和参数现在随 `local-data` 一起备份。
- 新增旧历史自动迁移：分批保存到本地服务，全部成功后才清除浏览器副本；失败时保留原数据。
- 本地历史接口仅由本地启动脚本显式启用，云端部署默认关闭，避免私人历史被上传到 Cloudflare。
- 历史图片改为独立资源地址并启用浏览器私有缓存，分页不再传输 Base64 JSON。

### 02:21 — 建立更新日志

- 新增 `CHANGELOG.md`，并在 README 顶部加入更新日志入口。

### 02:18 — 更新本机启动脚本

- 更新本机桌面启动脚本的分支检查：由旧分支 `Qun` 改为 `main`。
- 移除启动菜单和窗口标题中遗留的 `Qun` 名称。

### 02:14 — 修复历史页面

- 修复“历史”页面无法即时显示新生成图片的问题；新增本地历史变更通知，并支持同一浏览器不同标签页之间同步刷新。
- 修复右上角“刷新”按钮被同页缓存逻辑跳过、无法读取新记录的问题。
- 历史分页改为通过 IndexedDB 时间索引只读取当前页数据，不再加载并排序全部 Base64 图片。
- 修复快速切换页码时旧请求覆盖新页面、相邻页预加载使用旧页码清理缓存的问题。
- 修复清空历史后仍残留旧页码、缓存和图片详情的问题。
- 修复跳页功能可能选中页面内其他输入框的问题。
- 为删除、清空和清理操作补充错误提示及无效数字校验。
- 图片改为异步解码，并保留当前页相邻页面预加载和三页缓存。

### 01:52 — 建立独立仓库

- 将当前版本设为独立 Git 仓库，以 `main` 作为唯一主分支，并移除原项目远程地址及提交历史。
- 在 README 中保留原项目来源说明，新增 MIT `LICENSE` 文件并继续采用相同开源协议。

## 2026-07-03

### 04:06 — 压缩 AITag 筛选控件文字间距

- 将 AITag 四个下拉筛选的左侧内边距缩小约一半，并将字号降低一级，改善等宽窄按钮中的文字利用率。
- 搜索输入框和搜索按钮保持原有尺寸，不受本次紧凑化影响。

### 03:41 — 对齐 AITag 筛选栏与作品详情栏

- 将 AITag 顶部筛选区域与右侧 `460px` 作品详情栏按同一网格列布局，使 NAI 类型筛选的左边框不再超出详情栏左边缘。
- NAI/SD/ComfyUI、缓存状态、最新/月榜和月份四个下拉框改为等宽分配，切换筛选时不再出现明显宽度跳动。
- 月份选择框在“最新”模式下继续保留空白占位，避免最新与月榜之间切换造成工具栏重排。

### 03:15 — 新增月榜月份目录并修复作品页数显示

- AITag 月榜接入 aitag.win 的可用月份配置，新增当前月份、历史月份和更早月份选择，不再将月份列表写死在前端。
- 当前月份使用实时月榜接口，历史月份使用固定月份接口；不同月份分别保存和读取本地缓存，避免相互混入。
- 修复部分作品组列表显示 `0P` 的问题，图片数量会依次从列表字段、详情图片和原始图片 URL 中推导。
- 修复当前月份的页数上限被本地缓存页或当前页错误覆盖的问题，远程请求成功时以 aitag.win 返回的总数为准。

### 02:47 — 精简 AITag 作品卡片

- 隐藏卡片标签列表并压缩底部信息区域，减少标题下方无效占位。
- 收藏爱心移动到标题行右侧并与标题垂直居中；浏览量、收藏量和作品 ID 保持单行横向排列。
- 统一蓝色首图缓存标记和绿色完整缓存标记的位置，固定贴在卡片底边，不再受标题或统计文字高度影响。

### 01:56 — 新增 AITag 本地收藏

- 每个 AITag 作品组新增爱心收藏按钮，收藏状态保存在本地数据库并能即时更新卡片。
- 缓存筛选下拉新增“收藏”，排列在“全部”之后，可只查看已收藏的作品组。
- 收藏操作与首图缓存、完整详情缓存相互独立，不会为了收藏而删除或降级已有缓存。

## 2026-07-02

### 21:55 — 改用缓存完成事件更新 AITag 卡片状态

- 首图保存完成后由后端长轮询结果直接通知当前页面更新对应作品，不再只依赖固定间隔反复查询。
- 修复首图已经写入本地但卡片长期保持无色、刷新后才变蓝的问题；切页、筛选或组件卸载时会取消旧等待请求。
- 避免在不同 Cloudflare Worker 请求之间复用流或请求对象，修复 `Cannot perform I/O on behalf of a different request` 与 `Promise will never complete` 错误。

### 21:04 — 防止最新作品被旧缓存覆盖

- 修复“最新”列表先正确显示 aitag.win 新作品，数秒后又被本地旧记录混入并覆盖顺序的问题。
- 后台首图状态同步只合并当前页已有作品的缓存字段，不再把缓存查询返回的其他作品重新插入远程列表。
- 保留远程列表的原始顺序、总数和当前页，只更新本地封面 URL、缓存级别与收藏状态。

## 2026-06-29

### 00:35 — 完善 AITag 详情渐进加载提示与深色滚动条

- 首图预览模式的“其余图片正在本地补全”提示移到第一张图提示词下方、第二张图原本出现位置的顶部，不再挤占首图卡片空间。
- 完整详情已存在时立即显示元数据和已有图片，后台继续补齐其余本地图，不再用整页“加载详情中”遮挡内容。
- 调整深色主题滚动条颜色，使其与夜间背景协调，同时保留足够对比度以便识别和拖动。

### 00:02 — 修正 AITag 完整缓存状态即时更新

- 修复作品组完整下载后卡片短暂变绿又退回蓝色、刷新后才恢复绿色的问题。
- 详情缓存完成后同时刷新当前卡片、详情状态和底部“完整保存”计数，避免旧列表响应覆盖新缓存级别。
- “已缓存全部”严格表示完整详情 JSON 与组内全部图片均已保存到本地；仅有首图或部分图片时仍显示为蓝色首图缓存。

## 2026-06-28

### 23:31 — 首图详情先展示、其余内容后台补齐

- 点开仅保存首图的作品组时，立即显示第一张本地图及其元数据，再异步获取和保存组内其余图片与详情。
- 移除图片补全失败后的重试冷却限制；每次需要补全时都允许立即重试，失败不会阻塞已有详情展示。
- 对本地已有详情但图片不完整的旧缓存进行懒检查和兼容升级，不清空现有 AITag 缓存。

### 20:55 — 修正“已缓存全部”的判定含义

- 将详情缓存拆分为 `hasCachedDetail` 与 `hasFullyCachedImages` 两个状态，只有两者同时满足才归入“已缓存全部”。
- 修复部分作品虽然保存了详情 JSON，但组内图片没有全部落地，却被错误标成完整缓存并在再次点开时重新加载的问题。
- 本地详情命中后先立即返回，缺失图片在后台补齐；图片仍可使用远程 URL 兜底，不影响参数查看和导入。

### 19:43 — 增加 AITag 缓存级别视觉区分与筛选

- 作品卡片按缓存级别显示不同底色：完整缓存使用较深绿色、仅首图使用蓝色、未缓存保持普通底色。
- 顶部类型筛选和缓存筛选改为下拉式，新增“全部、已缓存全部、已缓存首图”等本地缓存视图。
- 后续精简掉没有实际使用价值的“未缓存”筛选，并将“缓存全部”文案缩短为“全部”。

### 17:38 — 让完整保存计数实时刷新

- 修复在当前页点开并完整保存作品后，“完整保存”数量要等切到下一页才一次性增加的问题。
- 后端详情保存成功后即返回最新缓存状态，前端同步更新底部统计与当前作品卡片。
- 清理与“看过作品”重复的统计逻辑，只保留“首图保存”和“完整保存”两个有明确含义的计数。

### 12:25 — 重构为“看过留下、点开保存”的 AITag 缓存

- 移除手动输入目标页数以及启动、暂停、继续后台索引的复杂流程，改为随浏览自动建立本地缓存。
- 访问列表页时保存该页作品的标题、标签、AI 类型、作者、图片 URL、页码等基础信息，并将每组第一张图及第一张图元数据保存到本地。
- 点开作品组时保存完整详情 JSON 和组内全部图片；再次打开时优先读取本地详情与本地图。
- 联网时优先读取 aitag.win 最新列表并写入缓存；远程不可用时回退到看过的本地页面，未看过的页面显示明确离线缺失提示。
- 底部状态改为“首图保存”和“完整保存”，并增加 aitag.win 红绿连接状态指示。

### 10:10 — 验证并调整 AITag 类型过滤策略

- 清空一次早期测试缓存，重新验证 aitag.win 的 NAI、SD 和 ComfyUI 查询行为。
- 类型筛选使用排除法构造远程查询，例如 NAI 排除 SD 与 ComfyUI，避免简单搜索 `q=NAI` 将标题、作者名或其他文本中的 NAI 误判为类型。
- 保留页面浏览类型筛选，并将缓存相关类型选择收纳为下拉控件，避免平铺按钮占用工具栏空间。

### 09:10 — 建立首版 AITag 本地缓存与离线兜底

- 在本地 D1 新增作品列表、作品详情和索引状态表，缓存数据随 `local-data` 一起备份，不触碰画师串、灵感和历史表。
- 新增本地缓存搜索、状态、索引、暂停和继续接口；列表优先读取本地记录，不足时通过 aitag.win 代理补齐。
- 首版支持按前 N 页后台索引、节流请求和详情按需归档，为快速跳页与远程故障兜底提供基础。
- 后续根据实际使用体验，将这套手动索引方式替换为自动的“看过留下、点开保存”模式，旧表保留用于兼容而不删除数据。

### 07:48 — 增强 AITag 跳页与生成信息展示

- 页码显示改为可点击输入，支持直接输入目标页并跳转，同时限制在有效页数范围内。
- 作品详情除模型名称外，新增文生图、图生图、局部重绘、氛围参考和角色参考等可从元数据识别出的生成类型标签。
- 打开作品大图详情时隐藏列表页顶部统计和筛选内容，避免工具栏继续占用大图浏览空间。
- 直接跳转较远页面速度受 aitag.win 远程请求限制，这一问题随后推动了本地缓存与离线归档的实现。

### 07:10 — 增加画师串历史生成图片组浏览

- 从画师串进入实验室时，预览区可左右查看该画师串曾经生成的图片，普通预览和大图模式均支持按钮与键盘 `←`、`→` 切换。
- 历史组按画师串 ID 关联，因此后续修改提示词仍可继续查看该串此前生成的图片。
- 新增“删除当前”和“清除全部”操作，只从当前画师串的可滑动图片组中移除关联，不删除本地历史原图；清除全部带项目内二次确认。
- 大图查看时隐藏预览区左上角管理按钮，普通预览中的操作按钮改为竖向排列，避免遮挡图片。

### 06:30 — 新增详细使用日志页

- 在“我的”页面的使用统计与个人设置之间新增日志查看区域，记录页面操作、AITag 请求、缓存处理和错误等详细事件。
- 日志功能后来在完全个人模式改造中被整体移除，历史记录仅用于说明当时的维护阶段。

### 05:30 — 保持各功能页切换状态

- AITag 页面切换到其他功能页再返回时，保留列表、页码、筛选、已打开详情和滚动位置，不再重新加载并丢失浏览进度。
- 将相同的页面状态保留思路扩展到画师串、画师 Tag、角色、灵感、历史和实验室等主要功能页。
- 修复从 AITag 或历史导入实验室时只完成页面跳转、参数没有填入的问题，导入数据改为在实验室挂载后可靠消费。

### 04:45 — 重做 AITag 详情快捷操作和筛选布局

- 删除列表顶部“复制第一张画师串”按钮，将操作集中到用户点开的作品大图详情中。
- 详情操作改为“保存画师串、收藏灵感、导入实验室”三个纯图标彩色按钮，并按画师串、灵感、实验室顺序排列。
- 灵感导航和相关操作统一使用星星图标，画师串操作使用与导航一致的收纳图标。
- 将 AI 类型、缓存状态、最新/月榜等筛选收纳进顶部工具栏，减少独立标签栏占用的垂直空间，并修复末行卡片下方异常大块空白。

### 03:10 — 新增 AITag 页面

- 在画师 Tag 下方、灵感上方新增 AITag 功能页，通过本地 Worker 代理读取 aitag.win 的 Pixiv AI 作品列表与详情。
- 支持搜索、最新/月榜、NAI/SD/ComfyUI 类型筛选、列表分页、作品组详情和多图元数据显示。
- 详情中的图片参数可一键导入实验室、保存为画师串或收藏到灵感；保存前统一解析 Prompt、Negative、模型、尺寸、采样器和其他生成参数。
- 修复从画师串进入实验室时侧栏错误点亮“角色串”的导航状态，并为灵感入口换用独立星星图标。

### 01:00 — 修复灵感完整保存负面提示词

- 统一 AITag、历史和其他入口收藏到灵感的数据结构，保存图片时同时写入正面提示词、全局负面提示词和完整生成参数。
- 修复灵感图片元数据缺少 `Negative`、再次导入实验室无法还原负面提示词的问题。

### 00:45 — 修复历史导入与页面填充

- 从历史图片选择“导入到编辑器”时补齐全局负面提示词，不再只导入正面 Prompt 和基础参数。
- 历史页面主内容区域改为填满剩余高度，消除列表底部多出一整栏空白的问题。

## 2026-06-27

### 05:15 — 实验室支持粘贴和导入 JSON 元数据

- 在实验室新增 JSON 导入入口，既可选择 `.json` 文件，也可在弹窗文本框中直接粘贴完整 JSON 数据。
- JSON 与 PNG 元数据走同一套 NovelAI 参数解析逻辑，可还原 Prompt、Negative、尺寸、步数、采样器、种子、角色和相关生成参数。
- 为格式错误、缺少元数据或无法识别的 JSON 增加明确提示，不覆盖当前正在编辑的内容。

### 04:40 — 实验室支持跨窗口拖入 PNG

- 为实验室图片预览与导入区域增加全局拖放支持，可直接从资源管理器或其他窗口拖入 PNG 并读取 NovelAI 元数据。
- 保留原有点击按钮选择文件方式；拖入非图片、多个不支持文件或无法读取元数据时显示错误提示。
- 拖放期间增加明确的悬停视觉反馈，并阻止浏览器把图片当作页面导航目标打开。

### 04:13 — 建立 Qun 本地个人版与数据保护流程

- 在原目录 `D:\NaiPromptManager` 建立本地 `Qun` 分支并提交已有个人修改，不复制第二套项目目录。
- 作者 GitHub 仅保留为更新下载来源，禁用远程 push 并设置普通 `git push` 不执行，避免个人修改上传到原作者仓库。
- 确认 `local-data` 由 `.gitignore` 排除；桌面启动器改为只启动 Qun、备份本地数据或退出，移除自动 `git pull` 更新入口。
- 修复 Windows 启动脚本读取当前 Git 分支为空、错误阻止 Qun 启动的问题，并完成一次代码与 `local-data` 状态备份。
- 建立更新前关闭服务并备份到 `D:\NaiPromptManager-Backups\时间戳\local-data` 的流程，任何作者更新都先备份、再 fetch 与合并。
