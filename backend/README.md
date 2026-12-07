# Synel CRM backend (`synel_crm`)

A CRM-hez tartozó Django-backend, telepíthető alkalmazásként. Egy új
projektben nem kell újraírni az API-t: a projekt saját Django-backendjébe
telepíted, beállítod, és a CRM (`VITE_API_URL`) már működik is vele.

| Modul       | Állapot  | Mit tud                                                                                                                                             |
| ----------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `synel_crm` | kötelező | bejelentkezés, adatok + szinkron, ütközésfigyelés, felhasználók és szerepkörök, meghívók, napló, „Most bent”, profilkép, push, Cloudinary-feltöltés |
| `chatbot`   | később   | AI-chat projektenkénti kulccsal és havi kerettel                                                                                                    |
| `quotes`    | később   | ajánlatkérő űrlap → CRM-üzlet + push                                                                                                                |

## Telepítés

Python 3.11+, Django 4.2, PostgreSQL. A projekt `requirements.txt`-jébe:

```
synel-crm-backend @ git+https://github.com/Synel96/synel-CRM.git@main#subdirectory=backend
django-cors-headers
```

(Éles projektben érdemes egy címkére vagy commitra rögzíteni a `@main`
helyett, hogy egy új verzió csak szándékosan érkezzen.)

`settings.py`:

```python
INSTALLED_APPS = [
    # ...
    "corsheaders",
    "rest_framework",
    "synel_crm",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",  # a CommonMiddleware elé
    # ... a Django alap middleware-jei (session, csrf, auth)
]

CRM_ORIGINS = ["https://app.ugyfel.hu"]  # ahol a CRM fut
CORS_ALLOWED_ORIGINS = [*CRM_ORIGINS]
CSRF_TRUSTED_ORIGINS = [*CRM_ORIGINS]
CORS_ALLOW_CREDENTIALS = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True

CRM_BRAND_NAME = "Ügyfél CRM"
CRM_MEDIA_FOLDER = "ugyfel"
```

`urls.py`:

```python
path("crm-api/", include("synel_crm.urls")),
```

Végül `python manage.py migrate`, és egy admin: `python manage.py
createsuperuser` (akinek nincs profilja, az admin). A többieket a CRM-ből
hívja meg e-mailben.

A CRM és az API legyen ugyanazon a domainen (pl. `app.ugyfel.hu` és
`api.ugyfel.hu`), mert a bejelentkezés sütije így első féltől származik.

## Beállítások

Mind opcionális; az alapérték zárójelben.

| Beállítás                                  | Mire való                                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `CRM_ORIGINS`                              | a CRM címe(i) a meghívó linkjéhez (`["http://localhost:3000"]`)                                    |
| `CRM_BRAND_NAME`                           | a CRM neve az e-mailekben („Synel CRM”)                                                            |
| `CRM_ROLES`                                | az admin mellett adható szerepkörök (`["manager", "employee", "editor"]`)                          |
| `CRM_ADDON_AREAS`                          | saját add-onok területe: `{"notes": "content"}` (`content`, `finance`, `business`; alap: business) |
| `CRM_MEDIA_FOLDER`                         | a Cloudinary-mappa a feltöltésekhez („synel-crm”)                                                  |
| `CRM_LOG_DAYS`                             | a napló ennyi napig őrzi a bejegyzéseket (365)                                                     |
| `CRM_PUSH_SUBJECT`                         | a push aláírásának kapcsolata, pl. `mailto:info@ugyfel.hu` (a `DEFAULT_FROM_EMAIL` címe)           |
| `CRM_HANDLERS`                             | gyűjtemények a projekt saját tábláiban (lásd lent)                                                 |
| `CRM_BEFORE_LOAD`                          | függvények, amelyek minden betöltés előtt futnak (lásd lent)                                       |
| `CRM_ON_CONTENT_CHANGE`                    | függvény, ha a weboldalon látszó tartalom változott (lásd lent)                                    |
| `REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]` | `crm_login` (10/hour), `crm_invite` (30/hour), `crm_push_test` (10/hour)                           |

Egyéb, amit a csomag a projektből használ:

- **E-mail** (meghívók): a Django `EMAIL_*` beállításai és `DEFAULT_FROM_EMAIL`.
  E-mail nélkül a CRM megmutatja a meghívó linkjét, kézzel továbbítható.
- **Cloudinary** (képek, dokumentumok, profilképek):
  `CLOUDINARY_STORAGE = {"CLOUD_NAME": ..., "API_KEY": ..., "API_SECRET": ...}`,
  a titkokat környezeti változóból (pl. Fly secret) olvasva.
- **Jelszavak**: a Django `AUTH_PASSWORD_VALIDATORS` szabályai érvényesek a
  meghívón megadott jelszóra is.

## A projekt saját adatai (hookok)

Alapból minden gyűjtemény a csomag `CrmRecord` táblájában van JSON-ként.
Ha egy add-on adatait a projekt saját táblája tárolja (pl. a weboldal
blogja), egy **handler** köti össze a kettőt:

```python
# site/crm.py
from synel_crm.handlers import MappedHandler, text

from .models import Note


class NoteHandler(MappedHandler):
    model = Note
    prefix = "note-"  # a meglévő sorok azonosítója: note-<pk>
    needs_deploy = True  # a változás a weboldalon is látszik

    def to_record(self, obj, extra):
        return {"title": obj.title, "body": obj.body}

    def apply(self, obj, record):
        obj.title = text(record, "title", 100, required=True, label="Cím")
        obj.body = text(record, "body")
        obj.save()


def import_new_requests():
    """Pl. az űrlapról érkezett ajánlatkérések átvétele."""


def rebuild(reason):
    """Pl. a Vercel deploy hook meghívása."""
```

```python
CRM_HANDLERS = {"addon:notes:items": "site.crm.NoteHandler"}
CRM_BEFORE_LOAD = ["site.crm.import_new_requests"]
CRM_ON_CONTENT_CHANGE = "site.crm.rebuild"
CRM_ADDON_AREAS = {"notes": "content"}
```

- Egy hibás `CRM_BEFORE_LOAD` függvény nem akasztja meg a betöltést (naplózza).
- A `CRM_ON_CONTENT_CHANGE` a mentés véglegesítése után fut, és csak akkor, ha
  egy `needs_deploy = True` handler gyűjteménye változott.
- Hibás mezőnél a handler `RecordError`-t dob; a CRM a hibaüzenetet mutatja.
- Push értesítés a projektből: `synel_crm.push.notify({"title": ...,
"body": ..., "url": "/deals?id=...", "tag": ...}, area="business")` —
  mindenkinek, aki látja az adott területet.

## Adatbázis

Az alkalmazás címkéje `crm` (a modulneve `synel_crm`), így a táblák neve
`crm_…`, a migrációk pedig `crm.0001`… Egy projekt, amely korábban saját
`crm` appot használt ugyanezekkel a migrációkkal, adatvesztés nélkül átállhat
rá: a Django a már lefutott migrációkat felismeri.

## Fejlesztés és tesztek

```bash
cd backend
pip install -e ".[test]"
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/synel_crm
python testproject/manage.py makemigrations --check --dry-run
python testproject/manage.py test synel_crm
```

A `testproject/` egy minimális Django-projekt: a tesztekhez kell, és
beállítási mintának is jó. A `demo` alkalmazása a hookokat próbálja ki. A
GitHub Actions minden pull requestnél lefuttatja (`.github/workflows/backend.yml`).
Új modell vagy mezőváltozás után: `python testproject/manage.py
makemigrations synel_crm`.
