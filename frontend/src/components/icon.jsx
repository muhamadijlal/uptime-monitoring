import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  Database,
  Flag,
  LayoutGrid,
  List,
  LoaderCircle,
  Moon,
  Network,
  ReceiptText,
  RefreshCw,
  RefreshCwOff,
  Search,
  Server,
  Sun,
  TriangleAlert,
} from 'lucide-react';

const ICONS = {
  pulse: Activity,
  go: ArrowRight,
  back: ArrowLeft,
  search: Search,
  ok: CircleCheck,
  unknown: CircleDashed,
  bad: CircleX,
  clock: Clock,
  database: Database,
  flag: Flag,
  grid: LayoutGrid,
  list: List,
  loader: LoaderCircle,
  moon: Moon,
  network: Network,
  transaction: ReceiptText,
  sync: RefreshCw,
  warn: RefreshCwOff,
  server: Server,
  sun: Sun,
  alert: TriangleAlert,
};

export function Icon({ name, className = '' }) {
  const Glyph = ICONS[name];
  const spin = name === 'loader' ? 'animate-spin motion-reduce:animate-none' : '';
  return (
    <Glyph aria-hidden size={15} strokeWidth={1.75} className={`shrink-0 ${spin} ${className}`} />
  );
}

/** A spinner with its text, for anything that is still loading. */
export const Loading = ({ children }) => (
  <span role="status" className="inline-flex items-center gap-2">
    <Icon name="loader" />
    {children}
  </span>
);
