const fs = require('node:fs');

const MIN_WIDTH = 330;
const MIN_HEIGHT = 310;

function loadWindowState(file, displayService) {
  let saved;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
  const bounds = saved?.bounds;
  if (!bounds || !['x', 'y', 'width', 'height'].every(key => Number.isSafeInteger(bounds[key]))
      || bounds.width < MIN_WIDTH || bounds.height < MIN_HEIGHT) return {};
  const area = displayService.getDisplayMatching(bounds).workArea;
  const width = Math.max(MIN_WIDTH, Math.min(bounds.width, area.width));
  const height = Math.max(MIN_HEIGHT, Math.min(bounds.height, area.height));
  return {
    maximized: saved.maximized === true,
    bounds: {
      x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
      y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)),
      width, height
    }
  };
}

function storeWindowState(file, state) {
  try {
    fs.writeFileSync(file + '.tmp', JSON.stringify(state));
    fs.renameSync(file + '.tmp', file);
  } catch {
    // Window state is optional. The application can still close normally.
  }
}

module.exports = { MIN_WIDTH, MIN_HEIGHT, loadWindowState, storeWindowState };
