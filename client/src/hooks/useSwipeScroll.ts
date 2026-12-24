import { useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';

const SWIPE_THRESHOLD = 8;
const SCROLL_REGION = '[data-pan-scroll]';
const PAN_EXCLUSIONS = 'input, textarea, select, [contenteditable], [data-pan-ignore]';

interface Swipe {
  pointerId: number;
  x: number;
  y: number;
  vertical: HTMLElement | null;
  regions: HTMLElement[];
  scroller?: HTMLElement;
  axis?: 'x' | 'y';
  startScroll: number;
}

function onScrollbar(element: HTMLElement, x: number, y: number) {
  const rect = element.getBoundingClientRect();
  return x >= rect.left + element.clientLeft + element.clientWidth ||
    y >= rect.top + element.clientTop + element.clientHeight;
}

// Return nested regions from the innermost outward, within this gesture owner.
function scrollRegions(target: Element, root: HTMLElement) {
  const regions: HTMLElement[] = [];
  for (let region = target.closest<HTMLElement>(SCROLL_REGION);
    region && root.contains(region);
    region = region.parentElement?.closest<HTMLElement>(SCROLL_REGION) ?? null) {
    regions.push(region);
  }
  return regions;
}

function canScroll(region: HTMLElement, axis: 'x' | 'y', displacement: number) {
  const position = axis === 'x' ? region.scrollLeft : region.scrollTop;
  const limit = axis === 'x'
    ? region.scrollWidth - region.clientWidth
    : region.scrollHeight - region.clientHeight;
  return displacement > 0 ? position > 0 : position < limit - 1;
}

export function useSwipeScroll(direction: 'vertical' | 'board' | 'regions') {
  const swipe = useRef<Swipe | null>(null);
  const suppressClick = useRef(false);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    swipe.current = null;
    suppressClick.current = false;
    const root = event.currentTarget;
    const target = event.target;
    if (!(target instanceof Element) || target.closest(PAN_EXCLUSIONS)) return;

    const regions = direction === 'regions' ? scrollRegions(target, root) : [];
    if (direction === 'regions' && !regions.length) return;
    if (regions.some(region => onScrollbar(region, event.clientX, event.clientY))) return;

    const vertical = direction === 'vertical' ? root : direction === 'board'
      ? target.closest<HTMLElement>('[data-pan-column]')
      : null;
    if (onScrollbar(root, event.clientX, event.clientY) ||
      (vertical && onScrollbar(vertical, event.clientX, event.clientY))) return;

    swipe.current = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY, vertical, regions, startScroll: 0,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const gesture = swipe.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    const root = event.currentTarget;

    if (!gesture.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_THRESHOLD) return;
      const axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      gesture.axis = axis;
      if (direction === 'regions') {
        gesture.scroller = gesture.regions.find(region => canScroll(region, axis, axis === 'x' ? dx : dy));
      } else if (axis === 'x' && direction === 'board') {
        gesture.scroller = root;
      } else if (axis === 'y' && gesture.vertical) {
        gesture.scroller = gesture.vertical;
      }
      if (gesture.scroller) {
        gesture.startScroll = gesture.axis === 'x' ? gesture.scroller.scrollLeft : gesture.scroller.scrollTop;
      }
      // Crossing the threshold also cancels taps when the chosen direction cannot scroll.
      suppressClick.current = true;
      root.setPointerCapture(event.pointerId);
    }

    const scroller = gesture.scroller;
    if (!scroller) return;
    if (gesture.axis === 'x') scroller.scrollLeft = gesture.startScroll - dx;
    else scroller.scrollTop = gesture.startScroll - dy;
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>) {
    if (swipe.current?.pointerId === event.pointerId) swipe.current = null;
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: finishSwipe,
    onPointerCancel: finishSwipe,
    onPointerLeave(event: PointerEvent<HTMLDivElement>) {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) finishSwipe(event);
    },
    onClickCapture(event: MouseEvent<HTMLDivElement>) {
      if (!suppressClick.current || event.detail === 0) return;
      suppressClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
