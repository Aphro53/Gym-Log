import type { ComponentProps } from 'react';
import { DropdownIcon } from './icons.tsx';

/**
 * A dropdown with its arrow drawn in the page. As a background image, Safari's
 * engine sometimes left the arrow out after a quick reload.
 */
export function Select(props: ComponentProps<'select'>) {
  return (
    <span className="select">
      <select className="field" {...props} />
      <DropdownIcon size={20} />
    </span>
  );
}
