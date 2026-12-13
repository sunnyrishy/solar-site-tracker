import { useState } from 'react';
import type { Report } from '../lib/report';

export function ReportActions({ report, week }: { report: Report; week: number }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(report.markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard can be blocked in some embeds, the download button still works */
    }
  }

  function download() {
    const blob = new Blob([report.markdown], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `weekly-report-week-${week}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="actions">
      <button type="button" className="btn" onClick={copy}>
        {copied ? 'Copied' : 'Copy as Markdown'}
      </button>
      <button type="button" className="btn" onClick={download}>
        Download .md
      </button>
    </div>
  );
}

export default function ReportPanel({ report }: { report: Report }) {
  return (
    <article className="report">
      <header>
        <h3>{report.title}</h3>
        <p className="faint">{report.subtitle}</p>
      </header>
      {report.sections.map((sec) => (
        <section key={sec.heading}>
          <h4>{sec.heading}</h4>
          {sec.paragraphs?.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          {sec.bullets && (
            <ul>
              {sec.bullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p className="faint report-foot">
        Written by a script from the project database. Move the week slider and the report rewrites itself.
      </p>
    </article>
  );
}
