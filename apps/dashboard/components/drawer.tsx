'use client';

import { usePathname } from 'next/navigation';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useT } from './i18n';

interface DrawerState {
  open: boolean;
  setOpen: (next: boolean) => void;
}

const Context = createContext<DrawerState>({ open: false, setOpen: () => {} });

const ID = 'mx-drawer';

export function DrawerProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) {
    setSeen(pathname);
    setOpen(false);
  }
  return <Context.Provider value={{ open, setOpen }}>{children}</Context.Provider>;
}

export function DrawerButton() {
  const t = useT();
  const { open, setOpen } = useContext(Context);
  return (
    <button
      type="button"
      className="mx-drawer-button"
      aria-label={open ? t('Close menu') : t('Open menu')}
      aria-expanded={open}
      aria-controls={ID}
      onClick={() => setOpen(!open)}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}

export function Drawer({ children }: { children: ReactNode }) {
  const { open, setOpen } = useContext(Context);
  const panel = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), [setOpen]);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement;
    panel.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const wide = window.matchMedia('(min-width: 821px)');
    document.addEventListener('keydown', onKey);
    wide.addEventListener('change', close);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', close);
      document.body.style.overflow = '';
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, [open, close]);

  return (
    <>
      <div className="mx-scrim" data-open={open || undefined} aria-hidden="true" onClick={close} />
      <div ref={panel} id={ID} className="mx-side-slot" data-open={open || undefined}>
        {children}
      </div>
    </>
  );
}
