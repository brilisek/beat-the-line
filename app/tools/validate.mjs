#!/usr/bin/env node
// Checks data files against schema/btl-v1.schema.json, plus rules a schema can't express.
import fs from 'node:fs';
import Ajv from 'ajv';
const schema = JSON.parse(fs.readFileSync(new URL('../schema/btl-v1.schema.json', import.meta.url)));
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);
let bad = 0;
for (const f of process.argv.slice(2)) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  const errs = [];
  if (!validate(d)) errs.push(...validate.errors.map(e => `${e.instancePath} ${e.message}`));
  const T = d.teams || {};
  for (const g of d.games || []) {
    for (const c of [g.away, g.home]) if (!T[c]) errs.push(`${g.id}: unknown team ${c}`);
    if (![g.away, g.home].includes(g.model.spreadPick.team)) errs.push(`${g.id}: pick team not in game`);
    const pc = g.model.spreadPick.team === g.home ? g.model.coverHome : 100 - g.model.coverHome;
    if (Math.abs(pc - g.model.spreadPick.chance) > 0.2) errs.push(`${g.id}: pick chance ${g.model.spreadPick.chance} disagrees with coverHome ${g.model.coverHome}`);
    if (Math.abs(g.model.margin) > 60) errs.push(`${g.id}: margin ${g.model.margin} looks wrong`);
  }
  for (const r of d.results || []) for (const c of [r.away, r.home]) if (!T[c]) errs.push(`${r.id}: unknown team ${c}`);
  const ids = [...(d.games || []), ...(d.results || []), ...(d.props || [])].map(x => x.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) errs.push(`duplicate ids: ${[...new Set(dup)].slice(0, 5).join(', ')}`);
  console.log(errs.length ? `✗ ${f}\n  ` + errs.slice(0, 20).join('\n  ') : `✓ ${f}`);
  bad += errs.length;
}
process.exit(bad ? 1 : 0);
