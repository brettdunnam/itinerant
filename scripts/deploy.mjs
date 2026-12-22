import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');

if (!fs.existsSync(distDir)) {
  console.error('dist/ not found. Run npm run build first.');
  process.exit(1);
}

// Prevent GitHub Pages from running Jekyll
fs.writeFileSync(path.join(distDir, '.nojekyll'), '');

const remoteUrl = execFileSync('git', ['remote', 'get-url', 'origin'], {
  cwd: root,
  encoding: 'utf8',
}).trim();

const git = (args) =>
  execFileSync('git', args, { cwd: distDir, stdio: 'inherit' });

const gitDir = path.join(distDir, '.git');
if (fs.existsSync(gitDir)) {
  fs.rmSync(gitDir, { recursive: true, force: true });
}

git(['init', '-b', 'gh-pages']);
git(['add', '-A']);
git(['commit', '-m', 'Deploy Itinerant to GitHub Pages']);
git(['remote', 'add', 'origin', remoteUrl]);
git(['push', '-f', 'origin', 'gh-pages']);

fs.rmSync(gitDir, { recursive: true, force: true });
console.log('Deployed to gh-pages branch.');
