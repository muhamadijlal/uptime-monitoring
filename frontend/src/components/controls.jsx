import { Icon } from './icon.jsx';

export function Button({ icon, trailingIcon, children, className = '', ...props }) {
  return (
    <button
      type="button"
      className={`control inline-flex items-center justify-center gap-[7px] rounded border border-line-strong px-3.5 hover:border-ink disabled:text-mute disabled:hover:border-line-strong ${className}`}
      {...props}
    >
      {icon && <Icon name={icon} />}
      {children}
      {trailingIcon && <Icon name={trailingIcon} />}
    </button>
  );
}

/** Text-only choices, used for time ranges and views. */
export function Choices({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex gap-3.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`control inline-flex items-center gap-1.5 hover:text-ink ${option.value === value ? 'font-semibold' : 'text-mute'}`}
        >
          {option.icon && <Icon name={option.icon} />}
          {option.label}
        </button>
      ))}
    </div>
  );
}

const RANGE_OPTIONS = [1, 3, 24].map((hours) => ({ value: hours, label: `${hours} jam` }));

export const RangeChoices = (props) => (
  <Choices label="Rentang waktu" options={RANGE_OPTIONS} {...props} />
);
