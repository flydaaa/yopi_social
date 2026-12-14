import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dist = join(root, 'dist');

if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/index.html is missing. run npm run build first.');
  process.exit(1);
}

const git = (args, cwd, encoding) =>
  execFileSync('git', args, {
    cwd,
    stdio: encoding ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding,
  });

let origin = '';
try {
  origin = git(['config', 'remote.origin.url'], root, 'utf8').trim();
} catch {
  origin = '';
}
if (!origin) {
  console.error('remote.origin.url is not set. add the github remote first.');
  process.exit(1);
}
const name = 'yopi';
const email = 'yopi@users.noreply.github.com';
const temp = mkdtempSync(join(tmpdir(), 'yopi-pages-'));

try {
  cpSync(dist, temp, { recursive: true });
  writeFileSync(join(temp, '.nojekyll'), '');
  git(['init', '-q'], temp);
  git(['checkout', '-q', '-b', 'gh-pages'], temp);
  git(['add', '-A'], temp);
  git(
    ['-c', `user.name=${name}`, '-c', `user.email=${email}`, 'commit', '-q', '-m', 'publish site build'],
    temp,
  );
  git(['remote', 'add', 'origin', origin], temp);
  git(['push', '-f', 'origin', 'gh-pages'], temp);
  console.log('published dist to the gh-pages branch');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
