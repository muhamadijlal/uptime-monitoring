import { Icon } from './icon.jsx';

export const Notice = ({ children }) => (
  <p role="status" className="mt-4 flex items-center gap-2.5 bg-warn px-3.5 py-2 text-warn-ink">
    <Icon name="alert" />
    <span>{children}</span>
  </p>
);
