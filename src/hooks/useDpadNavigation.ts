import { useEffect, useRef } from 'react';

export interface DpadOptions {
  enabled: boolean;
  onDigitPress: (digit: string) => void;
  onConfirmDigits: () => void;
  onChannelUp: () => void;
  onChannelDown: () => void;
  onPlayPause: () => void;
  onBack: () => void;
}

function getDigitFromEvent(e: KeyboardEvent): string | null {
  if (/^[0-9]$/.test(e.key)) {
    return e.key;
  }
  const code = e.keyCode || e.which;
  // Standard top-row 0-9 (48..57) and Numpad 0-9 (96..105)
  if (code >= 48 && code <= 57) return String(code - 48);
  if (code >= 96 && code <= 105) return String(code - 96);
  // Android KeyEvent KEYCODE_0..KEYCODE_9 (7..16)
  if (code >= 7 && code <= 16) return String(code - 7);
  return null;
}

type Direction = 'up' | 'down' | 'left' | 'right';

function getDirectionFromEvent(e: KeyboardEvent): Direction | null {
  const code = e.keyCode || e.which;
  if (e.key === 'ArrowUp' || code === 19) return 'up';
  if (e.key === 'ArrowDown' || code === 20) return 'down';
  if (e.key === 'ArrowLeft' || code === 21) return 'left';
  if (e.key === 'ArrowRight' || code === 22) return 'right';
  return null;
}

function isEnterEvent(e: KeyboardEvent): boolean {
  const code = e.keyCode || e.which;
  return e.key === 'Enter' || code === 23 || code === 66;
}

function isBackEvent(e: KeyboardEvent): boolean {
  const code = e.keyCode || e.which;
  return e.key === 'Escape' || e.key === 'Backspace' || code === 4 || code === 111;
}

function isChannelUp(e: KeyboardEvent): boolean {
  const code = e.keyCode || e.which;
  return e.key === 'ChannelUp' || e.key === 'PageUp' || code === 166;
}

function isChannelDown(e: KeyboardEvent): boolean {
  const code = e.keyCode || e.which;
  return e.key === 'ChannelDown' || e.key === 'PageDown' || code === 167;
}

function isPlayPause(e: KeyboardEvent): boolean {
  const code = e.keyCode || e.which;
  return e.key === 'MediaPlayPause' || code === 85 || (e.key === ' ' && !isTypingTarget(e.target));
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    const inputType = (target as HTMLInputElement).type;
    if (tag === 'input' && (inputType === 'checkbox' || inputType === 'radio' || inputType === 'range')) {
      return false;
    }
    return true;
  }
  return target.isContentEditable;
}

function findNextFocusable(current: HTMLElement | null, dir: Direction): HTMLElement | null {
  const modalRoot = document.querySelector('[data-dpad-modal="true"]');
  const scope: ParentNode = modalRoot || document;
  const candidates = Array.from(scope.querySelectorAll<HTMLElement>('[data-dpad="true"]')).filter((el) => {
    if ((el as HTMLButtonElement).disabled) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });

  if (candidates.length === 0) return null;
  if (!current || !candidates.includes(current)) {
    return candidates[0];
  }

  const curRect = current.getBoundingClientRect();
  const curCx = curRect.left + curRect.width / 2;
  const curCy = curRect.top + curRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const el of candidates) {
    if (el === current) continue;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    const dx = cx - curCx;
    const dy = cy - curCy;

    let valid = false;
    let primaryDist = 0;
    let secondaryDist = 0;

    if (dir === 'up') {
      valid = dy < -4;
      primaryDist = -dy;
      secondaryDist = Math.abs(dx);
    } else if (dir === 'down') {
      valid = dy > 4;
      primaryDist = dy;
      secondaryDist = Math.abs(dx);
    } else if (dir === 'left') {
      valid = dx < -4;
      primaryDist = -dx;
      secondaryDist = Math.abs(dy);
    } else if (dir === 'right') {
      valid = dx > 4;
      primaryDist = dx;
      secondaryDist = Math.abs(dy);
    }

    if (!valid) continue;

    // Weight cross-axis distance heavier so grid rows/columns align naturally
    const score = primaryDist + secondaryDist * 2.4;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

export function useDpadNavigation(options: DpadOptions) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const focusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const clearOldFocus = () => {
      document.querySelectorAll('[data-dpad-focused="true"]').forEach((el) => {
        el.removeAttribute('data-dpad-focused');
      });
    };

    const setFocusElement = (el: HTMLElement | null) => {
      clearOldFocus();
      focusedRef.current = el;
      if (el) {
        el.setAttribute('data-dpad-focused', 'true');
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!optionsRef.current.enabled) return;

      const typing = isTypingTarget(e.target);

      if (isChannelUp(e)) {
        e.preventDefault();
        optionsRef.current.onChannelUp();
        return;
      }
      if (isChannelDown(e)) {
        e.preventDefault();
        optionsRef.current.onChannelDown();
        return;
      }
      if (isPlayPause(e) && !typing) {
        e.preventDefault();
        optionsRef.current.onPlayPause();
        return;
      }

      if (isBackEvent(e)) {
        if (typing && e.key === 'Backspace') return;
        e.preventDefault();
        optionsRef.current.onBack();
        return;
      }

      const digit = getDigitFromEvent(e);
      if (digit !== null && !typing) {
        e.preventDefault();
        optionsRef.current.onDigitPress(digit);
        return;
      }

      if (isEnterEvent(e)) {
        if (typing) return;
        const active =
          focusedRef.current && document.contains(focusedRef.current)
            ? focusedRef.current
            : (document.activeElement as HTMLElement | null);

        // If user has pending digits, let Enter confirm immediately
        optionsRef.current.onConfirmDigits();

        if (active && active.getAttribute('data-dpad') === 'true') {
          e.preventDefault();
          active.click();
        }
        return;
      }

      const dir = getDirectionFromEvent(e);
      if (dir) {
        // Allow left/right caret movement inside text inputs
        if (typing && (dir === 'left' || dir === 'right')) return;
        e.preventDefault();
        const current =
          (document.activeElement instanceof HTMLElement &&
          document.activeElement.getAttribute('data-dpad') === 'true'
            ? document.activeElement
            : focusedRef.current) || null;
        const next = findNextFocusable(current, dir);
        if (next) {
          setFocusElement(next);
        }
      }
    };

    const handlePointerFocus = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement && e.target.getAttribute('data-dpad') === 'true') {
        clearOldFocus();
        focusedRef.current = e.target;
        e.target.setAttribute('data-dpad-focused', 'true');
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    document.addEventListener('focusin', handlePointerFocus);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      document.removeEventListener('focusin', handlePointerFocus);
    };
  }, []);
}
