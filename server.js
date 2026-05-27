// ─────────────────────────────────────────────────────────────────────────────
//  FamilyCash — Webhook de WhatsApp
//  Stack: Node.js + Express + Twilio + Claude AI + Supabase
// ─────────────────────────────────────────────────────────────────────────────

require("dotenv").config();
const express = require("express");
const { MessagingResponse } = require("twilio").twiml;
const Anthropic = require("@anthropic-ai/sdk");
const { createClient } = require("@supabase/supabase-js");

const app = express();
app.use(express.urlencoded({ extended: false })); // Twilio envía form-encoded
app.use(express.json());

// ── Clientes ──────────────────────────────────────────────────────────────────
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// ── Categorías válidas ─────────────────────────────────────────────────────────
const CATEGORIES = [
  "food", "transport", "health", "education",
  "entertainment", "home", "clothing", "services", "other"
];

const CAT_LABELS = {
  food: "🛒 Comida",
  transport: "🚗 Transporte",
  health: "💊 Salud",
  education: "📚 Educación",
  entertainment: "🎬 Ocio",
  home: "🏠 Hogar",
  clothing: "👕 Ropa",
  services: "💡 Servicios",
  other: "📦 Otros",
};

// ── Formato de moneda ─────────────────────────────────────────────────────────
const fmt = (n) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(n);

// ─────────────────────────────────────────────────────────────────────────────
//  FUNCIÓN: Parsear gasto con Claude AI
// ─────────────────────────────────────────────────────────────────────────────
async function parseExpenseWithAI(message) {
  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 400,
    messages: [
      {
        role: "user",
        content: `Analizá este mensaje de gasto familiar enviado por WhatsApp y devolvé SOLO un JSON válido.

Categorías disponibles: ${CATEGORIES.join(", ")}

Reglas:
- Si el mensaje no parece un gasto, devolvé { "error": "no_expense" }
- Si es una consulta de resumen, devolvé { "error": "summary_request" }
- Si es un pedido de ayuda, devolvé { "error": "help_request" }
- Para gastos válidos devolvé el JSON con todos los campos

Mensaje: "${message}"

Devolvé SOLO este JSON (sin markdown, sin explicaciones):
{
  "desc": "descripción breve del gasto",
  "amount": 1234,
  "category": "food",
  "confidence": 0.95
}`,
      },
    ],
  });

  const text = response.content[0]?.text || "{}";
  const clean = text.replace(/```json|```/g, "").trim();
  return JSON.parse(clean);
}

// ─────────────────────────────────────────────────────────────────────────────
//  FUNCIÓN: Obtener resumen del mes para un usuario
// ─────────────────────────────────────────────────────────────────────────────
async function getMonthlySummary(phoneNumber) {
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString();

  const { data: expenses, error } = await supabase
    .from("expenses")
    .select("amount, category")
    .eq("phone_number", phoneNumber)
    .gte("expense_date", firstDay)
    .lte("expense_date", lastDay);

  if (error || !expenses?.length) return null;

  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const byCat = {};
  expenses.forEach((e) => {
    byCat[e.category] = (byCat[e.category] || 0) + e.amount;
  });

  // Ordenar por mayor gasto
  const sorted = Object.entries(byCat).sort((a, b) => b[1] - a[1]);

  const months = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];
  let msg = `📊 *Tu resumen de ${months[now.getMonth()]}*\n\n`;
  sorted.forEach(([cat, amt]) => {
    msg += `${CAT_LABELS[cat] || cat}: ${fmt(amt)}\n`;
  });
  msg += `\n💰 *Total: ${fmt(total)}*`;
  return msg;
}

// ─────────────────────────────────────────────────────────────────────────────
//  FUNCIÓN: Guardar gasto en Supabase
// ─────────────────────────────────────────────────────────────────────────────
async function saveExpense({ desc, amount, category, phoneNumber, userName }) {
  const { data, error } = await supabase.from("expenses").insert([
    {
      description: desc,
      amount,
      category,
      phone_number: phoneNumber,
      user_name: userName,
      expense_date: new Date().toISOString(),
      source: "whatsapp",
    },
  ]).select();

  if (error) throw new Error(error.message);
  return data[0];
}

// ─────────────────────────────────────────────────────────────────────────────
//  FUNCIÓN: Buscar o crear usuario en Supabase
// ─────────────────────────────────────────────────────────────────────────────
async function getOrCreateUser(phoneNumber, profileName) {
  const { data: existing } = await supabase
    .from("users")
    .select("*")
    .eq("phone_number", phoneNumber)
    .single();

  if (existing) return existing;

  const { data: newUser } = await supabase
    .from("users")
    .insert([{ phone_number: phoneNumber, user_name: profileName || "Usuario" }])
    .select()
    .single();

  return newUser;
}

// ─────────────────────────────────────────────────────────────────────────────
//  WEBHOOK PRINCIPAL — POST /webhook
// ─────────────────────────────────────────────────────────────────────────────
app.post("/webhook", async (req, res) => {
  const twiml = new MessagingResponse();

  // Datos que envía Twilio
  const incomingMsg = (req.body.Body || "").trim();
  const phoneNumber = req.body.From || ""; // ej: "whatsapp:+5491123456789"
  const profileName = req.body.ProfileName || "Usuario";

  console.log(`📱 Mensaje de ${profileName} (${phoneNumber}): "${incomingMsg}"`);

  try {
    // ── Comandos especiales ──────────────────────────────────────────────────
    const lower = incomingMsg.toLowerCase();

    // Ayuda
    if (lower === "ayuda" || lower === "help" || lower === "?") {
      twiml.message(
        `🏠 *FamilyCash Bot*\n\n` +
        `Podés registrar gastos así:\n` +
        `• "supermercado 3500"\n` +
        `• "nafta 8000 transporte"\n` +
        `• "farmacia ibuprofeno 1200"\n\n` +
        `Otros comandos:\n` +
        `• *resumen* — Ver gastos del mes\n` +
        `• *ayuda* — Este mensaje`
      );
      return res.type("text/xml").send(twiml.toString());
    }

    // Resumen del mes
    if (lower === "resumen" || lower === "total" || lower === "mis gastos") {
      await getOrCreateUser(phoneNumber, profileName);
      const summary = await getMonthlySummary(phoneNumber);
      twiml.message(
        summary || "📭 No tenés gastos registrados este mes todavía.\n\nEnviá un gasto como: \"supermercado 3500\""
      );
      return res.type("text/xml").send(twiml.toString());
    }

    // ── Parsear gasto con IA ─────────────────────────────────────────────────
    const parsed = await parseExpenseWithAI(incomingMsg);

    // Respuestas especiales del parser
    if (parsed.error === "help_request") {
      twiml.message("👋 ¡Hola! Enviá *ayuda* para ver cómo usar FamilyCash.");
      return res.type("text/xml").send(twiml.toString());
    }

    if (parsed.error === "summary_request") {
      const summary = await getMonthlySummary(phoneNumber);
      twiml.message(summary || "No tenés gastos este mes aún.");
      return res.type("text/xml").send(twiml.toString());
    }

    if (parsed.error === "no_expense" || !parsed.amount || parsed.amount <= 0) {
      twiml.message(
        `❓ No entendí ese mensaje como un gasto.\n\n` +
        `Intentá con:\n` +
        `• "supermercado 4500"\n` +
        `• "nafta 8000"\n\n` +
        `Enviá *ayuda* para más info.`
      );
      return res.type("text/xml").send(twiml.toString());
    }

    // ── Guardar en base de datos ─────────────────────────────────────────────
    await getOrCreateUser(phoneNumber, profileName);

    await saveExpense({
      desc: parsed.desc,
      amount: parsed.amount,
      category: parsed.category || "other",
      phoneNumber,
      userName: profileName,
    });

    // ── Respuesta de confirmación ────────────────────────────────────────────
    const catLabel = CAT_LABELS[parsed.category] || "📦 Otros";
    const confidence = parsed.confidence >= 0.85 ? "" : " _(revisá la categoría en el dashboard)_";

    twiml.message(
      `✅ *Gasto registrado*\n\n` +
      `📝 ${parsed.desc}\n` +
      `💵 ${fmt(parsed.amount)}\n` +
      `🏷️ ${catLabel}${confidence}\n\n` +
      `Enviá *resumen* para ver el total del mes.`
    );
  } catch (err) {
    console.error("❌ Error en webhook:", err.message);
    twiml.message(
      "⚠️ Hubo un error al procesar tu mensaje. Intentá de nuevo en unos segundos."
    );
  }

  res.type("text/xml").send(twiml.toString());
});

// ─────────────────────────────────────────────────────────────────────────────
//  RUTA DE SALUD — GET /health
// ─────────────────────────────────────────────────────────────────────────────
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ─────────────────────────────────────────────────────────────────────────────
//  INICIAR SERVIDOR
// ─────────────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 FamilyCash webhook corriendo en puerto ${PORT}`);
});
