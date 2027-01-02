// The tool commands (shared/commands.js): the line the workspace builds is
// the line the Run workflow accepts, and nothing else is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

import { COMMANDS, line, parse, split } from '../shared/commands.js';

test('every command is whole: named once, and runs a script that exists or a build', () => {
  const names = COMMANDS.map((c) => c.words.join(' '));
  assert.equal(new Set(names).size, names.length);
  for (const c of COMMANDS) {
    assert.ok(c.title && typeof c.summary({}, false) === 'string', names[COMMANDS.indexOf(c)]);
    if (c.runs === 'linux') {
      const [script] = c.argv(Object.fromEntries(Object.entries(c.fields).map(([n, f]) => [n, f.default ?? 'x'])), false);
      assert.ok(/^scripts\/[a-z0-9-]+\.mjs$/.test(script) && existsSync(script), `${c.words.join(' ')} runs ${script}`);
    } else {
      assert.ok(['android-apk', 'android-play', 'ios-testflight', 'desktop'].includes(c.build({}, false).build));
    }
  }
});

test('a line built for a command is read back as the same command', () => {
  const bundle = COMMANDS.find((c) => c.words.join(' ') === 'google build bundle');
  const text = line(bundle, { track: 'alpha', notes: 'Fixes "quotes" and spaces' }, true, 'ab12c');
  assert.equal(text, 'google build bundle --track alpha --notes "Fixes \\"quotes\\" and spaces" --apply #run ab12c');
  const back = parse(text);
  assert.equal(back.command, bundle);
  assert.deepEqual(back.values, { track: 'alpha', notes: 'Fixes "quotes" and spaces' });
  assert.equal(back.apply, true);
  assert.equal(back.run, 'ab12c');
  assert.deepEqual(bundle.build(back.values, back.apply), { build: 'android-play', track: 'alpha', notes: 'Fixes "quotes" and spaces', upload: true });
  // A default is left out of the line and filled in again.
  assert.equal(line(bundle, { track: 'internal' }, false), 'google build bundle');
  assert.equal(parse('google build bundle').values.track, 'internal');
  assert.deepEqual(split("a 'b c' d\\ e"), { words: ['a', 'b c', 'd e'], run: null });
});

test('anything not in a command\'s description stops the line', () => {
  for (const [text, says] of [
    ['', /No command given/],
    ['database drop', /is not a command\. Commands: database migrations/],
    ['database', /Did you mean: database migrations/],
    ['database grant --role owner', /--email is needed/],
    ['database grant --email a@b.co --role king', /not one of owner, admin, editor, member/],
    ['desktop build --fast', /has no --fast/],
    ['google build apk --apply', /changes nothing/],
    ['database migrations now', /stands alone/],
    ['google build bundle --notes "open', /not closed/]
  ]) {
    assert.throws(() => parse(text), says, text);
  }
});

test('scripts/run.mjs checks a line before anything runs', () => {
  assert.match(execFileSync(process.execPath, ['scripts/run.mjs', 'plan', 'database migrations'], { encoding: 'utf8' }), /Database · migrations \(check only\)\n {2}runs on linux, with CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID/);
  const refused = spawnSync(process.execPath, ['scripts/run.mjs', 'database migrations; rm -rf /'], { encoding: 'utf8' });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /is not a command/);
  // Without its secrets a command does not start.
  const bare = spawnSync(process.execPath, ['scripts/run.mjs', 'database migrations'], { encoding: 'utf8', env: { PATH: process.env.PATH } });
  assert.equal(bare.status, 1);
  assert.match(bare.stderr, /CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID not set/);
});
