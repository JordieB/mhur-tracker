// Run with node --test tests/backup-roundtrip.test.cjs. No Electron or game needed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const source = fs.readFileSync(path.join(__dirname, '..', 'app', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const lines = source.split('\n');

// The renderer is a single script. Load its backup handler and helpers in isolation.
function indexOfLine(prefix) {
  const matches = lines.flatMap((line,i) => line.startsWith(prefix) ? [i] : []);
  assert.equal(matches.length, 1, 'Expected a single line starting with ' + prefix);
  return matches[0];
}
function block(start, end) {
  const first = indexOfLine(start), last = indexOfLine(end);
  assert(first < last);
  return lines.slice(first,last).join('\n');
}
const renderer = [
  'const ROSTER=[];',
  ...['const ROLES=', 'const modeName=', 'let S=', 'const all=', 'const byId=',
    'const valid=', 'const norm=', 'const okImg=', 'function newId()',
    'const pad2=', 'const stamp=', 'const today=', 'const intOrNull=', 'const dupe='].map(prefix => lines[indexOfLine(prefix)]),
  block("$('#bakBtn').onclick=", 'function parseCsv('),
  block('function importBackup(', "$('#impBtn').onclick="),
  block('function validMinutes(', 'function averageKOs('),
  block('function start(char)', 'function presence('),
  block('function advance(f,v,i,now)', 'function finalAssists('),
  block('function matchTrace(', 'function showReviewGraph('),
  'globalThis.harness={S, importBackup, validMinutes, validTrace, start, observe, finish, matchTrace};'
].join('\n');
function createContext() {
  const button = {};
  let saved;
  const context = vm.createContext({
    $: id => {assert.equal(id, '#bakBtn'); return button;},
    toast: () => {},
    API: {saveFile: async value => { saved = value; return null; }}
  }, {codeGeneration:{strings:false,wasm:false}});
  vm.runInContext(renderer, context, {filename:'backup-renderer.js', timeout:1000});
  return {h: context.harness, exportBackup: async () => {
    await button.onclick();
    assert(saved && typeof saved.data === 'string');
    return JSON.parse(saved.data);
  }};
}
const clone = x => JSON.parse(JSON.stringify(x));
const makeMatch = h => {
  const match = {
    id:'synthetic-001', char:'synthetic-character', mode:'Ranked',
    win:true, kos:3, dmg:1450, rec:127, secs:241, est:false,
    at:Date.parse('2025-02-01T09:00:00Z'), shots:0, build:null, koAssists:2
  };
  const run = {
    char:match.char, fields:[{value:1450},{value:3},{value:2}],
    minutes:[[0,null,0,0],[1,200,1,null],[2,700,1,1],[3,1100,2,2],[4,1450,3,2]],
    initial:[[0,0,0],[0,1,0],[0,2,0]],
    changes:[[51,0,200],[53,1,1],[99,0,700],[104,2,1],[151,0,1100],[158,1,2],[171,2,2],[232,0,1450],[233,1,3]],
    deaths:1, revives:1
  };
  match.performance = clone(h.finish(run, match));
  return match;
};
async function makeBackup() {
  const {h, exportBackup} = createContext();
  const match = makeMatch(h);
  h.S.matches = [match];
  const backup = await exportBackup();
  assert.deepEqual(backup.matches[0], match);
  assert.equal(h.validMinutes(match.performance.minutes,match.dmg,match.kos,match.koAssists),true);
  assert.equal(h.validTrace(h.matchTrace(match),match.dmg,match.kos),true);
  return {backup,match};
}

test('export includes a valid timeline and KO assists', async () => {
  const {backup,match} = await makeBackup();
  assert.deepEqual(backup.matches[0].performance,match.performance);
  assert.equal(backup.matches[0].koAssists,2);
});
test('backup round trip preserves the entire match, including its performance timeline', async () => {
  const {backup,match}=await makeBackup();
  const {h}=createContext();
  const restored=clone(h.importBackup(backup));
  assert.equal(restored.ms.length,1);
  assert.equal(restored.skipped,0);
  assert.deepEqual(restored.ms[0],match);
});
test('backup round trip preserves KO assists without a timeline', async () => {
  const {backup}=await makeBackup();
  delete backup.matches[0].performance;
  const {h}=createContext();
  const restored=clone(h.importBackup(backup));
  assert.equal(restored.ms[0].koAssists,2);
});
