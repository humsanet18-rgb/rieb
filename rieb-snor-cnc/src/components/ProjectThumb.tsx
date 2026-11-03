import { memo } from 'react';
import type { Thumb } from '../services/thumbnail';
import { Icon } from './icons';

/** A project's outlines in small; projects saved before thumbnails existed show the file icon until saved again. */
export const ProjectThumb = memo(function ProjectThumb({ thumb, size = 44 }: { thumb?: Thumb; size?: number }) {
  if (!thumb) return <span className="pthumb empty" style={{ width: size, height: size }} aria-hidden="true"><Icon name="file" size={Math.round(size * 0.45)} /></span>;
  const pad = 6;
  return (
    <svg className="pthumb" width={size} height={size} viewBox={`${-pad} ${-pad} ${Math.max(thumb.w, thumb.h) + pad * 2} ${Math.max(thumb.w, thumb.h) + pad * 2}`} aria-hidden="true" data-testid="project-thumb">
      <path d={thumb.d} transform={`translate(${(Math.max(thumb.w, thumb.h) - thumb.w) / 2} ${(Math.max(thumb.w, thumb.h) - thumb.h) / 2})`} fillRule="evenodd" vectorEffect="non-scaling-stroke" />
    </svg>
  );
});
