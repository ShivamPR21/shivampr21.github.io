import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readKey as readCode, decryptEdition } from '../src/lib/qr-edition.ts';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { sealReading } from '../scripts/seal-reading.mjs';

// Use the PNG codec already installed with qrcode.
const { PNG } = createRequire(import.meta.resolve('qrcode'))('pngjs');
const sample = Buffer.from([0, 255, 1, 13, 10, ...Buffer.from('Synthetic text Δ')]);

async function readKey(png, id) {
  const { data, width, height } = PNG.sync.read(png);
  const decoded = jsQR(new Uint8ClampedArray(data), width, height);
  assert.ok(decoded, 'Expected a scannable QR');
  const prefix = 'IMREAD02:' + id + ':';
  assert.ok(decoded.data.startsWith(prefix));
  const secret = decoded.data.slice(prefix.length);
  assert.ok(/^[a-zA-Z0-9_-]{43}$/.test(secret));
  const expected = await QRCode.toBuffer(decoded.data, { margin: 5, scale: 24, errorCorrectionLevel: 'Q' });
  assert.ok(expected.equals(png));
  assert.equal(await readCode('other-work',decoded.data),null);
  assert.equal(await readCode(id,'https://immortalmachine.co/ashby/#brain/1/guide'),null);
  const key = await readCode(id,decoded.data);
  assert.equal(key.extractable,false);
  assert.deepEqual(key.usages,['decrypt']);
  return key;
}

async function decrypt(bytes, key, id, digest = createHash('sha256').update(bytes).digest('hex')) {
  return Buffer.from(await decryptEdition(id,digest,key,new Uint8Array(bytes).buffer));
}

test('the QR opens the binary envelope using browser-compatible AES-GCM', async () => {
  const id = 'article-7';
  const { ciphertext, png } = await sealReading(id, new Uint8Array(sample));
  assert.ok(Buffer.isBuffer(ciphertext) && Buffer.isBuffer(png));
  assert.equal(ciphertext.subarray(0, 8).toString(), 'IMREAD02');
  assert.equal(ciphertext.length, sample.length + 8 + 12 + 16);
  const key = await readKey(png, id);
  assert.deepEqual(await decrypt(ciphertext, key, id), sample);
  await assert.rejects(decrypt(ciphertext,key,id,'0'.repeat(64)),/Unexpected edition/);
  await assert.rejects(decrypt(ciphertext, key, 'article-8'), { name: 'OperationError' });
  for (const index of [8, 20, ciphertext.length - 1]) {
    const altered = Buffer.from(ciphertext);
    altered[index] ^= 1;
    await assert.rejects(decrypt(altered, key, id), { name: 'OperationError' });
  }
  const again = await sealReading(id, sample);
  assert.ok(!ciphertext.subarray(8, 20).equals(again.ciphertext.subarray(8, 20)));
  await assert.rejects(decrypt(again.ciphertext, key, id), { name: 'OperationError' });
  assert.ok(!png.equals(again.png));
});

test('work IDs obey the exact boundaries and text must be supplied as bytes', async () => {
  for (const id of ['', '1x', 'A', 'a:b', 'a/b', 'a_b', 'a\n', 'a'.repeat(65), null, ['a']]) {
    await assert.rejects(sealReading(id, sample), /work ID/);
  }
  await assert.rejects(sealReading('a', 'test'), TypeError);
  const id = 'a' + '-1'.repeat(31) + 'b';
  const { png, ciphertext } = await sealReading(id, Buffer.alloc(0));
  assert.equal((await decrypt(ciphertext, await readKey(png, id), id)).length, 0);
});

// Run the CLI in a disposable repository so even a failed guard cannot touch real files.
async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'seal-reading-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const repo = join(home, 'repo');
  const cli = join(repo, 'scripts', 'seal-reading.mjs');
  await mkdir(join(repo, 'scripts'), { recursive: true });
  await copyFile(new URL('../scripts/seal-reading.mjs', import.meta.url), cli);
  await symlink(new URL('../node_modules', import.meta.url), join(repo, 'node_modules'), 'dir');
  const input = join(home, 'draft.md');
  const output = join(repo, 'sealed.bin');
  const directory = join(home, 'Documents', 'Immortal Machine', 'Private');
  await writeFile(input, sample);
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], {
    cwd: repo, env: { HOME: home }, encoding: 'utf8',
  });
  return { home, repo, input, output, directory, run };
}

test('the CLI keeps the QR private and refuses either existing destination', async t => {
  const { input, output, directory, run } = await fixture(t);
  const keyPath = join(directory, 'story.png');
  const result = run('story', input, output);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(result.stdout.trim(), 'Created the encrypted reading and private QR key.');
  assert.equal((await stat(directory)).mode & 0o777, 0o700);
  assert.equal((await stat(keyPath)).mode & 0o777, 0o600);
  const sealed = await readFile(output);
  const png = await readFile(keyPath);
  assert.deepEqual(await decrypt(sealed, await readKey(png, 'story'), 'story'), sample);
  for (const args of [['story', input, output + '2'], ['second', input, output]]) {
    const refused = run(...args);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /Refusing to overwrite/);
  }
  assert.ok((await readFile(keyPath)).equals(png));
  assert.ok((await readFile(output)).equals(sealed));
  await assert.rejects(stat(output + '2'), { code: 'ENOENT' });
  await assert.rejects(stat(join(directory, 'second.png')), { code: 'ENOENT' });
});

test('the CLI blocks repository aliases and shared QR directories', async t => {
  const { home, repo, input, output, run } = await fixture(t);
  const alias = join(home, 'alias');
  const shared = join(home, 'shared');
  await symlink(repo, alias, 'dir');
  await writeFile(join(repo, 'draft'), sample);
  await mkdir(shared);
  await chmod(shared, 0o755);
  for (const root of [repo, alias]) {
    for (const args of [['a', join(root, 'draft'), output], ['a', input, output, join(root, 'private')]]) {
      const result = run(...args);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /outside the repository/);
    }
  }
  const result = run('a', input, output, shared);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /0700/);
  await assert.rejects(stat(join(repo, 'private')), { code: 'ENOENT' });
  await assert.rejects(stat(output), { code: 'ENOENT' });
});
