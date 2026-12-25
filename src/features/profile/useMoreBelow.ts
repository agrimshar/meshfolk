import { useMemo, useRef, useState } from 'react';
import type { ScrollViewProps } from 'react-native';

type Watch = Required<Pick<ScrollViewProps, 'onScroll' | 'onLayout' | 'onContentSizeChange' | 'scrollEventThrottle'>>;

/** Whether a scroll view hides more than its last `rest` pixels (its end padding) under what is pinned below it. */
export function useMoreBelow(rest: number): { more: boolean; watch: Watch } {
  const [more, setMore] = useState(false);
  const at = useRef({ y: 0, height: 0, content: 0 });
  const watch = useMemo<Watch>(() => {
    const now = (part: Partial<typeof at.current>) => {
      const { y, height, content } = Object.assign(at.current, part);
      setMore(height > 0 && content - height - y > rest + 1);
    };
    return {
      onScroll: (e) => now({ y: e.nativeEvent.contentOffset.y }),
      onLayout: (e) => now({ height: e.nativeEvent.layout.height }),
      onContentSizeChange: (_, content) => now({ content }),
      scrollEventThrottle: 32,
    };
  }, [rest]);
  return { more, watch };
}
