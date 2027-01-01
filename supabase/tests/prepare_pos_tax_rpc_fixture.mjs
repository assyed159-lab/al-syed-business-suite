import fs from 'node:fs';
import path from 'node:path';

const functions = [
  { name: 'commit_pos_sale', source: 'supabase/migrations/202612200002_cloud_pos_voucher_loyalty_invoice.sql' },
  { name: 'commit_sales_return', source: 'supabase/migrations/202612200010_atomic_sales_returns.sql' },
  { name: 'commit_sales_exchange', source: 'supabase/migrations/202612210002_harden_exchange_balance.sql' },
];

const extracted = functions.map(({ name, source }) => {
  const sql = fs.readFileSync(source, 'utf8');
  const pattern = new RegExp('create\\s+or\\s+replace\\s+function\\s+public\\.' + name + '\\s*\\(', 'i');
  const match = pattern.exec(sql);
  if (!match) throw new Error('Could not find canonical ' + name + ' definition in ' + source);

  const endMarker = '\n$function$;';
  const end = sql.indexOf(endMarker, match.index);
  if (end < 0) throw new Error('Could not find end marker for ' + name + ' in ' + source);

  const definition = sql.slice(match.index, end + endMarker.length).trim();
  for (const required of ['language plpgsql', 'security definer', 'set search_path to']) {
    if (!definition.toLowerCase().includes(required)) {
      throw new Error(name + ' definition is missing required clause: ' + required);
    }
  }
  return '-- Canonical source: ' + source + '\n' + definition + '\n';
});

const output = path.join('supabase', 'tests', '.generated_pos_tax_rpc_functions.sql');
fs.writeFileSync(output, '-- Generated from canonical pre-tax RPC definitions. Do not edit.\n\n' + extracted.join('\n') + '\n');
console.log('Prepared ' + functions.length + ' canonical RPC definitions in ' + output);
