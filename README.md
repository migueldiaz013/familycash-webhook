# FamilyCash — Webhook de WhatsApp

Bot de WhatsApp que parsea mensajes de gastos con Claude AI y los guarda en Supabase.

## Stack
- **Node.js + Express** — servidor web
- **Twilio** — recepción de mensajes de WhatsApp
- **Claude AI (Anthropic)** — interpretación de lenguaje natural
- **Supabase** — base de datos PostgreSQL

## Instalación local

```bash
# 1. Instalar dependencias
npm install

# 2. Copiar variables de entorno
cp .env.example .env
# → Completar .env con tus claves reales

# 3. Crear tablas en Supabase
# → Ejecutar supabase-schema.sql en el SQL Editor de Supabase

# 4. Correr el servidor
npm run dev
```

## Mensajes que entiende el bot

| Mensaje | Resultado |
|---|---|
| `supermercado 3500` | Gasto: Comida $3.500 |
| `nafta 8000 transporte` | Gasto: Transporte $8.000 |
| `pagué 1200 en farmacia` | Gasto: Salud $1.200 |
| `resumen` | Totales del mes por categoría |
| `ayuda` | Instrucciones de uso |

## Deploy en Render

1. Subir este proyecto a GitHub
2. Crear nuevo **Web Service** en render.com
3. Conectar el repositorio
4. Agregar variables de entorno desde `.env.example`
5. Copiar la URL pública y pegarla en Twilio como Webhook URL

## Estructura

```
familycash-webhook/
├── server.js            ← Lógica principal del webhook
├── supabase-schema.sql  ← Tablas de la base de datos
├── package.json
├── .env.example         ← Variables de entorno (template)
└── .gitignore
```
