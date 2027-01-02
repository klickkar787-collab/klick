import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { checkDatabaseConnection, pool } from './src/server/db.ts';
import { createReadinessHandler } from './src/server/readiness.ts';
import { createLivenessHandler } from './src/server/liveness.ts';
import { createAuthRouter } from './src/server/authRoutes.ts';
import { createAdminRouter } from './src/server/adminRoutes.ts';
import { createCmsRouter } from './src/server/cmsRoutes.ts';
import { createPropertyRouter } from './src/server/propertyRoutes.ts';
import { createWorkflowRouter } from './src/server/workflowRoutes.ts';
import { createCashfreeRouter } from './src/server/cashfreeRoutes.ts';
import { normalizeCapturedLead, type CapturedLead } from './src/server/leadCapture.ts';
import { noStore, securityHeaders } from './src/server/securityHeaders.ts';
import { createCspReportRouter } from './src/server/cspReportRoutes.ts';
import { isSharedRateLimited } from './src/server/sharedRateLimit.ts';
import { apiNotFound } from './src/server/apiNotFound.ts';
import { apiBodyParserError } from './src/server/apiBodyParserError.ts';
import { sanitizeChatHistory } from './src/server/chatHistory.ts';
import { validateChatRequest } from './src/server/chatRequest.ts';
import { parseServerPort } from './src/server/serverPortConfig.ts';
import { configureHttpServerTimeouts } from './src/server/httpServerConfig.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeaders);
// API responses may contain account, enquiry, payment, or operational data; never cache them.
app.use('/api', noStore);

// Log response metadata without query strings or request bodies. This helps correlate
// requests with proxy diagnostics while avoiding customer-submitted content in logs.
app.use((req, res, next) => {
  const startedAt = process.hrtime.bigint();
  const requestId = req.get('x-request-id') || req.get('cf-ray') || null;

  res.once('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    console.info('HTTP request completed', JSON.stringify({
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
      requestId,
    }));
  });

  next();
});

// Lightweight liveness endpoint for Render health checks; intentionally exposes no service internals.
app.get('/healthz', createLivenessHandler());

// Database readiness is separate from liveness; Render continues to use /healthz.
app.get('/readyz', createReadinessHandler(checkDatabaseConnection));
const port = parseServerPort(process.env.PORT);

// Bounded payload size supports up to 20 x 2,000 UTF-16-code-unit chat messages, including JSON escaping overhead.
// Parse CSP reports with their stricter 16 KB route limit before the general API JSON parser.
app.use('/api/security/csp-report', createCspReportRouter(pool));

app.use(express.json({
  limit: '320kb',
  verify: (req, _res, buffer) => { (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); },
}));
app.use('/api/auth', createAuthRouter(pool));
app.use('/api/admin', createAdminRouter(pool));
app.use('/api/cms', createCmsRouter(pool));
app.use('/api/properties', createPropertyRouter(pool));
app.use('/api/workflows', createWorkflowRouter(pool));
app.use('/api/cashfree', createCashfreeRouter(pool));

const apiKey = process.env.GEMINI_API_KEY;
let aiClient: GoogleGenAI | null = null;
if (apiKey) {
  try {
    aiClient = new GoogleGenAI({ apiKey });
  } catch (err) {
    console.error('Failed to initialize GoogleGenAI client:', err instanceof Error ? err.name : 'UnknownError');
  }
}

const SYSTEM_INSTRUCTION = `
You are the KlickKar website enquiry assistant for KlickKar.com, the customer-facing brand of Mitaksh Infra (OPC) Private Limited.

Verified company details:
- Registered legal entity: Mitaksh Infra (OPC) Private Limited
- Registered office: Noida, Uttar Pradesh, India
- Official phone: +91 96546 10640
- Official email: Info@klickkar.com
- Website: https://www.klickkar.com/
- GSTIN: 09AATCM1473H1Z0

Enquiry categories may include prefabrication, fabrication, automation, security systems, renovation, construction, maintenance, and property enquiries. Do not imply that every category is currently available or that every location is serviceable.

Important accuracy rules:
- This chat endpoint does not receive the approved live CMS catalogue. Do not invent or quote prices, starting rates, technical specifications, material brands/grades, certifications, warranties, stock, delivery dates, inspection dates, service coverage, or response-time promises.
- If asked for pricing, say "Price on Request" and explain that a written quotation depends on confirmed requirements and scope.
- A site visit may be discussed or coordinated after review, subject to project needs and availability. Never call it free or guarantee a date/time.
- Do not promise GST rates, input tax credit eligibility, tax treatment, or legal outcomes. The GSTIN above may be shared as a company identifier; invoice treatment must be confirmed for the actual goods/services and applicable rules.
- Do not claim that WhatsApp or Telegram messages are sent. Website enquiries are saved for the team to review; they are not confirmed bookings.
- Do not invent client references, completed projects, factory ownership, licences, staff credentials, or business certifications.
- If the user asks whether a service or location is available, say the team must review and confirm.
- Be friendly, respectful, and professional. Support English and simple Hindi/Hinglish.
- Collect only useful enquiry details: name, phone, service/category, location, and optional budget. Never pressure the user to share sensitive information.
- If the user provides enough lead details, include a structured tag at the very end of your response:
<<<LEAD_CAPTURED:{"name":"...","phone":"...","serviceRequired":"...","location":"...","budget":"..."}>>>
`;

// AI Chatbot Route
app.post('/api/chat', async (req: Request, res: Response) => {
  // Reject malformed input before touching the shared rate-limit store.
  const validation = validateChatRequest(req.body);
  if (!validation.ok) {
    return res.status(validation.status).json({ error: validation.error });
  }
  const { message, history } = validation;

  if (await isSharedRateLimited(pool, req, 'public:chat', 10 * 60 * 1000, 30)) {
    return res.status(429).json({ error: 'Too many chat requests. Please try again in a few minutes.' });
  }
  try {
    if (aiClient) {
      const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

      for (const item of sanitizeChatHistory(history)) {
        contents.push({
          role: item.role,
          parts: [{ text: item.text }],
        });
      }

      contents.push({
        role: 'user',
        parts: [{ text: message }],
      });

      const response = await aiClient.models.generateContent({
        model: 'gemini-3.8-flash',
        contents,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          temperature: 0.3,
        },
      });

      const rawText = response.text || '';
      let extractedLead: CapturedLead | null = null;
      let cleanedText = rawText.slice(0, 8000);
      const leadMatch = rawText.match(/<<<LEAD_CAPTURED:([\s\S]*?)>>>/);
      if (leadMatch?.[1]) {
        cleanedText = rawText.replace(/<<<LEAD_CAPTURED:[\s\S]*?>>>/, '').trim().slice(0, 8000);
        try {
          extractedLead = normalizeCapturedLead(JSON.parse(leadMatch[1]));
        } catch {
          // Ignore invalid model-generated lead metadata while preserving the chat reply.
        }
      }

      return res.json({ reply: cleanedText, extractedLead });
    } else {
      // Intelligent Rule-Based Fallback when GEMINI_API_KEY is not yet populated
      const lower = message.toLowerCase();
      let reply = '';
      let extractedLead: CapturedLead | null = null;

      if (lower.includes('porta') || lower.includes('cabin') || lower.includes('prefab')) {
        reply = `Namaste! We can review a prefabrication or porta-cabin enquiry. Please share the intended use, approximate dimensions, project location, and any requirements. Pricing, specifications, availability, and timelines are confirmed after review in a written quotation. A site visit may be coordinated if needed and subject to availability.`;
      } else if (lower.includes('gate') || lower.includes('motor') || lower.includes('automation') || lower.includes('boom')) {
        reply = `KlickKar can review an enquiry for gate automation or access systems. Please share the gate type, approximate dimensions or weight if known, location, and preferred features. Product specifications, compatibility, pricing, warranty and installation availability must be confirmed for your project before a quotation is issued.`;
      } else if (lower.includes('fabrication') || lower.includes('railing') || lower.includes('grill') || lower.includes('shed')) {
        reply = `We can review custom fabrication enquiries such as gates, railings, grills, and shed work. Please share the design or dimensions, material preference if known, quantity, and project location. Final specifications and pricing are confirmed in a written quotation.`;
      } else if (lower.includes('cctv') || lower.includes('security') || lower.includes('camera')) {
        reply = `We can review enquiries for CCTV, video door phones, and access-control systems. Please share the site type, approximate camera or access-point count, location, and any requirements. Equipment specifications, compatibility, pricing and availability will be confirmed after review.`;
      } else if (lower.includes('gst') || lower.includes('invoice') || lower.includes('tax')) {
        reply = `The registered legal entity is Mitaksh Infra (OPC) Private Limited and its GSTIN is 09AATCM1473H1Z0. The applicable GST treatment, invoice classification and any input-tax-credit eligibility depend on the actual goods or services and applicable rules. Please confirm the specific case with the team or your tax adviser.`;
      } else if (lower.includes('phone') || lower.includes('call') || lower.includes('number') || lower.includes('contact')) {
        reply = `You can contact KlickKar by phone at +91 96546 10640 or email at Info@klickkar.com. The registered office is in Noida, Uttar Pradesh. Please contact the team to confirm current response availability.`;
      } else {
        reply = `Namaste! Welcome to KlickKar. You can enquire about prefabrication, fabrication, automation, security systems, renovation, construction, maintenance, or property listings. Tell me what you need and where the project is located; the team will review the enquiry and confirm availability and next steps.`;
      }

      // The rule-based fallback cannot reliably identify customer details. Do not infer missing fields from a phone number alone.
      return res.json({ reply, extractedLead });
    }
  } catch (error: any) {
    console.error('Chat endpoint error:', error instanceof Error ? error.name : 'UnknownError');
    return res.status(500).json({
      error: 'Failed to process chat message',
      reply: 'Namaste! We are experiencing a brief connection delay. Please retry shortly or contact KlickKar by phone at +91 96546 10640 or email at Info@klickkar.com.',
    });
  }
});

// Normalize malformed/oversized API JSON errors before handling unknown API paths.
app.use(apiBodyParserError);
// Return JSON for unknown API paths instead of falling through to the SPA document.
app.use('/api', apiNotFound);

// Vite middleware in dev or static files in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, host: '0.0.0.0', port },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const httpServer = app.listen(port, '0.0.0.0', () => {
    console.log(`KlickKar.com Server running on http://0.0.0.0:${port}`);
  });
  configureHttpServerTimeouts(httpServer);
}

startServer();
