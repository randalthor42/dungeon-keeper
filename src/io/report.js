// Import reports: what was imported, skipped and why, row by row.

export function createReport(source) {
  return {
    source,
    imported: [],
    skipped: [],
    warnings: [],
    dryRun: false,
  };
}

export function addRowError(report, line, problems) {
  report.skipped.push({ line, problems: problems.map((p) => (typeof p === 'string' ? { path: '', message: p } : p)) });
}

export function reportOk(report) {
  return report.skipped.length === 0;
}

/** Text version for the CLI. */
export function formatReport(report, noun = 'row') {
  const lines = [];
  const verb = report.dryRun ? 'would import' : 'imported';
  lines.push(`${report.source}: ${verb} ${report.imported.length} ${noun}${report.imported.length === 1 ? '' : 's'}, skipped ${report.skipped.length}`);
  for (const s of report.skipped) {
    for (const p of s.problems) lines.push(`  line ${s.line}: ${p.path ? `${p.path}: ` : ''}${p.message}`);
  }
  for (const w of report.warnings) lines.push(`  warning: ${w}`);
  return `${lines.join('\n')}\n`;
}
