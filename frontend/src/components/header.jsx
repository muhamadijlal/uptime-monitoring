import { NavLink } from 'react-router-dom';
import { useNow } from '../hooks/use-now.js';
import { useTheme } from '../hooks/use-theme.js';
import { formatHeaderDate } from '../lib/format.js';
import { Icon } from './icon.jsx';

const LINKS = [
  { to: '/', label: 'Core', icon: 'server', end: true },
  { to: '/sse', label: 'SSE', icon: 'pulse' },
  { to: '/kejadian', label: 'Kejadian', icon: 'alert' },
];

export function Header() {
  const now = useNow();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <header className="border-b border-line">
      <div className="page flex flex-wrap items-center gap-x-7">
        <div className="py-3 font-semibold">TravoyPark Monitor</div>
        <nav aria-label="Menu utama" className="flex grow gap-5">
          {LINKS.map(({ to, label, icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `control flex items-center gap-[7px] border-b-2 pt-3 pb-2.5 ${isActive ? 'border-ink font-semibold' : 'border-transparent text-mute hover:text-ink'}`
              }
            >
              <Icon name={icon} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="text-mute tabular-nums max-sm:hidden">{formatHeaderDate(now)}</div>
        <button
          type="button"
          onClick={toggleTheme}
          className="control flex items-center gap-[7px] hover:underline"
        >
          <Icon name={isDark ? 'sun' : 'moon'} />
          {isDark ? 'Terang' : 'Gelap'}
        </button>
      </div>
    </header>
  );
}
