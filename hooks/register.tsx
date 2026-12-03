import { atom, read, update } from 'claude-code'
import type { EngineInterface as Dollar, Register, ThemeSetArgs } from 'claude-code'

import type { Limit } from '../types'
import { makeColors } from './make-colors.js'

const branch = atom({ plugin: 'calm-theme', key: 'branch' } as const, '', { shape: 'branch-1' })
const cwd = atom({ plugin: 'calm-theme', key: 'cwd' } as const, '', { shape: 'cwd-1' })
const model = atom({ plugin: 'calm-theme', key: 'model' } as const, '', { shape: 'model-1' })
const limits = atom({ plugin: 'calm-theme', key: 'limits' } as const, [] as Limit[], { shape: 'limits-1' })

// Slate blue-grey with a teal accent, light and dark.
const { theme } = makeColors({
  label: 'Calm',
  roles: { accent: '#3b7f8c', danger: '#b8433b', success: '#4a8057', warning: '#a87a1f', pro: '#6b5b95' },
  light: {
    gray: {
      anchors: {
        'surface-0': '#eceff1', 'surface-1': '#f2f4f6', 'surface-2': '#f8f9fa',
        'text-primary': '#1c2429', 'text-secondary': '#445059', 'text-muted': '#586670',
      },
    },
  },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#161b1f', 'surface-1': '#1d2429', 'surface-2': '#252d33', 'surface-3': '#2b343b',
        'text-primary': '#e6ebee', 'text-secondary': '#bcc6cc', 'text-muted': '#98a5ad',
      },
    },
  },
})
const LOOK: ThemeSetArgs = { colors: theme }

const NAMES: Record<string, string> = { five_hour: '5h', seven_day: '7d', spend_limit: 'spend' }
const WIDTH = 16

// Whole blocks padded to a fixed width.
const fill = (pct: number) => {
  const full = Math.round((Math.min(100, Math.max(0, pct)) / 100) * WIDTH)
  return { used: '█'.repeat(full), track: ' '.repeat(WIDTH - full) }
}

const tone = (pct: number) => (pct >= 90 ? '#D6564B' : pct >= 70 ? '#D99A3D' : '#5FA37A')

const until = (iso?: string) => {
  if (iso === undefined) return ''
  const mins = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60000))
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`
}

async function refreshBranch($: Dollar) {
  const dir = await $.session.cwd()
  await update($, cwd, () => dir.replace(/^\/Users\/[^/]+/, '~'))
  const r = await $.process.run(['git', 'branch', '--show-current']).catch(() => undefined)
  let name = r && r.exitCode === 0 ? r.stdout.trim() : ''
  if (r && r.exitCode === 0 && name === '') {
    const h = await $.process.run(['git', 'rev-parse', '--short', 'HEAD']).catch(() => undefined)
    name = h && h.exitCode === 0 ? `@${h.stdout.trim()}` : ''
  }
  await update($, branch, () => name)
}

async function refreshModel($: Dollar) {
  const m = await $.session.model()
  await update($, model, () => m)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.theme.set(LOOK).catch((err: unknown) => $.ui.log(String(err)))
    await refreshBranch($)
    await refreshModel($)
    const usage = await $.session.usage()
    await update($, limits, () => usage.rateLimits)
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    await refreshBranch($)
    await refreshModel($)
    return next(e)
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    await refreshBranch($)
    return ran
  })

  on('session.measure', async ($, e, next) => {
    await update($, limits, () => e.rateLimits)
    await refreshModel($)
    return next(e)
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const { Box, Text } = $.ui.resolve(e)
    const b = await read($, branch)
    const m = await read($, model)
    const d = await read($, cwd)
    const list = await read($, limits)
    if (!b && !m && !d && list.length === 0) return next(e)
    return (
      <Box flexDirection="column">
        <Box>
          {d !== '' && <Text bold> {d}</Text>}
          {b !== '' && <Text color="cyan">  ⎇ {b}</Text>}
          {m !== '' && <Text dimColor>  ·  {m}</Text>}
        </Box>
        {list.map(l => {
          const bar = fill(l.percentUsed)
          const pct = Math.round(l.percentUsed)
          return (
            <Box>
              <Text dimColor> {(NAMES[l.kind] ?? l.kind).padEnd(5)}</Text>
              <Text color={tone(l.percentUsed)}>{bar.used}</Text>
              <Text>{bar.track}</Text>
              <Text color={tone(l.percentUsed)} bold> {String(pct).padStart(3)}%</Text>
              {l.resetsAt !== undefined && <Text dimColor>  resets in {until(l.resetsAt)}</Text>}
            </Box>
          )
        })}
      </Box>
    )
  })
}
