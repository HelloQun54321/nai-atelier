import React, { useLayoutEffect, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { t } from '../../services/i18n';
import { resolveBubbleTextBox } from '../../services/comic/comicAssets';
import { resolveComicFont, resolveComicTextWeight } from '../../services/comic/comicArtwork';
import { isComicTextFitBox, resolveComicBubbleTextLayout, resolveComicTextLayout } from '../../services/comic/comicTextLayout';
import type { ComicBubbleItem, ComicTextItem } from '../../services/comic/comicTypes';

interface ComicCanvasInlineEditorProps {
  item: ComicTextItem | ComicBubbleItem;
  candidates?: string[];
  pageW: number;
  pageH: number;
  zoom: number;
  onClose: (value?: string) => void;
  onUndoPlacement?: () => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

function editorLayout(item: ComicTextItem | ComicBubbleItem, value: string, pageW: number, pageH: number) {
  if ('shape' in item) {
    const box = resolveBubbleTextBox(item, item.x * pageW, item.y * pageH, item.width * pageW / 2, item.height * pageH / 2);
    const font = resolveComicFont(item.fontFamily);
    const angle = (item.rotation || 0) * Math.PI / 180;
    const dx = box.cx - item.x * pageW;
    const dy = box.cy - item.y * pageH;
    return {
      ...resolveComicBubbleTextLayout({ ...item, text: value }, box),
      x: item.x * pageW + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: item.y * pageH + dx * Math.sin(angle) + dy * Math.cos(angle),
      width: box.width, height: box.height,
      fontFamily: font.cssFamily, fontWeight: font.defaultWeight,
    };
  }
  const font = resolveComicFont(item.fontFamily || 'impact');
  const layout = resolveComicTextLayout({ ...item, text: value }, pageW, pageH);
  const box = isComicTextFitBox(item.fitBox) ? item.fitBox : undefined;
  return {
    ...layout,
    x: item.x * pageW, y: item.y * pageH,
    width: box ? box.width * pageW : Math.max(pageW * 0.28, layout.width),
    height: box ? box.height * pageH : Math.max(pageH * 0.1, layout.height),
    fontFamily: font.cssFamily, fontWeight: resolveComicTextWeight(font, item.bold),
  };
}

/** 编辑期间只更新本地输入值，结束时整段交回工作台，保留输入法和文本框的原生撤销。 */
export function ComicCanvasInlineEditor({
  item, candidates, pageW, pageH, zoom, onClose, onUndoPlacement, textareaRef,
}: ComicCanvasInlineEditorProps) {
  const [value, setValue] = useState(item.text);
  const composing = useRef(false);
  const closed = useRef(false);
  const [chosen, setChosen] = useState<string>();
  const layout = editorLayout(item, value, pageW, pageH);
  const width = Math.min(pageW * zoom, Math.max(88, layout.width * zoom));
  const height = Math.min(pageH * zoom, Math.max(48, layout.height * zoom));
  const left = Math.min(pageW * zoom - width / 2, Math.max(width / 2, layout.x * zoom));
  const top = Math.min(pageH * zoom - height / 2, Math.max(height / 2, layout.y * zoom));
  const options = [...new Set(candidates?.filter(text => text.trim()))];
  const close = (save: boolean) => {
    if (closed.current) return;
    closed.current = true;
    onClose(save && value !== item.text ? value : undefined);
  };
  useLayoutEffect(() => {
    textareaRef.current?.focus();
    textareaRef.current?.select();
  }, [textareaRef, chosen]);

  return (
    <div
      style={{ left, top, width, height }}
      className="absolute z-35 -translate-x-1/2 -translate-y-1/2"
      onPointerDown={event => event.stopPropagation()}
      onContextMenu={event => event.stopPropagation()}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) close(true);
      }}
      onKeyDown={event => {
        if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) {
          event.stopPropagation();
          return;
        }
        const shortcut = (event.ctrlKey || event.metaKey) && !event.altKey;
        if (event.key === 'Escape') {
          event.preventDefault();
          close(false);
        } else if (shortcut && event.key === 'Enter') {
          event.preventDefault();
          close(true);
        } else if (shortcut && event.key.toLowerCase() === 's') {
          close(true); // 继续冒泡，让工作台保存新台词
        } else if (shortcut && event.key.toLowerCase() === 'z' && !event.shiftKey) {
          if (value === item.text && onUndoPlacement) {
            event.preventDefault();
            close(false);
            onUndoPlacement();
          } else if (chosen !== undefined && value === chosen) {
            event.preventDefault();
            setChosen(undefined);
            setValue(item.text);
          }
        }
      }}
    >
      <textarea
        ref={textareaRef}
        aria-label={t('原地编辑文字')}
        value={value}
        placeholder={t('输入台词…')}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => { composing.current = false; }}
        onChange={event => setValue(event.target.value)}
        style={{
          fontFamily: layout.fontFamily,
          fontSize: Math.max(16, layout.fontSize * zoom),
          fontWeight: layout.fontWeight,
          writingMode: item.writingMode === 'vertical' ? 'vertical-rl' : 'horizontal-tb',
          transform: `rotate(${item.rotation || 0}deg)`,
        }}
        className={`block h-full w-full touch-auto resize-none select-text rounded-lg bg-white/95 p-1 text-center leading-[1.22] text-gray-950 shadow-md ring-2 outline-none dark:bg-gray-900/95 dark:text-gray-50 ${layout.overflow ? 'ring-amber-500' : 'ring-indigo-500'}`}
      />
      {layout.overflow && (
        <TriangleAlert aria-label={t('文字溢出')} className="pointer-events-none absolute -top-2 -right-2 size-5 rounded-full bg-amber-400 p-0.5 text-gray-950" />
      )}
      {options.length > 0 && (
        <div
          className={`absolute flex w-max gap-1 overflow-x-auto rounded-lg bg-white p-1 shadow-md dark:bg-gray-900 ${top + height / 2 + 48 > pageH * zoom ? 'bottom-full mb-2' : 'top-full mt-2'}`}
          style={{ maxWidth: pageW * zoom, left: '50%', transform: `translateX(clamp(${-left}px, -50%, calc(${pageW * zoom - left}px - 100%)))` }}
        >
          {options.map(text => (
            <button
              key={text}
              type="button"
              title={text}
              aria-pressed={text === value}
              onPointerDown={event => event.preventDefault()}
              onClick={() => {
                setValue(text);
                setChosen(text);
                textareaRef.current?.focus();
                textareaRef.current?.select();
              }}
              className="max-w-32 shrink-0 truncate rounded-md bg-gray-100 px-2 py-1.5 text-xs text-gray-800 hover:bg-indigo-100 aria-pressed:bg-indigo-600 aria-pressed:text-white dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-indigo-900 dark:aria-pressed:bg-indigo-600"
            >
              {text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
