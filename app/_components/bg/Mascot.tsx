export type Mood = "hello" | "thinking" | "done";

/**
 * The Whistle mascot: the referee's whistle. "hello" blows sound waves, "thinking" rolls the pea,
 * "done" shows a soft accent halo. Animations are in globals.css (wm-*), and stop with reduced motion.
 */
export default function Mascot({ mood = "hello", size = 48, className = "" }: { mood?: Mood; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden className={`wm wm-${mood} ${className}`}>
      <circle className="wm-glow" cx="25" cy="38" r="22" fill="#2fdba6" />
      <rect x="24" y="15" width="34" height="14" rx="5" fill="currentColor" />
      <circle cx="25" cy="38" r="19" fill="currentColor" />
      <circle cx="25" cy="38" r="8" fill="#0a0a0a" />
      <circle className="wm-ball" cx="25" cy="38" r="3.8" fill="#2fdba6" />
      <rect x="37" y="19.5" width="13" height="5" rx="2.5" fill="#0a0a0a" />
      <path className="wm-wave" d="M60 14c2 2.4 2 6.6 0 9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path className="wm-wave" d="M56 10c3.6 4 3.6 13 0 17" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />
      <path className="wm-wave" d="M52 6c5 6 5 19 0 25" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.45" />
    </svg>
  );
}
