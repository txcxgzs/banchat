import { cn } from '~/utils';

/**
 * Neutral identity tile for image models: the model's initial on a quiet
 * surface. Per-model rainbow gradients read as random without real provider
 * logos; a monogram keeps every row visually anchored without pretending we
 * have brand assets. Same tile everywhere the model appears (Studio page, admin
 * tables, wallet pricing) so each model stays recognizable.
 */
export function modelMonogram(id: string): string {
  const match = String(id || '').match(/[a-zA-Z]/);
  return match ? match[0].toUpperCase() : '#';
}

export function ModelIdentityTile({
  id,
  size = 'md',
  className,
}: {
  id: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'border-border-medium bg-surface-secondary text-text-primary flex shrink-0 items-center justify-center rounded-xl border font-semibold',
        size === 'md' ? 'size-10 text-base' : 'size-8 text-sm',
        className,
      )}
    >
      {modelMonogram(id)}
    </div>
  );
}
