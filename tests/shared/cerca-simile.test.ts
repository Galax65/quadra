/**
 * RICERCA PER SOMIGLIANZA: si cerca con le proprie parole e si trovano le voci
 * scritte con quelle del prezzario.
 */
import { describe, it, expect } from 'vitest'
import { cercaSimili, legame, distanza } from '../../src/shared/prezzari/cerca-simile'
import { cercaNelPrezzario } from '../../src/shared/prezzari/carica'
import type { PriceRow } from '../../src/tools/computo/engine/types'

const R = (codice: string, desc_short: string, declaratoria = ''): PriceRow => ({ codice, desc_short, declaratoria, um: 'm', prezzo: 1 } as PriceRow)
const righe: PriceRow[] = [
  R('E.01', 'CORDONATA IN CALCESTRUZZO VIBROCOMPRESSO', 'Fornitura e posa di cordonata retta in calcestruzzo vibrocompresso, sezione 12x25'),
  R('E.02', 'CORDA DI CANAPA', 'Corda per legature'),
  R('E.03', 'PITTURA PER INTERNI TRASPIRANTE', 'Tinteggiatura a due mani di pareti interne'),
  R('E.04', 'PAVIMENTAZIONE IN PIASTRELLE DI GRES PORCELLANATO', ''),
  R('E.05', 'MASSETTO IN SABBIA E CEMENTO', 'spessore 5 cm'),
  R('E.06', 'SOLAIO IN CEMENTO ARMATO GETTATO IN OPERA', ''),
  R('E.07', 'RIMOZIONE DI VASO IGIENICO', 'compreso il trasporto a discarica'),
  R('13.1.EQ4.01', 'MAGRONE IN GETTO DI CALCESTRUZZO', ''),
  R('E.09', 'CALCE IDRATA IN SACCHI', ''),
]
const trova = (q: string): string[] => cercaSimili(righe, q).map((x) => righe[x.indice]!.codice)

describe('le parole simili', () => {
  it('cordolo in cls → cordonata in calcestruzzo vibrocompresso', () => {
    expect(trova('cordolo in cls')[0]).toBe('E.01')
  })
  it('sinonimi del gergo: tinteggiatura → pittura, wc → vaso, mattonelle → piastrelle, c.a. → cemento armato', () => {
    expect(trova('tinteggiatura')[0]).toBe('E.03')
    expect(trova('rimozione wc')[0]).toBe('E.07')
    expect(trova('pavimento mattonelle gres')[0]).toBe('E.04')
    expect(trova('solaio in ca')[0]).toBe('E.06')
  })
  it('stessa radice: pavimento → pavimentazione', () => {
    expect(trova('pavimento')).toContain('E.04')
  })
  it('refusi: calcestruzo, masetto', () => {
    expect(trova('calcestruzo vibrocompresso')[0]).toBe('E.01')
    expect(trova('masetto sabbia')[0]).toBe('E.05')
  })
  it('niente falsi amici: cordolo non è una corda, cls non è la calce', () => {
    expect(trova('cordolo')).not.toContain('E.02')
    expect(trova('cls')).not.toContain('E.09')
    expect(legame('cordolo', 'corda')).toBe(0)
  })
  it('le voci con la parola nella descrizione breve vengono prima di quelle che l\'hanno solo nella declaratoria', () => {
    const r = trova('calcestruzzo')
    expect(r.indexOf('13.1.EQ4.01')).toBeLessThan(r.length)
    expect(r.slice(0, 2)).toEqual(expect.arrayContaining(['E.01', '13.1.EQ4.01']))
  })
  it('un codice scritto per intero vince su tutto', () => {
    expect(trova('13.1.EQ4.01')[0]).toBe('13.1.EQ4.01')
    expect(cercaNelPrezzario(righe, '13.1.eq4.01', 5)[0]!.codice).toBe('13.1.EQ4.01')
  })
  it('una parola in più non azzera la ricerca: si accettano voci a cui ne manca una', () => {
    expect(trova('cordonata calcestruzzo zebrata')[0]).toBe('E.01')
  })
  it('misure e sigle si cercano alla lettera', () => {
    expect(trova('cordonata 12x25')).toEqual(['E.01'])
  })
  it('distanza con trasposizione', () => {
    expect(distanza('calcestruzo', 'calcestruzzo')).toBe(1)
    expect(distanza('masetto', 'massetto')).toBe(1)
    expect(distanza('ab', 'ba')).toBe(1)
  })
})

describe('velocità', () => {
  it('40.000 voci: dizionario e ricerca in tempi da battitura', () => {
    const base = ['scavo', 'cordonata', 'calcestruzzo', 'pittura', 'massetto', 'tubazione', 'pozzetto', 'pavimentazione', 'intonaco', 'serramento', 'ponteggio', 'guaina']
    const grandi: PriceRow[] = Array.from({ length: 40000 }, (_, i) => R(`X.${i}`, `${base[i % 12]} ${base[(i * 7) % 12]} tipo ${i % 97}`, `descrizione estesa ${base[(i * 5) % 12]} variante ${i}`))
    const t0 = performance.now(); cercaSimili(grandi, 'x'); const tDiz = performance.now() - t0
    const t1 = performance.now(); const r = cercaSimili(grandi, 'cordolo in cls', 80); const tCerca = performance.now() - t1
    expect(r.length).toBe(80)
    expect(tDiz).toBeLessThan(3000)
    expect(tCerca).toBeLessThan(400)
  })
})
