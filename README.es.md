# Trionix Tickets — mesa de soporte con agentes

[English](README.md) · Español

Una API REST y un frontend de una sola página para gestionar los tickets de soporte técnico de una empresa de TI (ficticia), Trionix Labs, y los agentes que los atienden. **Express 5** valida cada petición con **Joi** y guarda los datos en **MongoDB** con **Mongoose**, en dos colecciones relacionadas: `tickets` y `agents`. Cada ticket puede tener un agente asignado (referencia `ObjectId`), que la API devuelve ya resuelto con `populate`. Un frontend estático en HTML/CSS/JS consume la API con `fetch` sin recargar la página.

Proyecto de *Desarrollo Web Backend · Node.js* (parcial del segundo corte), Universidad Simón Bolívar. Autor: Erick Fabián Donado Fonseca. Docente: Rafael Pérez Meriño. Se entregó en español; después el código, la API y la interfaz pasaron al inglés, así que las rutas y campos de abajo están en inglés.

![La vista de tickets](docs/screenshot.png)

## Tecnologías

Node.js (≥ 20) · Express 5 · Joi · MongoDB Atlas + Mongoose · HTML/CSS/JS · dotenv

## Correrlo localmente

```bash
git clone https://github.com/KanuSaru/trionix-tickets-agentes.git
cd trionix-tickets-agentes
npm install
cp .env.example .env        # y pon tu MONGODB_URI (local o Atlas)
npm run seed                # (opcional) carga 4 agentes y 6 tickets — BORRA los datos existentes
npm run dev                 # http://localhost:3000
```

Con el servidor corriendo, en otra terminal:

```bash
npm run test:api                                        # prueba todos los endpoints contra localhost
BASE_URL=https://tu-app.example.com npm run test:api    # lo mismo contra un despliegue
```

El script crea sus propios datos, verifica cada código de estado (200/201/204/400/404/409) en 53 comprobaciones y los borra al final.

## Correrlo con Docker

Requiere Docker con Compose v2. `compose.yaml` levanta la app y un servidor MongoDB 8 (datos en el volumen `mongo-data`); no se usa archivo `.env`, porque compose define `MONGODB_URI=mongodb://mongo:27017/trionix`.

```bash
docker compose up -d --build --wait         # http://localhost:3000 (otro puerto en el host: APP_PORT=8080 docker compose up …)
docker compose run --rm app node seed.js    # (opcional) datos de ejemplo — BORRA los datos existentes
npm run test:api                            # las 53 comprobaciones de la API contra el contenedor (con APP_PORT, define también BASE_URL=http://localhost:$APP_PORT)
docker compose down                         # agrega -v para borrar también el volumen de la base de datos
```

Solo la imagen, contra tu propio MongoDB: `docker build -t trionix-tickets .` y `docker run -p 3000:3000 -e MONGODB_URI=… trionix-tickets`. La imagen corre con un usuario sin privilegios y tiene un healthcheck sobre `/api/health`. El CI (`.github/workflows/docker.yml`) la construye, levanta el stack y corre las pruebas de la API en cada push a `main` y en cada pull request.

## Variables de entorno

| Variable      | Obligatoria | Descripción |
|---------------|-------------|-------------|
| `MONGODB_URI` | Sí          | Cadena de conexión a MongoDB. En producción, la de MongoDB Atlas (`mongodb+srv://…/trionix`). |
| `PORT`        | No          | Puerto HTTP. Por defecto `3000`; Render y Railway lo asignan solos. |

Los valores reales van en `.env` (local) o en el panel del servidor (producción). `.env` y `node_modules/` están en `.gitignore`.

## Estructura

```
├── public/        index.html, styles.css, main.js (frontend)
├── models/        Ticket.js, Agent.js (esquemas de Mongoose)
├── routes/        tickets.js, agents.js (rutas + esquemas Joi)
├── middleware/    validate.js (Joi y ObjectId), errors.js (manejo uniforme de errores)
├── tests/         api-test.js (prueba automática de la API)
├── docs/          screenshot.png
├── .github/       workflows/docker.yml (CI: construye la imagen + pruebas de la API)
├── Dockerfile     imagen de producción
├── compose.yaml   app + MongoDB para Docker
├── db.js          conexión a MongoDB
├── seed.js        datos de prueba
└── app.js         arranque de Express
```

## Endpoints

Todos los errores responden con el mismo formato: `{ "error": "mensaje legible" }`.

### Tickets

| Método | Ruta | Respuestas |
|---|---|---|
| GET | `/api/tickets?status=&priority=&q=` | 200 (con `agent` resuelto) · 400 filtro inválido |
| GET | `/api/tickets/:id` | 200 · 400 id mal formado · 404 |
| POST | `/api/tickets` | 201 (estado siempre `open`) · 400 |
| PUT | `/api/tickets/:id` | 200 · 400 · 404 |
| DELETE | `/api/tickets/:id` | 204 · 400 · 404 |
| POST | `/api/tickets/:id/comments` | 201 · 400 · 404 |
| POST | `/api/tickets/:id/assign` `{ "agentId": "…" }` | 200 · 400 (ids mal formados o agente inactivo) · 404 (ticket o agente no existe) |

### Agentes

| Método | Ruta | Respuestas |
|---|---|---|
| GET | `/api/agents?specialty=&active=` | 200 · 400 filtro inválido |
| GET | `/api/agents/stats` | 200 |
| GET | `/api/agents/:id` | 200 · 400 · 404 |
| GET | `/api/agents/:id/tickets` | 200 · 400 · 404 |
| POST | `/api/agents` | 201 · 400 (Joi o correo duplicado) |
| PUT | `/api/agents/:id` | 200 · 400 (Joi o correo duplicado) · 404 |
| DELETE | `/api/agents/:id` | 204 · 400 · 404 · **409** si tiene tickets abiertos asignados |

Valores: `priority` es `low`, `medium` o `high`; `status` es `open` o `resolved`; `specialty` es `networks`, `software`, `hardware` o `general`.

Ejemplo de ticket con el agente resuelto:

```json
{
  "_id": "6710…",
  "customer": "Distribuidora Caribe",
  "subject": "No internet connection at the north office",
  "priority": "high",
  "status": "open",
  "comments": [{ "author": "Laura Gómez", "text": "Checking the main router…", "date": "…" }],
  "agentId": "670f…",
  "agent": { "_id": "670f…", "name": "Laura Gómez", "specialty": "networks" },
  "createdAt": "…",
  "updatedAt": "…"
}
```

## Decisiones de diseño

- **Correo duplicado:** `unique: true` crea un índice único en MongoDB. Al repetirse, el motor lanza un error `code: 11000` (no un `ValidationError`); `middleware/errors.js` lo captura y responde **400** con un mensaje legible.
- **Agente resuelto:** las rutas usan `.populate("agentId", "name specialty")`. La transformación `toJSON` del modelo `Ticket` expone ese objeto como `agent` (o `null` si no hay asignado) y deja `agentId` como id plano.
- **Orden de rutas:** `/api/agents/stats` está declarada antes de `/api/agents/:id`.
- **Eliminar agente:** si tiene tickets *abiertos* → 409. Si solo tiene tickets resueltos, se elimina y esos tickets quedan sin asignar (para no dejar referencias rotas).
- **Índices en producción:** al arrancar, `app.js` ejecuta `createIndexes()` en ambos modelos antes de `app.listen`, así el índice único de `email` existe también en Atlas.

## Extras además del enunciado

1. **`GET /api/agents/stats`** — agregación con `$lookup` de `agents` → `tickets` que cuenta, por agente, los tickets `open` y `resolved`.
2. **`GET /api/tickets?q=texto`** — búsqueda con `$regex` (insensible a mayúsculas, con el texto escapado) sobre `subject` y `customer`.
3. **Índice compuesto `{ agentId: 1, status: 1 }` en `tickets`**, indexando lo que se filtra con frecuencia: `GET /api/agents/:id/tickets` (filtra por `agentId`), la regla del 409 al eliminar un agente (`{ agentId, status: "open" }`, ambos campos del índice) y el `$lookup` de las estadísticas (busca tickets por `agentId`). Como `agentId` va primero, el índice sirve para consultas por agente y por agente + estado.

## Despliegue

Estuvo en Railway (desplegado desde este repositorio: build `npm install`, start `npm start`) con un cluster M0 gratuito de MongoDB Atlas y `MONGODB_URI` configurada en el panel *Environment* de Railway, nunca en el código. Ese despliegue ya no está activo; córrelo en local como se explica arriba. Verificación rápida en producción: `GET /api/health` → `{ "ok": true, "database": "connected" }`.
