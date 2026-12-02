# Identificació de plantes (Profe de Jardineria)

App web instal·lable (PWA) perquè l'alumnat entregui identificacions de plantes amb fotos
(des de la càmera o la galeria) i ubicació opcional, i el professorat les corregeixi, les
puntuï i en tregui informes. Funciona en Android i iPhone, sense botiga d'apps.

Tot corre a Cloudflare (pla gratuït): Worker (API + web estàtica), D1 (dades) i R2 (fotos).
No depèn de cap servei de tercers ni d'un compte concret.

## Rols

| Rol | Què fa |
|---|---|
| `sysadmin` | Crea centres i els seus administradors de dades. No veu dades d'alumnes. |
| `school_admin` | Administrador de dades del centre: professorat, grups, alumnes, informes de tot el centre. També pot fer de professor. |
| `teacher` | Llistats, correcció i informes dels seus grups. |
| `student` | Entra amb un codi personal (sense correu); entrega fotos i veu la seva correcció. |

Pàgines: `/` accés · `/sistema/` · `/centre/` · `/profesor/` · `/alumne/` · `/privacitat.html`.

## Estructura

- `src/` — Worker (Hono, TypeScript). `routes/` per àrea; `access.ts` concentra els permisos.
- `public/` — web estàtica (JS sense build). `js/geo.js` (coordenades i EXIF) té proves unitàries.
- `migrations/` — esquema D1.
- `cloudflare.config.ts` — configuració del projecte (sense ID de compte).
- `pages-proxy/` — pont de Pages per al domini propi.
- `test/e2e.mjs` — prova de l'API completa contra `cf dev`.

## Desenvolupament local

```bash
npm install
cp .dev.vars.example .dev.vars        # omple AUTH_PEPPER i SETUP_TOKEN amb valors de prova
npx cf dev --port 8790               # fotos a D1; amb ENABLE_R2=1 davant, R2 simulat en local
BASE=http://localhost:8790 node scripts/migrate-local.mjs   # crea les taules locals
npm test                              # proves unitàries (geo, EXIF, traduccions)
BASE=http://localhost:8790 node test/e2e.mjs                 # prova completa de l'API (base buida)
npx tsc                               # tipus
```

## Producció (Cloudflare)

Secrets (guardeu-ne una còpia segura: **si es perd `AUTH_PEPPER`, tots els codis d'alumnat deixen de funcionar**):

- `AUTH_PEPPER` — clau per protegir els codis d'accés de l'alumnat.
- `SETUP_TOKEN` — permet crear el primer administrador del sistema una sola vegada.

```bash
cf auth login
cf d1 create --name plantes-db                       # un cop; anoteu l'ID
cf d1 migrations apply <ID-de-la-base> --dir migrations
cf deploy --secrets-file .secrets/production.env     # .secrets/ no es puja a git
# primer administrador (només si no hi ha cap usuari):
curl -X POST https://<worker>.workers.dev/api/auth/setup \
  -H 'content-type: application/json' -H 'x-requested-with: plantes' \
  -d '{"token":"<SETUP_TOKEN>","email":"...","name":"...","password":"<mínim 10 caràcters>"}'
```

### Fotos: D1 ara, R2 després

Mentre no hi ha un bucket R2 enllaçat, les fotos es guarden a D1 (taula `photo_blobs`, màxim ~1,8 MB cadascuna;
el mòbil les redueix a uns 300 KB). L'app detecta sola quin magatzem usar. Quan s'activi R2 (cal un mètode de
pagament al compte; no es cobra dins del pla gratuït):

```bash
cf r2 buckets create --name plantes-photos
ENABLE_R2=1 cf deploy --secrets-file .secrets/production.env
```

Després, a `/sistema/` → «Mou les fotos a R2» passa les ja pujades a R2 (idempotent); les noves ja hi van directament.

### Domini propi (plantes.profedejardineria.com)

El DNS del domini és a Raiola Networks, no a Cloudflare, i un Worker només admet dominis amb DNS a Cloudflare.
Per això hi ha un projecte de Pages, `plantes-web`, que només reenvia les peticions al Worker `plantes`
(`pages-proxy/_worker.js`, enllaç de servei `APP`). A Raiola cal un registre `CNAME plantes → plantes-web.pages.dev`.

L'app es desplega igual que sempre (`cf deploy`). El pont només cal tornar-lo a pujar si canvia:

```bash
cf pages deployments create plantes-web --manifest '{}' --worker-js @pages-proxy/_worker.js --branch main
```

En un compte nou: `cf pages create` amb l'enllaç de servei `APP` → `plantes`, el desplegament de dalt i
`cf pages domains create plantes-web --name <subdomini>`.

### Canviar de compte de Cloudflare

Res no està lligat a un compte: `cf auth login` amb el compte nou, crear la base i repetir els
passos de dalt. Les dades existents es poden exportar amb `cf d1 export` i les fotos copiar-se
del bucket `plantes-photos`.

## Seguretat i privacitat

- Contrasenyes amb PBKDF2-SHA256; sessions amb galeta `HttpOnly` + `SameSite=Lax` + capçalera obligatòria anti-CSRF.
- Codis d'alumnat de 8 caràcters amb HMAC (clau `AUTH_PEPPER`); no es poden recuperar, només regenerar. Límit d'intents d'inici de sessió.
- Les fotos mai són públiques: cada lectura comprova rol, centre i grup.
- CSP estricta i `Permissions-Policy` a `public/_headers`.
- La ubicació només es desa si el professorat marca «Ubicació autoritzada» a l'alumne (desactivada per defecte; en retirar-la s'esborren les ja desades). Es comprova també al servidor.
- Esborrar un alumne elimina les seves entregues i fotos (dret de supressió).
- `public/privacitat.html` és un **esborrany** amb camps `[entre claudàtors]` que cal completar i fer revisar pel delegat de protecció de dades del centre.
