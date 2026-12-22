export type Mode = 'compare' | 'spiral';

interface HeaderProps {
  mode: Mode;
  onMode: (mode: Mode) => void;
  reportReady: boolean;
  onReport: () => void;
}

const MODES: { id: Mode; label: string }[] = [
  { id: 'compare', label: 'Side by side' },
  { id: 'spiral', label: 'Spiral test' },
];

export function Header({ mode, onMode, reportReady, onReport }: HeaderProps) {
  return (
    <header className="header">
      <h1 className="brand">
        <svg viewBox="0 0 92 28" width="92" height="28" aria-hidden="true">
          <path className="brand-raw" d="M2 14l4-9 5 19 5-20 5 19 5-16 5 12 5-8 4 5" />
          <path className="brand-filtered" d="M40 16c10 0 14-6 25-6s14 5 25 5" />
        </svg>
        SteadyHand
      </h1>
      <nav className="tabs" aria-label="Mode">
        {MODES.map((m) => (
          <button key={m.id} type="button" aria-current={mode === m.id ? 'page' : undefined} onClick={() => onMode(m.id)}>
            {m.label}
          </button>
        ))}
        <button
          type="button"
          disabled={!reportReady}
          title={reportReady ? undefined : 'Trace a spiral first'}
          onClick={onReport}
        >
          Report
        </button>
      </nav>
      <p className="header-note">Runs entirely in this browser. Nothing is uploaded.</p>
    </header>
  );
}
