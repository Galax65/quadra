/**
 * COMANDI — le revisioni: nuovo computo, nuova da questa, descrizione, consegna, riapertura.
 * (Diviso da main.ts: vedi l'intestazione di main.ts.)
 */
import { type Fase, NOME_FASE, chiudi, descrivi, importiContratto, importiPerizia, numeroProposto, nuovoComputo, revisione, riapri, riapriAvanzamento, rinumera, sigla } from '../../shared/lavoro'
import { openModal } from '../../shared/ui/components/modal'
import { campo, finestra, opzFasi, scelta } from './finestre'
import { apri } from './main'
import { fmt, titoloAvanzamento } from './schermata'
import { L, aggiorna, av, oggi, rev } from './stato'

/* ── Comandi: le revisioni ────────────────────────────────────────────── */

export async function lvNuovoComputo(da?: string): Promise<string | null> {
  const computi = L.revisioni.filter((r) => r.tipo === 'computo').sort((a, b) => a.ordine - b.ordine)
  const src = da ? revisione(L, da) : computi[computi.length - 1]
  const v = await finestra('Nuova revisione di computo', `
    <p class="lv-nota">Una revisione di computo, in una fase qualunque. Il numero è proposto in ordine, ma si può cambiare (anche saltando: le revisioni del progetto che non toccano il computo non ne prendono uno).</p>
    <div class="lv-righe">
      ${scelta('fase', 'Fase', opzFasi(), src?.fase || 'PFTE')}
      ${campo('numero', 'Revisione n.', numeroProposto(L), 'inputmode="numeric" style="width:80px"')}
      ${campo('data', 'Data', oggi(), 'placeholder="gg/mm/aaaa"')}
    </div>
    ${campo('nome', 'Nome (facoltativo)', '', 'placeholder="es. Esecutivo dopo la conferenza dei servizi"')}
    ${scelta('da', 'Parti da', [['', 'un computo vuoto'], ...computi.map((r): [string, string] => [r.id, `${sigla(r.numero)} ${r.nome || NOME_FASE[r.fase || 'PFTE']} (${r.voci.length} voci)`])], src?.id || '')}
  `, 'Crea')
  if (!v) return null
  let id: string | null = null
  aggiorna((l) => {
    const r = nuovoComputo(l, { fase: v.fase as Fase, numero: Number(v.numero), data: v.data || oggi(), ...(v.da ? { da: v.da } : {}), ...(v.nome.trim() ? { nome: v.nome.trim() } : {}) })
    id = r.id
    return r.lavoro
  })
  if (id) apri(id)
  return id
}
export function lvNuovaDaQuesta(): void { const r = rev(); if (r) void lvNuovoComputo(r.id) }

export async function lvDescrivi(): Promise<void> {
  const r = rev(); if (!r) return
  const v = await finestra(`${sigla(r.numero)} — numero, fase, nome e data`, `
    <div class="lv-righe">
      ${campo('numero', 'Revisione n.', r.numero, 'inputmode="numeric" style="width:80px"')}
      ${r.tipo === 'computo' ? scelta('fase', 'Fase', opzFasi(), r.fase) : ''}
      ${campo('data', 'Data', r.data)}
    </div>
    ${campo('nome', 'Nome', r.nome || '')}
    <p class="lv-nota">Si correggono anche a revisione consegnata: non cambiano il contenuto.</p>
  `, 'Salva')
  if (!v) return
  aggiorna((l) => {
    let x = Number(v.numero) !== r.numero ? rinumera(l, r.id, Number(v.numero)) : l
    x = descrivi(x, r.id, { ...(v.fase ? { fase: v.fase as Fase } : {}), nome: v.nome.trim() || undefined, data: v.data || r.data })
    return x
  })
}

export async function lvConsegna(): Promise<void> {
  const r = rev(); if (!r) return
  if (r.tipo === 'perizia') {
    const i = importiPerizia(L, r.id)
    const v = await finestra(`Approvazione della perizia ${sigla(r.numero)}`, `
      <p class="lv-nota">La perizia si <b>chiude</b> e diventa il contratto vigente: i SAL successivi ne portano prezzi e numero. Contratto vigente € ${fmt(i.lordo.prima)} → con la perizia <b>€ ${fmt(i.lordo.dopo)}</b> (${i.lordo.differenza >= 0 ? '+' : '−'} € ${fmt(Math.abs(i.lordo.differenza))})${i.ribassoPct ? `; al netto del ribasso ${fmt(i.ribassoPct, 4)}%: € ${fmt(i.prima)} → € ${fmt(i.dopo)}` : ''}.</p>
      ${i.oltreQuinto ? `<p class="lv-nota"><b>Oltre il quinto d'obbligo</b> sul contratto originario (${fmt(i.variazionePct ?? 0)}%): serve l'atto di sottomissione dell'impresa.</p>` : ''}
      ${campo('data', 'Data di approvazione', oggi())}`, 'Approva')
    if (!v) return
    aggiorna((l) => chiudi(l, r.id, v.data || oggi()), `Perizia ${sigla(r.numero)} approvata: i SAL successivi ne portano i prezzi`)
    return
  }
  const contr = r.tipo === 'contratto'
  const ic = contr ? importiContratto(r) : null
  const v = await finestra(contr ? `Contratto ${sigla(r.numero)} in vigore` : `Consegna degli elaborati — ${sigla(r.numero)}`, contr ? `
    <p class="lv-nota">Il contratto entra <b>in vigore</b>: da qui si apre il SAL. Importo contrattuale <b>€ ${fmt(ic!.contrattuale)}</b> (base d'asta € ${fmt(ic!.baseAsta)}${ic!.ribassoPct != null ? `, ribasso ${fmt(ic!.ribassoPct, 4)}%` : ''}, sicurezza € ${fmt(ic!.sicurezza)}).</p>
    ${campo('data', 'Data', oggi())}` : `
    <p class="lv-nota">Si consegna il <b>progetto</b> (gli elaborati), non i lavori: la consegna dei lavori all'impresa si scrive nei tempi, in «Contratto, tempi e pagamenti». La revisione si <b>chiude</b>: da qui si legge e si stampa, non si modifica più. Per cambiarla si fa una revisione nuova; si può anche riaprire, finché niente ci poggia sopra (un contratto stipulato, per esempio).</p>
    ${campo('data', 'Data di consegna degli elaborati', oggi())}
  `, contr ? 'In vigore' : 'Consegna')
  if (!v) return
  aggiorna((l) => chiudi(l, r.id, v.data || oggi()), contr ? `Contratto ${sigla(r.numero)} in vigore: ora si apre il SAL n. 1` : `${sigla(r.numero)} consegnata: ora è in sola lettura`)
}

export async function lvRiapri(): Promise<void> {
  const a = av()
  if (a) {
    const ok = await openModal({ title: `Riaprire il ${titoloAvanzamento(a)}?`, message: 'Torna in bozza e le misure si possono cambiare. Se è già stato firmato o pagato, la correzione va fatta nel SAL successivo.', actions: [{ label: 'Annulla', variant: 'ghost', value: false }, { label: 'Riapri', variant: 'accent', value: true }] })
    if (ok === true) aggiorna((l) => riapriAvanzamento(l, a.id), `${titoloAvanzamento(a)} di nuovo in bozza`)
    return
  }
  const r = rev(); if (!r) return
  const ok = await openModal({ title: `Riaprire ${sigla(r.numero)}?`, message: 'Torna in lavorazione e si può modificare. Se la revisione è già stata consegnata a qualcuno, meglio farne una nuova.', actions: [{ label: 'Annulla', variant: 'ghost', value: false }, { label: 'Riapri', variant: 'accent', value: true }] })
  if (ok === true) aggiorna((l) => riapri(l, r.id), `${sigla(r.numero)} di nuovo in lavorazione`)
}
