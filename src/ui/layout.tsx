import { useLiveQuery } from 'dexie-react-hooks';
import type { ComponentProps, ReactNode } from 'react';
import { goBack, navigate } from '../app/router.ts';
import { getActiveSession } from '../data/history.ts';
import { applyUpdate, useUpdateReady } from '../pwa/updates.ts';
import { BackIcon, DumbbellIcon, HistoryIcon, ProgressIcon, SettingsIcon } from './icons.tsx';

/** A real link that navigates inside the app. */
export function Link({ to, onClick, ...props }: { to: string } & Omit<ComponentProps<'a'>, 'href'>) {
  return (
    <a
      {...props}
      href={`#${to}`}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
        navigate(to);
      }}
    />
  );
}

interface ScreenProps {
  title: ReactNode;
  /** Small text under the title. */
  subtitle?: ReactNode;
  /** Where "back" goes if this is the first screen opened, and what it is called. */
  back?: { to: string; label: string };
  action?: ReactNode;
  /** Main actions, kept in reach of a thumb. */
  bottom?: ReactNode;
  /** Pushes short content down towards the thumb instead of leaving it at the top. */
  low?: boolean;
  children?: ReactNode;
}

export function Screen({ title, subtitle, back, action, bottom, low, children }: ScreenProps) {
  return (
    <div className="screen">
      <header className="screen-head">
        {back && (
          <button type="button" className="back" onClick={() => goBack(back.to)}>
            <BackIcon size={22} />
            <span>{back.label}</span>
          </button>
        )}
        <div className="screen-title">
          <div>
            <h1>{title}</h1>
            {subtitle && <p className="muted">{subtitle}</p>}
          </div>
          {action}
        </div>
      </header>
      <main className={low ? 'content content-low' : 'content'}>{children}</main>
      {bottom && <footer className="bottom">{bottom}</footer>}
    </div>
  );
}

const TABS = [
  { to: '/', label: 'Workouts', Icon: DumbbellIcon },
  { to: '/history', label: 'History', Icon: HistoryIcon },
  { to: '/exercises', label: 'Exercises', Icon: ProgressIcon },
  { to: '/settings', label: 'Settings', Icon: SettingsIcon },
] as const;

export type Tab = (typeof TABS)[number]['to'];

/** One of the four main screens, with the tab bar. `bottom` sits just above the tabs. */
export function TabScreen({ tab, bottom, ...props }: { tab: Tab } & Omit<ScreenProps, 'back'>) {
  return (
    <Screen
      {...props}
      bottom={
        <>
          {bottom}
          <UpdatePrompt />
          <nav className="tabs" aria-label="Main">
            {TABS.map(({ to, label, Icon }) => (
              <Link key={to} to={to} aria-current={to === tab ? 'page' : undefined}>
                <Icon />
                <span>{label}</span>
              </Link>
            ))}
          </nav>
        </>
      }
    />
  );
}

/** Offers a downloaded update, but never while a session is unfinished. */
function UpdatePrompt() {
  const ready = useUpdateReady();
  const active = useLiveQuery(getActiveSession);
  if (!ready || active !== null) return null;
  return (
    <div className="update" role="status">
      <span>A new version is ready.</span>
      <button type="button" className="button button-main button-small" onClick={applyUpdate}>
        Update
      </button>
    </div>
  );
}
