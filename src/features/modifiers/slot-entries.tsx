/**
 * What workstream A puts into its slots (registered in slots.tsx): the "Options" tab of
 * Admin → Menu and the "Options" panel of the dish editor.
 *
 * Both load on first use, like the admin pages they sit in: a guest's phone never downloads them.
 * A tab is rendered by its page rather than by <Slot>, so each brings its own error boundary:
 * if it fails, the menu editor around it stays.
 */
import { Component, Suspense, lazy, type ReactNode } from 'react';
import type { SlotProps } from '@/components/slots';

const ModifierLibrary = lazy(() => import('./ModifierLibrary'));
const ItemModifierGroups = lazy(() => import('./ItemModifierGroups'));

class Contained extends Component<{ what: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error(`[modifiers] ${this.props.what} failed`, error);
  }
  render() {
    return this.state.failed
      ? <p role="alert" className="rounded-lg bg-muted px-3 py-2 text-xs font-sans text-muted-foreground">{this.props.what} could not be shown. Reload the page to try again.</p>
      : this.props.children;
  }
}

export const LibraryTab = (props: SlotProps['admin.menu.tabs']) => (
  <Contained what="Options"><Suspense fallback={null}><ModifierLibrary {...props} /></Suspense></Contained>
);

export const ItemPanel = (props: SlotProps['admin.menu-item.panel']) => (
  <Contained what="This dish's options"><Suspense fallback={null}><ItemModifierGroups {...props} /></Suspense></Contained>
);
