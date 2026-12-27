import { createCipheriv, randomBytes } from 'node:crypto';
import { mkdir, open, readFile, realpath, stat, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import QRCode from 'qrcode';

const format = 'IMREAD02';
const repository = resolve(import.meta.dirname, '..');
const usage = [
  'Usage: node scripts/seal-reading.mjs <id> <input> <ciphertext> [private-directory]',
  'Keep the input outside the repository. The QR image is the only key.',
  'It goes to <id>.png in the private directory (default ~/Documents/Immortal Machine/Private).',
  'Existing outputs are never overwritten.',
].join('\n');

class InputError extends Error {}

function checkId(id) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id)) {
    throw new InputError('Use a lowercase work ID starting with a letter, up to 64 letters, digits or hyphens.');
  }
}

export async function sealReading(id, plaintextBytes) {
  checkId(id);
  if (!(plaintextBytes instanceof Uint8Array)) throw new TypeError('Expected plaintext bytes.');
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const context = `${format}:${id}`;
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(context));
  const ciphertext = Buffer.concat([
    Buffer.from(format), iv, cipher.update(plaintextBytes), cipher.final(), cipher.getAuthTag(),
  ]);
  const png = await QRCode.toBuffer(`${context}:${key.toString('base64url')}`, {
    type: 'png', margin: 5, scale: 24, errorCorrectionLevel: 'Q',
  });
  return { ciphertext, png };
}

function outsideRepository(path) {
  if (path === repository || path.startsWith(repository + sep)) {
    throw new InputError('Keep the input and QR directory outside the repository.');
  }
  return path;
}

// Check every existing ancestor before creating a missing directory through a symlink.
async function ensureOutsideDirectory(path) {
  outsideRepository(path);
  try {
    return outsideRepository(await realpath(path));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await ensureOutsideDirectory(dirname(path));
    await mkdir(path, { mode: 0o700 });
    return outsideRepository(await realpath(path));
  }
}

async function writePair(pngPath, output, { png, ciphertext }) {
  const created = [];
  try {
    for (const [path, bytes, mode] of [[pngPath, png, 0o600], [output, ciphertext, 0o644]]) {
      const file = await open(path, 'wx', mode);
      created.push(path);
      try {
        await file.writeFile(bytes);
        await file.sync();
      } finally {
        await file.close();
      }
    }
  } catch (error) {
    await Promise.allSettled(created.map(path => unlink(path)));
    throw error;
  }
}

async function main(args) {
  if (args.length === 1 && args[0] === '--help') return console.log(usage);
  if (args.length < 3 || args.length > 4 || args.some(arg => !arg)) throw new InputError(usage);
  const [id, input, output, directory = join(homedir(), 'Documents', 'Immortal Machine', 'Private')] = args;
  checkId(id);
  const source = outsideRepository(await realpath(outsideRepository(resolve(input))));
  if (!(await stat(source)).isFile()) throw new InputError('The input must be a regular file.');
  const privateDir = await ensureOutsideDirectory(resolve(directory));
  const info = await stat(privateDir);
  if (!info.isDirectory() || (info.mode & 0o777) !== 0o700 || info.uid !== process.getuid()) {
    throw new InputError('The private directory must belong to you and have mode 0700.');
  }
  const result = await sealReading(id, await readFile(source));
  await writePair(join(privateDir, id + '.png'), resolve(output), result);
  console.log('Created the encrypted reading and private QR key.');
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch(error => {
    if (error instanceof InputError) console.error(error.message);
    else if (error.code === 'EEXIST') console.error('Refusing to overwrite an existing file.');
    else console.error('Could not seal the reading. Check file paths and permissions.');
    process.exitCode = 1;
  });
}
