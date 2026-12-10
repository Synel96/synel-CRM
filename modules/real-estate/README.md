# Ingatlanos bővítmény (`real-estate`)

Ingatlanirodáknak szóló bővítmény a Synel CRM-hez.

## Bekapcsolás

```ts
// crm.config.ts
addons: ["real-estate"],
```

Kész kiindulópont: `presets/real-estate.ts`. Ez bekapcsolja a bővítményt, és
beállítja a menüneveket és az ügyletek pipeline-ját.

## Mit ad hozzá

| Hol             | Mit                                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `/properties`   | Ingatlanok kártyás nézetben (ár, árcsökkentés, napok a piacon); szűrés státusz, hirdetéstípus, ingatlantípus, szöveg alapján |
| `/searches`     | Vevői/bérlői keresési igények, a párosítások számával                                                                        |
| `/viewings`     | Megtekintések: visszajelzésre vár, ma, közelgő, korábbiak                                                                    |
| Ingatlan-panel  | Adatok, jutalék, napok a piacon, ár-előzmények, fotók, érdeklődők, illeszkedő keresések, megtekintések, ügyletek, napló      |
| Üzlet-panel     | Melyik ingatlanhoz tartozik az ügylet (a fázisa az ingatlan státuszát is lépteti)                                            |
| Áttekintés      | Aktív hirdetések, eladó portfólió, várható és e havi jutalék, heti megtekintések, aktív keresések, párosítások               |
| Kapcsolat-panel | Az ügyfél ingatlanai (tulajdonos), érdeklődései, keresései, megtekintései; meglévő ingatlan hozzákapcsolása                  |
| Diagramok       | Realizált jutalék havonta                                                                                                    |
| Beállítások     | Ingatlanok, keresések és megtekintések száma                                                                                 |

### Ügyfél ↔ ingatlan

Egy ügyfél kétféleképpen kapcsolódhat egy ingatlanhoz: **tulajdonosként**
(eladó / bérbeadó, `ownerContactId`) vagy **érdeklődőként** (vevő / bérlő,
`interestedContactIds`). A kapcsolat paneljén meglévő ingatlan is
hozzákapcsolható, az ingatlan paneljén érdeklődő vehető fel. Megtekintés
mentésekor az érdeklődő automatikusan az ingatlan érdeklődői közé kerül.

Az ingatlanos profil a kapcsolatokhoz egy **Ügyfél típusa** mezőt ad
(Eladó / Vevő / Bérelne); a Kapcsolatok listában oszlopként és szűrőként is
megjelenik.

### Megtekintések

Időpont, ingatlan, érdeklődő, állapot (tervezett, megtörtént, lemondva, nem
jött el) és visszajelzés (tetszett, semleges, nem tetszett, ajánlatot tesz).
Az elmúlt, de még „tervezett” megtekintés **visszajelzésre vár**; egy
kattintással megtörténtnek jelölhető.

### Ügylet ↔ ingatlan, automatikus státusz

Az üzlet szerkesztőjében kiválasztható, melyik ingatlanhoz tartozik (egy
üzlet egy ingatlanhoz, egy ingatlanhoz több üzlet). Ha az üzlet fázist vált:

- **foglaló** fázis (alapból `deposit`) → az ingatlan **foglalt**;
- **megnyert** fázis → **eladva** (kiadónál **kiadva**);
- **elvesztett** fázis → ha az ingatlan foglalt volt, és nincs más
  foglalózott vagy megnyert üzlete, újra **aktív**.

A kézzel visszavont ingatlant nem írja felül. A foglaló fázisok
beállíthatók: `addonSettings: { "real-estate": { reservedStages: ["deposit"] } }`.

### Jutalék

Ingatlanonként százalék (kiadónál a havi díj százaléka) vagy **fix összeg**;
ha mindkettő meg van adva, a fix összeg számít. A **várható jutalék** az
aktív és foglalt ingatlanok összege, a **realizált** az eladott / kiadott
ingatlanoké: az alapja a hozzá kötött megnyert üzlet értéke (a tényleges
vételár), ennek hiányában a hirdetési ár.

### Ár-előzmények, napok a piacon

Minden árváltozás dátummal bekerül az előzményekbe (`priceHistory`); a
kártyán az árcsökkentés mértéke, a panelen a teljes előzmény látszik. A
**napok a piacon** az első aktiválástól (`listedAt`) számít, lezárt
ingatlannál a lezárásig.

### Párosítás

Egy keresés akkor illik egy ingatlanra, ha:

- mindkettő aktív;
- a hirdetés típusa (eladó/kiadó) egyezik;
- a megadott feltételek mind teljesülnek: ingatlantípus, település/kerület,
  ár-sáv, minimális alapterület és szobaszám.

Az üres feltétel nem szűr.

A település ékezet-, pont- és kisbetű-független. A `Budapest` minden
kerületre illik, a `Budapest XI.` csak a XI. kerületre.

### Ingatlan.com-kompatibilitás

A hirdetésazonosító (`ownId`) formátuma megegyezik az ingatlan.com
Automata betöltés API-jáéval: legfeljebb 15 karakter, `A-Z a-z 0-9 _ -`.
Az azonosító egyedi, és a rendszer automatikusan generálja. A fotók
számának korlátja is a portálé (30). Így később a portálszinkron az adatok
átalakítása nélkül ráépíthető.

## Felépítés

```
index.ts            ← bővítmény-definíció (menü, hookok, widgetek)
types.ts            ← Property, BuyerSearch, kódlisták
logic.ts            ← tiszta logika: mentés, törlés, párosítás, ownId
logic.test.ts       ← unit tesztek
fields.ts           ← űrlapmezők (a mag RecordForm-ja rendereli)
seed.ts             ← mintaadatok
i18n.ts             ← magyar és angol szövegek
format.ts           ← ár formázása
useRealEstate.ts    ← React hook a bővítmény adataihoz
components/         ← kártya, szerkesztőpanelek, fotókezelő, widgetek
settings.ts         ← addonSettings (foglaló fázisok)
pages/              ← /properties, /searches, /viewings (+route.ts rögzíti az URL-t)
```

Az adatok a CRM közös tárolójában, a `data.addons["real-estate"]` kulcs
alatt vannak, így az export, az import és a mintaadat-visszaállítás is
kezeli őket.

Egyedi mezők a configban: `customFields.property`, `customFields.buyerSearch`
és `customFields.viewing`.

## Eltávolítás

1. Vedd ki az `addons` listából. Ekkor a menü eltűnik, az oldalak „ki van
   kapcsolva” üzenetet mutatnak, az adatok megmaradnak.
2. Ha végleg nem kell: töröld ezt a mappát és a sort a
   `src/crm/addon-registry.ts`-ből.
