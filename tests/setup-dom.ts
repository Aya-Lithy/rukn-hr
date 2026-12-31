import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(cleanup);

/* What jsdom leaves out, because it never draws anything. The component tests need only these answers. */

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

Element.prototype.scrollIntoView = () => undefined;
Element.prototype.getAnimations = () => [];

// The app asks for this to skip what is hidden. Without drawing, only `hidden` and `display: none` hide.
Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
  configurable: true,
  get(this: HTMLElement): Element | null {
    const isHidden = this.closest('[hidden], [style*="display: none"]') !== null;
    return this.isConnected && !isHidden ? this.parentElement : null;
  },
});
