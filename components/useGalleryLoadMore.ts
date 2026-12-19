import { RefObject, useContext, useLayoutEffect, useRef } from 'react';
import { ImageActivityContext } from './SmartImage';

// 瀑布流异步测得首宽或切换空状态时主动通知所在滚动根重绑列尾，替代全子树 MutationObserver。
const rootListeners = new WeakMap<HTMLElement, Set<() => void>>();

export const notifyGalleryLoadMoreRoot = (root: HTMLElement | null | undefined) => {
  if (!root) return;
  const listeners = rootListeners.get(root);
  if (!listeners?.size) return;
  listeners.forEach(listener => listener());
};

/** 瀑布流按任一列的实际末尾追加；普通网格继续使用原列表底部哨兵。 */
export const useGalleryLoadMore = (
  rootRef: RefObject<HTMLElement | null>,
  sentinelRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  loadMore: () => void,
  rootMargin: string,
  // 成功页码／游标前进时，即使该页全被筛除也可继续；失败不推进。
  progress?: number | string,
) => {
  const viewActive = useContext(ImageActivityContext);
  const activeEnabled = enabled && viewActive;
  const latestLoadMore = useRef(loadMore);
  const observeEndsRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => { latestLoadMore.current = loadMore; }, [loadMore]);
  // DOM 更新时即解绑旧观察器，避免列尾变化与旧回调同时追加。
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!activeEnabled || !root || !('IntersectionObserver' in window)) {
      observeEndsRef.current = null;
      return;
    }
    let requested = false;
    let targets: Element[] = [];
    let cards: Element[] = [];
    let virtualSignature = '';
    let disposed = false;
    const observer = new IntersectionObserver(entries => {
      if (!disposed && !requested && entries.some(entry => entry.isIntersecting && targets.includes(entry.target))) {
        requested = true;
        latestLoadMore.current();
      }
    }, { root, rootMargin });
    const observeEnds = () => {
      if (disposed) return;
      const sentinel = sentinelRef.current;
      // 分组列表只看最后一组；首帧还未测出列宽时等列尾出现，不误把空容器当成触底。
      // 但瀑布流明确为空列表（data-masonry-empty，常见于筛选后当前页 0 命中）时必须回退底部哨兵继续拉下一页。
      const masonry = root.querySelectorAll('.chain-masonry');
      const lastGroup = masonry[masonry.length - 1];
      const useMasonry = Boolean(lastGroup && !lastGroup.hasAttribute('data-masonry-empty'));
      const nextTargets = useMasonry
        ? [...lastGroup.querySelectorAll('[data-masonry-load-end]')]
        : sentinel ? [sentinel] : [];
      const sameTargets = targets.length === nextTargets.length && targets.every((target, index) => target === nextTargets[index]);
      if (useMasonry && lastGroup.hasAttribute('data-masonry-virtual')) {
        // 虚拟窗口滚屏仅挂载/卸载可见切片，不改变完整条目签名；避免误重置 requested 重复拉页。
        const nextSignature = lastGroup.getAttribute('data-masonry-signature') || '';
        if (sameTargets && nextSignature === virtualSignature) return;
        virtualSignature = nextSignature;
        targets = nextTargets;
        cards = [];
        requested = false;
        observer.disconnect();
        targets.forEach(target => observer.observe(target));
        return;
      }
      virtualSignature = '';
      // 只以列表直属卡片变化开启下一轮，图标、文字等内部更新不能释放请求锁。
      const lists = useMasonry ? lastGroup.querySelectorAll('.chain-masonry-column') : root.querySelectorAll('.workspace-card-grid');
      const nextCards = [...lists].flatMap(list => [...list.children].filter(child => !child.hasAttribute('data-masonry-load-end')));
      const sameCards = cards.length === nextCards.length && cards.every((card, index) => card === nextCards[index]);
      if (sameTargets && sameCards) return;
      targets = nextTargets;
      cards = nextCards;
      requested = false;
      observer.disconnect();
      targets.forEach(target => observer.observe(target));
    };
    observeEndsRef.current = observeEnds;
    observeEnds();
    let listeners = rootListeners.get(root);
    if (!listeners) {
      listeners = new Set();
      rootListeners.set(root, listeners);
    }
    listeners.add(observeEnds);
    return () => {
      disposed = true;
      if (observeEndsRef.current === observeEnds) observeEndsRef.current = null;
      const set = rootListeners.get(root);
      if (set) {
        set.delete(observeEnds);
        if (set.size === 0) rootListeners.delete(root);
      }
      observer.disconnect();
    };
  }, [rootRef, sentinelRef, activeEnabled, rootMargin, progress]);
  // 宿主每次提交后轻量核对列尾/哨兵节点引用（无子树 MutationObserver），仅在目标或卡片列表实际变更时重绑。
  useLayoutEffect(() => {
    observeEndsRef.current?.();
  });
};
