import { OUTLINED } from '../lib/status.js';

export const Badge = ({ kind, children }) => (
  <span className={`inline-block rounded-xs px-1.5 leading-[19px] font-medium ${OUTLINED[kind]}`}>
    {children}
  </span>
);
