import { useEffect, useState } from 'react';
import { formatDuration } from '../lib/format';
import { alertDone } from '../lib/device';

export function RestTimer({
  endsAt,
  total,
  onChange,
  onDone,
}: {
  endsAt: number;
  total: number;
  onChange: (endsAt: number) => void;
  onDone: () => void;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = endsAt - now;
  useEffect(() => {
    if (left <= 0) {
      alertDone();
      onDone();
    }
  }, [left <= 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const pct = Math.max(0, Math.min(1, left / (total * 1000)));
  return (
    <div className="rest">
      <div className="rest-bar" style={{ width: `${pct * 100}%` }} />
      <span className="rest-label">Rest</span>
      <button className="chip" onClick={() => onChange(endsAt - 15000)}>
        −15
      </button>
      <strong className="rest-time">{formatDuration(left)}</strong>
      <button className="chip" onClick={() => onChange(endsAt + 15000)}>
        +15
      </button>
      <button className="chip" onClick={onDone}>
        Skip
      </button>
    </div>
  );
}
