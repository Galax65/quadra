/**
 * COMANDI — i prezzi dell'elenco (variazione, prezzario, nuovi prezzi, confronto) e la libreria personale.
 * (Diviso da main.ts: vedi l'intestazione di main.ts.)
 */
import { leggiNumeroTesto } from '../../shared/campo-numero'
import { aggiungiALibreria, leggiLibreria, scriviLibreria, testoLibreria } from '../../shared/compositore/libreria-personale'
import { aggiungiArticolo, aggiungiVoce, analisiDi, applicaPrezzario, confrontaConPrezzario, modificaVoce, nuovaAnalisi, rendiNuovoPrezzo, variaPrezzi } from '../../shared/lavoro'
import { caricaPrezzario } from '../../shared/prezzari/carica'
import { openModal } from '../../shared/ui/components/modal'
import { lvPzApri } from './comandi-pannello'
import { articoloDi } from './comandi-voci'
import { campo, finestra, scelta } from './finestre'
import { apri, revAperta } from './main'
import { fmt } from './schermata'
import { L, aggiorna, apriMisure, corrente, esc, pz, render, rev, toast } from './stato'

/* ── I prezzi dell'elenco: variazione, prezzario, nuovi prezzi, confronto ─ */

export async function lvVariaPrezzi(): Promise<void> {
  const r = rev(); if (!r || r.stato !== 'aperta') return
  const v = await finestra('Varia i prezzi', `
    <p class="lv-nota">Tutti i prezzi dell'elenco (non la sicurezza) cambiano della stessa percentuale; ogni cambio resta nello storico dell'articolo.</p>
    <div class="lv-righe">${campo('pct', 'Variazione %', '', 'inputmode="decimal" placeholder="es. +3,5 o -2" style="width:140px"')}${campo('nota', 'Motivo', '', 'placeholder="es. aggiornamento ISTAT"')}</div>`, 'Applica')
  if (!v) return
  const pct = leggiNumeroTesto(v.pct.replace('+', ''))
  if (pct == null || !Number.isFinite(pct) || pct === 0) { toast('Percentuale non valida'); return }
  let n = 0
  aggiorna((l) => { const x = variaPrezzi(l, r.id, pct, { nota: v.nota.trim() || undefined }); n = x.n; return x.lavoro })
  toast(`${n} prezzi variati del ${fmt(pct)}%`)
}
export async function lvPrezziDaPrezzario(): Promise<void> {
  const r = rev(); if (!r || r.stato !== 'aperta') return
  if (!pz.righe.length) { toast('Scegli prima il prezzario nella scheda «Prezzario» a destra: il confronto si fa con quello'); lvPzApri('prezzario'); return }
  const p = pz.prezzari.find((y) => y.id === pz.prezzario)
  const diff = confrontaConPrezzario(r, pz.righe)
  if (!diff.length) { toast(`Nessun prezzo diverso da ${p?.nome || 'quel prezzario'} (per codice)`); return }
  const body = document.createElement('div'); body.className = 'lv-form'
  body.innerHTML = `<p class="lv-nota">${diff.length} articol${diff.length === 1 ? 'o ha' : 'i hanno'} un prezzo diverso da <b>${esc(p?.nome || 'prezzario')}</b>. Spunta quelli da aggiornare: il cambio resta nello storico.</p>
    <div class="lv-cfr-scorre"><table class="lv-cfr"><thead><tr><th></th><th>Codice</th><th>Descrizione</th><th>Attuale</th><th>Prezzario</th></tr></thead><tbody>
    ${diff.map((d, i) => `<tr><td><input type="checkbox" data-i="${i}" checked></td><td class="lv-cfr-cod">${esc(d.codice)}</td><td>${esc(d.descrizione)}</td><td>${d.attuale != null ? '€ ' + fmt(d.attuale) : '—'}</td><td>€ ${fmt(d.nuovo)}${d.diffPct != null ? ` (${d.diffPct > 0 ? '+' : ''}${fmt(d.diffPct)}%)` : ''}</td></tr>`).join('')}
    </tbody></table></div>`
  const ok = await openModal({ title: 'Prezzi dal prezzario', body, actions: [{ label: 'Annulla', variant: 'ghost', value: false }, { label: 'Aggiorna', variant: 'accent', value: true }] })
  if (ok !== true) return
  const scelte = [...body.querySelectorAll<HTMLInputElement>('input[data-i]')].filter((x) => x.checked).map((x) => diff[Number(x.dataset.i)])
  aggiorna((l) => applicaPrezzario(l, r.id, scelte, `dal prezzario ${p?.nome || ''}`.trim()), `${scelte.length} prezzi aggiornati`)
}
export function lvRendiNP(voceId: string): void {
  const r = rev(); if (!r) return
  const v = r.voci.find((x) => x.id === voceId); if (!v) return
  let codice = ''
  aggiorna((l) => { const x = rendiNuovoPrezzo(l, r.id, v.articolo); codice = x.codice; return x.lavoro })
  if (codice) toast(`Ora è il nuovo prezzo ${codice}`)
}
/** Un codice in tutti i prezzari del programma: prezzo per prezzario. */
export async function lvConfrontaCodice(codice: string): Promise<void> {
  if (!codice) return
  toast(`Cerco ${codice} in ${pz.prezzari.length} prezzari…`)
  const trovati: { nome: string; prezzo: number; um: string }[] = []
  for (const p of pz.prezzari) {
    try {
      const righe = await caricaPrezzario(p.id)
      const x = righe.find((y) => (y.codice || '').trim() === codice.trim())
      if (x) trovati.push({ nome: p.nome, prezzo: x.prezzo, um: x.um })
    } catch { /* un prezzario illeggibile non ferma il confronto */ }
  }
  const body = document.createElement('div'); body.className = 'lv-form'
  body.innerHTML = trovati.length
    ? `<table class="lv-cfr"><thead><tr><th>Prezzario</th><th>U.M.</th><th>Prezzo</th></tr></thead><tbody>${trovati.map((t) => `<tr><td>${esc(t.nome)}</td><td>${esc(t.um)}</td><td>€ ${fmt(t.prezzo)}</td></tr>`).join('')}</tbody></table>`
    : `<p class="lv-nota">${esc(codice)} non c'è negli altri prezzari del programma.</p>`
  await openModal({ title: `Confronto: ${codice}`, body, actions: [{ label: 'Chiudi', variant: 'accent', value: true }] })
}

/* ── La libreria personale: voci e analisi da riusare ─────────────────── */

export function lvLibSalvaVoce(voceId: string): void {
  const r = rev(); if (!r) return
  const v = r.voci.find((x) => x.id === voceId); if (!v) return
  const a = articoloDi(r, v)
  const lib = aggiungiALibreria(leggiLibreria(), { nome: a.codice ? `${a.codice} — ${a.descrizione}` : a.descrizione, um: a.um || 'cad', breve: a.descrizione, estesa: a.estesa || a.descrizione })
  toast(scriviLibreria(lib) ? 'Salvata nella libreria' : 'Non riesco a salvare la libreria su questo dispositivo')
}
export function lvLibSalvaAnalisi(id: string): void {
  const a = analisiDi(L).find((x) => x.id === id); if (!a) return
  const lib = aggiungiALibreria(leggiLibreria(), { nome: `${a.codice} — ${a.descrizioneBreve}`, um: a.um || 'cad', breve: a.descrizioneBreve, estesa: a.descrizioneEstesa || a.descrizioneBreve, analisiPrezzi: JSON.parse(JSON.stringify(a)) })
  toast(scriviLibreria(lib) ? 'Analisi salvata nella libreria' : 'Non riesco a salvare la libreria su questo dispositivo')
}
/** Dalla libreria: una voce (nella revisione aperta) o un'analisi (nel lavoro). */
/** Dalla libreria dello studio: le VOCI dalla barra della revisione (entrano
 *  nella revisione aperta), le ANALISI dalla sidebar (entrano fra le analisi). */
export async function lvLibInserisci(tipo: 'voci' | 'analisi' = 'voci'): Promise<void> {
  const lib = leggiLibreria().filter((x) => (tipo === 'analisi') === !!x.analisiPrezzi)
  if (!lib.length) {
    toast(tipo === 'analisi' ? 'Nessuna analisi nella libreria: «★ Salva nella libreria» dal tasto destro su un\'analisi'
      : 'Nessuna voce nella libreria: «★ Salva nella libreria» dal tasto destro su una voce'); return
  }
  const v = await finestra(tipo === 'analisi' ? 'Analisi dalla libreria' : 'Voce dalla libreria', `
    <p class="lv-nota">${tipo === 'analisi' ? 'Le analisi salvate su questo dispositivo: quella scelta entra fra le analisi del lavoro.' : 'Le voci salvate su questo dispositivo: quella scelta entra nella revisione aperta come voce libera (il prezzo si scrive).'}</p>
    ${scelta('id', tipo === 'analisi' ? 'Analisi' : 'Voce', lib.map((x): [string, string] => [x.id, `${x.nome} (${x.um})`]))}`, 'Inserisci')
  if (!v) return
  const x = lib.find((y) => y.id === v.id); if (!x) return
  if (x.analisiPrezzi) {
    let id = ''
    aggiorna((l) => { const n = nuovaAnalisi(l, {}); id = n.id; return { ...n.lavoro, analisi: analisiDi(n.lavoro).map((a) => (a.id === id ? { ...JSON.parse(JSON.stringify(x.analisiPrezzi)), id, codice: a.codice } : a)) } }, 'Analisi dalla libreria')
    if (id) apri(`pagina:analisi:${id}`)
    return
  }
  const r = revAperta(); if (!r) { toast('Per inserire una voce serve una revisione aperta'); return }
  if (corrente !== r.id) apri(r.id)
  const t = testoLibreria(x)
  let voceId = ''
  aggiorna((l) => {
    const a = aggiungiArticolo(l, r.id, { codice: '', descrizione: t.breve, ...(t.estesa && t.estesa !== t.breve ? { estesa: t.estesa } : {}), um: x.um, prezzo: null, origine: r.tipo === 'perizia' ? 'np' : 'manuale' })
    const nv = aggiungiVoce(a.lavoro, r.id, { articolo: a.id }); voceId = nv.id
    return modificaVoce(nv.lavoro, r.id, nv.id, { misure: [{ descrizione: '', quantita: 0 }] })
  }, 'Voce dalla libreria: scrivi codice e prezzo con ✎, e le misure')
  if (voceId) { apriMisure(voceId); render() }
}
