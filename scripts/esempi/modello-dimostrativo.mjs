/**
 * IL MODELLO IFC DIMOSTRATIVO — una casa di due piani, inventata: fondazioni,
 * pilastri e travi, muri a strati, solai, copertura, porte, finestre e locali,
 * con le quantità come le esporta Archicad (BaseQuantities, ArchiCADQuantities,
 * parti per gli strati). Serve a provare la pagina «Modello BIM» senza un
 * modello proprio, e alle immagini del README.
 *
 *   node scripts/esempi/modello-dimostrativo.mjs   → esempi/Modello-dimostrativo.ifc
 *
 * Dati inventati, nessun progetto reale. Gli identificativi sono fissi (il file
 * rigenerato è identico), così le voci assegnate si ritrovano.
 */
import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const righe = []
let n = 0
const id = () => ++n
const add = (s) => { const i = id(); righe.push(`#${i}=${s};`); return i }
const t = (s) => `'${String(s).replace(/'/g, "''").replace(/[^\x20-\x7e]/g, (c) => `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`)}'`
const num = (x) => { const s = String(Math.round(x * 1e6) / 1e6); return s.includes('.') || s.includes('e') ? s : s + '.' }
// identificativi fissi: un contatore che diventa un GUID «alla Archicad» e un GlobalId di 22 caratteri
let g = 0
const guid = () => { g++; const h = g.toString(16).toUpperCase().padStart(12, '0'); return `0D3E0000-0000-4000-8000-${h}` }
const gid = () => `3Qd${String(g).padStart(5, '0')}xx${'0'.repeat(12)}`.slice(0, 22)

const OH = '$'
const piani = {}
for (const [nome, quota] of [['Fondazioni', -0.6], ['Piano Terra', 0], ['Piano Primo', 3.1], ['Copertura', 6.2]]) {
  guid(); piani[nome] = { id: add(`IFCBUILDINGSTOREY(${t(gid())},${OH},${t(nome)},$,$,$,$,$,.ELEMENT.,${num(quota)})`), el: [], zone: [] }
}

/** Un insieme di quantità e il legame con l'oggetto. */
function quantita(ogg, nomeInsieme, q) {
  const qq = Object.entries(q).filter(([, v]) => v != null).map(([k, v]) => {
    const tipo = /Volume/i.test(k) ? 'IFCQUANTITYVOLUME' : /Area|Superficie/i.test(k) ? 'IFCQUANTITYAREA' : 'IFCQUANTITYLENGTH'
    return add(`${tipo}(${t(k)},$,$,${num(v)})`)
  })
  if (!qq.length) return
  guid(); const s = add(`IFCELEMENTQUANTITY(${t(gid())},${OH},${t(nomeInsieme)},$,$,(${qq.map((x) => '#' + x).join(',')}))`)
  guid(); add(`IFCRELDEFINESBYPROPERTIES(${t(gid())},${OH},$,$,(#${ogg}),#${s})`)
}
function proprieta(ogg, insieme, p) {
  const pp = Object.entries(p).map(([k, v]) => add(`IFCPROPERTYSINGLEVALUE(${t(k)},$,IFCLABEL(${t(v)}),$)`))
  guid(); const s = add(`IFCPROPERTYSET(${t(gid())},${OH},${t(insieme)},$,(${pp.map((x) => '#' + x).join(',')}))`)
  guid(); add(`IFCRELDEFINESBYPROPERTIES(${t(gid())},${OH},$,$,(#${ogg}),#${s})`)
}
const materiali = new Map()
const materiale = (nome) => { if (!materiali.has(nome)) materiali.set(nome, add(`IFCMATERIAL(${t(nome)})`)); return materiali.get(nome) }

/** Un elemento con le sue parti (gli strati): [materiale, spessore]; area di ogni strato = area. */
function elemento(tipo, idEl, piano, struttura, q, strati = [], area = 0, extra = '') {
  const tag = guid()
  const e = add(`${tipo}(${t(gid())},${OH},${t(idEl)},$,$,$,$,${t(tag)}${extra})`)
  quantita(e, 'BaseQuantities', q.base ?? {})
  if (q.ac) quantita(e, 'ArchiCADQuantities', q.ac)
  proprieta(e, 'ArchiCADProperties', { 'Struttura Composta': struttura, 'Renovation Status': 'New' })
  if (strati.length) {
    const parti = strati.map(([mat, sp, a]) => {
      guid(); const p = add(`IFCBUILDINGELEMENTPART(${t(gid())},${OH},'Parte',$,$,$,$,$)`)
      const ar = a ?? area
      quantita(p, 'Component Quantities', { 'Area Proiettata Componente (Netta)': ar, 'Volume Componente (Netto)': ar * sp, 'Spessore Componente': sp })
      guid(); add(`IFCRELASSOCIATESMATERIAL(${t(gid())},${OH},$,$,(#${p}),#${materiale(mat)})`)
      return p
    })
    guid(); add(`IFCRELAGGREGATES(${t(gid())},${OH},$,$,#${e},(${parti.map((x) => '#' + x).join(',')}))`)
  }
  piani[piano].el.push(e)
  return e
}

// ── fondazioni: travi rovesce 0,60 × 0,50 su magrone
const CLS = 'Calcestruzzo C25/30'
for (const [i, L] of [[1, 10], [2, 8], [3, 10], [4, 8]]) {
  elemento('IFCFOOTING', `FO${String(i).padStart(2, '0')}`, 'Fondazioni', 'Trave di fondazione 60×50',
    { base: { Length: L, Width: 0.6, Height: 0.5, NetVolume: L * 0.6 * 0.5 } },
    [['Magrone', 0.1, L * 0.7], [CLS, 0.5, L * 0.6]], 0, ',.STRIP_FOOTING.')
}
// ── pilastri e travi
for (const piano of ['Piano Terra', 'Piano Primo']) {
  for (let i = 1; i <= 4; i++) {
    const k = piano === 'Piano Terra' ? i : i + 4
    elemento('IFCCOLUMN', `PI${String(k).padStart(2, '0')}`, piano, 'Pilastro 30×30', { base: { Length: 3, Height: 3, Width: 0.3, NetVolume: 0.27 } }, [[CLS, 0.3, 0.9]])
  }
  for (const [i, L] of [[1, 10], [2, 8], [3, 10], [4, 8]]) {
    const k = piano === 'Piano Terra' ? i : i + 4
    elemento('IFCBEAM', `TR${String(k).padStart(2, '0')}`, piano, 'Trave 30×50', { base: { Length: L, Width: 0.3, Height: 0.5, NetVolume: L * 0.15 } }, [[CLS, 0.3, L * 0.5]])
  }
}
// ── muri: esterni a cappotto, interni in forato
const ESTERNO = [['Intonaco esterno', 0.015], ['Isolante EPS', 0.1], ['Laterizio portante', 0.3], ['Intonaco interno', 0.015]]
const INTERNO = [['Intonaco interno', 0.015], ['Laterizio forato', 0.08], ['Intonaco interno', 0.015]]
let m = 0
for (const piano of ['Piano Terra', 'Piano Primo']) {
  for (const [L, aperture] of [[10, 4.56], [8, 1.68], [10, 3.36], [8, 1.68]]) {
    m++
    const H = 3, A = L * H - aperture
    elemento('IFCWALLSTANDARDCASE', `MU${String(m).padStart(2, '0')}`, piano, 'Muro esterno a cappotto 43', {
      base: { Length: L, Height: H, Width: 0.43, NetVolume: A * 0.43, NetSideArea: A },
      ac: { 'Area Superficie del Muro sulla Faccia Interna (Netto)': A - 1.2, 'Area Superficie del Muro sulla Faccia Esterna (Netto)': A + 1.4 },
    }, ESTERNO, A)
  }
  for (const L of piano === 'Piano Terra' ? [6, 4.5] : [6, 4.5, 3.5]) {
    m++
    const H = 2.7, A = L * H - 1.68
    elemento('IFCWALLSTANDARDCASE', `MU${String(m).padStart(2, '0')}`, piano, 'Tramezzo in forato 11', {
      base: { Length: L, Height: H, Width: 0.11, NetVolume: A * 0.11, NetSideArea: A },
      ac: { 'Area Superficie del Muro sulla Faccia Interna (Netto)': A, 'Area Superficie del Muro sulla Faccia Esterna (Netto)': A },
    }, INTERNO, A)
  }
}
// ── solai e copertura
elemento('IFCSLAB', 'SO01', 'Piano Terra', 'Solaio contro terra', { base: { NetArea: 80, NetVolume: 80 * 0.37, Perimeter: 36, Width: 0.37 } },
  [['Vespaio aerato', 0.25], ['Massetto', 0.06], ['Pavimento in gres', 0.01]], 80, ',.FLOOR.')
elemento('IFCSLAB', 'SO02', 'Piano Primo', 'Solaio in laterocemento 24+4', { base: { NetArea: 80, NetVolume: 80 * 0.35, Perimeter: 36, Width: 0.35 } },
  [['Laterocemento', 0.28], ['Massetto', 0.06], ['Pavimento in gres', 0.01]], 80, ',.FLOOR.')
elemento('IFCSLAB', 'CO01', 'Copertura', 'Tetto in legno ventilato', {
  base: { NetArea: 96, NetVolume: 96 * 0.27, Width: 0.27 },
  ac: { 'Lunghezza Gronde': 20, 'Lunghezza Colmi': 10 },
}, [['Tavolato in legno', 0.03], ['Fibra di legno', 0.16], ['Tegole in laterizio', 0.08]], 96, ',.ROOF.')
// ── porte e finestre
let d = 0, f = 0
for (const [piano, porte, finestre] of [['Piano Terra', [[2.1, 1.2], [2.1, 0.8], [2.1, 0.8]], 4], ['Piano Primo', [[2.1, 0.8], [2.1, 0.8], [2.1, 0.8]], 4]]) {
  for (const [h, l] of porte) { d++; elemento('IFCDOOR', `PO${String(d).padStart(2, '0')}`, piano, l > 1 ? 'Portoncino d\'ingresso' : 'Porta interna', { base: {} }, [], 0, `,${num(h)},${num(l)}`) }
  for (let i = 0; i < finestre; i++) { f++; elemento('IFCWINDOW', `FI${String(f).padStart(2, '0')}`, piano, 'Finestra 120×140', { base: {} }, [], 0, `,1.4,1.2`) }
}
// ── locali: pavimento, soffitto, pareti, perimetro e altezza
let z = 0
for (const [piano, locali] of [['Piano Terra', [['Soggiorno', 30, 22], ['Cucina', 16, 16], ['Bagno', 6, 10], ['Disimpegno', 8, 12]]], ['Piano Primo', [['Camera', 18, 17], ['Camera', 14, 15], ['Bagno', 7, 10.6], ['Studio', 12, 14]]]]) {
  for (const [nome, a, p] of locali) {
    z++; guid()
    const s = add(`IFCSPACE(${t(gid())},${OH},${t(String(z))},$,$,$,$,${t(nome)},.ELEMENT.,.INTERNAL.,$)`)
    quantita(s, 'BaseQuantities', { NetFloorArea: a, NetCeilingArea: a, NetWallArea: p * 2.7 - 3, Height: 2.7, NetPerimeter: p })
    piani[piano].zone.push(s)
  }
}

// ── la struttura spaziale
guid(); const progetto = add(`IFCPROJECT(${t(gid())},${OH},'Casa dimostrativa',$,$,$,$,$,$)`)
guid(); const sito = add(`IFCSITE(${t(gid())},${OH},'Sito',$,$,$,$,$,.ELEMENT.,$,$,$,$,$)`)
guid(); const edificio = add(`IFCBUILDING(${t(gid())},${OH},'Casa dimostrativa',$,$,$,$,$,.ELEMENT.,$,$,$)`)
guid(); add(`IFCRELAGGREGATES(${t(gid())},${OH},$,$,#${progetto},(#${sito}))`)
guid(); add(`IFCRELAGGREGATES(${t(gid())},${OH},$,$,#${sito},(#${edificio}))`)
guid(); add(`IFCRELAGGREGATES(${t(gid())},${OH},$,$,#${edificio},(${Object.values(piani).map((p) => '#' + p.id).join(',')}))`)
for (const p of Object.values(piani)) {
  if (p.el.length) { guid(); add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${t(gid())},${OH},$,$,(${p.el.map((x) => '#' + x).join(',')}),#${p.id})`) }
  if (p.zone.length) { guid(); add(`IFCRELAGGREGATES(${t(gid())},${OH},$,$,#${p.id},(${p.zone.map((x) => '#' + x).join(',')}))`) }
}

const testo = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [CoordinationView_V2.0, QuantityTakeOffAddOnView]'),'2;1');
FILE_NAME('Modello-dimostrativo.ifc','2026-01-01T00:00:00',('Quadra'),('Quadra'),'Quadra','Quadra: modello dimostrativo','');
FILE_SCHEMA(('IFC2X3'));
ENDSEC;
DATA;
${righe.join('\n')}
ENDSEC;
END-ISO-10303-21;
`
writeFileSync(join(ROOT, 'esempi/Modello-dimostrativo.ifc'), testo)
console.log(`esempi/Modello-dimostrativo.ifc: ${n} entità, ${(testo.length / 1024).toFixed(0)} kB`)
