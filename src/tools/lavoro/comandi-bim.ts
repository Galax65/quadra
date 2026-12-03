/**
 * COMANDI — il MODELLO BIM: lettura (file IFC, Archicad aperto), scelta di
 * elementi e strati, assegnazione delle voci di elenco prezzi, aggiornamento
 * delle misure. La pagina è bim-pagina.ts; il modello e le regole sono in
 * shared/bim (uguali per le due fonti).
 */
import { leggiIfc, scriviAssegnazioniIfc, type DatiIfcElemento } from '../../shared/bim/ifc'
import { leggiArchicad, scriviArchicad } from '../../shared/bim/archicad'
import {
  aggiornaDaModello, assegnazioniDaComputo, correttivoRiga, daRiprendere, dimensioneUm, metodiPer, metodo, misuratoDa, righeDaModello, statoElemento,
  type DaRiprendere, type MetodoMisura, type ModelloBim, type RifBim,
} from '../../shared/bim/modello'
import {
  type Articolo, type Lavoro, type Revisione, aggiungiVoce, conRevisioneAperta, modificaVoce, registraPrezzario, risolviRichiami, sigla, voceDaArticolo,
} from '../../shared/lavoro'
import { nuovaVistaBim, paginaModello } from './bim-pagina'
import { salvaFile } from '../../shared/ui/scarica'
import { openModal } from '../../shared/ui/components/modal'
import { campo, finestra } from './finestre'
import { revAperta } from './main'
import { L, aggiorna, corrente, esc, pz, render, toast } from './stato'

export const vistaBim = nuovaVistaBim()

/* ── Il ponte con Archicad (app desktop) ─────────────────────────────── */

type Ponte = (comando: string, parametri?: unknown) => Promise<{ result?: unknown; error?: string }>
function ponteArchicad(): Ponte | null {
  const w = window as unknown as { ehubNative?: { archicad?: Ponte }; top?: { ehubNative?: { archicad?: Ponte } } | null }
  try { return w.ehubNative?.archicad ?? w.top?.ehubNative?.archicad ?? null } catch { return w.ehubNative?.archicad ?? null }
}
async function chiama(comando: string, parametri?: unknown): Promise<any> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const p = ponteArchicad(); if (!p) throw new Error('Il collegamento con Archicad c\'è nell\'app desktop')
  const r = await p(comando, parametri)
  if (r.error) throw new Error(r.error)
  return r.result
}

/* ── La pagina ────────────────────────────────────────────────────────── */

/** La revisione che si guarda per «computato / non computato»: quella aperta, o l'ultima. */
function revisioneDiRiferimento(): Revisione | null {
  return revAperta() ?? [...L.revisioni].sort((a, b) => a.ordine - b.ordine).pop() ?? null
}
function misurati(): Map<string, Set<string>> {
  const r = revisioneDiRiferimento()
  if (!r) return new Map()
  const cod = new Map(r.articoli.map((a) => [a.id, a.codice || a.descrizione.slice(0, 24)]))
  return misuratoDa(r.voci, (id) => cod.get(id) ?? '?')
}

export function paginaBim(): string {
  const mis = misurati()
  return paginaModello(L, {
    vista: vistaBim, mis, destinazione: revAperta(), archicad: !!ponteArchicad(), inAssegnazione: pz.assegnaBim && pz.aperto ? vistaBim.sel.size : 0,
    daRiprendere: L.bim ? daRiprendere(L.bim, mis) : [],
  })
}

export function lvBimModo(m: 'materiali' | 'elementi'): void { vistaBim.modo = m; render() }
export function lvBimPiano(p: string): void { vistaBim.piano = p; render() }
export function lvBimSoloNon(on: boolean): void { vistaBim.soloNonComputati = on; render() }
export function lvBimCerca(q: string): void { vistaBim.q = q; render() }
export function lvBimApri(k: string): void { if (vistaBim.aperti.has(k)) vistaBim.aperti.delete(k); else vistaBim.aperti.add(k); render() }
/** Spunta o toglie una o più chiavi («guid|strato», separate da a capo). */
export function lvBimSpunta(chiavi: string, on: boolean): void {
  for (const k of chiavi.split('\n')) { if (on) vistaBim.sel.add(k); else vistaBim.sel.delete(k) }
  if (!vistaBim.sel.size) pz.assegnaBim = undefined
  render()
}
export function lvBimNessuno(): void { vistaBim.sel.clear(); pz.assegnaBim = undefined; render() }

/* ── Lettura ──────────────────────────────────────────────────────────── */

/** Il modello nuovo entra nel lavoro; le scelte che non esistono più si tolgono. */
function impostaModello(m: ModelloBim, durata: number): void {
  const chiavi = new Set(m.elementi.flatMap((e) => [`${e.guid}|`, ...e.strati.map((s) => `${e.guid}|${s.chiave}`)]))
  for (const k of [...vistaBim.sel]) if (!chiavi.has(k)) vistaBim.sel.delete(k)
  if (vistaBim.piano && !m.elementi.some((e) => (e.piano || '(senza piano)') === vistaBim.piano)) vistaBim.piano = ''
  const r = revAperta()
  const prova = r && L.bim ? aggiornaDaModello(r.voci, m) : null
  const diverse = prova && (prova.cambiate || prova.mancanti)
    ? ` · ${prova.cambiate + prova.mancanti} righe del computo da aggiornare: «⟳ Aggiorna il computo dal modello»` : ''
  aggiorna((l): Lavoro => ({ ...l, bim: m }), `${m.elementi.length} elementi letti in ${(durata / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 })} s${diverse}`)
}

export function lvBimIfc(): void {
  const inp = document.createElement('input')
  inp.type = 'file'; inp.accept = '.ifc'
  inp.onchange = async (): Promise<void> => {
    const f = inp.files?.[0]; if (!f) return
    toast(`Lettura di ${f.name}…`, 60_000)
    try {
      const t = performance.now()
      const testo = await f.text()
      if (!/^\s*ISO-10303-21/.test(testo.slice(0, 200))) throw new Error('Non è un file IFC in formato testo (STEP)')
      const m = leggiIfc(testo, f.name)
      if (!m.elementi.length) throw new Error('Nel file non ci sono elementi costruttivi')
      impostaModello(m, performance.now() - t)
    } catch (e) { toast((e as Error).message || String(e), 6000) }
  }
  inp.click()
}

export async function lvBimArchicad(): Promise<void> {
  toast('Lettura da Archicad…', 120_000)
  try {
    const t = performance.now()
    const info = await chiama('API.GetProductInfo').catch(() => null) as { version?: number } | null
    const m = await leggiArchicad(chiama, `Archicad${info?.version ? ' ' + info.version : ''}`)
    if (!m.elementi.length) throw new Error('Nel progetto aperto non ci sono elementi da computo')
    impostaModello(m, performance.now() - t)
  } catch (e) { toast((e as Error).message || String(e), 6000) }
}

/** Spunta gli elementi selezionati adesso in Archicad (e mostra la vista per elementi). */
export async function lvBimSelezioneArchicad(): Promise<void> {
  const m = L.bim; if (!m) return
  try {
    // Archicad 29 risponde { elements: [...] } (la documentazione dice selectedElements: si accettano tutte e due)
    const r = await chiama('API.GetSelectedElements') as { elements?: { elementId: { guid: string } }[]; selectedElements?: { elementId: { guid: string } }[] }
    const guid = new Set((r?.elements ?? r?.selectedElements ?? []).map((x) => x.elementId.guid.toUpperCase()))
    const trovati = m.elementi.filter((e) => guid.has(e.guid))
    if (!guid.size) { toast('In Archicad non c\'è niente di selezionato'); return }
    vistaBim.sel.clear()
    for (const e of trovati) { vistaBim.sel.add(`${e.guid}|`); vistaBim.aperti.add(`el|${e.categoria}|${e.nome}`) }
    vistaBim.modo = 'elementi'
    render()
    toast(`${trovati.length} elementi spuntati${guid.size > trovati.length ? ` · ${guid.size - trovati.length} selezionati non sono nel modello letto (rileggi, o non sono da computo)` : ''}`)
  } catch (e) { toast((e as Error).message || String(e), 6000) }
}

/* ── Assegnazione delle voci ──────────────────────────────────────────── */

const rifsScelti = (): RifBim[] => [...vistaBim.sel].map((k) => { const [guid, strato] = k.split('|'); return strato ? { guid: guid!, strato } : { guid: guid! } })

/** «Assegna una voce»: si apre l'elenco prezzi; ＋ sull'articolo crea la voce con le misure dal modello. */
export function lvBimAssegna(): void {
  if (!revAperta()) { toast('Per assegnare le voci serve un computo in lavorazione (o una perizia in bozza)'); return }
  if (!vistaBim.sel.size) return
  pz.assegnaBim = true; pz.aperto = true
  render()
}
export function lvBimAssegnaFine(): void { pz.assegnaBim = undefined; render() }

/** In attesa dell'articolo, sulla pagina del modello. */
export function inAssegnazioneBim(): boolean {
  if (!pz.assegnaBim) return false
  if (corrente !== '§modello' || !vistaBim.sel.size || !L.bim || !revAperta()) { pz.assegnaBim = undefined; return false }
  return true
}

/**
 * L'articolo scelto diventa una voce della revisione aperta: una riga di
 * misura per ogni elemento (o strato) scelto, con il metodo di misura adatto
 * alla sua unità. Se il modello sa misurarlo in più modi, si sceglie.
 */
export async function assegnaArticoloBim(a: string | Omit<Articolo, 'id'>, prezzario?: { id: string; nome: string; regione?: string; anno?: string }): Promise<void> {
  const r = revAperta(); const m = L.bim
  if (!r || !m) return
  const art = typeof a === 'string' ? r.articoli.find((x) => x.id === a) : a
  if (!art) return
  const rifs = rifsScelti()
  const dimArt = dimensioneUm(art.um)
  // tutte le quantità che il modello dà per la scelta: prima quelle nell'unità
  // dell'articolo, poi le altre, che con un correttivo diventano la sua unità
  // (kg di ferro = m³ di calcestruzzo × 100 kg/m³)
  const tutti = metodiPer(m, rifs)
  const cosa = rifs.some((x) => x.strato) ? 'gli strati scelti' : 'gli elementi scelti'
  if (!tutti.length) { toast(`Il modello non dà quantità per ${cosa}`, 6000); return }
  const stessa = dimArt ? tutti.filter((x) => x.dim === dimArt) : []
  const altre = tutti.filter((x) => !stessa.includes(x))
  const opz = (l: MetodoMisura[], sel: string): string => l.map((x) => `<option value="${esc(x.id)}"${x.id === sel ? ' selected' : ''}>${esc(x.etichetta)} (${x.dim})</option>`).join('')
  let val = { metodo: (stessa[0] ?? tutti[0])!.id, k: '1', nota: '' }
  let me: MetodoMisura
  let k: number
  for (;;) {
    const v = await finestra(`${art.codice || 'Voce'} — come si misura`,
      `<p class="lv-nota">${rifs.length} ${rifs.length === 1 ? 'scelto' : 'scelti'} · unità dell'articolo: <b>${esc(art.um || '—')}</b>. Ogni elemento diventa una riga di misura: la quantità letta dal modello (L1) per il correttivo (L2).</p>
      <label class="lv-f"><span>Quantità dal modello</span><select name="metodo">${
        stessa.length && altre.length
          ? `<optgroup label="In ${esc(art.um)}">${opz(stessa, val.metodo)}</optgroup><optgroup label="Altre quantità (serve un correttivo)">${opz(altre, val.metodo)}</optgroup>`
          : opz(tutti, val.metodo)}</select></label>
      ${campo('k', 'Correttivo (moltiplica la quantità)', val.k, 'inputmode="decimal"')}
      ${campo('nota', 'Nota del correttivo (facoltativa)', val.nota, 'placeholder="es. 100 kg di ferro per m³"')}
      <p class="lv-nota">Il correttivo resta nella riga e nel modello: «Aggiorna dal modello» rilegge solo la quantità.</p>`, 'Crea la voce')
    if (!v) return
    val = { metodo: v.metodo ?? val.metodo, k: v.k ?? '1', nota: (v.nota ?? '').trim() }
    me = metodo(val.metodo) ?? tutti[0]!
    const t = val.k.trim().replace(/\s/g, '')
    k = t === '' ? 1 : Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)
    if (!Number.isFinite(k) || k === 0) { toast('Il correttivo è un numero diverso da zero (es. 100 o 0,85)', 6000); continue }
    if (dimArt && me.dim !== dimArt && k === 1) {
      toast(`L'articolo è in ${art.um}, la quantità scelta in ${me.dim}: serve un correttivo che passi dall'una all'altra`, 7000); continue
    }
    break
  }
  const { righe, senzaValore } = righeDaModello(m, rifs, me.id, { k, ...(val.nota ? { nota: val.nota } : {}) })
  if (!righe.length) { toast('Nessuna quantità da leggere per la scelta', 6000); return }
  const tot = righe.reduce((s, x) => s + x.quantita, 0)
  aggiorna((l) => {
    let x = prezzario ? registraPrezzario(l, prezzario) : l
    let voceId: string
    if (typeof a === 'string') { const v = aggiungiVoce(x, r.id, { articolo: a }); x = v.lavoro; voceId = v.id }
    else {
      // in perizia un articolo che il contratto non ha è un nuovo prezzo
      const v = voceDaArticolo(x, r.id, r.tipo === 'perizia' ? { ...a, origine: 'np', codiceOrig: a.codiceOrig || a.codice } : a)
      x = v.lavoro; voceId = v.id
    }
    return modificaVoce(x, r.id, voceId, { misure: righe })
  }, `${art.codice || 'Voce'} in ${sigla(r.numero)}: ${righe.length} righe, ${tot.toLocaleString('it-IT', { maximumFractionDigits: 2 })} ${k === 1 ? me.dim : art.um || ''}${senzaValore.length ? ` · ${senzaValore.length} senza quantità nel modello, non misurati` : ''}`)
}

/* ── Aggiorna dal modello ─────────────────────────────────────────────── */

export function lvBimAggiorna(): void {
  const r = revAperta(); const m = L.bim
  if (!m) return
  if (!r) { toast('Le misure si aggiornano nel computo in lavorazione (o nella perizia in bozza)'); return }
  const es = aggiornaDaModello(r.voci, m)
  if (!es.righe) { toast(`In ${sigla(r.numero)} non ci sono righe di misura nate dal modello`); return }
  if (!es.cambiate && !es.mancanti) { toast(`Le ${es.righe} righe dal modello sono già allineate`); return }
  aggiorna((l) => conRevisioneAperta(l, r.id, (rr) => risolviRichiami({ ...rr, voci: es.voci })),
    `${es.righe} righe dal modello · ${es.cambiate} aggiornate${es.mancanti ? ` · ${es.mancanti} con elementi non più nel modello (segnate ⚠, quantità lasciata com'era)` : ''}`)
}

/* ── Le voci memorizzate nel modello: scrivere, riprendere ───────────────── */

/** Per ogni elemento del modello: le voci che il computo gli assegna e il suo stato. */
function datiPerElemento(): Map<string, DatiIfcElemento> {
  const m = L.bim; const r = revisioneDiRiferimento()
  const out = new Map<string, DatiIfcElemento>()
  if (!m) return out
  const cod = new Map((r?.articoli ?? []).map((a) => [a.id, a.codice || a.descrizione.slice(0, 24)]))
  const ass = r ? assegnazioniDaComputo(r.voci, (id) => cod.get(id) ?? '?') : new Map()
  const mis = misurati()
  for (const e of m.elementi) out.set(e.guid, { assegnazioni: ass.get(e.guid) ?? [], stato: statoElemento(e, mis) })
  return out
}

/** Scrive in Archicad, per tutti gli elementi del modello, le voci assegnate e lo stato. */
export async function lvBimScriviArchicad(): Promise<void> {
  const m = L.bim; if (!m) return
  const dati = datiPerElemento()
  const conVoci = [...dati.values()].filter((d) => d.assegnazioni.length).length
  toast('Scrittura in Archicad…', 120_000)
  try {
    const es = await scriviArchicad(chiama, [...dati].map(([guid, d]) => ({ guid, ...d })))
    const fatto = `In Archicad: ${es.scritti} elementi aggiornati, ${conVoci} con voci`
    if (es.falliti.length) {
      // di solito oggetti su layer bloccati (anche quelli dei componenti aggiuntivi), moduli collegati, elementi non riservati in Teamwork
      const id = new Map(m.elementi.map((e) => [e.guid, e.id]))
      const quali = [...new Set(es.falliti.map((g) => id.get(g) ?? g.slice(0, 8)))]
      const conVociFalliti = es.falliti.filter((g) => dati.get(g)?.assegnazioni.length).length
      toast(`${fatto} · ${es.falliti.length} non scrivibili, saltati: ${quali.slice(0, 6).join(', ')}${quali.length > 6 ? '…' : ''} (layer bloccato, modulo collegato o Teamwork)${conVociFalliti ? ` · ⚠ ${conVociFalliti} di questi hanno voci: sbloccali e riscrivi` : ''}`, 9000)
    } else toast(`${fatto} (Quadra / Assegnazioni, Voci EP, Stato computo)`, 5000)
    if (m.proprietaMancanti?.length) aggiorna((l) => (l.bim ? { ...l, bim: { ...l.bim, proprietaMancanti: [] } } : l))
  } catch (e) { toast((e as Error).message || String(e), 9000) }
}

/** Una copia del file IFC con il Pset «Quadra» su ogni elemento: si sceglie il file di partenza. */
export function lvBimSalvaIfc(): void {
  const m = L.bim; if (!m) return
  const inp = document.createElement('input')
  inp.type = 'file'; inp.accept = '.ifc'
  inp.onchange = async (): Promise<void> => {
    const f = inp.files?.[0]; if (!f) return
    try {
      const testo = await f.text()
      const es = scriviAssegnazioniIfc(testo, datiPerElemento())
      if (!es.elementi) throw new Error(`Nessun elemento di questo file è nel modello letto: è lo stesso IFC (${m.nome})?`)
      const nome = f.name.replace(/(\.quadra)?\.ifc$/i, '') + '.quadra.ifc'
      salvaFile(nome, es.testo, 'application/x-step')
      toast(`${nome}: ${es.elementi} elementi con il Pset «Quadra»${es.sostituiti ? ` (sostituiti ${es.sostituiti} di prima)` : ''}. Il file di partenza resta com'era.`, 6000)
    } catch (e) { toast((e as Error).message || String(e), 8000) }
  }
  inp.click()
}

/**
 * RIPRENDI IL LAVORO: le voci memorizzate nel modello che il computo aperto
 * non ha. Ogni articolo si cerca per codice nell'elenco della revisione; le
 * righe si aggiungono alla voce di quell'articolo già misurata dal modello con
 * lo stesso metodo, o a una voce nuova. I codici che l'elenco non ha si
 * elencano: l'articolo va prima portato nell'elenco (niente prezzi inventati).
 */
export async function lvBimRiprendi(): Promise<void> {
  const m = L.bim; const r = revAperta()
  if (!m) return
  if (!r) { toast('Per riprendere le voci serve un computo in lavorazione (o una perizia in bozza)'); return }
  const gruppi = daRiprendere(m, misurati())
  if (!gruppi.length) { toast('Il computo ha già tutte le voci memorizzate nel modello'); return }
  const art = (c: string) => r.articoli.find((a) => a.codice.trim() === c.trim())
  const si = gruppi.filter((g) => art(g.codice)), no = gruppi.filter((g) => !art(g.codice))
  const riga = (g: DaRiprendere): string => `<li><b>${esc(g.codice)}</b> · ${esc(metodo(g.metodo)?.etichetta ?? g.metodo)}${g.k ? ` × ${g.k.toLocaleString('it-IT')}` : ''}${g.nota ? ` (${esc(g.nota)})` : ''} · ${g.rifs.length} ${g.rifs.length === 1 ? 'elemento' : 'elementi'}</li>`
  const ok = await openModal({
    title: 'Riprendi le voci dal modello',
    body: Object.assign(document.createElement('div'), { className: 'lv-form', innerHTML: `
      <p class="lv-nota">Il modello porta voci assegnate che ${esc(sigla(r.numero))} non ha: le righe di misura si aggiungono, con le quantità lette adesso.</p>
      ${si.length ? `<ul class="lv-bim-lista">${si.map(riga).join('')}</ul>` : ''}
      ${no.length ? `<p class="lv-nota">Non sono nell'elenco prezzi di ${esc(sigla(r.numero))}, e restano fuori finché non ce li porti:</p><ul class="lv-bim-lista">${no.map(riga).join('')}</ul>` : ''}` }),
    actions: [{ label: 'Annulla', variant: 'ghost', value: false }, ...(si.length ? [{ label: 'Riprendi', variant: 'accent' as const, value: true }] : [])],
  })
  if (ok !== true) return
  // le righe si preparano prima: il messaggio dice quante sono
  const piano = si.map((g) => ({ a: art(g.codice)!, metodo: g.metodo, k: g.k ?? 1, rr: righeDaModello(m, g.rifs, g.metodo, { ...(g.k ? { k: g.k } : {}), ...(g.nota ? { nota: g.nota } : {}) }).righe })).filter((x) => x.rr.length)
  const righe = piano.reduce((t, x) => t + x.rr.length, 0)
  const vociDi = (rv: Revisione, x: (typeof piano)[number]) => rv.voci.find((y) => y.articolo === x.a.id && y.misure.some((z) => z.bim?.metodo === x.metodo && correttivoRiga(z) === x.k))
  const nuove = piano.filter((x) => !vociDi(r, x)).length
  aggiorna((l) => {
    let x = l
    for (const p of piano) {
      const { a, rr } = p
      const rv = x.revisioni.find((y) => y.id === r.id)!
      const v = vociDi(rv, p)
      if (v) x = modificaVoce(x, r.id, v.id, { misure: [...v.misure, ...rr] })
      else { const n = aggiungiVoce(x, r.id, { articolo: a.id }); x = modificaVoce(n.lavoro, r.id, n.id, { misure: rr }) }
    }
    return x
  }, `Riprese ${righe} righe di misura${nuove ? `, ${nuove} voci nuove` : ''}${no.length ? ` · ${no.length} codici non sono nell'elenco` : ''}`)
}
