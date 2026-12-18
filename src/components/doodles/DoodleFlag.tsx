/** Tiny pennant on a stick, drawn with an uneven hand: marks a day that has a deadline. */
export function DoodleFlag({ className }: { className?: string }) {
  return (
    <svg
      data-testid="doodle-flag"
      aria-hidden
      viewBox="0 0 12 14"
      width={11}
      height={13}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M2.6 12.8 C2.5 9.4 2.7 5.6 2.6 1.4" />
      <path d="M2.8 1.8 C5.4 1 8 2.9 10.4 2.3 C9.5 3.6 9.3 4.6 10.2 6 C7.6 6.7 5.2 5.1 2.9 6" fill="currentColor" fillOpacity={0.25} />
    </svg>
  );
}
