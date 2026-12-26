import React from 'react';
import { BookOpen, Clapperboard, Frame, Lightbulb, ListChecks, MessageCircle, PanelsTopLeft, Pencil, ScanEye, Users } from 'lucide-react';
import type { ComicAgentSnapshot } from '../../services/comicAgentContext';
import { t } from '../../services/i18n';

type Action = [typeof Pencil, string, string];

const comicActions = (comic: ComicAgentSnapshot | null): Action[] => {
  const panel = comic?.panels.find(item => item.id === comic.explicitPanelId);
  if (panel) return [
    [Pencil, t('细化这格'), t('请细化第{0}格的景别、动作和表情，保留其他画格。', [panel.index])],
    [Users, t('调整站位'), t('请调整第{0}格里人物的站位和视线，让动作关系更清楚。', [panel.index])],
    [MessageCircle, t('为这格写对白'), t('请结合前后分镜，为第{0}格写简短的对白，标明说话人。', [panel.index])],
  ];
  if (comic?.hasPageImage || comic?.panels.some(item => item.hasImage)) return [
    [ScanEye, t('检查本页'), t('请检查本页的阅读顺序、人物连贯性和对白，列出需要调整的地方。')],
    [MessageCircle, t('润色对白'), t('请按角色口吻润色本页对白，保留原意，尽量精简。')],
    [BookOpen, t('续画下一页'), t('请接着本页剧情设计下一页分镜，保持人物和场景连贯。')],
  ];
  if (comic?.hasStoryboard) return [
    [ListChecks, t('检查分镜'), t('请检查本页分镜的节奏和衔接，指出跳跃或重复的画面。')],
    [Clapperboard, t('细化镜头'), t('请沿用已有分镜，逐格补充景别、视角和人物动作。')],
    [MessageCircle, t('编写对白'), t('请按本页分镜编写简短对白，逐格标明说话人。')],
  ];
  if (comic?.panelCount) return [
    [Frame, t('沿用画框编排'), t('请保留本页画框的数量和位置，按阅读顺序编排剧情。')],
    [Users, t('安排人物'), t('请按现有画框安排出场人物，逐格说明站位、动作和表情。')],
    [MessageCircle, t('编写对白'), t('请按本页分镜编写简短对白，逐格标明说话人。')],
  ];
  return [
    [Lightbulb, t('帮我构思'), t('请为这部漫画构思三个不同的开场，各写一句故事梗概。')],
    [PanelsTopLeft, t('按剧情分镜'), t('请把下面的剧情拆成本页分镜，逐格安排画面和对白。')],
    [Users, t('设计角色'), t('请为这部漫画设计主要角色，写出外貌特征、性格和说话习惯。')],
  ];
};

export const ComicArtistActions: React.FC<{
  comic: ComicAgentSnapshot | null;
  compact?: boolean;
  disabled: boolean;
  onFill: (prompt: string) => void;
}> = ({ comic, disabled, onFill, compact }) => (
  <div className={compact ? "mx-3 mb-2 flex shrink-0 gap-1 overflow-x-auto [scrollbar-width:none] md:mx-5" : "mx-auto grid max-w-xs gap-2"}>
    {comicActions(comic).map(([Icon, label, prompt]) => (
      <button key={label} type="button" disabled={disabled} onClick={() => onFill(prompt)}
        className={`mobile-touch flex shrink-0 items-center rounded-xl border border-gray-200 text-left ${compact ? "min-h-9 gap-1 px-2 text-xs" : "min-h-11 gap-3 px-4 py-2 text-sm"} text-gray-700 hover:border-indigo-300 hover:bg-indigo-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-200 dark:hover:border-indigo-600 dark:hover:bg-indigo-950/40`}>
        <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-300" />
        {label}
      </button>
    ))}
  </div>
);
