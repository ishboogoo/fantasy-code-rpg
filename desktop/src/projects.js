'use strict';
// Parents come only from the OS picker or this user's Projects directory.
// A renderer may supply one leaf name. It never supplies the path to open.
const fs = require('node:fs');
const path = require('node:path');
const { tooBroad } = require('./folders');

function validName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 80 &&
    name === name.trim() && !name.startsWith('.') && !name.endsWith('.') &&
    !/[<>:"/\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name) &&
    !/^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³]) *(?:\.|$)/i.test(name);
}

function available(dir) {
  try { return path.isAbsolute(dir) && fs.statSync(dir).isDirectory(); } catch { return false; }
}

function inspect(dir, limits) {
  if (!available(dir)) return { error: 'gone' };
  try {
    const real = fs.realpathSync(dir);
    if (tooBroad(dir, limits) || tooBroad(real, limits)) return { error: 'broad' };
    return { real };
  } catch { return { error: 'gone' }; }
}

// Refuse even a dangling link. An unreadable path is never evidence of absence.
function exists(file) {
  try { fs.lstatSync(file); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; }
}

function proposal(parent, name, limits) {
  if (!validName(name)) return { error: 'invalidName' };
  if (!available(parent)) return { error: 'noParent' };
  try {
    const real = fs.realpathSync(parent);
    const dir = path.join(real, name);
    if (tooBroad(path.join(parent, name), limits) || tooBroad(dir, limits)) return { error: 'broad' };
    if (exists(dir)) return { error: 'taken' };
    for (let p = real; ; p = path.dirname(p)) {
      if (/^\.(git|fcrpg)$/i.test(path.basename(p)) || exists(path.join(p, '.git')) ||
          exists(path.join(p, '.fcrpg')) || (exists(path.join(p, 'HEAD')) && exists(path.join(p, 'objects')))) {
        return { error: 'nested' };
      }
      if (path.dirname(p) === p) break;
    }
    return { dir };
  } catch { return { error: 'noParent' }; }
}

function create(parent, name, approved, limits) {
  const plan = proposal(parent, name, limits);
  if (plan.error) return plan;
  if (plan.dir !== approved) return { error: 'noParent' };
  try {
    fs.mkdirSync(plan.dir); // One new folder. No recursive creation, merging or overwriting.
    return plan;
  } catch (e) { return { error: e.code === 'EEXIST' ? 'taken' : 'noParent' }; }
}

module.exports = { available, create, inspect, proposal, validName };
