'use client';
import type { ComponentProps } from 'react';
import FrameActions from '@/components/viz/FrameActions.client';
import { useFirstMark } from './Marks.client';

/** A chart page's action row. The card is drawn for the chart's own mark, so another picked mark (chart 1) has no image to save. */
export default function ChartActions({ share, ...rest }: ComponentProps<typeof FrameActions>) {
  const first = useFirstMark();
  return <FrameActions {...rest} share={share && !first ? { ...share, image: null } : share} />;
}
