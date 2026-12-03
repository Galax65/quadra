/**
 * IL MODELLO BIM DI QUADRA — uno solo, qualunque sia la fonte.
 *
 * Due fonti lo riempiono:
 *  - un file IFC, da qualunque programma BIM (ifc.ts);
 *  - Archicad aperto, con l'interfaccia JSON (archicad.ts).
 * Da qui in poi non conta più da dove arriva: elementi, strati e quantità hanno
 * gli stessi nomi, e le regole di misura (METODI) sono le stesse.
 *
 * Il percorso nel computo:
 *   si scelgono elementi o materiali → si assegna una voce di elenco prezzi →
 *   ogni elemento (o strato) diventa una RIGA DI MISURA che ricorda da dove
 *   viene (`bim`) → «Aggiorna dal modello» rilegge le quantità.
 *
 * Principio: niente quantità sostitutive. Se il modello non dà un valore, la
 * riga non nasce (o resta segnalata), non si stima.
 *
 * Modulo PURO (nessun DOM, nessuna rete).
 */
import { calcolaRigaMisurazione, type MisurazioneRiga } from '../compositore/misurazioni'

export type FonteBim = 'ifc' | 'archicad'

/** Che cos'è un elemento, in parole da computo (non la classe IFC né il tipo Archicad). */
export type CategoriaBim =
  | 'muro' | 'solaio' | 'copertura' | 'trave' | 'pilastro' | 'fondazione'
  | 'porta' | 'finestra' | 'lucernario' | 'scala' | 'parapetto' | 'facciata'
  | 'zona' | 'oggetto' | 'impianto' | 'altro'

export const NOME_CATEGORIA: Record<CategoriaBim, string> = {
  muro: 'Muri', solaio: 'Solai', copertura: 'Coperture', trave: 'Travi', pilastro: 'Pilastri',
  fondazione: 'Fondazioni', porta: 'Porte', finestra: 'Finestre', lucernario: 'Lucernari',
  scala: 'Scale', parapetto: 'Parapetti', facciata: 'Facciate continue', zona: 'Zone e locali',
  oggetto: 'Oggetti', impianto: 'Impianti', altro: 'Altro',
}

/** Le quantità di un elemento, con nomi indipendenti dalla fonte. Unità SI. */
export type QuantitaElemento =
  | 'volume' | 'areaPianta' | 'superficie' | 'superficieSuperiore' | 'superficieInferiore' | 'superficieBordi'
  | 'facciaInterna' | 'facciaEsterna' | 'lunghezza' | 'altezza' | 'larghezza' | 'spessore' | 'perimetro'
  | 'vano' | 'pavimento' | 'soffitto' | 'pareti' | 'grondaie' | 'colmi' | 'displuvi' | 'compluvi'

export type QuantitaStrato = 'area' | 'volume' | 'spessore'

export interface StratoBim {
  /** Stabile tra le letture e tra le fonti: materiale + ricorrenza nell'elemento («Gesso#2»). */
  chiave: string
  materiale: string
  q: Partial<Record<QuantitaStrato, number>>
}

export interface ElementoBim {
  /**
   * Identificativo stabile: il GUID di Archicad quando c'è (anche dentro l'IFC
   * esportato da Archicad, nell'attributo Tag), altrimenti il GlobalId IFC.
   * Così le righe nate da un IFC si aggiornano anche dal collegamento diretto.
   */
  guid: string
  /** L'ID leggibile dell'elemento (M003, P004…), o il nome. */
  id: string
  categoria: CategoriaBim
  /** Il tipo come lo chiama la fonte (IfcWall, Wall…): per i filtri e i messaggi. */
  tipo: string
  /** Struttura composta, profilo, oggetto di libreria, tipo IFC: ciò che lo descrive. */
  nome: string
  piano: string
  /** Stato di ristrutturazione, se la fonte lo dà (nuovo, esistente, da demolire). */
  stato?: string
  q: Partial<Record<QuantitaElemento, number>>
  strati: StratoBim[]
  /**
   * Le voci assegnate, come le ha memorizzate il MODELLO (la proprietà
   * «Quadra / Assegnazioni» in Archicad, o il Pset «Quadra» dell'IFC): così il
   * lavoro si riprende anche da un computo che non le ha (vedi daRiprendere).
   */
  assegnazioni?: AssegnazioneBim[]
}

/**
 * Una voce assegnata a un elemento (o a un suo strato), con il metodo di misura
 * e l'eventuale CORRETTIVO: il coefficiente che porta la quantità del modello
 * all'unità della voce (100 kg di ferro per m³ di calcestruzzo), con la sua nota.
 */
export interface AssegnazioneBim { codice: string; metodo: string; strato?: string; k?: number; nota?: string }

/** Il correttivo di un'assegnazione: un numero finito e diverso da zero; 1 = nessuno. */
export interface Correttivo { k?: number; nota?: string }

export interface ModelloBim {
  fonte: FonteBim
  /** Il nome del file IFC o del progetto Archicad. */
  nome: string
  /** Quando è stato letto (ISO). */
  letto: string
  elementi: ElementoBim[]
  /** Ciò che la lettura non ha potuto fare (proprietà mancanti, elementi senza piano…). */
  avvisi?: string[]
  /** Solo da Archicad: le proprietà di Quadra che il progetto non ha ancora («Quadra / Voci EP»…). */
  proprietaMancanti?: string[]
}

/** Il legame di una riga di misura con il modello. */
export interface LegameBim {
  guid: string
  /** La chiave dello strato, se la riga misura uno strato. */
  strato?: string
  /** Il metodo di misura (METODI). */
  metodo: string
  /** La nota del correttivo («100 kg/m³»); il coefficiente sta nei fattori della riga (L2). */
  nota?: string
}

/** Un riferimento scelto nella pagina: un elemento intero o un suo strato. */
export interface RifBim { guid: string; strato?: string }

/* ── Metodi di misura ───────────────────────────────────────────────────── */

export type Dimensione = 'cad' | 'm' | 'm²' | 'm³'

export interface MetodoMisura {
  id: string
  etichetta: string
  dim: Dimensione
  ambito: 'elemento' | 'strato'
  /** La quantità letta; per «pezzi» non serve. */
  q?: QuantitaElemento | QuantitaStrato
}

/** Il catalogo: ogni metodo è una quantità del modello, così com'è. */
export const METODI: readonly MetodoMisura[] = [
  { id: 'strato-area', etichetta: 'Superficie dello strato', dim: 'm²', ambito: 'strato', q: 'area' },
  { id: 'strato-volume', etichetta: 'Volume dello strato', dim: 'm³', ambito: 'strato', q: 'volume' },
  { id: 'pezzi', etichetta: 'Numero (uno per elemento)', dim: 'cad', ambito: 'elemento' },
  { id: 'volume', etichetta: 'Volume netto', dim: 'm³', ambito: 'elemento', q: 'volume' },
  { id: 'faccia-interna', etichetta: 'Muro: faccia interna, netta', dim: 'm²', ambito: 'elemento', q: 'facciaInterna' },
  { id: 'faccia-esterna', etichetta: 'Muro: faccia esterna, netta', dim: 'm²', ambito: 'elemento', q: 'facciaEsterna' },
  { id: 'superficie', etichetta: 'Superficie', dim: 'm²', ambito: 'elemento', q: 'superficie' },
  { id: 'superiore', etichetta: 'Superficie superiore, netta', dim: 'm²', ambito: 'elemento', q: 'superficieSuperiore' },
  { id: 'inferiore', etichetta: 'Superficie inferiore, netta', dim: 'm²', ambito: 'elemento', q: 'superficieInferiore' },
  { id: 'bordi', etichetta: 'Superficie dei bordi, netta', dim: 'm²', ambito: 'elemento', q: 'superficieBordi' },
  { id: 'pianta', etichetta: 'Area in pianta', dim: 'm²', ambito: 'elemento', q: 'areaPianta' },
  { id: 'vano', etichetta: 'Serramento: superficie del vano', dim: 'm²', ambito: 'elemento', q: 'vano' },
  { id: 'pavimento', etichetta: 'Zona: pavimento, netto', dim: 'm²', ambito: 'elemento', q: 'pavimento' },
  { id: 'soffitto', etichetta: 'Zona: soffitto', dim: 'm²', ambito: 'elemento', q: 'soffitto' },
  { id: 'pareti', etichetta: 'Zona: superficie delle pareti', dim: 'm²', ambito: 'elemento', q: 'pareti' },
  { id: 'lunghezza', etichetta: 'Lunghezza', dim: 'm', ambito: 'elemento', q: 'lunghezza' },
  { id: 'perimetro', etichetta: 'Perimetro', dim: 'm', ambito: 'elemento', q: 'perimetro' },
  { id: 'altezza', etichetta: 'Altezza', dim: 'm', ambito: 'elemento', q: 'altezza' },
  { id: 'grondaie', etichetta: 'Copertura: gronde', dim: 'm', ambito: 'elemento', q: 'grondaie' },
  { id: 'colmi', etichetta: 'Copertura: colmi', dim: 'm', ambito: 'elemento', q: 'colmi' },
  { id: 'displuvi', etichetta: 'Copertura: displuvi', dim: 'm', ambito: 'elemento', q: 'displuvi' },
  { id: 'compluvi', etichetta: 'Copertura: compluvi', dim: 'm', ambito: 'elemento', q: 'compluvi' },
]

export function metodo(id: string): MetodoMisura | undefined {
  return METODI.find((m) => m.id === id)
}

/** La dimensione di un'unità di misura dell'elenco prezzi («m2», «mq», «m³», «cad», «nr»…), o null. */
export function dimensioneUm(um: string | undefined | null): Dimensione | null {
  const u = String(um ?? '').trim().toLowerCase().replace(/\s+/g, '').replace(/\.$/, '')
  if (!u) return null
  if (/^(m2|mq|m²|mquadri|metriquadri)$/.test(u)) return 'm²'
  if (/^(m3|mc|m³|mcubi|metricubi)$/.test(u)) return 'm³'
  if (/^(m|ml|mt|metri|metrolineare|metrilineari)$/.test(u)) return 'm'
  if (/^(cad|cadauno|n|nr|num|numero|pz|pezzi|cd)$/.test(u)) return 'cad'
  return null
}

/* ── Lettura del modello ────────────────────────────────────────────────── */

export function elementoDi(m: ModelloBim, guid: string): ElementoBim | undefined {
  return m.elementi.find((e) => e.guid === guid)
}

/** La quantità di un riferimento con un metodo; null se il modello non la dà. */
export function quantitaDi(m: ModelloBim, rif: RifBim, metodoId: string): number | null {
  const me = metodo(metodoId); const e = elementoDi(m, rif.guid)
  if (!me || !e) return null
  if (me.id === 'pezzi') return 1
  if (me.ambito === 'strato') {
    const s = rif.strato ? e.strati.find((x) => x.chiave === rif.strato) : undefined
    const v = s?.q[me.q as QuantitaStrato]
    return typeof v === 'number' && Number.isFinite(v) ? v : null
  }
  if (rif.strato) return null // un metodo d'elemento non misura uno strato
  const v = e.q[me.q as QuantitaElemento]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** I metodi utili per una scelta: dell'ambito giusto, della dimensione dell'articolo, con almeno un valore. */
export function metodiPer(m: ModelloBim, rifs: RifBim[], um?: string | null): MetodoMisura[] {
  const dim = dimensioneUm(um)
  const strati = rifs.some((r) => r.strato)
  return METODI.filter((me) => (me.ambito === 'strato') === strati || (me.id === 'pezzi'))
    .filter((me) => !dim || me.dim === dim)
    .filter((me) => rifs.some((r) => quantitaDi(m, me.id === 'pezzi' ? { guid: r.guid } : r, me.id) !== null))
}

/** I piani del modello, nell'ordine in cui compaiono. */
export function pianiDi(m: ModelloBim): string[] {
  return [...new Set(m.elementi.map((e) => e.piano || '(senza piano)'))]
}

const arrotonda = (x: number): number => Math.round(x * 1e6) / 1e6
/** Le misure del computo hanno due decimali, come quelle scritte a mano (e la quantità della riga è il loro prodotto). */
const misura = (x: number): number => Math.round(Number((x * 100).toPrecision(15))) / 100

export interface GruppoMateriale { materiale: string; rifs: RifBim[]; area: number; volume: number; piani: string[] }
/** Gli strati di tutto il modello, raggruppati per materiale (per assegnare una voce «a un materiale»). */
export function gruppiMateriali(m: ModelloBim, piano?: string): GruppoMateriale[] {
  const g = new Map<string, GruppoMateriale>()
  for (const e of m.elementi) {
    if (piano && (e.piano || '(senza piano)') !== piano) continue
    for (const s of e.strati) {
      const x = g.get(s.materiale) ?? { materiale: s.materiale, rifs: [], area: 0, volume: 0, piani: [] }
      x.rifs.push({ guid: e.guid, strato: s.chiave })
      x.area = arrotonda(x.area + (s.q.area ?? 0))
      x.volume = arrotonda(x.volume + (s.q.volume ?? 0))
      if (!x.piani.includes(e.piano)) x.piani.push(e.piano)
      g.set(s.materiale, x)
    }
  }
  return [...g.values()].sort((a, b) => a.materiale.localeCompare(b.materiale, 'it'))
}

export interface GruppoElementi { categoria: CategoriaBim; nome: string; elementi: ElementoBim[] }
/** Gli elementi raggruppati per categoria e per ciò che li descrive (struttura composta, oggetto…). */
export function gruppiElementi(m: ModelloBim, piano?: string): GruppoElementi[] {
  const g = new Map<string, GruppoElementi>()
  for (const e of m.elementi) {
    if (piano && (e.piano || '(senza piano)') !== piano) continue
    const k = `${e.categoria}\u0000${e.nome}`
    const x = g.get(k) ?? { categoria: e.categoria, nome: e.nome || '(senza nome)', elementi: [] }
    x.elementi.push(e); g.set(k, x)
  }
  const ordine = Object.keys(NOME_CATEGORIA)
  return [...g.values()].sort((a, b) => ordine.indexOf(a.categoria) - ordine.indexOf(b.categoria) || a.nome.localeCompare(b.nome, 'it'))
}

/* ── Dal modello alle righe di misura ───────────────────────────────────── */

function descrizioneRiga(e: ElementoBim, s?: StratoBim): string {
  return [e.id || e.nome, e.piano, s?.materiale].filter(Boolean).join(' · ')
}

/**
 * Le righe di misura per i riferimenti scelti, con un metodo. Un riferimento
 * senza quantità non diventa una riga (niente stime): torna in `senzaValore`.
 * Per «pezzi» uno strato conta come il suo elemento, una volta sola.
 */
export function righeDaModello(m: ModelloBim, rifs: RifBim[], metodoId: string, c: Correttivo = {}): { righe: MisurazioneRiga[]; senzaValore: RifBim[] } {
  const me = metodo(metodoId)
  if (!me) throw new Error('Metodo di misura sconosciuto: ' + metodoId)
  const k = correttivo(c.k)
  const nota = c.nota?.trim() || undefined
  const righe: MisurazioneRiga[] = []; const senzaValore: RifBim[] = []
  const visti = new Set<string>()
  for (const r0 of rifs) {
    const r = me.ambito === 'elemento' ? { guid: r0.guid } : r0
    const chiave = `${r.guid}|${r.strato ?? ''}`
    if (visti.has(chiave)) continue
    visti.add(chiave)
    const q = quantitaDi(m, r, me.id)
    const e = elementoDi(m, r.guid)
    if (q === null || !e) { senzaValore.push(r); continue }
    const s = r.strato ? e.strati.find((x) => x.chiave === r.strato) : undefined
    const bim: LegameBim = { guid: r.guid, metodo: me.id, ...(r.strato ? { strato: r.strato } : {}), ...(nota ? { nota } : {}) }
    const descrizione = [descrizioneRiga(e, me.id === 'pezzi' ? undefined : s), nota].filter(Boolean).join(' · ')
    const f = me.id === 'pezzi' ? { n: 1 } : { l1: misura(q) }
    const riga = { ...f, ...(k !== 1 ? { l2: k } : {}) }
    righe.push({ descrizione, ...riga, quantita: calcolaRigaMisurazione(riga), bim })
  }
  return { righe, senzaValore }
}

/** Il correttivo valido: un numero finito diverso da zero, altrimenti 1. */
export function correttivo(k: unknown): number {
  return typeof k === 'number' && Number.isFinite(k) && k !== 0 ? k : 1
}
/** Il correttivo di una riga legata al modello: il prodotto dei fattori che non vengono dal modello. */
export function correttivoRiga(r: MisurazioneRiga): number {
  if (!r.bim) return 1
  const f = (r.bim.metodo === 'pezzi' ? [r.l1, r.l2, r.h] : [r.l2, r.h, r.n]).filter((x): x is number => x != null && Number.isFinite(x))
  return Number(f.reduce((p, x) => p * x, 1).toPrecision(12))
}

export interface EsitoAggiornamento<T> { voci: T[]; righe: number; cambiate: number; mancanti: number }

/**
 * AGGIORNA DAL MODELLO: le righe legate al modello rileggono la quantità
 * (L1, o N per i pezzi); i correttivi (gli altri fattori) restano.
 * Le righe senza legame non si toccano. Un elemento che non c'è più (o una
 * quantità che non si legge più) non cancella la riga: resta com'era, segnata
 * con «⚠» nella descrizione, e si conta in `mancanti`.
 */
export function aggiornaDaModello<T extends { misure: MisurazioneRiga[] }>(voci: T[], m: ModelloBim): EsitoAggiornamento<T> {
  let righe = 0, cambiate = 0, mancanti = 0
  const SEGNO = '⚠ non più nel modello · '
  const nuove = voci.map((v) => {
    if (!v.misure.some((r) => r.bim)) return v
    const misure = v.misure.map((r) => {
      if (!r.bim) return r
      righe++
      const q = quantitaDi(m, { guid: r.bim.guid, ...(r.bim.strato ? { strato: r.bim.strato } : {}) }, r.bim.metodo)
      const descr = (r.descrizione ?? '').replace(SEGNO, '')
      if (q === null) {
        mancanti++
        return { ...r, descrizione: SEGNO + descr }
      }
      // si rilegge solo la misura del modello (L1, o N per i pezzi): i correttivi
      // (L2, H, N…) li ha messi chi computa e restano
      const f = r.bim.metodo === 'pezzi' ? { n: 1 } : { l1: misura(q) }
      const formule = r.formule ? Object.fromEntries(Object.entries(r.formule).filter(([x]) => !(x in f))) : undefined
      const nr: MisurazioneRiga = { ...r, ...f, descrizione: descr }
      if (formule && Object.keys(formule).length) nr.formule = formule; else delete nr.formule
      nr.quantita = calcolaRigaMisurazione(nr)
      if (Math.abs(nr.quantita - r.quantita) > 1e-9 || descr !== r.descrizione) cambiate++
      return nr
    })
    return { ...v, misure }
  })
  return { voci: nuove, righe, cambiate, mancanti }
}

/** Che cosa misura già il computo: «guid|strato» → codici degli articoli che lo misurano. */
export function misuratoDa(voci: { articolo: string; misure: MisurazioneRiga[] }[], codice: (articolo: string) => string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>()
  for (const v of voci) {
    for (const r of v.misure) {
      if (!r.bim) continue
      const k = `${r.bim.guid}|${r.bim.strato ?? ''}`
      const s = out.get(k) ?? new Set<string>()
      s.add(codice(v.articolo)); out.set(k, s)
    }
  }
  return out
}

/** Un elemento è computato se lui, o almeno uno dei suoi strati, è misurato da una voce. */
export function computato(e: ElementoBim, mis: Map<string, Set<string>>): boolean {
  return mis.has(`${e.guid}|`) || e.strati.some((s) => mis.has(`${e.guid}|${s.chiave}`))
}

/** Le chiavi degli strati di un elemento: materiale + ricorrenza («Gesso#1», «Gesso#2»). */
export function chiaviStrati(materiali: string[]): string[] {
  const visti = new Map<string, number>()
  return materiali.map((m) => { const n = (visti.get(m) ?? 0) + 1; visti.set(m, n); return `${m}#${n}` })
}

/* ── Le assegnazioni memorizzate nel modello ────────────────────────────── */

/**
 * LE PROPRIETÀ DI QUADRA nel modello: un gruppo «Quadra» con tre proprietà di
 * testo, disponibili per tutte le classificazioni. Quadra le scrive, Archicad
 * le conserva nel progetto (e le esporta nell'IFC come Pset «Quadra»).
 *  - Assegnazioni: le voci con il metodo di misura e lo strato, per Quadra;
 *  - Voci EP: i codici, da leggere (etichette, abachi, filtri);
 *  - Stato computo: «computato», «parziale», «da computare» (per le
 *    sostituzioni grafiche: si vede nel modello che cosa manca).
 */
export const PROPRIETA_QUADRA = {
  gruppo: 'Quadra',
  assegnazioni: 'Assegnazioni',
  voci: 'Voci EP',
  stato: 'Stato computo',
} as const

export type StatoComputo = 'computato' | 'parziale' | 'da computare'

/**
 * Il testo della proprietà «Assegnazioni»: JSON compatto,
 * [[codice, metodo, strato?, correttivo?, nota?], …] — lo strato vuoto ('') se
 * c'è un correttivo ma non uno strato; i campi in coda solo se servono.
 */
export function codificaAssegnazioni(a: AssegnazioneBim[]): string {
  return a.length ? JSON.stringify(a.map((x) => {
    const k = correttivo(x.k)
    const v: (string | number)[] = [x.codice, x.metodo, x.strato ?? '']
    if (k !== 1 || x.nota) v.push(k)
    if (x.nota) v.push(x.nota)
    while (v.length > 2 && v.at(-1) === '') v.pop()
    return v
  })) : ''
}
/** Dal testo della proprietà alle assegnazioni; un testo che non si capisce non dà niente. */
export function leggiAssegnazioni(s: unknown): AssegnazioneBim[] {
  if (typeof s !== 'string' || !s.trim()) return []
  try {
    const j = JSON.parse(s) as unknown
    if (!Array.isArray(j)) return []
    return j.filter((x): x is string[] => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string' && !!metodo(x[1]))
      .map((x) => {
        const a: AssegnazioneBim = { codice: x[0]!, metodo: x[1]! }
        if (typeof x[2] === 'string' && x[2]) a.strato = x[2]
        const k = correttivo(x[3] as unknown)
        if (k !== 1) a.k = k
        if (typeof x[4] === 'string' && x[4].trim()) a.nota = x[4].trim()
        return a
      })
  } catch { return [] }
}

/** Le assegnazioni di ogni elemento secondo il computo (le righe di misura legate al modello). */
export function assegnazioniDaComputo(voci: { articolo: string; misure: MisurazioneRiga[] }[], codice: (articolo: string) => string): Map<string, AssegnazioneBim[]> {
  const out = new Map<string, AssegnazioneBim[]>()
  const visti = new Set<string>()
  for (const v of voci) {
    for (const r of v.misure) {
      if (!r.bim) continue
      const c = codice(v.articolo)
      const kr = correttivoRiga(r)
      const k = `${r.bim.guid}|${c}|${r.bim.metodo}|${r.bim.strato ?? ''}|${kr}`
      if (visti.has(k)) continue
      visti.add(k)
      const l = out.get(r.bim.guid) ?? []
      l.push({ codice: c, metodo: r.bim.metodo, ...(r.bim.strato ? { strato: r.bim.strato } : {}),
        ...(kr !== 1 ? { k: kr } : {}), ...(r.bim.nota ? { nota: r.bim.nota } : {}) })
      out.set(r.bim.guid, l)
    }
  }
  return out
}

/** Computato se misurato lui, o tutti i suoi strati; parziale se solo alcuni strati. */
export function statoElemento(e: ElementoBim, mis: Map<string, Set<string>>): StatoComputo {
  if (mis.has(`${e.guid}|`)) return 'computato'
  const n = e.strati.filter((s) => mis.has(`${e.guid}|${s.chiave}`)).length
  return n === 0 ? 'da computare' : n === e.strati.length ? 'computato' : 'parziale'
}

export interface DaRiprendere { codice: string; metodo: string; k?: number; nota?: string; rifs: RifBim[] }
/**
 * RIPRENDERE IL LAVORO: le assegnazioni memorizzate nel modello che il computo
 * non ha ancora (per quell'elemento o strato, nessuna voce con quel codice).
 * Raggruppate per codice, metodo e correttivo: ogni gruppo diventa (o allunga) una voce.
 */
export function daRiprendere(m: ModelloBim, mis: Map<string, Set<string>>): DaRiprendere[] {
  const g = new Map<string, DaRiprendere>()
  for (const e of m.elementi) {
    for (const a of e.assegnazioni ?? []) {
      if (a.strato && !e.strati.some((s) => s.chiave === a.strato)) continue // lo strato non c'è più
      if (mis.get(`${e.guid}|${a.strato ?? ''}`)?.has(a.codice)) continue
      const k = [a.codice, a.metodo, a.k ?? 1, a.nota ?? ''].join('\u0000')
      const x = g.get(k) ?? { codice: a.codice, metodo: a.metodo, ...(a.k ? { k: a.k } : {}), ...(a.nota ? { nota: a.nota } : {}), rifs: [] }
      x.rifs.push({ guid: e.guid, ...(a.strato ? { strato: a.strato } : {}) })
      g.set(k, x)
    }
  }
  return [...g.values()]
}
