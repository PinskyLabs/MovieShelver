import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { CONFIG } from '../config';
import type { TabKey } from '../types';

export const TAB_ORDER: readonly TabKey[] = ['timeline', 'current', 'wishlist'];

const EDGE_EXCLUSION_PX = 24;
const MIN_SWIPE_DISTANCE_PX = 60;
const FLICK_MIN_DISTANCE_PX = 30;
const FLICK_MIN_VELOCITY_PX_PER_MS = 0.5;
const MAX_SWIPE_DURATION_MS = 600;
const HORIZONTAL_DOMINANCE_RATIO = 1.5;

export function getNextTabForSwipe(
  currentTab: TabKey,
  direction: 'left' | 'right'
): TabKey | null {
  const index = TAB_ORDER.indexOf(currentTab);
  if (index === -1) return null;

  // Standard direction: swipe left -> tab on right (+1), swipe right -> tab on left (-1)
  const delta = direction === 'left' ? 1 : -1;

  const nextIndex = index + delta;
  if (nextIndex < 0 || nextIndex >= TAB_ORDER.length) {
    return null;
  }
  return TAB_ORDER[nextIndex];
}

export function useSwipeHint() {
  const [swipeHintDismissed, setSwipeHintDismissed] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(CONFIG.SWIPE_TABS_HINT_DISMISSED_STORAGE_KEY);
      if (raw === null) return false;
      const parsed: unknown = JSON.parse(raw);
      return parsed === true;
    } catch {
      return false;
    }
  });

  const dismissSwipeHint = useCallback(() => {
    try {
      localStorage.setItem(CONFIG.SWIPE_TABS_HINT_DISMISSED_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    setSwipeHintDismissed(true);
  }, []);

  return { swipeHintDismissed, dismissSwipeHint };
}

function isInteractiveInput(el: EventTarget | null): boolean {
  if (!(el instanceof Element)) return false;
  return Boolean(
    el.closest(
      'input, textarea, select, [contenteditable="true"], [role="slider"], [data-no-tab-swipe="true"]'
    )
  );
}

function isKeyboardLikelyOpen(): boolean {
  const active = document.activeElement;
  if (active instanceof HTMLElement) {
    const tag = active.tagName;
    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      active.isContentEditable
    ) {
      return true;
    }
  }
  if (window.visualViewport && window.visualViewport.height < window.innerHeight * 0.78) {
    return true;
  }
  return false;
}

function hasHorizontalScrollAncestor(target: EventTarget | null, boundary: HTMLElement): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== boundary) {
    const style = window.getComputedStyle(node);
    const overflowX = style.overflowX;
    if (
      (overflowX === 'auto' || overflowX === 'scroll') &&
      node.scrollWidth > node.clientWidth + 1
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function isSearchRevealAnimating(boundary: HTMLElement): boolean {
  return Boolean(boundary.querySelector('[data-search-animating="true"]'));
}

interface UseTabSwipeOptions {
  containerRef: RefObject<HTMLElement | null>;
  activeTab: TabKey;
  blocked: boolean;
  onSwipeTab: (nextTab: TabKey) => void;
}

interface GestureState {
  active: boolean;
  source: 'touch' | 'mouse';
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startTime: number;
}

/**
 * Shared passive gesture listener for horizontal tab switching.
 * Always active in standard direction (swipe left -> next tab on right, swipe right -> tab on left).
 * Respects edge back gestures, form inputs, Wishlist tiles, horizontal scrollers,
 * open keyboards, overlays/dialogs, and active pull-down search animations.
 */
export function useTabSwipe({
  containerRef,
  activeTab,
  blocked,
  onSwipeTab,
}: UseTabSwipeOptions): void {
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;
  const onSwipeTabRef = useRef(onSwipeTab);
  onSwipeTabRef.current = onSwipeTab;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const gesture: GestureState = {
      active: false,
      source: 'touch',
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      startTime: 0,
    };

    let suppressClickTimer: number | null = null;
    let suppressClick = false;

    const handleClickCapture = (event: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      if (suppressClickTimer !== null) {
        window.clearTimeout(suppressClickTimer);
        suppressClickTimer = null;
      }
      event.preventDefault();
      event.stopPropagation();
    };

    const armClickSuppression = () => {
      suppressClick = true;
      if (suppressClickTimer !== null) {
        window.clearTimeout(suppressClickTimer);
      }
      suppressClickTimer = window.setTimeout(() => {
        suppressClick = false;
        suppressClickTimer = null;
      }, 350);
    };

    const shouldIgnoreStart = (clientX: number, target: EventTarget | null): boolean => {
      if (blockedRef.current) return true;
      if (clientX <= EDGE_EXCLUSION_PX || clientX >= window.innerWidth - EDGE_EXCLUSION_PX) {
        return true;
      }
      if (isInteractiveInput(target)) return true;
      if (isKeyboardLikelyOpen()) return true;
      if (isSearchRevealAnimating(el)) return true;
      if (hasHorizontalScrollAncestor(target, el)) return true;
      return false;
    };

    const finishGesture = (endX: number, endY: number, endTime: number) => {
      if (!gesture.active) return;
      gesture.active = false;

      if (blockedRef.current) return;

      const dx = endX - gesture.startX;
      const dy = endY - gesture.startY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      const duration = Math.max(1, endTime - gesture.startTime);
      const velocity = absDx / duration;

      const isClearlyHorizontal = absDx >= absDy * HORIZONTAL_DOMINANCE_RATIO;
      if (!isClearlyHorizontal) return;

      const isDistanceSwipe =
        absDx >= MIN_SWIPE_DISTANCE_PX && duration <= MAX_SWIPE_DURATION_MS;
      const isFastFlick =
        absDx >= FLICK_MIN_DISTANCE_PX && velocity > FLICK_MIN_VELOCITY_PX_PER_MS;

      if (!isDistanceSwipe && !isFastFlick) return;

      const direction: 'left' | 'right' = dx > 0 ? 'right' : 'left';
      const nextTab = getNextTabForSwipe(activeTabRef.current, direction);
      armClickSuppression();
      if (nextTab && nextTab !== activeTabRef.current) {
        onSwipeTabRef.current(nextTab);
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        gesture.active = false;
        return;
      }
      const touch = event.touches[0];
      if (shouldIgnoreStart(touch.clientX, event.target)) {
        gesture.active = false;
        return;
      }
      gesture.active = true;
      gesture.source = 'touch';
      gesture.startX = touch.clientX;
      gesture.startY = touch.clientY;
      gesture.lastX = touch.clientX;
      gesture.lastY = touch.clientY;
      gesture.startTime = performance.now();
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!gesture.active || gesture.source !== 'touch') return;
      if (event.touches.length !== 1) {
        gesture.active = false;
        return;
      }
      const touch = event.touches[0];
      gesture.lastX = touch.clientX;
      gesture.lastY = touch.clientY;
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (!gesture.active || gesture.source !== 'touch') return;
      const touch = event.changedTouches[0];
      const endX = touch ? touch.clientX : gesture.lastX;
      const endY = touch ? touch.clientY : gesture.lastY;
      finishGesture(endX, endY, performance.now());
    };

    const onTouchCancel = () => {
      if (gesture.source === 'touch') {
        gesture.active = false;
      }
    };

    // Mouse drag support for desktop preview testing (non-touch pointers only)
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.button !== 0) return;
      if (shouldIgnoreStart(event.clientX, event.target)) {
        gesture.active = false;
        return;
      }
      gesture.active = true;
      gesture.source = 'mouse';
      gesture.startX = event.clientX;
      gesture.startY = event.clientY;
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
      gesture.startTime = performance.now();
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!gesture.active || gesture.source !== 'mouse' || event.pointerType === 'touch') return;
      finishGesture(event.clientX, event.clientY, performance.now());
    };

    const onPointerCancel = (event: PointerEvent) => {
      if (gesture.source === 'mouse' && event.pointerType !== 'touch') {
        gesture.active = false;
      }
    };

    el.addEventListener('click', handleClickCapture, true);
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchCancel, { passive: true });
    el.addEventListener('pointerdown', onPointerDown, { passive: true });
    el.addEventListener('pointerup', onPointerUp, { passive: true });
    el.addEventListener('pointercancel', onPointerCancel, { passive: true });

    return () => {
      if (suppressClickTimer !== null) {
        window.clearTimeout(suppressClickTimer);
      }
      el.removeEventListener('click', handleClickCapture, true);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchCancel);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [containerRef]);
}
