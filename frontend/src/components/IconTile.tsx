import type { LucideIcon } from 'lucide-react';

export type IconTone = 'green' | 'blue' | 'violet' | 'amber' | 'rose' | 'neutral' | 'brand';
export type IconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export function IconTile({
  icon: Icon,
  tone = 'neutral',
  size = 'md',
}: {
  icon: LucideIcon;
  tone?: IconTone;
  size?: IconSize;
}) {
  return (
    <span className={`icon-tile icon-tile-${tone} icon-tile-${size}`} aria-hidden="true">
      <Icon strokeWidth={1.8} />
    </span>
  );
}
