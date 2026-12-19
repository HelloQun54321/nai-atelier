# components/comic/
> L2 | Parent: [../../CLAUDE.md](../../CLAUDE.md)

- `ComicStudio.tsx`：持有当前页和撤销栈。`read_comic_page` 返回漫画命令参数、气泡 ID、图片标记和 `layoutBlocked`。`style_comic_bubbles` 和 `layout_comic_bubbles` 复用嵌字提交。排版前等待字体加载，草稿变化时拒绝写入。`inspect_comic_canvas` 可在副本中隐藏文字和气泡。
- `ComicCanvas.tsx`：渲染当前页并接收指针编辑。图片底图不应用矢量填色和边框。
- `ComicCanvasArtwork.tsx`：提供画布绘制与混合模式转换。
- `ComicCanvasContextMenu.tsx`：展示选中对象的右键操作。
- `ComicCanvasFloatingToolbars.tsx`：展示选中对象的悬浮工具栏。
- `ComicCanvasZoomBar.tsx`：切换缩放与吸附。
- `ComicBubbleShapeIcon.tsx`：复用矢量几何绘制气泡预览。
- `ComicInspector.tsx`：按当前步骤分发属性面板。
- `ComicInspectorShared.tsx`：定义面板标签和共用控件。
- `ComicInspectorLayersTab.tsx`：编辑气泡、文字和素材。指定内置形状会解除图片底图引用。
- `ComicInspectorStyleTab.tsx`：编辑画风、模型与生成参数。
- `ComicInspectorManualPanelTab.tsx`：编辑手动画格提示词。
- `ComicInspectorAiPageTab.tsx`：编辑整页分镜与锚点。
- `ComicInspectorAssetLibrary.tsx`：选择可复用的气泡和图片素材。
- `ComicInspectorFontLibrary.tsx`：选择和导入字体。
- `ComicLayersPanel.tsx`：展示图层树与图层操作。
- `ComicPageStrip.tsx`：展示作品页序和页面切换入口。
- `ComicBookshelfModal.tsx`：展示作品书架。
- `ComicInsertPageModal.tsx`：收集插页图片和适配选项。
- `ComicAiConfigModal.tsx`：编辑漫画 AI 配置。
- `ComicTemplatePreview.tsx`：绘制分镜模板缩略图。
- `ComicToolbar.tsx`：提供工作台顶部操作。
- `ComicToolRail.tsx`：切换画布工具。

[PROTOCOL]: Update this header on change, then check CLAUDE.md
