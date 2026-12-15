// ビルド済みの dist/ を gh-pages ブランチに置いて公開する（npm run deploy）。履歴は持たず、毎回 1 コミットで置き換える。
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const url = git(['remote', 'get-url', 'origin']);
const name = git(['config', 'user.name']);
const email = git(['config', 'user.email']);
const rev = git(['rev-parse', '--short', 'HEAD']);
writeFileSync('dist/.nojekyll', '');
rmSync('dist/.git', { recursive: true, force: true });
git(['init', '-q', '-b', 'gh-pages'], 'dist');
git(['config', 'core.autocrlf', 'false'], 'dist');
git(['add', '-A'], 'dist');
git(['-c', `user.name=${name}`, '-c', `user.email=${email}`, 'commit', '-q', '-m', `公開 ${rev}`], 'dist');
git(['push', '-q', '--force', url, 'gh-pages'], 'dist');
rmSync('dist/.git', { recursive: true, force: true });
console.log(`gh-pages に置いた（${rev}）`);
