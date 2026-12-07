import { useEffect, useRef } from 'react';

export interface DpadOptions {
  enabled: boolean;
  onDigitPress: (digit: string) => void;
  onConfirmDigits: () => boolean | void;
  onChannelUp: () => void;
  onChannelDown: () => void;
  onPlayPause: () => void;
  onBack: () => void;
  onOpenSettings?: () => void;
}

function getDigitFromEvent(e: KeyboardEvent): string | null {
  if (/^[0-9]$/.test(e.key)) {
    return e.key;
  }
  const code = e.keyCode || e.which;
  // Standard top-row 0-9 (48..57) without Shift modifiers and Numpad 0-9 (96..105)
  if (!e.shiftKey && code >= 48 && code <= 57) return String(code - 48);
  if (code >= 96 && code <= 105) return String(code - 96);
  return null;
}

type Direction = 'up' | 'down' | 'left' | 'right';

function getDirectionFromEvent(e: KeyboardEvent): Direction | null {
  const code = e.keyCode || e.which;
  if (e.key === 'ArrowUp' || e.key === 'Up' || code === 19 || code === 38) return 'up';
  if (e.key === 'ArrowDown' || e.key === 'Down' || code === 20 || code === 40) return 'down';
  if (e.key === 'ArrowLeft' || e.key === 'Left' || code === 21 || code === 37) return 'left';
  if (e.key === 'ArrowRight' || e.key === 'Right' || code === 22 || code === 39) return 'right';
  return null;
}

function isEnterEvent(e: KeyboardEvent): boolean {
  const code = e.keyCode || e.which;
  return (
    e.key === 'Enter' ||
    e.key === 'Select' ||
    e.key === 'Accept' ||
    code === 13 ||
    code === 23 ||
    code === 66 ||
    code === 160
  );
}

function isBackEvent(e: KeyboardEvent): boolean {
  const code = e.keyCode || e.which;
  return (
    e.key === 'Escape' ||
    e.key === 'Backspace' ||
    e.key === 'GoBack' ||
    e.key === 'BrowserBack' ||
    code === 4 ||
    code === 27 ||
    code === 111
  );
}

function isSettingsOrMenuEvent(e: KeyboardEvent): boolean {
  const code = e.keyCode || e.which;
  return e.key === 'ContextMenu' || e.key === 'Settings' || code === 82 || code === 176;
}

function isChannelUp(e: KeyboardEvent): boolean {
  const code = e.keyCode || e.which;
  return e.key === 'ChannelUp' || e.key === 'PageUp' || code === 166 || code === 33;
}

function isChannelDown(e: KeyboardEvent): boolean {
  const code = e.keyCode || e.which;
  return e.key === 'ChannelDown' || e.key === 'PageDown' || code === 167 || code === 34;
}

function isPlayPause(e: KeyboardEvent): boolean {
  const code = e.keyCode || e.which;
  return (
    e.key === 'MediaPlayPause' ||
    e.key === 'MediaPlay' ||
    e.key === 'MediaPause' ||
    code === 85 ||
    code === 126 ||
    code === 127 ||
    code === 179 ||
    (e.key === ' ' && !isTypingTarget(e.target))
  );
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

function getVisibleCandidates(scope: ParentNode): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>('[data-dpad="true"]')).filter((el) => {
    if ((el as HTMLButtonElement).disabled) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
}

function findNextFocusable(current: HTMLElement | null, dir: Direction): HTMLElement | null {
  const modalRoot = document.querySelector('[data-dpad-modal="true"]');
  const scope: ParentNode = modalRoot || document;
  const candidates = getVisibleCandidates(scope);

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

    // Move focus into a newly opened modal automatically so D-Pad works inside Settings immediately
    let lastModalEl: Element | null = null;
    const modalObserver = new MutationObserver(() => {
      const modalRoot = document.querySelector('[data-dpad-modal="true"]');
      if (modalRoot && modalRoot !== lastModalEl) {
        lastModalEl = modalRoot;
        const candidates = getVisibleCandidates(modalRoot);
        if (candidates.length > 0) {
          setFocusElement(candidates[0]);
        }
      } else if (!modalRoot) {
        lastModalEl = null;
      }
    });
    modalObserver.observe(document.body, { childList: true, subtree: true });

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
      if (isSettingsOrMenuEvent(e) && !typing && optionsRef.current.onOpenSettings) {
        e.preventDefault();
        optionsRef.current.onOpenSettings();
        return;
      }

      if (isBackEvent(e)) {
        if (typing && e.key === 'Backspace') return;
        e.preventDefault();
        optionsRef.current.onBack();
        return;
      }

      // Check Enter / OK BEFORE digit handling so keyCode 13 is never mistaken for a digit
      if (isEnterEvent(e)) {
        if (typing) return;
        e.preventDefault();

        const confirmedDigits = Boolean(optionsRef.current.onConfirmDigits());
        if (confirmedDigits) {
          return;
        }

        const active =
          focusedRef.current && document.contains(focusedRef.current)
            ? focusedRef.current
            : document.activeElement instanceof HTMLElement &&
                document.activeElement.getAttribute('data-dpad') === 'true'
              ? document.activeElement
              : null;

        if (active) {
          active.click();
        } else {
          const modalRoot = document.querySelector('[data-dpad-modal="true"]');
          const first = getVisibleCandidates(modalRoot || document)[0] || null;
          if (first) setFocusElement(first);
        }
        return;
      }

      const digit = getDigitFromEvent(e);
      if (digit !== null && !typing) {
        e.preventDefault();
        optionsRef.current.onDigitPress(digit);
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
      modalObserver.disconnect();
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      document.removeEventListener('focusin', handlePointerFocus);
    };
  }, []);
}
