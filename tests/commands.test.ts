import { describe, expect, it } from 'vitest'
import { parseCommand } from '@/core/commands'
import { sampleProject } from '@/core/sample'

const doc = sampleProject()
const parse = (t: string) => parseCommand(t, doc.elements, doc.levels)

describe('bilingual command parser', () => {
  it('maps the example from the proposal in English and Arabic to the same command', () => {
    const en = parse('show all clashes between drainage and cable trays')
    const ar = parse('اعرض كل التعارضات بين التصريف وحوامل الكابلات')
    expect(en.command).toEqual({ action: 'show_clashes', a: { system: 'Drainage' }, b: { categories: ['tray'] } })
    expect(ar.command).toEqual(en.command)
    expect(ar.language).toBe('ar')
  })

  it('keeps tags untranslated and reads distances in mm', () => {
    expect(parse('move CHW-01 down 300 mm').command).toEqual({ action: 'move', filter: { tags: ['CHW-01'] }, delta: [0, 0, -0.3] })
    expect(parse('حرك CHW-01 للأسفل ٣٠٠ مم').command).toEqual({ action: 'move', filter: { tags: ['CHW-01'] }, delta: [0, 0, -0.3] })
  })

  it('understands levels and categories', () => {
    expect(parse('isolate ducts on ground floor').command).toEqual({ action: 'isolate', filter: { categories: ['duct'], level: 'L00' } })
    expect(parse('اعزل مجاري الهواء في الطابق الأرضي').command).toEqual({ action: 'isolate', filter: { categories: ['duct'], level: 'L00' } })
    expect(parse('select all pipes on level 1').command).toEqual({ action: 'select', filter: { categories: ['pipe'], level: 'L01' } })
  })

  it('reports what it cannot map instead of guessing', () => {
    expect(parse('make me a sandwich').error).toBe('unknown')
  })
})
