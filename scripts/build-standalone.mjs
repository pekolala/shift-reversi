import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outPath = process.argv[2] || path.join(root, 'dist', 'shift-reversi.html');

const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function stripModuleSyntax(code) {
  return code
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^export\s+(?=(const|let|var|function|class|async)\b)/gm, '');
}

const html = read('index.html');
const css = read('styles.css');
const jsBundle = [
  'src/reversiLogic.js',
  'src/shiftEngine.js',
  'src/ai.js',
  'src/audio.js',
  'src/app.js',
]
  .map((f) => `/* === ${f} === */\n${stripModuleSyntax(read(f))}`)
  .join('\n\n');

const standalone = html
  .replace('<link rel="stylesheet" href="./styles.css" />', `<style>\n${css}\n</style>`)
  .replace(
    '<script type="module" src="./src/app.js"></script>',
    `<script>\n(() => {\n${jsBundle}\n})();\n</script>`
  );

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, standalone, 'utf8');
console.log(`Built standalone HTML: ${outPath} (${standalone.length} bytes)`);
