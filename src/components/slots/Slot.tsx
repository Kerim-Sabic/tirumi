/**
 * <Slot name="guest.tab.footer" props={{ sessionId, sessionToken, lang }} />
 * renders every component registered for the slot, in order. Renders nothing
 * when none is (the default until a feature registers). A component that
 * throws is dropped from the page, never takes the page down.
 */
import { Component, Fragment, type ReactNode } from 'react';
import { useSlot } from './use-slot';
import type { SlotName, SlotProps } from './types';

class SlotBoundary extends Component<{ id: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error(`[slot] ${this.props.id} failed`, error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function Slot<N extends SlotName>({ name, props }: { name: N; props: SlotProps[N] }) {
  const list = useSlot(name);
  if (!list.length) return null;
  return (
    <Fragment>
      {list.map(({ id, Component: C }) => (
        <SlotBoundary key={id} id={id}>
          <C {...props} />
        </SlotBoundary>
      ))}
    </Fragment>
  );
}

export default Slot;
