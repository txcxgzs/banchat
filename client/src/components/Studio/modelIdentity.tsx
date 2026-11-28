import { Image as ImageIcon } from 'lucide-react';
import { cn } from '~/utils';

/**
 * Deterministic gradient identity for image models. The same model always gets
 * the same tint across the Studio page, the quick-generate modal and the admin
 * model table, so each model is visually recognizable at a glance.
 */
const MODEL_GRADIENTS = [
  'from-violet-500 to-fuchsia-500',
  'from-sky-500 to-indigo-600',
  'from-rose-500 to-orange-400',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-pink-500',
  'from-cyan-500 to-blue-600',
  'from-fuchsia-500 to-purple-700',
  'from-lime-500 to-emerald-600',
] as const;

export function modelGradientClass(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return MODEL_GRADIENTS[hash % MODEL_GRADIENTS.length];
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
      className={cn(
        'flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm',
        size === 'md' ? 'size-10' : 'size-8',
        modelGradientClass(id),
        className,
      )}
    >
      <ImageIcon className={size === 'md' ? 'size-4' : 'size-3.5'} />
    </div>
  );
}
