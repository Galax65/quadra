/**
 * MODELLO BIM: metodi di misura, righe di misura legate al modello,
 * «Aggiorna dal modello», stato computato / non computato. Dati inventati.
 */
import { describe, it, expect } from 'vitest'
import {
  assegnazioniDaComputo, codificaAssegnazioni, daRiprendere, leggiAssegnazioni, statoElemento,
  aggiornaDaModello, chiaviStrati, computato, dimensioneUm, gruppiElementi, gruppiMateriali, metodiPer,
  misuratoDa, pianiDi, quantitaDi, righeDaModello, type ModelloBim,
} from '../../../src/shared/bim/modello'

const modello = (facciaInterna = 10): ModelloBim => ({
  fonte: 'archicad', nome: 'prova', letto: '2026-01-01T00:00:00Z',
  elementi: [
    { guid: 'A', id: 'M1', categoria: 'muro', tipo: 'Wall', nome: 'Muratura', piano: 'PT', q: { facciaInterna, volume: 3 },
      strati: [{ chiave: 'Mattone#1', materiale: 'Mattone', q: { area: 12, volume: 2.4 } }, { chiave: 'Gesso#1', materiale: 'Gesso', q: { area: 10 } }] },
    { guid: 'B', id: 'M2', categoria: 'muro', tipo: 'Wall', nome: 'Muratura', piano: 'P1', q: { facciaInterna: 5 },
      strati: [{ chiave: 'Mattone#1', materiale: 'Mattone', q: { area: 6, volume: 1.2 } }] },
    { guid: 'C', id: 'P1', categoria: 'porta', tipo: 'Door', nome: 'Porta', piano: 'PT', q: { vano: 1.89 }, strati: [] },
  ],
})

describe('unità e metodi', () => {
  it('dimensione delle unità dell\'elenco prezzi', () => {
    expect(dimensioneUm('mq')).toBe('m²')
    expect(dimensioneUm('m³')).toBe('m³')
    expect(dimensioneUm('ml')).toBe('m')
    expect(dimensioneUm('cad.')).toBe('cad')
    expect(dimensioneUm('kg')).toBeNull()
  })
  it('metodi per elementi o strati, della dimensione dell\'articolo, con un valore', () => {
    const m = modello()
    expect(metodiPer(m, [{ guid: 'A' }], 'm2').map((x) => x.id)).toEqual(['faccia-interna'])
    expect(metodiPer(m, [{ guid: 'A', strato: 'Mattone#1' }], 'm3').map((x) => x.id)).toEqual(['strato-volume'])
    expect(metodiPer(m, [{ guid: 'C' }], 'cad').map((x) => x.id)).toEqual(['pezzi'])
  })
  it('niente valore, niente quantità', () => {
    const m = modello()
    expect(quantitaDi(m, { guid: 'A', strato: 'Gesso#1' }, 'strato-volume')).toBeNull()
    expect(quantitaDi(m, { guid: 'A', strato: 'Gesso#1' }, 'faccia-interna')).toBeNull()
    expect(quantitaDi(m, { guid: 'X' }, 'pezzi')).toBeNull()
  })
})

describe('raggruppamenti', () => {
  const m = modello()
  it('piani, materiali, elementi', () => {
    expect(pianiDi(m)).toEqual(['PT', 'P1'])
    const mat = gruppiMateriali(m)
    expect(mat.map((g) => [g.materiale, g.area, g.rifs.length])).toEqual([['Gesso', 10, 1], ['Mattone', 18, 2]])
    expect(gruppiMateriali(m, 'P1').map((g) => g.materiale)).toEqual(['Mattone'])
    expect(gruppiElementi(m).map((g) => [g.categoria, g.elementi.length])).toEqual([['muro', 2], ['porta', 1]])
  })
  it('chiavi degli strati ripetuti', () => {
    expect(chiaviStrati(['a', 'b', 'a'])).toEqual(['a#1', 'b#1', 'a#2'])
  })
})

describe('righe di misura e aggiornamento', () => {
  it('una riga per elemento, legata al modello; senza valore resta fuori', () => {
    const { righe, senzaValore } = righeDaModello(modello(), [{ guid: 'A', strato: 'Mattone#1' }, { guid: 'B', strato: 'Mattone#1' }, { guid: 'A', strato: 'Gesso#1' }], 'strato-volume')
    expect(righe).toEqual([
      { descrizione: 'M1 · PT · Mattone', l1: 2.4, quantita: 2.4, bim: { guid: 'A', strato: 'Mattone#1', metodo: 'strato-volume' } },
      { descrizione: 'M2 · P1 · Mattone', l1: 1.2, quantita: 1.2, bim: { guid: 'B', strato: 'Mattone#1', metodo: 'strato-volume' } },
    ])
    expect(senzaValore).toEqual([{ guid: 'A', strato: 'Gesso#1' }])
  })
  it('le misure hanno due decimali, come quelle scritte a mano', () => {
    const m = modello(30.16875)
    expect(righeDaModello(m, [{ guid: 'A' }], 'faccia-interna').righe[0]).toMatchObject({ l1: 30.17, quantita: 30.17 })
  })
  it('a numero: uno strato conta come il suo elemento, una volta', () => {
    const { righe } = righeDaModello(modello(), [{ guid: 'A', strato: 'Mattone#1' }, { guid: 'A', strato: 'Gesso#1' }], 'pezzi')
    expect(righe).toEqual([{ descrizione: 'M1 · PT', n: 1, quantita: 1, bim: { guid: 'A', metodo: 'pezzi' } }])
  })
  it('aggiorna le quantità, segna gli elementi spariti, non tocca le righe a mano', () => {
    const { righe } = righeDaModello(modello(), [{ guid: 'A' }, { guid: 'B' }], 'faccia-interna')
    const voci = [{ articolo: 'x', misure: [...righe, { descrizione: 'a mano', quantita: 7 }] }]
    const nuovo = modello(12)
    nuovo.elementi = nuovo.elementi.filter((e) => e.guid !== 'B')
    const es = aggiornaDaModello(voci, nuovo)
    expect(es).toMatchObject({ righe: 2, cambiate: 1, mancanti: 1 })
    expect(es.voci[0]!.misure[0]!.quantita).toBe(12)
    expect(es.voci[0]!.misure[1]!.descrizione).toMatch(/^⚠ non più nel modello · M2/)
    expect(es.voci[0]!.misure[1]!.quantita).toBe(5)
    expect(es.voci[0]!.misure[2]).toEqual({ descrizione: 'a mano', quantita: 7 })
    // tornato l'elemento, il segno se ne va
    const di = aggiornaDaModello(es.voci, modello(12))
    expect(di.voci[0]!.misure[1]!.descrizione).toBe('M2 · P1')
  })
  it('computato / non computato', () => {
    const m = modello()
    const { righe } = righeDaModello(m, [{ guid: 'A', strato: 'Gesso#1' }], 'strato-area')
    const mis = misuratoDa([{ articolo: 'k', misure: righe }], (a) => a.toUpperCase())
    expect(mis.get('A|Gesso#1')).toEqual(new Set(['K']))
    expect(computato(m.elementi[0]!, mis)).toBe(true)
    expect(computato(m.elementi[1]!, mis)).toBe(false)
  })
})

describe('le assegnazioni memorizzate nel modello', () => {
  it('codifica e rilettura; un testo guasto non dà niente', () => {
    const a = [{ codice: 'A.01', metodo: 'strato-area', strato: 'Gesso#1' }, { codice: 'B "2"', metodo: 'pezzi' }]
    expect(leggiAssegnazioni(codificaAssegnazioni(a))).toEqual(a)
    expect(codificaAssegnazioni([])).toBe('')
    expect(leggiAssegnazioni('scritto a mano')).toEqual([])
    expect(leggiAssegnazioni('[["A","metodo-inventato"]]')).toEqual([])
  })
  it('dal computo: per elemento, senza doppioni', () => {
    const m = modello()
    const { righe } = righeDaModello(m, [{ guid: 'A', strato: 'Gesso#1' }, { guid: 'B' }], 'strato-area')
    const r2 = righeDaModello(m, [{ guid: 'A' }], 'faccia-interna').righe
    const as = assegnazioniDaComputo([{ articolo: 'x', misure: righe }, { articolo: 'y', misure: [...r2, ...r2] }], (a) => a.toUpperCase())
    expect(as.get('A')).toEqual([{ codice: 'X', metodo: 'strato-area', strato: 'Gesso#1' }, { codice: 'Y', metodo: 'faccia-interna' }])
    expect(as.has('B')).toBe(false) // B non ha strati Gesso: nessuna riga
  })
  it('stato: computato, parziale, da computare', () => {
    const m = modello()
    const mis = new Map([['A|Gesso#1', new Set(['X'])], ['C|', new Set(['Y'])]])
    expect(m.elementi.map((e) => statoElemento(e, mis))).toEqual(['parziale', 'da computare', 'computato'])
  })
  it('riprendere: le assegnazioni del modello che il computo non ha, per codice e metodo', () => {
    const m = modello()
    m.elementi[0]!.assegnazioni = [{ codice: 'X', metodo: 'strato-area', strato: 'Gesso#1' }, { codice: 'Y', metodo: 'faccia-interna' }, { codice: 'Z', metodo: 'strato-area', strato: 'Sparito#1' }]
    m.elementi[1]!.assegnazioni = [{ codice: 'Y', metodo: 'faccia-interna' }]
    const mis = new Map([['A|Gesso#1', new Set(['X'])]])
    expect(daRiprendere(m, mis)).toEqual([{ codice: 'Y', metodo: 'faccia-interna', rifs: [{ guid: 'A' }, { guid: 'B' }] }])
  })
})

describe('i correttivi', () => {
  it('ferro per m³ di calcestruzzo: il correttivo è L2, la nota va nella descrizione', () => {
    const { righe } = righeDaModello(modello(), [{ guid: 'A', strato: 'Mattone#1' }], 'strato-volume', { k: 100, nota: '100 kg/m³' })
    expect(righe).toEqual([{ descrizione: 'M1 · PT · Mattone · 100 kg/m³', l1: 2.4, l2: 100, quantita: 240,
      bim: { guid: 'A', strato: 'Mattone#1', metodo: 'strato-volume', nota: '100 kg/m³' } }])
  })
  it('anche a numero; un correttivo non valido vale 1', () => {
    expect(righeDaModello(modello(), [{ guid: 'C' }], 'pezzi', { k: 2.5 }).righe[0]).toMatchObject({ n: 1, l2: 2.5, quantita: 2.5 })
    for (const k of [0, NaN, Infinity, 1]) expect(righeDaModello(modello(), [{ guid: 'C' }], 'pezzi', { k }).righe[0]).not.toHaveProperty('l2')
  })
  it('l\'aggiornamento rilegge solo la misura del modello: i fattori aggiunti restano', () => {
    const { righe } = righeDaModello(modello(), [{ guid: 'A' }], 'faccia-interna', { k: 0.5 })
    const scritta = { ...righe[0]!, h: 3, quantita: 15, formule: { l1: '5+5', h: '1+2' } } // H messo a mano
    const es = aggiornaDaModello([{ articolo: 'x', misure: [scritta] }], modello(12))
    expect(es.voci[0]!.misure[0]).toMatchObject({ l1: 12, l2: 0.5, h: 3, quantita: 18, formule: { h: '1+2' } })
    expect(es.cambiate).toBe(1)
    // a numero: N torna 1, gli altri fattori restano
    const p = righeDaModello(modello(), [{ guid: 'C' }], 'pezzi', { k: 4 }).righe
    expect(aggiornaDaModello([{ articolo: 'x', misure: p }], modello()).voci[0]!.misure[0]).toMatchObject({ n: 1, l2: 4, quantita: 4 })
  })
  it('si memorizzano nel modello e si riprendono', () => {
    const a = [{ codice: 'F.01', metodo: 'strato-volume', strato: 'Mattone#1', k: 100, nota: 'kg/m³' }, { codice: 'F.02', metodo: 'volume', k: 0.8 },
      { codice: 'F.03', metodo: 'pezzi', nota: 'solo nota' }, { codice: 'F.04', metodo: 'pezzi' }]
    const t = codificaAssegnazioni(a)
    expect(t).toBe('[["F.01","strato-volume","Mattone#1",100,"kg/m³"],["F.02","volume","",0.8],["F.03","pezzi","",1,"solo nota"],["F.04","pezzi"]]')
    expect(leggiAssegnazioni(t)).toEqual(a)
    // dal computo: il correttivo è il prodotto dei fattori che non vengono dal modello
    const m = modello()
    const r = righeDaModello(m, [{ guid: 'A', strato: 'Mattone#1' }], 'strato-volume', { k: 100, nota: 'kg/m³' }).righe
    const r1 = righeDaModello(m, [{ guid: 'A', strato: 'Mattone#1' }], 'strato-volume').righe
    expect(assegnazioniDaComputo([{ articolo: 'f', misure: [...r, ...r1] }], (x) => x).get('A')).toEqual([
      { codice: 'f', metodo: 'strato-volume', strato: 'Mattone#1', k: 100, nota: 'kg/m³' }, { codice: 'f', metodo: 'strato-volume', strato: 'Mattone#1' }])
    // ripresa: gruppi distinti per correttivo
    m.elementi[0]!.assegnazioni = [{ codice: 'F', metodo: 'volume', k: 100 }]
    m.elementi[1]!.assegnazioni = [{ codice: 'F', metodo: 'volume', k: 120 }]
    expect(daRiprendere(m, new Map()).map((g) => [g.k, g.rifs.length])).toEqual([[100, 1], [120, 1]])
  })
})
