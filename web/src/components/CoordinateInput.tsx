import { useEffect, useState } from "react";
export default function CoordinateInput({
  value,
  disabled,
  title,
  label,
  onCommit,
}: {
  value: number;
  disabled: boolean;
  title?: string;
  label: string;
  onCommit: (value: number) => boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  return (
    <input
      type="number"
      step=".01"
      value={draft}
      disabled={disabled}
      title={title}
      aria-label={label}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const number = Number(draft);
        if (
          !draft.trim() ||
          !Number.isFinite(number) ||
          (number !== value && !onCommit(number))
        )
          setDraft(String(value));
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setDraft(String(value));
        }
      }}
    />
  );
}
