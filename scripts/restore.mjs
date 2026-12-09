import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {portfolioSchema, imageRefs, sniffImage} from '../lib/domain.ts';

const [directory, mode] = process.argv.slice(2);
if (!directory || !['--verify', '--local', '--remote'].includes(mode)) {
  throw Error('사용법: npm run restore -- ../private-backup --verify|--local|--remote');
}
const load = name => JSON.parse(readFileSync(join(directory, name), 'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const snapshot = load('portfolio-backup.json');
assert.equal(snapshot.format, 1);
portfolioSchema.parse(snapshot.data);
assert(Number.isSafeInteger(snapshot.revision) && snapshot.revision >= 0);
assert(snapshot.updatedAt === null || !isNaN(Date.parse(snapshot.updatedAt)));
const manifest = load('media.json');
const files = new Map(manifest.map(item => [item.id, item]));
assert.equal(files.size, manifest.length);
assert.deepEqual([...files.keys()].sort(), snapshot.media.map(item => item.id).sort());
for (const row of snapshot.media) {
  assert.match(row.id, /^[a-z0-9-]+\.(jpg|webp|png)$/);
  const bytes = readFileSync(join(directory, 'media', row.id));
  assert.equal(bytes.length, row.size);
  assert.equal(sniffImage(bytes)?.mime, row.mime);
  assert.equal(hash(bytes), files.get(row.id).sha256);
}
for (const src of imageRefs(snapshot.data)) {
  if (src.startsWith('/media/')) assert(files.has(src.slice(7)), '백업 이미지 누락: ' + src);
}
console.log('검증 완료 · 작품 %d개 · 이미지 %d개 · 리비전 %d', snapshot.data.projects.length, files.size, snapshot.revision);
if (mode === '--verify') process.exit(0);

const config = JSON.parse(readFileSync('wrangler.json', 'utf8'));
const binding = config.d1_databases.find(x => x.binding === 'DB');
if (mode === '--remote') assert(!binding.database_id.startsWith('00000000-'), '실제 D1 ID를 설정하세요.');
const temp = mkdtempSync(join(tmpdir(), 'portfolio-restore-'));
function run(args, allowMissing = false) {
  const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args, '--config', 'wrangler.json', mode], {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024});
  if (result.error) throw result.error;
  if (result.status === 0) return result.stdout;
  const log = result.stdout + result.stderr;
  if (allowMissing && /specified key does not exist|NoSuchKey|key .*does not exist|object does not exist/i.test(log)) return null;
  throw Error(log);
}
const query = sql => JSON.parse(run(['d1','execute','DB','--command',sql,'--json']))[0].results;
const quote = text => "'" + String(text).replaceAll("'", "''") + "'";
try {
  const rows = query('SELECT id,payload,revision,updated_at FROM portfolio_documents');
  const payload = JSON.stringify(snapshot.data);
  const updated = snapshot.updatedAt ?? new Date(0).toISOString();
  if (rows.length) {
    assert.equal(rows.length, 1, '대상 DB에 다른 문서가 있습니다.');
    assert.equal(rows[0].id, 'main');
    assert.deepEqual(JSON.parse(rows[0].payload), snapshot.data, '대상에 다른 작품 데이터가 있습니다. 새 DB를 사용하세요.');
    assert.equal(rows[0].revision, snapshot.revision);
    assert.equal(rows[0].updated_at, updated);
  }
  const existing = query('SELECT id,name,mime,size,created_at FROM portfolio_media ORDER BY id');
  for (const row of existing) assert.deepEqual(row, snapshot.media.find(item => item.id === row.id), '대상에 다른 이미지 정보가 있습니다.');
  const held = new Set(existing.map(row => row.id));
  // Group small SQL statements into bounded imports. A conflicting existing
  // chunk fails the NOT NULL constraint instead of replacing different bytes.
  const file = join(temp, 'images.sql');
  let sql = '';
  const flush = () => {
    if (!sql) return;
    writeFileSync(file, sql, {mode:0o600});
    run(['d1','execute','DB','--file',file,'--yes']);
    sql = '';
  };
  for (const row of snapshot.media) {
    const bytes = readFileSync(join(directory,'media',row.id));
    for (let pos=0;pos<bytes.length;pos+=32768) {
      const hex=bytes.subarray(pos,pos+32768).toString('hex');
      sql += 'INSERT INTO portfolio_image_chunks VALUES ('+quote(row.id)+','+(pos/32768)+",X'"+hex+"') ON CONFLICT(media_id,part) DO UPDATE SET bytes=CASE WHEN bytes=excluded.bytes THEN bytes ELSE NULL END;\n";
      if (sql.length>=4*1024*1024) flush();
    }
  }
  flush();
  // Verify stored bytes before publishing the document.
  let lastId = '', lastPart = -1, digest, seen = 0;
  const finish = () => {
    if (digest) { assert.equal(digest.digest('hex'), files.get(lastId)?.sha256); seen++; }
  };
  for (;;) {
    const page = query('SELECT media_id,part,hex(bytes) AS data FROM portfolio_image_chunks WHERE (media_id,part)>('+quote(lastId)+','+lastPart+') ORDER BY media_id,part LIMIT 16');
    if (!page.length) break;
    for (const row of page) {
      if (row.media_id !== lastId) { finish(); lastId=row.media_id; lastPart=-1; digest=createHash('sha256'); }
      assert.equal(row.part,++lastPart);
      digest.update(Buffer.from(row.data,'hex'));
    }
  }
  finish();
  assert.equal(seen,files.size);
  const statements = snapshot.media.filter(row => !held.has(row.id)).map(row =>
    'INSERT INTO portfolio_media(id,owner_id,name,mime,size,created_at) VALUES (' +
    [row.id,'migration',row.name,row.mime,row.size,row.created_at].map(quote).join(',') + ');');
  if (!rows.length) {
    // Keep each statement well within D1's SQL statement size limit.
    const chars = Array.from(payload);
    const chunks = [];
    for (let n=0; n<chars.length; n+=8000) chunks.push(chars.slice(n,n+8000).join(''));
    statements.push('INSERT INTO portfolio_documents(id,payload,revision,updated_at) VALUES (' +
      ['main',chunks.shift(),snapshot.revision,updated].map(quote).join(',') + ');');
    for (const chunk of chunks) statements.push("UPDATE portfolio_documents SET payload=payload||" + quote(chunk) + " WHERE id='main';");
  }
  if (statements.length) {
    const path = join(temp, 'restore.sql');
    writeFileSync(path, statements.join('\n'), {mode: 0o600});
    run(['d1','execute','DB','--file',path,'--yes']);
  }
  const [doc] = query("SELECT payload,revision FROM portfolio_documents WHERE id='main'");
  assert.deepEqual(JSON.parse(doc.payload), snapshot.data);
  assert.equal(doc.revision,snapshot.revision);
  assert.equal(query('SELECT count(*) AS n FROM portfolio_media')[0].n, files.size);
  console.log('복원 및 재조회 완료 · ' + mode);
} finally { rmSync(temp,{recursive:true,force:true}); }
