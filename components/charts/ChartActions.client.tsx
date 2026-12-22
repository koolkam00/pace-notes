'use client';
import type { ComponentProps } from 'react';
import FrameActions from '@/components/viz/FrameActions.client';
import { useMark } from './Marks.client';

/** A chart page's action row. Chart 1 has a card for each mark a reader can pick, so "Save image" saves the picked one's. */
export default function ChartActions({ shares, ...rest }: Omit<ComponentProps<typeof FrameActions>, 'share'> & { shares: ComponentProps<typeof FrameActions>['share'][] }) {
  return <FrameActions {...rest} share={shares[useMark()]} />;
}
