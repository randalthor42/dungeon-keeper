// dk import …

import { createImportService } from '../../io/importService.js';
import { formatReport } from '../../io/report.js';
import { dispatch, needArg } from '../sub.js';
import { readInputFile } from '../input.js';
import { printJson, formatOf } from '../output.js';
import { EXIT } from '../../util/errors.js';

export const name = 'import';
export const summary = 'import characters (CSV), monsters (JSON) or a whole campaign';
export const usage = [
  'dk import characters <file.csv> [--campaign <id>] [--strict] [--dry-run]',
  'dk import monsters <file.json> [--replace] [--dry-run]',
  'dk import campaign <file.json> [--dry-run]',
];
export const booleans = ['replace'];

function finish(io, options, report, noun) {
  if (formatOf(options) === 'json') printJson(io, report);
  else io.out(formatReport(report, noun));
  if (report.strictFailed) {
    io.err('nothing imported because of --strict\n');
    return EXIT.VALIDATION;
  }
  return report.skipped.length ? EXIT.VALIDATION : EXIT.OK;
}

const subs = {
  characters({ positionals, options }, io) {
    const file = needArg(positionals, 'CSV file');
    const report = createImportService(io.ctx).importCharacters(readInputFile(file, io), {
      campaignId: options.campaign,
      strict: Boolean(options.strict),
      dryRun: Boolean(options['dry-run']),
      source: file,
    });
    return finish(io, options, report, 'character');
  },
  monsters({ positionals, options }, io) {
    const file = needArg(positionals, 'JSON file');
    const report = createImportService(io.ctx).importMonsters(readInputFile(file, io), {
      replace: Boolean(options.replace),
      dryRun: Boolean(options['dry-run']),
      source: file,
    });
    return finish(io, options, report, 'monster');
  },
  campaign({ positionals, options }, io) {
    const file = needArg(positionals, 'campaign JSON file');
    const res = createImportService(io.ctx).importCampaign(readInputFile(file, io), { dryRun: Boolean(options['dry-run']), source: file });
    if (formatOf(options) === 'json') {
      printJson(io, res);
      return res.clashes.length ? EXIT.VALIDATION : EXIT.OK;
    }
    const counts = Object.entries(res.counts).map(([k, v]) => `${v} ${k}`).join(', ');
    if (res.dryRun) {
      io.out(`${file}: campaign ${res.campaignId} with ${counts}\n`);
      if (res.clashes.length) {
        io.out(`would be refused, ${res.clashes.length} id(s) already exist:\n`);
        for (const c of res.clashes) io.out(`  ${c}\n`);
        return EXIT.VALIDATION;
      }
      io.out('would import cleanly\n');
      return EXIT.OK;
    }
    io.out(`imported campaign ${res.campaignId} with ${counts}\n`);
    return EXIT.OK;
  },
};

export function run(args, io) {
  return dispatch(name, subs, args, io);
}
