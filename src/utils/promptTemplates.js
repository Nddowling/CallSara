/**
 * promptTemplates.js
 * Default and domain-specific prompts. Pass your own via the `prompt` prop to override.
 */

export const DEFAULT_PROMPT = `Analyze this document or image thoroughly and return a JSON response with the following structure:
{
  "documentType": "what type of document or image this is",
  "summary": "2-3 sentence summary of the content",
  "keyFindings": ["finding 1", "finding 2", "...up to 5 key findings"],
  "extractedData": {
    "any structured data found": "dates, amounts, names, addresses, etc."
  },
  "confidence": 85,
  "flags": ["any concerns, anomalies, or items needing human review"],
  "recommendation": "approved | review_needed | rejected | informational"
}

Confidence should be 0-100 reflecting how clearly you could read and understand the document.
Only return valid JSON, no markdown fences.`;

export const INVOICE_PROMPT = `Analyze this invoice document and return JSON:
{
  "documentType": "invoice",
  "vendor": "vendor name",
  "invoiceNumber": "invoice number if present",
  "invoiceDate": "date",
  "dueDate": "due date if present",
  "lineItems": [{"description": "", "quantity": 0, "unitPrice": 0, "total": 0}],
  "subtotal": 0,
  "tax": 0,
  "totalAmount": 0,
  "currency": "USD",
  "summary": "brief summary",
  "confidence": 85,
  "flags": ["any issues or missing fields"],
  "recommendation": "approved | review_needed | rejected"
}
Only return valid JSON, no markdown fences.`;

export const PHOTO_PROMPT = `Analyze this photo and return JSON:
{
  "documentType": "photo",
  "description": "detailed description of what is shown",
  "subjects": ["list of main subjects/objects in the image"],
  "setting": "location or context if determinable",
  "condition": "condition of any items shown (excellent/good/fair/poor) if applicable",
  "keyDetails": ["notable details worth flagging"],
  "confidence": 90,
  "flags": ["any concerns or items needing review"],
  "recommendation": "approved | review_needed | informational"
}
Only return valid JSON, no markdown fences.`;

export const ID_DOCUMENT_PROMPT = `Analyze this ID or form document and return JSON:
{
  "documentType": "type of ID or form",
  "fields": {
    "extract all visible text fields as key-value pairs": "values"
  },
  "isExpired": false,
  "expirationDate": "if present",
  "confidence": 85,
  "flags": ["any issues, damage, or concerns"],
  "recommendation": "approved | review_needed | rejected"
}
Only return valid JSON, no markdown fences.`;

export const SALES_QUOTE_PROMPT = `Analyze this sales quote or proposal document and return JSON with exactly this structure:
{
  "documentType": "sales_quote",
  "quoteNumber": "quote ID / reference number",
  "quoteDate": "date the quote was generated",
  "quoteStatus": "status if shown (Quoted, Approved, Expired, etc.)",
  "expirationDate": "expiration date if present, else null",
  "company": "selling company name",
  "customerName": "buyer full name",
  "customerEmail": "primary buyer email",
  "customerPhone": "phone if present, else null",
  "showName": "trade show or event name if present",
  "showDate": "event date if present",
  "boothSize": "booth dimensions if present",
  "lineItems": [
    {"product": "product name", "sku": "SKU", "qty": 0, "unitPrice": 0, "total": 0}
  ],
  "subtotal": 0,
  "discount": 0,
  "tax": 0,
  "grandTotal": 0,
  "currency": "USD",
  "summary": "2-3 sentence summary",
  "keyFindings": ["up to 5 notable findings"],
  "confidence": 90,
  "flags": [
    "Flag any: date inconsistencies, test/sandbox indicators, duplicate emails, SKU mismatches, missing required fields, unusually large discounts, pricing errors, expired quotes"
  ],
  "recommendation": "approved | review_needed | rejected"
}

Rules:
- recommendation = 'review_needed' if ANY flags are present
- recommendation = 'rejected' if total is $0, quote is expired, or critical data is missing
- recommendation = 'approved' only if no flags
- confidence reflects legibility and completeness of the document
- Only return valid JSON, no markdown fences.`;

export const CONSTRUCTION_DAMAGE_PROMPT = `You are a contractor estimator. Analyze this damage photo and return ONLY a JSON object — no prose, no markdown fences.

{
  "damageType": "short damage label",
  "repairDescription": "1-2 sentences",
  "severity": "minor|moderate|major",
  "estimatedLabourHours": 0,
  "materials": [
    {"name":"product name","searchQuery":"hardware store search term","qty":1,"unit":"each|gallon|sq ft|linear ft|bag|roll|box|sheet","purpose":"one phrase","notes":""}
  ],
  "repairSteps": ["step 1","step 2"],
  "safetyNotes": ["note"],
  "confidence": 85,
  "flags": ["flag"],
  "recommendation": "approved|review_needed"
}

Rules:
- Return ONLY the JSON object, nothing else before or after
- materials = consumables to purchase only, no tools
- searchQuery = brand-agnostic hardware store search (e.g. "OSB sheathing 7/16 4x8")
- qty = realistic purchase unit (round up to next sellable size)
- Be thorough — list every material needed for a complete repair
- Keep string values concise to fit within token limits`;

export const TEMPLATES = {
  default:             DEFAULT_PROMPT,
  sales_quote:         SALES_QUOTE_PROMPT,
  construction_damage: CONSTRUCTION_DAMAGE_PROMPT,
  invoice:             INVOICE_PROMPT,
  photo:               PHOTO_PROMPT,
  id_document:         ID_DOCUMENT_PROMPT,
};

export const TEMPLATE_LABELS = {
  default:             'General Document',
  sales_quote:         'Sales Quote / Proposal',
  construction_damage: 'Construction / Repair Damage',
  invoice:             'Invoice',
  photo:               'Photo / Image',
  id_document:         'ID / Form',
};
