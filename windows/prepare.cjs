const fs = require('node:fs');
const path = require('node:path');
const ui = path.join(__dirname, 'ui');
fs.mkdirSync(ui, { recursive: true });
for (const file of ['index.html', 'style.css', 'app.js', 'connection.js', 'lifeshow-logo.png']) {
  fs.copyFileSync(path.join(__dirname, 'renderer', file), path.join(ui, file));
}
for (const file of ['desktop.css', 'desktop-ui.js']) fs.copyFileSync(path.join(__dirname, file), path.join(ui, file));
const html = path.join(ui, 'index.html');
fs.writeFileSync(html, fs.readFileSync(html, 'utf8')
  .replace('</head>', '<link rel="stylesheet" href="desktop.css">\n<script defer src="desktop-ui.js"></script>\n</head>'));
for (const name of ['app.js', 'style.css']) {
  const file = path.join(ui, name);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('(orientation: landscape) and (min-width: 680px)', '(min-width: 720px)'));
}
