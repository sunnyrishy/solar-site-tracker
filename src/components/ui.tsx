import { idx } from '../lib/format';
import { STATUS_LABEL, statusOf, type Status } from '../lib/metrics';

/** A small index readout. The marker shape changes with status so colour is never the only signal. */
export function Chip({ value, status }: { value: number | null; status?: Status }) {
  const s = status ?? statusOf(value);
  return (
    <span className={`chip chip-${s}`} title={STATUS_LABEL[s]}>
      <i aria-hidden="true" />
      {idx(value)}
    </span>
  );
}

export function Section({
  id,
  title,
  blurb,
  actions,
  children,
}: {
  id: string;
  title: string;
  blurb?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="section" id={id} aria-labelledby={`${id}-title`}>
      <div className="section-head">
        <div>
          <h2 id={`${id}-title`}>{title}</h2>
          {blurb && <p>{blurb}</p>}
        </div>
        {actions && <div className="section-actions">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
