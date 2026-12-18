/** A row of pill buttons, one chosen. */
export function ChoiceRow<T extends string | number>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: { value: T; label: string; swatch?: string[] }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-xs font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(option => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className="aria-pressed:border-primary aria-pressed:bg-muted focus-visible:ring-ring/50 flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-xs outline-none focus-visible:ring-[3px]"
          >
            {option.swatch && (
              <span className="flex -space-x-1" aria-hidden="true">
                {option.swatch.map(color => (
                  <span key={color} className="size-4 rounded-full border" style={{ background: color }} />
                ))}
              </span>
            )}
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
