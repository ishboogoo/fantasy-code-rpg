// The guild pane. It draws what the game wrote in its feed folder, and does nothing else: no network, no
// programs, no writing. `claude plugin validate` lists every call it makes.

const PANE = 'fcrpg-guild'
const LOOK_EVERY = 2000 // milliseconds between looks at the feed
const FRESH = 15000 // the game touches its file every 2 seconds, so an older one means the game has stopped
const MOST_GUILDS = 3

const WORDS = {
  en: { asleep: 'The game isn’t running.', wake: 'Start Fantasy Code RPG and your guild appears here.', about: 'Show or hide your Fantasy Code RPG guild' },
  ja: { asleep: 'ゲームは起動していません。', wake: 'Fantasy Code RPG を起動すると、ここにギルドが表示されます。', about: 'Fantasy Code RPG のギルドを表示・非表示' },
}
const TONES = { ask: 'warning', busy: 'suggestion', bad: 'error', ok: undefined }

let isOpen = false
let isAwake = false
let lang = 'en'
let guilds = []
let seen = ''

const text = (v, most = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').slice(0, most) : '')
const number = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
const list = (v, most) => (Array.isArray(v) ? v.slice(0, most) : [])

function bar(now, max, cells) {
  const full = max > 0 ? Math.min(cells, Math.ceil((now / max) * cells)) : 0
  return '█'.repeat(full) + '░'.repeat(cells - full)
}

/** A hero's sprite as SVG, built only from numbers and colours, so nothing else can ride in on it. */
function sprite(art) {
  if (!art || !Array.isArray(art.paths)) return null
  const w = number(art.w), h = number(art.h)
  const paths = art.paths.filter((p) => Array.isArray(p) && /^#[0-9a-f]{6}$/i.test(p[0]) && /^[Mhvz0-9 -]+$/.test(p[1]))
  if (!w || !h || !paths.length) return null
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">`
    + paths.map((p) => `<path fill="${p[0]}" d="${p[1]}"/>`).join('') + '</svg>'
}

/** Follow old games directly even after the upgrading game has closed. Only
 * readers loaded before the upgrade need the temporary old- copies. */
async function look($) {
  const found = []
  try {
    const { feed, legacy } = JSON.parse(await $.fs.read(`${$.plugin.root}/feed.json`))
    const now = await $.clock.now()
    const folders = [feed, ...list(legacy, MOST_GUILDS).filter((d) => typeof d === 'string' &&
      /^(?:[A-Za-z]:)?\/[^/].*\/pane$/.test(d) && !d.includes('\\') && !d.split('/').includes('..'))]
    for (const dir of new Set(folders)) {
      if (found.length >= MOST_GUILDS) break
      try {
        const older = dir.endsWith('/pane')
        const files = (await $.fs.list(dir))
          .filter((f) => f.kind === 'file' && !f.name.startsWith('old-') && f.name.endsWith('.json') && now - f.mtimeMs < FRESH)
          .filter((f) => !older || /^[1-9]\d*-[a-z0-9]{8,10}\.json$/.test(f.name))
          .sort((a, b) => a.name.localeCompare(b.name)).slice(0, MOST_GUILDS - found.length)
        for (const f of files) {
          try { found.push(await $.fs.read(`${dir}/${f.name}`)) } catch { /* the game closed just now */ }
        }
      } catch { /* one closed profile must not hide another guild */ }
    }
  } catch { /* the pane was removed */ }
  const now = found.join('\n')
  if (now === seen) return false
  seen = now
  guilds = found.flatMap((t) => { try { return [JSON.parse(t)] } catch { return [] } }).filter((g) => g && g.v === 1)
  if (guilds.length) lang = guilds[0].lang === 'ja' ? 'ja' : 'en'
  return true
}

/** Start looking, and bring back a pane the player left open. Only where something can draw it. */
async function wake($) {
  if (isAwake) return
  isAwake = true
  $.clock.every(LOOK_EVERY, async () => {
    if (isOpen && (await look($))) $.ui.invalidate('ui.render')
  })
  if (!isOpen && (await $.store.get('open')) === true) await show($)
}

async function show($) {
  isOpen = true
  await look($)
  await $.ui.open({ id: PANE, title: 'Guild' })
}

export function register(on) {
  on('session.start', async ($, e, next) => {
    if ((await $.store.get('lang')) === 'ja') lang = 'ja'
    // A terminal draws from the start. The desktop app and VS Code attach a moment later (session.attach).
    // Heroes and other runs with nobody watching do neither, so they get no pane and no timer.
    if (e.isInteractive) await wake($)
    await $.command.register({ name: 'guild', description: WORDS[lang].about, immediate: true })
    return next(e)
  })

  on('session.attach', async ($, e, next) => {
    const done = await next(e)
    await wake($)
    return done
  })

  on('command.run', { command: 'guild' }, async ($) => {
    const wasOpen = isOpen
    await wake($)
    if (wasOpen) {
      isOpen = false
      await $.ui.close({ id: PANE })
    } else if (!isOpen) await show($)
    await $.store.set('open', isOpen)
    await $.store.set('lang', lang)
    return {}
  })

  on('ui.close', { id: PANE }, async ($, e, next) => {
    // Closed with its own X: stay closed next time, too.
    if (e.origin.kind === 'person') {
      isOpen = false
      await $.store.set('open', false)
    }
    return next(e)
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PANE) return next(e)
    const { Box, Text, Svg } = $.ui.resolve(e)
    const words = WORDS[lang]
    const line = (children, props = {}) => Text({ wrap: 'truncate-end', ...props, children: [children] })
    const gap = () => Text({ children: [' '] })
    const column = (children, props = {}) => Box({ flexDirection: 'column', ...props, children })

    if (!guilds.length) {
      return column([Text({ children: [words.asleep] }), Text({ dimColor: true, children: [words.wake] })])
    }

    const cells = Math.max(6, Math.min(16, Math.floor((e.props.bodyColumns || 40) / 3)))
    const pictures = e.surface === 'desktop' || e.surface === 'vscode'

    const hero = (h) => {
      const mp = list(h.mp, 2).map(number)
      const lines = column([
        Box({ flexDirection: 'row', columnGap: 2, children: [
          Text({ bold: true, children: [text(h.name, 40)] }),
          Text({ ...(TONES[h.tone] ? { color: TONES[h.tone] } : { dimColor: true }), children: [text(h.doing, 60)] }),
        ] }),
        line(text(h.rank, 80), { dimColor: true }),
        ...(mp.length === 2 && mp[1] ? [line(`MP ${bar(mp[0], mp[1], cells)} ${mp[0]}/${mp[1]}`, { dimColor: true })] : []),
      ])
      const art = pictures ? sprite(h.art) : null
      if (!art) return lines
      return Box({ flexDirection: 'row', columnGap: 2, alignItems: 'center', children: [Svg({ source: art, alt: text(h.name, 40) || ' ' }), lines] })
    }

    const guild = (g) => {
      const needs = list(g.needs, 8)
      const out = []
      if (guilds.length > 1) out.push(line(text(g.guild, 60), { dimColor: true }))
      if (g.battle) {
        const hp = number(g.battle.hp), max = number(g.battle.max)
        out.push(line(`⚔ ${text(g.battle.name, 120)}`, { bold: true }))
        if (max) out.push(line(`HP ${bar(hp, max, cells)} ${hp}/${max}`, { color: 'error' }))
        out.push(gap())
      }
      out.push(line(text(g.needsTitle, 80), needs.length ? { bold: true, color: 'warning' } : { dimColor: true }))
      for (const n of needs) out.push(Text({ children: [`▸ ${text(n)}`] }))
      out.push(gap())
      for (const h of list(g.heroes, 8)) out.push(hero(h))
      if (g.note) out.push(Text({ dimColor: true, children: [text(g.note)] }))
      return column(out)
    }
    return column(guilds.map(guild), { rowGap: 1 })
  })
}
