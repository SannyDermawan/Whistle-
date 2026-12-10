/** Whistle mark: a referee's card held up, drawn in two strokes. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="6" y="2.5" width="12" height="16.5" rx="1.6" fill="#f2c230" stroke="#16150f" strokeWidth="1.6" transform="rotate(8 12 11)" />
      <path d="M4 21.5h16" stroke="#16150f" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
