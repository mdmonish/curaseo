export type ScoreBand = "good" | "fair" | "poor";

/** 80–100 good, 50–79 fair, 0–49 poor. */
export function scoreBand(value: number): ScoreBand {
  return value >= 80 ? "good" : value >= 50 ? "fair" : "poor";
}

const BAND_LABEL: Record<ScoreBand, string> = { good: "Good", fair: "Fair", poor: "Poor" };

/** Colour-coded score chip for tables and lists. The band is also spoken to screen readers. */
export function ScoreBadge({ value }: { value: number | null | undefined }) {
  if (value == null) return <span className="muted">–</span>;
  const band = scoreBand(value);
  return (
    <span className={`score-badge score-${band}`} title={`${BAND_LABEL[band]} (${value}/100)`}>
      {value}
      <span className="sr-only"> out of 100, {BAND_LABEL[band].toLowerCase()}</span>
    </span>
  );
}

/** Large colour-coded number for score cards. */
export function ScoreNumber({ value }: { value: number | null | undefined }) {
  if (value == null) return <div className="value">–</div>;
  const band = scoreBand(value);
  return (
    <div className="score-line">
      <span className={`value score-text-${band}`}>{value}</span>
      <span className="muted"> / 100</span>
      <span className={`score-tag score-${band}`}>{BAND_LABEL[band]}</span>
    </div>
  );
}
