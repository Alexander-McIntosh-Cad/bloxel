const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'www');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (entry.includes('.backup') || entry === 'dev_settings.js') continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.copyFileSync(src, dest);
  }
}

fs.copyFileSync(path.join(root, 'index.html'), path.join(outDir, 'index.html'));
copyRecursive(path.join(root, 'css'), path.join(outDir, 'css'));
copyRecursive(path.join(root, 'js'), path.join(outDir, 'js'));
if (fs.existsSync(path.join(root, 'assets'))) {
  copyRecursive(path.join(root, 'assets'), path.join(outDir, 'assets'));
}

console.log('Built www/ bundle for Capacitor.');
