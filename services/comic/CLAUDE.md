# services/comic/
> L2 | Parent: [../../CLAUDE.md](../../CLAUDE.md)

- `comicTypes.ts`：定义漫画页、气泡、文字和图层契约。
- `comicAgentLayout.ts`：`requireBubbleIds` 校验样式和排版命令的目标。`applyComicLayout` 校验页、图层锁和数值后返回新页，不直接保存。
- `comicSmartLayout.ts`：`bubbleLayoutBlocker` 标出不可排版的气泡。`planComicBubbles` 按台词测算尺寸，在原画格内避让指定区域、文字和其他气泡。按书写方向、说话者位置与移动距离选取候选框。失败时不返回部分结果。
- `comicArtwork.ts`：`COMIC_BUBBLE_SHAPES` 定义形状与尾巴能力，供助手和矢量渲染共用。
- `comicLayers.ts`：同步图层栈，解析继承的锁定与可见状态。
- `comicExporter.ts`：将漫画页合成图片。自定义气泡底图优先于矢量形状。
- `comicAssets.ts`：定义自定义气泡、边框和图片素材。
- `comicFonts.ts`：查询网关字体并装载到浏览器。
- `comicBubbleDetector.ts`：识别成图空白气泡并准备嵌字候选。
- `comicGeometry.ts`：创建草稿并计算画格几何。
- `comicSnapping.ts`：计算画格切分与吸附。
- `comicInsertPage.ts`：将导入图片适配到漫画页。
- `comicLayoutTemplates.ts`：定义内置分镜模板。
- `comicCustomTemplates.ts`：存取用户分镜模板。
- `comicLayoutTemplateRenderer.ts`：绘制分镜约束模板。
- `comicAiPageEngine.ts`：编译整页生成分区。
- `comicInpaintEngine.ts`：计算局部重绘区域。
- `comicPromptBuilder.ts`：组装漫画生成提示词。
- `comicStyleGuard.ts`：识别画风串内的角色标签。
- `comicStoryboardAgent.mjs`：构建分镜编排请求并解析模型回执。
- `comicStoryboardAgent.d.mts`：声明编排脚本的类型接口。
- `comicStorage.ts`：读取、规范化并保存漫画草稿。
- `comicBookshelf.ts`：定义书架与作品数据结构。
- `comicBookshelfService.ts`：同步本地书架、作品和当前页指针。

[PROTOCOL]: Update this header on change, then check CLAUDE.md
