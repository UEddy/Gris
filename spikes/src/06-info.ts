// Item 6: what does GET /v1/info return on each node, and can package expiry dates be read
// from the payment contract without a key? Keyless. Run: npm run 06 -- [circuit, default 1.2.0]
import { normalizeCircuitInput } from '@taperelay/client';
import { NODES, probe, report, type Check } from './lib.ts';
import { XLAYER, call, idsFrom, plain } from './chain.ts';
import { assertQuietWindow } from './guard.ts';

// Guard: while the watcher is live, even read-only probes run only in the quiet part of the hour.
assertQuietWindow();

const circuit = normalizeCircuitInput(process.argv[2] ?? '1.2.0');
const checks: Check[] = [];
const infos: Record<string, unknown> = {};
const operatorIds: Record<string, string> = {};

for (const host of NODES) {
  const url = `https://${host}/v1/info`;
  const r = await probe(url);
  let json: any = null;
  try { json = JSON.parse(new TextDecoder().decode(r.body)); } catch { /* not JSON */ }
  infos[host] = json;
  const pay = Array.isArray(json?.pricing?.payments) ? json.pricing.payments.find((p: any) => p?.chain === 'eip155:196') : null;
  if (pay?.operator) operatorIds[host] = String(pay.operator);
  const officialContract = String(pay?.contract ?? '').toLowerCase() === XLAYER.payments.toLowerCase();
  checks.push({ id: `6.${host}.info`, question: '/v1/info answers without a key and names the official payment contract',
    request: `GET ${url}`, response: json ?? { status: r.status }, pass: r.status === 200 && json?.protocol === 'taperelay' && officialContract,
    note: json ? `quota ${json.quota?.storageBytes} bytes, retention ${JSON.stringify(json.retention)}, payments operator ${pay?.operator}, features ${json.features?.length}` : `status ${r.status}` });
}

// Packages and the circuit's holdings, per operator, straight from the payment contract.
const chainReads: Record<string, unknown> = {};
for (const [host, op] of Object.entries(operatorIds)) {
  const ids = await call(XLAYER.payments, 'packageIdsOf(uint64,uint256,uint256)', ['uint256', 'uint256', 'uint256'], [BigInt(op), 0n, 100n], []);
  const pkgIds = ids.ok && ids.raw ? idsFrom(ids.raw).ids : [];
  const packages = [];
  for (const id of pkgIds) {
    const p = await call(XLAYER.payments, 'getPackage(uint64)', ['uint256'], [id], ['uint', 'uint', 'uint', 'bool', 'uint', 'address']);
    packages.push({ id: id.toString(), operatorId: p.values?.[0], quotaBytes: p.values?.[1], durationSeconds: p.values?.[2], active: p.values?.[3], price: p.values?.[4], token: p.values?.[5] });
  }
  const quota = await call(XLAYER.payments, 'quotaOf(uint64,string)', ['uint256', 'string'], [BigInt(op), circuit], ['uint', 'uint']);
  const holdings = await call(XLAYER.payments, 'holdingsOf(uint64,string)', ['uint256', 'string'], [BigInt(op), circuit], []);
  chainReads[host] = plain({ operatorId: op, packages, quotaOf: quota.values, holdingsRaw: holdings.raw, holdingsError: holdings.error });
  checks.push({ id: `6.${host}.packages`, question: 'package list readable from the payment contract without a key',
    request: `eth_call ${XLAYER.payments} packageIdsOf(${op},0,100) + getPackage(id)`, response: plain(packages), pass: ids.ok && packages.length > 0,
    note: `${packages.length} package(s): ${packages.map((p) => `#${p.id}`).join(', ')}` });
  checks.push({ id: `6.${host}.expiry`, question: `paid space and earliest expiry for ${circuit} readable (quotaOf)`,
    request: `eth_call ${XLAYER.payments} quotaOf(${op},"${circuit}")`, response: plain(quota.values ?? quota.error), pass: quota.ok,
    note: quota.ok ? `paidBytes ${quota.values?.[0]}, nextExpiry ${quota.values?.[1]} (Unix seconds, 0 = no package)` : String(quota.error) });
  checks.push({ id: `6.${host}.holdings`, question: `per-package expiry list for ${circuit} readable (holdingsOf)`,
    request: `eth_call ${XLAYER.payments} holdingsOf(${op},"${circuit}")`, response: holdings.raw ?? holdings.error, pass: holdings.ok });
}

report('06-info', checks, { circuit, operatorIds, infos, chainReads });
