# 08 — Studio: computo dal modello IFC (Archicad)

> Stato: **studio preliminare**, niente codice. Il computo dal modello è
> previsto **dopo la 1.0** (vedi [ROADMAP](../ROADMAP.md), «Dopo la 1.0 —
> modello BIM»). Questo documento prepara il lavoro: cosa configurare in
> Archicad, come dovrebbe essere la pagina in Quadra, cosa provare prima di
> scrivere una riga.

## 1. L'obiettivo, in una frase

Dal modello Archicad esportato in IFC, Quadra **legge le quantità**, permette
di **assegnare le voci di elenco prezzi** (anche a gruppi: una parete → muratura,
intonaco interno, intonaco esterno, tinteggiatura), **scrive il computo con le
quantità già misurate** e mostra **sul modello** quali elementi sono computati
e quali no. Come PriMus IFC, ma pensato per i modelli Archicad e dentro la
catena di Quadra (computo → revisioni → contratto → SAL).

Principi che restano fermi (dalla ROADMAP):

- **Il tecnico decide.** Le regole propongono, niente entra nel computo senza conferma.
- Ogni riga di misura **ricorda l'elemento** (GUID IFC) e la **regola** da cui viene.
- Niente AI per ora: assegnazione per **regole e filtri**, come PriMus.

## 2. Come fa PriMus IFC (il riferimento)

Dalle fonti pubbliche ACCA (pagina prodotto e guida rapida v8; la guida
operativa completa va letta a mano, il PDF è troppo pesante da scaricare qui):

| Funzione | Come la fa PriMus IFC |
|---|---|
| Apertura | Modello IFC (anche più file federati: architettonico, strutture, impianti) in un visore 3D. |
| Scelta delle entità | Tre modi: **automatico** (si scelgono almeno due entità, trova le simili), **automatico con filtri** (classe IFC + condizioni su nome, dimensioni, proprietà), **manuale**. |
| Colori in selezione | Rosso l'entità scelta, giallo le simili della stessa tipologia, verde quelle che entrano nel computo. |
| Regola di misurazione | Riga di misura con parti uguali, lunghezza, larghezza, H/peso scritti come formule su variabili del modello (area, lunghezza, altezza, volume, peso, qualsiasi proprietà IFC), righe positive e negative. Le regole si salvano come modelli riutilizzabili. |
| Computato / non computato | Sul modello si vedono, per tipo o per voce, le entità già nel computo e quelle ancora no. Clic su una voce → si accendono le sue entità, e viceversa. |
| Nuova versione del modello | «Ricalcola misure»: rilancia ogni regola, aggiorna le quantità, toglie le entità sparite e produce un **report delle variazioni**. |
| Prezzari | #TagBIM: etichette nelle descrizioni delle voci che le legano a tipi di oggetto; controllo di compatibilità voce ↔ proprietà dell'oggetto. |

Quello che **Quadra aggiunge** rispetto a PriMus IFC: il computo dal modello
vive nella stessa catena di revisioni, quindi un aggiornamento del modello dopo
la consegna diventa una **revisione nuova** (con il confronto voce per voce che
Quadra ha già), non una sovrascrittura.

## 3. Lato Archicad: il traduttore IFC «per Quadra»

L'idea è **consegnare un traduttore pronto** (Archicad lo salva come file e lo
si importa in Gestione traduttori IFC), più una **checklist di prova** sul
modello. Le impostazioni proposte, da verificare su un modello vero:

### 3.1 Schema e vista
- **IFC4**, Reference View (ripiego: IFC2x3 Coordination View 2.0, se la
  versione di Archicad o il modello lo richiede).
- Esportare **tutto il modello** (non solo il visibile), per non perdere elementi
  nascosti da lucidi o filtri di vista.

### 3.2 Quantità (il punto decisivo)
- **«IFC Base Quantities» attivo** (Dati derivati da esportare). Dà
  `Qto_WallBaseQuantities`, `Qto_SlabBaseQuantities`, ecc.: lunghezza, altezza,
  area lorda e netta di faccia, volume lordo e netto.
- **Mappatura delle proprietà** → un insieme di proprietà dedicato,
  **`Quadra_Quantita`**, con le quantità di Archicad che il computo italiano usa
  e che le Base Quantities non danno: superficie lato interno ed esterno della
  parete, superficie delle aperture, superficie superiore e inferiore dei solai,
  perimetro, volume per strato, area del vano dei serramenti. È anche la strada
  per gli **oggetti GDL**, che non ricevono Base Quantities da soli.
- Un secondo insieme, **`Quadra_Info`**: ID Archicad dell'elemento, piano,
  nome del tipo / composito / profilo, materiale costruttivo principale.

Limiti noti, da tenere nella checklist (forum Graphisoft):
- **pali e plinti**: solo il volume netto;
- **condotti e tubazioni MEP**: niente Base Quantities;
- **oggetti GDL**: quantità solo tramite mappatura.

### 3.3 Strati e compositi
- Pareti e solai multistrato esportati come **un elemento con gli strati**
  (`IfcMaterialLayerSet`, con gli spessori), non spezzati in parti: un GUID per
  parete, e gli strati si misurano in Quadra (area × spessore, o solo area per
  intonaci e finiture).
- Da provare l'alternativa «strati come parti» (`IfcBuildingElementPart`, un
  GUID per strato) e scegliere sul modello di prova.

### 3.4 Classificazione
- **Classificazione dell'elemento** esportata: se lo studio usa una
  classificazione propria (o una «Quadra» fornita da noi), l'assegnazione delle
  voci può partire da lì invece che dalla sola classe IFC.

### 3.5 GUID stabili
- Il computo dal modello regge solo se lo **stesso elemento** ha lo **stesso
  GUID** a ogni esportazione. Archicad lo garantisce per gli elementi che
  restano gli stessi. Copia/incolla, cancella-e-ridisegna ed elementi esplosi
  producono invece GUID nuovi, quindi elementi «nuovi» per Quadra. Va scritto
  nella guida per chi modella.

### 3.6 Checklist di prova (da fare su un modello reale)
1. Per ogni tipo di elemento (pareti, solai, tetti, pilastri, travi,
   fondazioni, scale, serramenti, oggetti, zone/locali), le quantità arrivano?
   Sono coerenti con gli abachi di Archicad?
2. Aperture: area netta della parete e area dei vani tornano?
3. Riesportazione dopo una modifica: i GUID degli elementi non toccati restano uguali?
4. Peso del file e tempi di apertura (modello piccolo, medio, grande).

## 4. Lato Quadra: la pagina «Modello»

### 4.1 Il visore
| Opzione | Licenza | Giudizio |
|---|---|---|
| **web-ifc** + **@thatopen/components** (That Open Engine, three.js) | MPL-2.0 / MIT | **Scelta proposta.** Gira nel browser e in Electron (WASM), legge IFC2x3/IFC4, proprietà e quantità, selezione e evidenziazione, gestisce modelli grandi. Compatibile con la licenza MIT di Quadra. Da verificare le licenze esatte delle versioni installate. |
| xeokit | AGPL-3.0 | Scartata: obbligherebbe Quadra ad AGPL o a una licenza commerciale. |
| IfcOpenShell | LGPL (Python) | Utile più avanti (calcolo di quantità dalla geometria quando il file non le ha), ma richiede Python: non per la prima versione. |

### 4.2 Disposizione (stessa logica di Lavoro: sidebar per navigare, barra per lavorare)
- **Al centro** il modello 3D, con sezioni per piano e trasparenza.
- **A sinistra** l'albero: piani → classi IFC → tipi (nome del composito o
  dell'oggetto Archicad), con il conteggio «computati / totali» su ogni ramo.
- **A destra** le proprietà e le quantità dell'elemento scelto, e le **regole**
  che lo misurano.
- **In basso** la solita griglia delle voci del computo. Clic su una voce → si
  accendono i suoi elementi. Clic su un elemento → si filtrano le sue voci.

### 4.3 Colori e filtri
| Stato | Colore (dai token) | Significato |
|---|---|---|
| Non computato | grigio pieno | nessuna regola lo misura |
| Computato | verde | almeno una voce lo misura |
| Escluso | trasparente | scelto apposta: arredi, riferimenti, oggetti di contesto |
| Simili in selezione | giallo / rosso | come PriMus durante l'assegnazione |
| Da rivedere | arancio | cambiato o sparito dopo l'ultima versione del modello |
| Doppione | rosso | misurato due volte dalla stessa voce |

Filtri rapidi: **solo non computati**, solo una voce, solo un gruppo, solo un piano.

### 4.4 Regole e gruppi di voci
- **Regola** = voce di elenco prezzi + **filtro** (classe IFC, tipo, classificazione,
  piano, condizioni sulle proprietà) + **riga di misura** con formule sulle
  variabili dell'elemento (`Qto`, `Quadra_Quantita`, attributi), anche negative.
- **Gruppo di voci** = più regole insieme assegnate a un tipo di elemento.
  Esempio: «Parete 30 cm laterizio + cappotto» → muratura (m³), cappotto (m²
  lato esterno), intonaco interno (m² lato interno), tinteggiatura. Si
  salvano nella **libreria personale** e si riusano tra un lavoro e l'altro: è il
  pezzo che fa risparmiare più tempo.
- **Regole di misura italiane**: deduzione dei vuoti solo sopra una soglia di
  superficie, impostabile per voce (es. vuoto per pieno per vani piccoli). Le
  aperture si leggono dal modello (`IfcRelVoidsElement`), quindi la regola è
  calcolabile. PriMus lo fa con righe negative: noi lo rendiamo
  un'impostazione della regola.
- Ogni riga di misura generata porta nel campo descrizione l'**ID Archicad** e il
  piano (leggibile in stampa) e, nascosti, GUID IFC e regola.

### 4.5 Nuova versione del modello
Confronto per GUID con la versione precedente → **report**: elementi nuovi
(non computati), spariti, cambiati (quantità diverse). Poi:
- in una **revisione aperta**: si aggiornano le righe, con il report da accettare;
- in una **revisione consegnata**: si propone una **revisione nuova**, come già
  fa «Aggiorna prezzi».

### 4.6 Salvataggio
Il file IFC non va dentro il `.quadra` (pesa troppo). Il progetto ricorda
**percorso e impronta** (hash) del modello. Se il file cambia, Quadra lo dice
all'apertura e propone il confronto del § 4.5.

## 5. Il ritorno verso Archicad: «quali elementi sono computati»

Tre strade, dalla più semplice:

1. **BCF** (formato aperto per le segnalazioni). Quadra esporta un file BCF con
   gli elementi non computati (o da rivedere), per piano o per tipo. In Archicad,
   Gestione segnalazioni → Importa: ogni segnalazione evidenzia i suoi elementi,
   ritrovati per GUID IFC. **Nessun componente aggiuntivo.** È la prima da fare.
2. **Proprietà scritte nel modello Archicad**, attraverso l'interfaccia JSON /
   Python di Archicad (integrata da Archicad 24; i comandi in più, come
   l'evidenziazione, vengono dal componente aggiuntivo libero Tapir, da
   verificare). Quadra scrive su ogni elemento «Quadra · stato» e «Quadra ·
   voci». In Archicad, una **sostituzione grafica** colora per stato e un abaco
   elenca i non computati. È il vero stile PriMus dentro Archicad, ma serve
   Archicad aperto e il collegamento GUID IFC ↔ elemento Archicad, da provare.
3. **IFC arricchito**: Quadra riscrive l'IFC con un insieme di proprietà
   `Quadra` (codice voce, prezzo, stato), da riaprire in Archicad come modulo
   collegato o in qualunque visore (è già nella ROADMAP: «Scrittura verso il modello»).

## 6. Tappe proposte (dopo la 1.0)

1. **Prova del traduttore** su un modello reale (§ 3.6). Senza buone quantità
   nel file, il resto non serve.
2. **Visore e albero**: apertura dell'IFC in Lavoro, proprietà e quantità
   dell'elemento, nessun computo.
3. **Regole e righe di misura**: una voce + un filtro → righe nel computo,
   colori computato/non computato, filtro «solo non computati».
4. **Gruppi di voci** e libreria personale.
5. **Nuova versione del modello**: confronto e report.
6. **BCF verso Archicad**; poi, se serve, proprietà via interfaccia JSON.

## 7. Da chiedere / da procurare
- Versione di Archicad in uso (le opzioni del traduttore cambiano tra versioni).
- Un **modello di prova** reale, anche piccolo, con le voci con cui lo si
  computerebbe a mano: è il banco di prova al centesimo, come per la contabilità.
- La guida operativa completa di PriMus IFC (o qualche schermata), per allineare
  l'interfaccia dove ha senso.

## Fonti
- ACCA, PriMus IFC — pagina prodotto: <https://www.accasoftware.com/en/primus-ifc>
- ACCA, guida rapida PriMus-IFC v8: <https://bimsoftwaretraining.accasoftware.com/it/wp-content/uploads/sites/7/2020/09/PriMus-IFC_mini_guida_.pdf>
- ACCA BibLus, computo automatico dal modello 3D: <https://biblus.acca.it/computo-metrico-automatico-dal-modello-3d/>
- Graphisoft, Data Conversion for IFC Export (Base Quantities): <https://help.graphisoft.com/SOLO/27/INT/_AC27_Help/121_IFC/121_IFC-42.htm>
- Graphisoft Community, Base Quantities with IFC export: <https://community.graphisoft.com/t5/Collaboration-with-other/Base-Quantities-with-IFC-export/m-p/257261>
- Graphisoft Community, Base Quantities for Objects 2025: <https://community.graphisoft.com/t5/Collaboration-with-other/Base-Quantities-for-Objects-2025/td-p/652161>
- Graphisoft Community, BaseQuantities Export MEP: <https://community.graphisoft.com/t5/Project-data-BIM/BaseQuantities-Export-MEP/m-p/718474>
- Graphisoft, BCF in Archicad: <https://help.graphisoft.com/AC/22/ITA/_AC22_Help/080_Collaboration/080_Collaboration-74.htm>
- Archicad API, elementi per identificativo IFC: <https://archicadapi.graphisoft.com/documentation/acapi_element_getifcidentifier>
- Tapir (comandi JSON aggiuntivi per Archicad): <https://github.com/ENZYME-APD/tapir-archicad-automation>
- That Open Engine, web-ifc: <https://github.com/ThatOpen/engine_web-ifc>
