/**
 * Security loop round 9 (judge finding): when the netlify CLI output cannot be
 * parsed, run_deploy recovers the deploy id by matching today's deploy TITLE
 * in listSiteDeploys. The title is attacker-settable by anyone holding the
 * Netlify token, and the 10-minute bound used BSD `date -v`, which fails in
 * the Linux container (empty cutoff → every matching deploy qualified). The
 * recovered id was then printed as PUBLISH-RESULT and recorded on the Mac as
 * known-good.
 *
 * Now: the bound is the time this attempt started its CLI (a plain `date -u`,
 * no GNU/BSD arithmetic), a missing bound fails the deploy, and a
 * title-recovered id is never printed as a PUBLISH-RESULT line.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(import.meta.dir, '..', '..');
const src = readFileSync(join(ROOT, 'scripts', 'daily-automated.sh'), 'utf8');
const body = src.slice(src.indexOf('PARSE-OR-FAIL FALLBACK'), src.indexOf('print_publish_result() {'));

describe('deploy id recovery by title', () => {
  // 2026-11 (O2 step 1): the bound is the moment this attempt started its CLI,
  // not "10 minutes before the lookup" — the lookup runs after the 15-minute
  // watchdog, so the old window could never contain the CLI's own deploy.
  // Same rule as before: a bound that is not a well-formed timestamp fails the
  // deploy, and the filter cannot be reached without one.
  test('the bound is the CLI start time, validated; an empty bound fails closed', () => {
    expect(body).toMatch(/if \[\[ ! "\$deploy_started" =~ \^\[0-9\]\{4\}[\s\S]{0,400}return 1/);
    const validated = body.indexOf('if [[ ! "$deploy_started" =~');
    const lookup = body.indexOf('netlify api listSiteDeploys');
    expect(validated).toBeGreaterThan(-1);
    expect(lookup).toBeGreaterThan(validated);
    expect(body).toMatch(/--arg since "\$\{deploy_started:0:19\}"/);
    expect(body).toMatch(/select\(\.title == \$msg and \(\(\.created_at \/\/ ""\)\[0:19\] >= \$since\)\)/);
    // No relative-date arithmetic left (GNU -d / BSD -v differ; neither is needed).
    expect(body).not.toMatch(/date -u -(d|v)/);
  });

  test('the start time is captured before the CLI starts, once per attempt', () => {
    const fn = src.slice(src.indexOf('for attempt in 1 2; do'), src.indexOf('PARSE-OR-FAIL FALLBACK'));
    const captured = fn.indexOf('deploy_started=$(date -u +%Y-%m-%dT%H:%M:%SZ');
    expect(captured).toBeGreaterThan(-1);
    expect(fn.indexOf('netlify deploy --prod')).toBeGreaterThan(captured);
    expect(fn).toContain('--message "$deploy_msg"');
  });

  test('the start time is actually computable in this environment (the container is Linux)', () => {
    const r = Bun.spawnSync(['bash', '-c', 'date -u +%Y-%m-%dT%H:%M:%SZ']);
    expect(r.stdout.toString().trim()).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });

  test('a title-recovered deploy id is flagged and never printed as PUBLISH-RESULT', () => {
    expect(body).toContain('deploy_id_recovered=1');
    expect(body).toMatch(/if \[\[ \$deploy_id_recovered -eq 1 \]\]; then\s+log_error[^\n]*recovered by title match[\s\S]{0,300}else\s+print_publish_result "\$DEPLOY_ID"/);
    expect(src).toMatch(/local DEPLOY_ID deploy_id_recovered=0/);
  });
});
