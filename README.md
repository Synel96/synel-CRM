# Synel CRM

Újrahasznosítható CRM starter kit: egy kódbázis, amit ügyfelenként egyetlen
konfigurációs fájllal szabsz személyre (márka, nyelv, pénznem, modulok,
pipeline, egyedi mezők).

[Vike](https://vike.dev) + React 19, **kliensoldali renderelés (CSR, SSR nélkül)**,
Tailwind v4, [shadcn](https://ui.shadcn.com) UI-elemek.

## Funkciók

- **Áttekintés:** KPI-k (pipeline érték, súlyozott érték, e havi nyerés,
  lejárt feladatok), pipeline fázisonként, közelgő feladatok, legutóbbi
  tevékenységek
- **Kapcsolatok:** lista, ékezetfüggetlen keresés, címkeszűrő, szerkesztés,
  tevékenységnapló (hívás, e-mail, találkozó, jegyzet)
- **Cégek:** kapcsolódó kapcsolatokkal és üzletekkel
- **Üzletek:** kanban tábla; a kártyák húzhatók, vagy listából léptethetők
  (érintőképernyőn és billentyűzettel is használható)
- **Feladatok:** csoportosítva (lejárt, ma, később, határidő nélkül, kész),
  gyors felvétellel
- **Beállítások:** az aktív konfiguráció áttekintése, JSON export/import,
  mintaadatok visszaállítása
- Sötét mód, mobilnézet, magyar és angol felület

## Üzlettípus (`industry`)

Az első és legfontosabb beállítás. Az üzlettípus-profil adja a modulokat,
bővítményeket, menüneveket, pipeline-t, címkéket, egyedi mezőket és a
mintaadatokat, így egy étterem étlapot és rendezvényeket lát, egy
ingatlaniroda ingatlanokat és ügyleteket.

```ts
// crm.config.ts
export default defineCrmConfig({
  industry: "hospitality",
  brand: { name: "Bisztró 52" },
  // bármi felülírható – a többi a profilból jön
});
```

| Profil                | Kulcs         | Bővítmények                                          | Menünevek / pipeline                                                   |
| --------------------- | ------------- | ---------------------------------------------------- | ---------------------------------------------------------------------- |
| Általános             | `general`     | –                                                    | Kapcsolatok, Üzletek; Új érdeklődő → Megnyert                          |
| Webstúdió / ügynökség | `agency`      | szolgáltatások, projektek, vélemények, blog, galéria | Ajánlatok; Érdeklődő → Igényfelmérés → Árajánlat → Megrendelve         |
| Ingatlaniroda         | `real-estate` | ingatlanok, vélemények, blog                         | Ügyfelek, Ügyletek; Érdeklődés → Megtekintés → … → Adásvétel           |
| Vendéglátóhely        | `hospitality` | étlap, szezonális ajánlatok, galéria, vélemények     | Vendégek, Rendezvények; Érdeklődés → Menüajánlat → Foglaló → Megtartva |

**Felülírási szabályok:** egyszerű értékek, `addons`, `pipeline` és
`contactTags` esetén az ügyfél értéke nyer. A `modules`, `labels` és
`addonSettings` kulcsonként fésülődik. A `customFields` entitásonként: ha
megadsz `deal` mezőket, azok cserélik a profiléit, a többi entitásé marad.

**Áttekintés profilonként:** a profil azt is megadja, mely számok és
kártyák jelenjenek meg az Áttekintésen, és milyen sorrendben (`dashboard`,
`src/crm/dashboard.ts`). A vendéglátásnál elöl a „Rendezvények – következő
30 nap”, a „Vendégek száma (30 nap)” és a „Közelgő rendezvények” lista van.
Ezek egy egyedi dátum- és számmezőből számolnak (`dealDateField`,
`dealSumField`). Az ingatlanirodánál az ingatlanos számok kerülnek előre
(`addonsFirst`). A feliratok a menüneveket és a fázisokat követik (pl.
„Megtartva (e hónap)”, „Rendezvények fázisonként”). Felülírás:

```ts
dashboard: {
  kpis: ["upcomingDeals", "upcomingSum", "openDeals", "overdueTasks"],
  cards: ["upcomingDeals", "tasks", "activity"],
  horizonDays: 14,
},
```

**Új üzlettípus:** egy új profil a `src/crm/industries.ts`-ben, és ha kell,
hozzá tartozó bővítmények a `modules/` alá. Kész ügyfél-példák: `presets/`
(`real-estate.ts`, `hospitality.ts`).

## Állítható modulok

Minden ügyfélnél a `crm.config.ts`-ben dől el, mi látszik.

### Mindig bekapcsolva

| Menüpont        | Útvonal     | Mit tud                                                                                                           |
| --------------- | ----------- | ----------------------------------------------------------------------------------------------------------------- |
| **Áttekintés**  | `/`         | KPI-k, pipeline fázisonként, közelgő feladatok, legutóbbi tevékenységek, bővítmény-widgetek                       |
| **Kapcsolatok** | `/contacts` | Személyek, keresés, címkeszűrő, cégekhez kapcsolás, tevékenységnapló, bővítmény-panelek                           |
| **Beállítások** | `/settings` | Az aktív konfiguráció (modulok, pipeline, egyedi mezők, képtárhely, bővítmények), JSON export/import, mintaadatok |

### Kapcsolható modulok – `modules`

| Modul         | Kulcs       | Alapból | Mit tud                                                          |
| ------------- | ----------- | ------- | ---------------------------------------------------------------- |
| **Cégek**     | `companies` | be      | Cégek a kapcsolataikkal és üzleteikkel, tevékenységnapló         |
| **Üzletek**   | `deals`     | be      | Kanban pipeline; húzás vagy listás léptetés; értékek fázisonként |
| **Feladatok** | `tasks`     | be      | Határidő, prioritás, csoportosítás (lejárt / ma / később / kész) |

```ts
modules: { companies: false, deals: true, tasks: true },
```

Kikapcsolt modul eltűnik a menüből, az áttekintésről és az űrlapokról
(pl. kikapcsolt Cégeknél a kapcsolatoknál sincs „Cég” mező).

### Bővítmények – `addons`

| Bővítmény                | Kulcs          | Menüpontok                                  | Mit tud                                                                                                                                                                               |
| ------------------------ | -------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ingatlan**             | `real-estate`  | Ingatlanok, Keresési igények, Megtekintések | Ingatlanok kártyás nézetben, fotók (Cloudinary), tulajdonos és érdeklődők, vevői keresések, automatikus párosítás, megtekintések, ügylethez kötés, jutalék, ár-előzmények, KPI-widget |
| **Szolgáltatások**       | `services`     | Szolgáltatások (Tartalomkezelés)            | Név, rövid/részletes leírás, ár + megjegyzés („-tól”, „/hó”), kép, URL, SEO, publikálás, sorrend, kiemelés                                                                            |
| **Projektek**            | `projects`     | Projektek (Tartalomkezelés)                 | Referenciák: galéria (borító + képek alt szöveggel), Markdown-esettanulmány, ügyfél, cég/kapcsolat, év, kategória, technológiák, élő link, kapcsolódó szolgáltatások és vélemények    |
| **Vélemények**           | `testimonials` | Vélemények (Tartalomkezelés)                | Név, cég, 1–5 csillag, szöveg, forrás, kép; kapcsolathoz és szolgáltatáshoz köthető; átlagértékelés                                                                                   |
| **Blog**                 | `blog`         | Blog (Tartalomkezelés)                      | Markdown-szerkesztő előnézettel, kivonat, címkék, szerző, olvasási idő, időzített publikálás, képek alt szöveggel                                                                     |
| **Galéria**              | `gallery`      | Galéria (Tartalomkezelés)                   | Albumok kategóriával és dátummal, albumonként legfeljebb 100 kép alt szöveggel és felirattal, borító, hiányzó alt szövegek jelzése, kapcsolódó projekt                                |
| **Étlap**                | `menu`         | Étlap (Tartalomkezelés)                     | Szekciók (configból), ár, kiszerelés, alkoholtartalom, a 14 uniós allergén, étrendi jelölések, „Elfogyott” kapcsoló a listában, kép alt szöveggel                                     |
| **Szezonális ajánlatok** | `offers`       | Szezonális ajánlatok (Tartalomkezelés)      | Érvényesség -tól -ig: Hamarosan / Aktív / Lejárt automatikusan, „lejár X nap múlva”, ár/kedvezmény, étlap-tételek, képek                                                              |

```ts
addons: ["real-estate", "services", "projects", "testimonials", "blog", "gallery"],
```

Részletek: [`modules/real-estate/README.md`](modules/real-estate/README.md).
Új bővítmény készítése: lásd [Bővítmények](#bővítmények-add-onok).

### Egyéb beállítások modulonként

| Beállítás                     | Mit szab testre                                                                                | Példa                                                |
| ----------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `industry`                    | Üzlettípus-profil (lásd fent)                                                                  | `"hospitality"`                                      |
| `dashboard`                   | Az Áttekintés számai és kártyái (lásd az üzlettípusnál)                                        | `{ kpis: [...], cards: [...] }`                      |
| `addonSettings`               | Bővítményenkénti beállítás                                                                     | `{ menu: { sections: ["Levesek", "Pizzák"] } }`      |
| `labels`                      | Bármelyik menüpont és menücsoport neve (mag és bővítmény is)                                   | `{ deals: "Ügyletek", properties: "Kínálat" }`       |
| `pipeline`                    | Az Üzletek fázisai, esélyszázalékkal; `kind: "won"` / `"lost"` a lezárt fázisokhoz             | `{ id: "offer", label: "Ajánlat", probability: 60 }` |
| `contactTags`                 | A kapcsolatok választható címkéi                                                               | `["VIP", "Partner"]`                                 |
| `customFields`                | Egyedi mezők: `contact`, `company`, `deal`, `task`, bővítménynél pl. `property`, `buyerSearch` | lásd [Egyedi mezők](#egyedi-mezők)                   |
| `media`                       | A képek Cloudinary-mappája                                                                     | `{ folder: "ugyfel-neve" }`                          |
| `brand`, `locale`, `currency` | Márkanév és -szín, nyelv (`hu` / `en`), pénznem                                                | `{ name: "Ügyfél CRM" }`, `"hu"`, `"HUF"`            |

## Indítás

```sh
npm install
npm run dev
```

Első induláskor mintaadatokkal tölti fel magát (`seedDemoData: true`). Demó
módban egy utólag bekapcsolt bővítmény is mintaadatot kap; éles ügyfélnél
állítsd `false`-ra, ekkor a bővítmény üresen indul.

## Új ügyfél beállítása

Minden ügyfél **saját CRM-repót** kap, ami ebből a repóból indul, és a közös
git-előzményeket megtartja. A weboldal ettől külön repó és külön
Vercel-projekt marad:

```
synel-crm      ← a „gyári” CRM (mag + közös bővítmények)
   │  git merge (frissítések)
   ▼
ugyfel-crm     ← ügyfélrepó: csak config, preset, saját bővítmény → app.ugyfel.hu
ugyfel-web     ← a weboldal (külön repó)                          → ugyfel.hu
```

> Ne a GitHub _Use this template_ gombjával hozd létre: az előzmények nélkül
> másol, és utána nem tudod behúzni a `synel-crm` frissítéseit. A CRM-et a
> weboldal repójába se tedd: a két projekt összenőne (közös build, közös
> hibák), és a frissítés is bonyolult lenne.

1. **Ügyfélrepó létrehozása.** Hozz létre a GitHubon egy üres repót
   (pl. `ugyfel-crm`), majd:

   ```sh
   git clone https://github.com/Synel96/synel-crm ugyfel-crm
   cd ugyfel-crm
   git remote rename origin upstream   # a „gyári” CRM, innen jönnek a frissítések
   git remote add origin https://github.com/Synel96/ugyfel-crm
   git push -u origin main
   ```

   Vercelen új projekt ebből a repóból, domain: `app.ugyfel.hu`. A DNS-ben:
   `app` CNAME → `cname.vercel-dns.com`.

2. **`crm.config.ts`:** ügyfelenként szinte csak ezt a fájlt kell módosítani
   (lásd [Testreszabás](#testreszabás-mit-hol-változtass)).

   | Beállítás      | Mire jó                                                       |
   | -------------- | ------------------------------------------------------------- |
   | `brand`        | Név és kiemelőszín (`accentColor`, bármilyen CSS-szín)        |
   | `locale`       | `"hu"` vagy `"en"`                                            |
   | `currency`     | ISO pénznemkód, pl. `"HUF"`, `"EUR"`                          |
   | `storageKey`   | Egyedi kulcs a böngészős tároláshoz (ügyfelenként más legyen) |
   | `modules`      | Cégek / üzletek / feladatok ki-be kapcsolása                  |
   | `addons`       | Bővítmények bekapcsolása, pl. `["real-estate"]` (lásd lent)   |
   | `labels`       | Menüpontok átnevezése, pl. `{ deals: "Projektek" }`           |
   | `pipeline`     | Fázisok esélyszázalékkal, `kind: "won"` / `"lost"` zárással   |
   | `contactTags`  | Választható címkék a kapcsolatokhoz                           |
   | `customFields` | Egyedi mezők entitásonként (lásd lent)                        |

   A config induláskor validálódik (zod). Hibás beállításnál érthető
   hibaüzenetet kapsz (`src/crm/config.ts`).

3. **Logó:** cseréld le az `assets/logo.svg`-t (favicon, telepített ikon,
   oldalsáv). Ha az ügyfélnek felirat-logója is van (ikon + név egy képben),
   tedd a `public/brand/` mappába, és add meg a configban; az oldalsávban
   ez jelenik meg a logó és a név helyett:

   ```ts
   brand: {
     name: "Ügyfél",
     wordmark: { light: "/brand/wordmark-light.svg", dark: "/brand/wordmark-dark.svg" },
   },
   ```

4. **Preset:** iparági kiindulópontok a `presets/` mappában. Egy preset
   használata:

   ```ts
   // crm.config.ts
   export { default } from "./presets/real-estate";
   ```

### Testreszabás: mit hol változtass

Szinte minden ügyfélnél kell egy kis igazítás. Hogy a frissítések később is
ütközés nélkül behúzhatók legyenek, ebben a sorrendben próbálkozz:

| Szint                               | Hol                                             | Mire                                                                       | Példa                                                                 |
| ----------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **1. Config** (az esetek többsége)  | `crm.config.ts`                                 | nevek, pipeline, egyedi mezők, címkék, márka, modulok és bővítmények ki-be | „Üzletek” → „Ügyletek”, „Energetikai tanúsítvány” mező az ingatlanhoz |
| **2. Bővítmény-beállítás**          | `crm.config.ts` + a bővítmény a `synel-crm`-ben | ha egy közös bővítmény ügyfelenként másképp működjön                       | más státuszlista az ingatlanoknál                                     |
| **3. Ügyfélspecifikus kód** (ritka) | `modules/ugyfel-*/` az ügyfélrepóban            | ami tényleg csak ennek az ügyfélnek kell                                   | egy egyedi riport vagy integráció                                     |

**Aranyszabály:** az ügyfélrepóban **ne módosítsd a magot** (`src/crm/`,
`components/crm/`, `pages/`) és a közös bővítményeket (`modules/real-estate/`
stb.). Ha ott kell változtatni, javítsd a `synel-crm`-ben, és onnan húzd be
az ügyfélhez. Így a javítások és az új funkciók minden ügyfélhez eljutnak,
és nem lesz sok, egymástól elágazott CRM-ed.

### Egyedi mezők

```ts
customFields: {
  deal: [
    { key: "source", label: "Forrás", type: "select",
      options: ["Weboldal", "Ajánlás"], required: true, showInList: true },
    { key: "budget", label: "Keret", type: "money" },
  ],
}
```

- Típusok: `text`, `textarea`, `number`, `money`, `date`, `email`, `phone`,
  `url`, `select`, `boolean`
- **Többnyelvű mező** (bővítmény saját mezőjénél): `languages: ["hu", "en", "de"]`
  egy `text`, `textarea` vagy `markdown` mezőn. A szerkesztőben nyelvi fülek
  jelennek meg, az érték `{ hu, en, de }` objektum, a `required` az első
  nyelvre vonatkozik.
- `showInList: true` esetén oszlopként (listanézet) vagy címkeként (kanban)
  is megjelenik.
- Az űrlapok, a validáció és a megjelenítés automatikusan generálódik.
  A felülethez nem kell kódot írni.

## Bővítmények (add-onok)

Iparág-specifikus funkciók külön, hozzáadható bővítményként készülnek, nem
a CRM magjában. Egy bővítmény egy önálló mappa a `modules/` alatt: saját
adatokkal, oldalakkal, menüpontokkal, áttekintő widgettel és kapcsolatpanellel.

| Bővítmény      | Mappa                   | Leírás                                                                |
| -------------- | ----------------------- | --------------------------------------------------------------------- |
| `real-estate`  | `modules/real-estate/`  | Ingatlanok, fotók, vevői keresések, párosítás, megtekintések, jutalék |
| `services`     | `modules/services/`     | Szolgáltatások (tartalommotor)                                        |
| `projects`     | `modules/projects/`     | Projektek / referenciák (tartalommotor)                               |
| `testimonials` | `modules/testimonials/` | Vélemények (tartalommotor)                                            |
| `blog`         | `modules/blog/`         | Blog Markdown-szerkesztővel (tartalommotor)                           |

**Bekapcsolás:** `crm.config.ts` → `addons: ["real-estate"]`.

**Részletező oldal + szerkesztő modal:** egy rekordra kattintva a lista
helyén a részletező oldala nyílik (`/properties?id=<azonosító>`, a böngésző
Vissza gombja a listára visz), a „Szerkesztés” gomb modalban nyitja az
űrlapot. Új rekord modalban készül, mentés után a részletező oldala nyílik.
Bővítményben: `useUrlTarget()` a listaoldalon, `DetailLayout` a részletező
oldalhoz, `RecordDialog` a modalhoz, `recordHref()` a linkekhez.

**Üzlet és tartalomkezelés külön:** a menü csoportokra bomlik: _Áttekintés_,
**Üzlet** (kapcsolatok, cégek, üzletek, feladatok és az üzleti bővítmények,
pl. ingatlanok), **Tartalomkezelés** (a `group: "content"` bővítmények, pl.
blog, galéria) és **Rendszer** (beállítások). Egy csoport csak akkor jelenik
meg, ha van benne menüpont. Az Áttekintés ugyanígy bontja a widgeteket; a
csoportcímek ott csak akkor látszanak, ha van tartalomkezelő rész is. A
csoportnevek átírhatók, pl. `labels: { "group.content": "Weboldal" }`.

### Tartalmi bővítmények (közös tartalommotor)

A weboldal tartalmát kezelő bővítmények (szolgáltatások, vélemények, és a
projektek, blog, galéria) egy közös motorra épülnek
(`src/crm/content/`, `components/crm/content/`). Minden elem kapja:

- **státusz:** vázlat vagy publikált; a weboldal csak a publikáltat kapja meg.
  A `publishedAt` az első publikáláskor áll be. A listában egy kattintással
  publikálható.
- **sorrend** (nyilakkal) és **kiemelt** jelölés;
- **képek** (Cloudinary, típusonként beállítható darabszám), mindegyikhez
  **alt szöveggel** és képaláírással. Az alt szöveg az akadálymentességhez
  (képernyőolvasók) és a SEO-hoz kell, ezért a felület jelzi, ha valamelyik
  képnél hiányzik. Ez minden képfeltöltőre érvényes, az ingatlanfotókra is.
- **„?” súgó** a magyarázatra szoruló mezők mellett (alt szöveg, képaláírás,
  URL, SEO). Kattintásra, érintésre és billentyűzettel is nyílik. Saját
  mezőhöz a `FormField.help` adja meg;
- saját aloldallal rendelkező típusnál **URL (slug)**, ami a címből készül,
  magyar ékezetekkel is (`Logótervezés & arculat` → `logotervezes-arculat`),
  típuson belül egyedi, és a cím módosításakor **nem változik**, hogy a
  weboldalon ne törjenek el a linkek. Mellette **SEO-cím és -leírás**.

**Időzítés:** a `publishedAt` kézzel is megadható (`datetime` mező). Ha a
státusz „Publikált”, de az időpont a jövőben van, a listában „Időzítve”
látszik (`isScheduled()`), a weboldal pedig csak az időpont után mutatja
(`isLive()`).

**Markdown-mező** (`type: "markdown"`, pl. a blog `body` mezője):

- eszköztár (címsor, félkövér, dőlt, link, listák, idézet, kód, kép),
  gyorsbillentyűk (Ctrl+B / I / K), „Szerkesztés” és „Előnézet” fül,
  szószám és olvasási idő, „?” súgó a Markdown-szintaxishoz;
- **kép beszúrása** az elemhez feltöltött képekből, a képek alt szövegével
  (`![alt](url)`). A szerkesztő jelzi, ha egy beszúrt képnél hiányzik az alt
  szöveg. Böngészős (demó) tárolásnál a kép rövid `crm-image:<id>`
  hivatkozással kerül a szövegbe (`resolveImageRefs()` oldja fel),
  Cloudinary-vel a valódi URL-lel;
- az előnézet a `marked` és a `DOMPurify` csomaggal készül, lustán betöltve.
  A beírt HTML-ből minden szkript és eseménykezelő kiszűrődik. **A
  weboldalon is tisztítsd a Markdownból készült HTML-t** (pl. DOMPurify vagy
  `sanitize-html`).
- A tartalom Markdownként tárolódik, így a weboldal bármilyen
  Markdown-renderelővel megjelenítheti.

**Új tartalomtípus** egy leírófájl és egy oldal:

```tsx
// modules/projektek/index.tsx
export const projectsDef: ContentTypeDef = {
  addonId: "projects",
  entity: "project",
  icon: FolderIcon,
  labels: () => ({ plural: "Projektek", singular: "projekt", title: "Cím" }),
  hasPage: true,
  maxImages: 12,
  fields: (core) => [
    /* a típus saját mezői */
  ],
};
export default defineContentAddon(projectsDef);

// modules/projektek/pages/projects/+Page.tsx → <ContentListPage def={projectsDef} />
// modules/projektek/pages/projects/+route.ts → export default "/projects";
```

A lista, a szerkesztő, a publikálás, a képek, a tevékenységnapló és az
áttekintő kártya automatikusan elkészül. Mintának lásd a `modules/services/`
(egyszerű) és a `modules/testimonials/` (kapcsolatpanellel, csillagokkal)
mappát.

**Új bővítmény készítése:**

1. Hozz létre egy mappát: `modules/<név>/`.
2. Az `index.ts` exportáljon egy `defineAddon({...})` objektumot
   (interfész és leírás: `src/crm/addons.ts`). Lehetséges részei:
   - `group`: `"business"` (alapértelmezés) vagy `"content"` – az üzleti vagy
     a tartalomkezelő részbe kerül (lásd lent);
   - `nav`: menüpontok;
   - `emptyData`, `normalize`, `seed`: az adatok kezdőállapota, betöltése
     és mintaadatai;
   - `onCoreRemove`: takarítás, amikor egy kapcsolat vagy cég törlődik;
   - `onCoreSave`: reagálás egy mag-rekord mentésére (pl. egy üzlet fázist
     vált → az ingatlan foglalt / eladott lesz);
   - `relatedLabel`: a tevékenységek és feladatok hivatkozásainak neve;
   - `DashboardWidget`, `ContactPanel`, `CompanyPanel`, `DealPanel`: saját
     elemek az áttekintésen, illetve a kapcsolat, a cég és az üzlet szerkesztőjében.
3. Az oldalak a saját mappában élnek: `modules/<név>/pages/<oldal>/+Page.tsx`,
   mellette egy `+route.ts`, ami rögzíti az URL-t (pl. `export default "/properties";`).
4. Közös bővítménynél vedd fel a `src/crm/addon-registry.ts`-be;
   **ügyfélspecifikus** bővítménynél (csak az ügyfélrepóban) a gyökérben lévő
   `crm.addons.ts`-be, így a magot nem kell módosítani. Utána kapcsold be a
   configban.

A bővítmény adatai a közös tárolóban, a `data.addons["<id>"]` kulcs alatt
vannak (az export, az import és a mintaadatok is kezelik őket), és a
`store.updateAddon(id, fn)` függvénnyel módosíthatók. Saját entitásai is
kaphatnak egyedi mezőt a configban (`customFields.<entitás>`).

## Felépítés

```
crm.config.ts            ← ügyfél-konfiguráció
presets/                 ← iparági preset-ek
modules/                 ← bővítmények (pl. real-estate)
src/crm/
  config.ts              ← config-séma (zod) + defineCrmConfig()
  types.ts               ← adatmodell (Contact, Company, Deal, Task, Activity)
  operations.ts          ← tiszta üzleti logika (CRUD, törlési szabályok, statisztika)
  fields.ts              ← űrlapmezők generálása, konverzió, validáció
  storage.ts             ← tároló-adapterek (localStorage, memória)
  store.ts               ← állapot + useCrm() hook
  seed.ts                ← mintaadatok
  i18n.ts                ← fordítások, pénz- és dátumformázás
  media.ts               ← képfeltöltés (Cloudinary / böngésző), kép-URL-ek
  addons.ts              ← bővítmény-interfész (defineAddon)
  addon-registry.ts      ← elérhető bővítmények listája
  addon-data.ts          ← bővítményadatok előkészítése, törlési hookok
  related.ts             ← hivatkozások olvasható neve (mag + bővítmények)
  crm.test.ts            ← unit tesztek
components/crm/          ← AppShell, EntitySheet (részletező oldal + szerkesztő modal), DataTable, ActivityLog
                           DetailLayout (részletező oldal váza), RecordDialog (szerkesztő modal)
pages/                   ← oldalak (/, /contacts, /companies, /deals, /tasks, /settings)
```

**CSR:** a `pages/+config.ts`-ben `ssr: false`. Buildkor minden oldalhoz
egy üres HTML-héj készül (`prerender`), így statikusan, szerver nélkül
hosztolható (Vercel).

**Keresők:** a CRM nem indexelhető. Minden válaszon ott az `X-Robots-Tag:
noindex, nofollow, noarchive` fejléc (`vercel.json`) és a `<meta robots>` tag.
A `robots.txt` szándékosan engedi a bejárást, hogy a keresők lássák a tiltást
(egy `Disallow: /` mellett nem látnák, és a cím tartalom nélkül megjelenhetne
a találatok között). Ez nem biztonsági védelem: az adatokat a bejelentkezés
védi, nem az, hogy a cím nem kereshető.

### Backend bekötése (bejelentkezés + szerveres tárolás)

> **Kész backend:** a `backend/` mappában egy telepíthető Django-alkalmazás
> (`synel_crm`) valósítja meg az alábbi szerződést – telepítés és beállítás:
> [`backend/README.md`](backend/README.md).

Alapból az adatok a böngésző `localStorage`-ában vannak (demóhoz jó). Ha a
**`VITE_API_URL`** be van állítva, a CRM egy API-n keresztül tárol, és
bejelentkezést kér (`components/crm/AuthGate.tsx`, `src/crm/remote.ts`):

```
app.ugyfel.hu (CRM, Vercel)  ──HTTPS, süti + CSRF──▶  API (pl. Django, Fly.io)  ──▶  Postgres
ugyfel.hu (weboldal)         ──csak olvas, publikus──▶  API
```

**A szerződés** (bármilyen backend megvalósíthatja):

| Végpont                      | Mit csinál                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `GET /crm-api/auth/me/`      | `{ authenticated, user?: { username, name }, csrfToken }`                                                                |
| `POST /crm-api/auth/login/`  | `{ username, password }` → mint a `/me/`; hibánál 400/403                                                                |
| `POST /crm-api/auth/logout/` | kijelentkezés                                                                                                            |
| `GET /crm-api/data/`         | `{ collections: { [gyűjtemény]: rekord[] } }`                                                                            |
| `POST /crm-api/sync/`        | `{ changes: [{ op: "upsert" \| "delete", collection, id, record? }] }` → `{ results: [{ collection, id, ok, error? }] }` |

- **Gyűjtemények:** a mag tömbjei (`contacts`, `companies`, `deals`, `tasks`,
  `activities`), a bővítmények rekordlistái `addon:<id>:<kulcs>` néven (pl.
  `addon:blog:items`), és a bővítmény egyéb adatai egy `addon:<id>` /
  `id: "@"` rekordban. A backend gyűjteményenként dönt: általános
  JSON-tárolóba ír, vagy a meglévő tábláiba (pl. a weboldal blogposztjai közé).
- **Mentés:** csak a különbség megy át (új, módosult, törölt rekord), sorban.
  Ami nem sikerült, az hibasávot kap, és a következő módosításkor újra megy.
- **Ütközésfigyelés (ajánlott):** ha a `/data/` válasz `versions` mezőt is ad
  (`{ [gyűjtemény]: { [id]: verzió } }`, pl. a rekord JSON-jának hash-e), a CRM
  minden módosításhoz elküldi, melyik verziót szerkesztette (`base`; új
  rekordnál `null`). Ha a szerveren közben megváltozott, a backend nem menti,
  hanem `{ ok: false, error, conflict: { record, version, by, at } }` választ
  ad (`record: null`: közben törölték). A CRM ekkor a szerver változatát tölti
  be, és sárga sávban kiírja, ki módosította. Sikeres mentésnél a válasz
  `version` mezője a rekord új verziója. `base` nélkül (régebbi CRM) a backend
  nem ellenőriz.
- **Frissítés:** backendes módban a CRM percenként, és amikor a lap újra
  látható lesz, újratölti a `/data/`-t, így a többiek módosításai is
  megjelennek. A még el nem mentett helyi módosítások megmaradnak.
- **Munkamenet:** süti alapú (`credentials: "include"`), a nem olvasó kérések
  `X-CSRFToken` fejlécet kapnak a `/me/` válaszából. Ehhez a CRM és az API
  egy domain alatt legyen (pl. `app.ugyfel.hu` és `api.ugyfel.hu`), különben
  a böngésző harmadik féltől származó sütiként blokkolhatja.
- **Backendes módban** nincs mintaadat, és a Beállításokban nincs import,
  „Minden adat törlése” és mintaadat-visszaállítás (csak export).
- **CSP:** az API címét vedd fel a `vercel.json` `connect-src` részébe.

### Push értesítések (opcionális)

A Beállítások → **Értesítések** kártyán bármelyik felhasználó bekapcsolhatja
magának, készülékenként (`components/crm/NotificationsCard.tsx`,
`src/pwa/push.ts`). A service worker megmutatja az értesítést, rákoppintva a
benne kapott `url` nyílik meg a CRM-ben. iPhone-on csak a főképernyőre tett
alkalmazásban működik (iOS 16.4+). A kártya csak backendes módban látszik.

| Végpont                    | Mit csinál                                                                   |
| -------------------------- | ---------------------------------------------------------------------------- |
| `GET /crm-api/push/`       | `{ publicKey }`: a szerver VAPID nyilvános kulcsa (base64url)                |
| `POST /crm-api/push/`      | `{ subscription: { endpoint, keys: { p256dh, auth } } }`: e készülék mentése |
| `DELETE /crm-api/push/`    | `{ endpoint }`: e készülék törlése (kikapcsoláskor és kijelentkezéskor)      |
| `POST /crm-api/push/test/` | próbaértesítés a bejelentkezett felhasználó készülékeire → `{ sent }`        |

A backend Web Push-sal küld (pl. Pythonban `pywebpush`), titkosítva, a VAPID
kulccsal aláírva. Az üzenet JSON: `{ title, body, url, tag }`, például új
ajánlatkérésnél `{ "title": "Új ajánlatkérés", "body": "Kiss Anna · Weboldal",
"url": "/deals?id=<azonosító>" }`. A push szolgáltató 404-es vagy 410-es
válaszánál a feliratkozást törölni kell. Kész megvalósítás Djangóban: a
`backend/synel_crm/push.py` (a kulcspárt első használatkor maga generálja és
tárolja).

### Felhasználók és szerepkörök (backendes mód)

Nyílt regisztráció nincs: az admin a **Beállítások → Felhasználók** kártyán
e-mail-címre meghívót küld, a meghívott a linken (`/invite?token=…`) adja meg
a nevét és a jelszavát. Ha a backend nem tud e-mailt küldeni, a kártya mutatja
a linket, és kézzel továbbítható. Mindenki a **Profilom** kártyán (vagy a
menü alján a nevére kattintva) szerkesztheti a saját nevét.

A mag az admint ismeri. A többi szerepkört a backend kínálja fel (a Synelweb
backendben a `CRM_ROLES` változóval, alapból `manager,employee,editor`);
melyik ügyfélnél melyik kell, azt a telepítéskor tisztázzuk.

| Szerepkör (`role`)            | Üzlet (`business`)         | Pénzügy (`finance`) | Tartalom (`content`) | Export | Felhasználók |
| ----------------------------- | -------------------------- | ------------------- | -------------------- | ------ | ------------ |
| `admin` – Adminisztrátor      | teljes                     | teljes              | teljes               | ✓      | ✓            |
| `manager` – Üzletvezető       | teljes                     | teljes              | teljes               | ✓      | –            |
| `employee` – Alkalmazott      | szerkesztés, törlés nélkül | –                   | –                    | –      | –            |
| `editor` – Tartalomszerkesztő | –                          | –                   | teljes               | –      | –            |

Területek: az **üzlet** a kapcsolatok, cégek, ajánlatok, feladatok,
tevékenységek és dokumentumok; a **pénzügy** a diagramok és a pénzügyi
bővítmények (szerződések, kiadások); a **tartalom** a tartalmi bővítmények.
Egy bővítmény a területét az `area` mezővel adja meg (`"business"`,
`"finance"` vagy `"content"`); ha nincs megadva, a tartalmi csoportba tartozó
bővítmény tartalom, a többi üzlet. A menü, az oldalak, a törlés gombok és a
mentés is ehhez igazodik, de a tényleges védelem a backendé: minden módosítást
ott is ellenőrizni kell.

A backend szerződése:

| Végpont                               | Leírás                                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `GET /crm-api/auth/me/` (és login)    | a `user` mezőben `{ username, name, email, permissions }`                                       |
| `PATCH /crm-api/auth/me/`             | `{ name }`: saját név módosítása → az új munkamenet-adat                                        |
| `GET /crm-api/users/`                 | csak admin: `{ users, invites, roles }`                                                         |
| `POST /crm-api/users/invite/`         | `{ email, role }` → a meghívó `{ …, link, emailSent }`                                          |
| `DELETE /crm-api/users/invites/<id>/` | meghívó visszavonása                                                                            |
| `PATCH /crm-api/users/<id>/`          | `{ role?, active? }`: szerepkör vagy hozzáférés módosítása                                      |
| `GET /crm-api/invite/<token>/`        | nyilvános: `{ valid, email, role, roleLabel }`                                                  |
| `POST /crm-api/invite/<token>/`       | nyilvános, CSRF-fel: `{ name, password }` → fiók létrehozása, bejelentkeztetés, munkamenet-adat |

Profilkép, „ki van bent” és napló (szintén backendes módban):

| Végpont                   | Leírás                                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `PATCH /crm-api/auth/me/` | `{ avatar }`: a feltöltött profilkép URL-je (`""`: eltávolítás); a `user` mezőben `avatar`                                         |
| `GET /crm-api/team/`      | `{ users: [{ id, name, avatar, online, lastSeen, me }] }`; a CRM percenként hívja, amíg látható, ez jelzi, hogy a hívó bent van    |
| `GET /crm-api/log/`       | csak `permissions.log` esetén: `{ entries, more }`, a legújabbal kezdve; szűrők: `before`, `user`, `collection`, `action`, `limit` |

A naplót az admin és az üzletvezető látja (`permissions.log`). A napló egy sora: `{ id, at, user: { id, name, avatar } | null, userName,
action, collection, recordId, title, fields, detail }`, ahol az `action`
`create`, `update`, `delete`, `comment` (új tevékenység, pl. megjegyzés egy
feladathoz) vagy `login`. Módosításnál a `fields` a megváltozott mezők
kulcsai (egyedi mező: `custom.<kulcs>`), tevékenységnél a `detail`
`{ kind, excerpt, related }`. A backend a mentéskor (sync) írja, és ugyanannak
a felhasználónak ugyanarra a rekordra vonatkozó, rövid időn belüli
módosításait egy sorba vonja.

A `permissions` formátuma:
`{ role, areas: { business, finance, content }, export, users, log }`, ahol egy
terület szintje `"none"`, `"edit"` (törlés nélkül) vagy `"full"`. Ha a backend
nem küld `permissions` mezőt (régebbi backend), a felhasználó teljes
hozzáférést kap, ahogy eddig.

## Képfeltöltés (Cloudinary)

**Backendes módban (`VITE_API_URL`) aláírt feltöltés megy:** a CRM a
`POST /crm-api/media/sign/` végponttól (`{ folder }`) kér aláírást
(`{ cloudName, apiKey, signature, params }`), és azzal tölt fel közvetlenül
a Cloudinary-re. Nem kell upload preset és `VITE_CLOUDINARY_*`, az API secret
a backenden marad, és a backend dönti el, milyen mappába és formátumban
tölthető fel. Az alábbi unsigned beállítás csak backend nélküli módhoz kell.

A képek (pl. ingatlanfotók) közvetlenül a böngészőből töltődnek fel a
Cloudinary-re egy **unsigned upload preset** segítségével, titkos kulcs
nélkül. Ha a Cloudinary nincs beállítva, a képek kicsinyítve a böngészőben
tárolódnak (demóhoz jó, de összesen kb. 5 MB fér el).

**Beállítás (ügyfelenként egyszer):**

1. Cloudinary Console → **Settings → Upload → Upload presets → Add upload preset**
   - _Signing mode:_ **Unsigned**
   - _Asset folder:_ pl. `synel-crm` (a CRM ezen belül almappákat használ:
     `<media.folder>/properties/<hirdetésazonosító>`)
   - Korlátozd a presetet: _Allowed formats_ `jpg, png, webp, heic`;
     _Max file size_ 10 MB; ajánlott _Incoming transformation_:
     `c_limit,w_2560,h_2560`, hogy a túl nagy képek is ésszerű méretűek
     legyenek.
2. Környezeti változók (Vercel: _Project → Settings → Environment Variables_,
   helyben `.env`):

   ```sh
   VITE_CLOUDINARY_CLOUD_NAME=<cloud name>
   VITE_CLOUDINARY_UPLOAD_PRESET=<preset neve>
   ```

3. `crm.config.ts` → `media: { folder: "<ügyfél>" }`
4. Új build / deploy (a `VITE_*` értékek buildkor kerülnek a kódba).

A `vercel.json` CSP-je már engedi az `https://api.cloudinary.com` felé
irányuló feltöltést, a megjelenítés pedig Cloudinary-transzformációkkal
történik (`f_auto,q_auto`, a kártyákon kicsinyítve; `src/crm/media.ts` →
`imageUrl()`).

**Biztonság – fontos:**

- Az **API secretet soha ne tedd** `VITE_*` változóba vagy a kódba: az a
  böngészőbe kerülne. Unsigned módban nincs is rá szükség.
- Az unsigned preset neve a böngészőben látható, így bárki, aki ismeri,
  tölthet fel vele. Ezért korlátozd a presetet (formátum, méret, mappa).
  Ha a CRM később bejelentkezést és backendet kap, érdemes **signed**
  feltöltésre váltani: a backend írja alá a kérést, a felület pedig
  ugyanaz marad (`ImageUploader` interfész a `src/crm/media.ts`-ben).
- Ha egy fotót a CRM-ből törölsz, az a Cloudinary-n megmarad, mert a
  törléshez API secret kell. A `publicId` minden fotónál el van mentve,
  így ezek később backendből takaríthatók.

## Frissítések behúzása

**Nincs automatikus frissítés.** Minden ügyfél CRM-je a saját üzletére
szabott, ezért a mag új verziója nem kerül ki magától: ügyfelenként te
döntöd el, mikor és mit húzol be.

**Egy gombnyomással:** az ügyfélrepóban Actions → „Mag frissítése” → Run
workflow (`.github/workflows/core-sync.yml`, a klónozással együtt érkezik; a
`synel-crm`-ben magában nem fut). Behúzza a `synel-crm` main ágát
(`scripts/core-sync.sh`), lefuttatja az `npm run check`-et, és ha minden zöld,
a main ágra pusholja, a Vercel pedig élesíti. Ütközésnél vagy sikertelen
ellenőrzésnél nem élesít semmit, hanem issue-t nyit („A mag (synel-CRM)
frissítését kézzel kell behúzni”); ilyenkor az alábbi kézi lépések kellenek.
Ha egy ügyfélnél mégis óránkénti automatikus frissítés kell, a workflow
fájl elején leírt `schedule` blokkot kell visszatenni.

**Kézzel:**

**Ügyfélrepóba, a `synel-crm`-ből** (a javítások és az új funkciók):

```sh
git fetch upstream
git merge upstream/main
npm install && npm run check   # ellenőrzés a push előtt
git push                       # a Vercel automatikusan élesíti
```

Ha csak a configot és a saját `modules/ugyfel-*` bővítményt módosítottad,
ez ütközés nélkül megy. A `crm.config.ts`-ben előfordulhat ütközés, ha új
beállítás jelent meg: ilyenkor tartsd meg az ügyfél értékeit, és vedd át az
új kulcsokat.

**A `synel-crm`-be, a [hydration-starter-kit](https://github.com/Synel96/hydration-starter-kit)-ből**
(az alap frissítései):

```sh
git remote add starter https://github.com/Synel96/hydration-starter-kit  # egyszer
git fetch starter && git merge starter/main
```

## Scriptek

| Script                 | Mit csinál                                         |
| ---------------------- | -------------------------------------------------- |
| `npm run dev`          | Fejlesztői szerver                                 |
| `npm run build`        | Production build                                   |
| `npm run preview`      | Build, majd a production build helyi kiszolgálása  |
| `npm run typecheck`    | `tsc --noEmit`                                     |
| `npm run lint`         | ESLint                                             |
| `npm run lint:css`     | Stylelint                                          |
| `npm run format`       | Prettier (írás)                                    |
| `npm run format:check` | Prettier (csak ellenőrzés, CI)                     |
| `npm run test`         | Vitest                                             |
| `npm run check`        | Mind a fentiek (typecheck → lint → test → build …) |

Commit előtt a Husky + lint-staged lefuttatja az ESLintet, a Prettiert és a
Stylelintet. A CI (`.github/workflows/ci.yml`) minden pushnál és PR-nél a
teljes `check`-et futtatja.

## Betűtípus

**Plus Jakarta Sans**, saját tárhelyről (nincs Google Fonts-hívás), és csak
azzal, amit a CRM ténylegesen használ:

| Fájl (`assets/fonts/`)          | Tartalom                                         | Méret   |
| ------------------------------- | ------------------------------------------------ | ------- |
| `plus-jakarta-sans-latin.woff2` | alap latin, Latin-1 (á é í ó ö ú ü), „ ” – … € → | ~16 KB  |
| `plus-jakarta-sans-hu.woff2`    | ő Ő ű Ű (a build a CSS-be ágyazza)               | ~1,5 KB |

Változtatható font, de csak a 400–700 vastagságtartománnyal (normal, medium,
semibold, bold – ezeket használjuk). A `@font-face` szabályok a
`pages/Layout.css`-ben vannak; a `unicode-range` miatt a böngésző csak a
szükséges fájlt tölti le, a fő fájlt a Vike automatikusan előtölti.

A fájlokat a `scripts/subset-fonts.py` állítja elő a
`@fontsource-variable/plus-jakarta-sans` (devDependency) fájljaiból – csak
akkor kell újra futtatni, ha új karakter vagy vastagság kell, vagy más fontra
váltasz:

```bash
pip install fonttools brotli
python3 scripts/subset-fonts.py
```

## Sötét mód

A `src/theme.ts` és a `components/ThemeToggle.tsx` kezeli. Egy kis inline
script (`THEME_BOOTSTRAP_SCRIPT`) még az első renderelés előtt beállítja a
`.dark` osztályt, így nincs villanás. A `vercel.json` CSP-je hash alapján
engedi ezt a scriptet. Ha módosítod, frissítsd a hash-t; a
`src/vercelHeaders.test.ts` addig hibát jelez.

## Telepíthető alkalmazás (PWA)

A CRM telefonra és számítógépre is telepíthető: saját ikonnal, böngésző
nélkül nyílik. Alapból be van kapcsolva, beállítani nem kell semmit.

- **Manifest:** a build a `crm.config.ts` alapján készíti (`/manifest.webmanifest`):
  név, rövid név, színek, ikonok, gyorsindítók (Kapcsolatok, Üzletek, Feladatok).
- **Service worker** (`/sw.js`, csak éles buildben): a lapokat előbb a
  hálózatról kéri (offline a legutóbb látottat adja), a hash-elt fájlokat
  tárolja. Az API-t soha nem tárolja – az adatok mindig frissek.
- **Telepítés:** ahol a böngésző felajánlja (Chrome, Edge, Android), az
  oldalsávban megjelenik a telepítés gomb; a Beállítások oldalon útmutató
  is van (iPhone/iPad: Safari → Megosztás → „Főképernyőhöz adás”).
- **Ikonok:** `public/icons/*.png`, az `assets/logo.svg`-ből:

  ```bash
  node scripts/pwa-icons.mjs --background "#2B5FD9"   # Playwright kell hozzá
  ```

- **Beállítás** (mind opcionális):

  ```ts
  pwa: { enabled: true, name: "Ügyfél CRM", shortName: "CRM", themeColor: "#0b0f19", backgroundColor: "#ffffff" }
  ```

## Telepítés (Vercel)

A `vercel.json` statikus oldalként telepíti a `dist/client`-et, hosszú
cache-sel a hashelt fájlokra, és biztonsági fejlécekkel (CSP, HSTS stb.).
Külső szolgáltatás (API, képek) bekötésekor bővítsd a CSP-t.
