/**
 * BenchCraft CAD Studio — PrintPal-Style Zero-Key Prompt-to-CAD Engine,
 * Optional BYO-Key AI Agent (Gemini / OpenAI), and Etsy/Craft-Fair Seller Listing Generator.
 */

import {
  CAD_FILAMENTS,
  type CadFeature,
  type CadVariable,
  type PrintabilityAnalysis,
} from './types';

export interface PromptCadResult {
  summary: string;
  addedFeatures: CadFeature[];
  addedVariables: CadVariable[];
  replaceScene?: boolean;
  source: 'local_parser' | 'gemini_byok' | 'openai_byok';
}

export interface ByokAiSettings {
  provider: 'none' | 'gemini' | 'openai';
  apiKey: string;
}

const BYOK_STORAGE_KEY = 'benchcraft_cad_byok_v1';

export function loadByokSettings(): ByokAiSettings {
  try {
    const raw = window.localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return { provider: 'none', apiKey: '' };
    const parsed = JSON.parse(raw) as Partial<ByokAiSettings>;
    return {
      provider:
        parsed.provider === 'gemini' || parsed.provider === 'openai' ? parsed.provider : 'none',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
    };
  } catch {
    return { provider: 'none', apiKey: '' };
  }
}

export function saveByokSettings(cfg: ByokAiSettings): void {
  try {
    window.localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function extractDimsTriple(text: string): [number, number, number] | null {
  const m = text.match(
    /(\d+(?:\.\d+)?)\s*(?:mm)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(?:mm)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(?:mm)?/i
  );
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function extractDimsPair(text: string): [number, number] | null {
  const m = text.match(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(?:mm)?/i);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

function extractNumberAfter(text: string, re: RegExp, fallback: number): number {
  const m = text.match(re);
  if (!m) return fallback;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const PROMPT_STARTER_EXAMPLES = [
  'Create a 120x80x40mm electronics box with 3mm walls and M3 heat-set bosses',
  'Add a 2x3 Gridfinity bin 42mm tall',
  'Make a 63mm to 38mm dust port adapter',
  'Create a 3D name sign saying BENCHCRAFT with keychain hole',
  'Add a scannable QR plaque for https://benchcraft.cloud',
  'Generate a 24 tooth gear with 8mm bore',
  'Create an M10 bolt 35mm long and matching nut',
  'Add a 16mm diameter hole in the center',
  'Make a print-in-place hinge 60mm long',
  'Add an IKEA Skadis hook 45mm long',
  'Create a 6 segment flexi articulated strip',
];

/**
 * Instant, 100% Free Zero-Key Natural-Language Prompt-to-CAD Engine.
 */
export function parsePromptToCad(
  rawPrompt: string,
  existingFeatures: CadFeature[]
): PromptCadResult {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();
  const replaceScene = /\b(replace|new project|clear scene|from scratch|start fresh)\b/i.test(lower);
  const isHole = /\b(hole|cutout|cut out|subtract|bore|recess|slot)\b/i.test(lower);

  const firstSolidGroup =
    existingFeatures.find((f) => f.operation === 'solid' && f.groupId)?.groupId ||
    (isHole && existingFeatures.some((f) => f.operation === 'solid')
      ? existingFeatures.find((f) => f.operation === 'solid')?.groupId || 'grp-main'
      : null);

  const addedFeatures: CadFeature[] = [];
  const addedVariables: CadVariable[] = [];

  // 1. Dust-Port Hose Adapter
  if (/\b(dust[\s-]?port|hose\s+adapter|vac\s+adapter|vacuum\s+adapter|reducer)\b/i.test(lower)) {
    const toMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*(?:to|->|into)\s*(\d+(?:\.\d+)?)\s*(?:mm)?/i);
    const bOd = toMatch ? Number(toMatch[1]) : 58;
    const tOd = toMatch ? Number(toMatch[2]) : 36;
    const wall = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*wall/i, 2.8);
    addedFeatures.push({
      id: uid('feat'),
      name: `Dust Adapter (${bOd}mm → ${tOd}mm)`,
      kind: 'dust_port_adapter',
      operation: 'solid',
      groupId: null,
      suppressed: false,
      visible: true,
      locked: false,
      color: '#EA580C',
      transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: { bottomOD: bOd, topOD: tOd, wall, bottomLen: 26, transitionLen: 24, topLen: 26 },
    });
    return {
      summary: `Generated parametric ${bOd} mm → ${tOd} mm workshop dust-port adapter (${wall} mm wall).`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 2. Gridfinity Baseplate or Bin
  if (/\bgridfinity\b/i.test(lower)) {
    const pair = extractDimsPair(lower);
    const ux = pair ? Math.round(pair[0]) : 2;
    const uy = pair ? Math.round(pair[1]) : 1;
    if (/\b(baseplate|base\s*plate|grid)\b/i.test(lower)) {
      addedFeatures.push({
        id: uid('feat'),
        name: `Gridfinity Baseplate (${ux}×${uy})`,
        kind: 'gridfinity_baseplate',
        operation: 'solid',
        groupId: null,
        suppressed: false,
        visible: true,
        locked: false,
        color: '#475569',
        transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
        params: { unitsX: ux, unitsY: uy },
      });
      return {
        summary: `Added ${ux}×${uy} Gridfinity 42 mm interlocking baseplate.`,
        addedFeatures,
        addedVariables,
        replaceScene,
        source: 'local_parser',
      };
    }
    const tallMm = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*(?:tall|high)/i, 0);
    const hu = tallMm > 0 ? Math.max(2, Math.round(tallMm / 7)) : extractNumberAfter(lower, /(\d+)\s*u\b/i, 4);
    addedFeatures.push({
      id: uid('feat'),
      name: `Gridfinity Bin (${ux}×${uy}×${hu}U)`,
      kind: 'gridfinity_bin',
      operation: 'solid',
      groupId: null,
      suppressed: false,
      visible: true,
      locked: false,
      color: '#2563EB',
      transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: { unitsX: ux, unitsY: uy, heightUnits: hu, wall: 1.6, magnetHoles: !/\bno\s+magnet/i.test(lower) },
    });
    return {
      summary: `Created ${ux}×${uy} Gridfinity bin (${hu}U / ${hu * 7} mm tall) with magnet holes.`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 3. Electronics Enclosure Box
  if (/\b(enclosure|project\s+box|electronics\s+box|case|housing|hollow\s+box)\b/i.test(lower)) {
    const triple = extractDimsTriple(lower);
    const w = triple ? triple[0] : 110;
    const d = triple ? triple[1] : 75;
    const h = triple ? triple[2] : 38;
    const wall = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*wall/i, 2.8);
    const addBosses = !/\bno\s+boss/i.test(lower);
    const mSize = extractNumberAfter(lower, /\bm([2-5])\b/i, 3);
    const holeDiaMap: Record<number, number> = { 2: 3.2, 3: 4.0, 4: 5.6, 5: 6.4 };

    addedFeatures.push({
      id: uid('feat'),
      name: `Enclosure (${w}×${d}×${h}mm)`,
      kind: 'enclosure_box',
      operation: 'solid',
      groupId: null,
      suppressed: false,
      visible: true,
      locked: false,
      color: '#0F766E',
      transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: {
        width: w,
        depth: d,
        height: h,
        wall,
        cornerRadius: 6,
        addBosses,
        bossHoleDia: holeDiaMap[mSize] || 4.0,
      },
    });
    return {
      summary: `Built ${w}×${d}×${h} mm electronics enclosure with ${wall} mm walls${addBosses ? ` and 4× M${mSize} heat-set insert bosses` : ''}.`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 4. Scannable QR Code Plaque
  if (/\b(qr\s*code|qr\s*plaque|qr\s*sign)\b/i.test(lower)) {
    const urlMatch = prompt.match(/(https?:\/\/\S+)/i);
    const quotedMatch = prompt.match(/["']([^"']+)["']/);
    const afterFor = prompt.match(/\bfor\s+([^\n,]+)/i);
    const content = (urlMatch?.[1] || quotedMatch?.[1] || afterFor?.[1] || 'https://benchcraft.cloud').trim();
    const size = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm/i, 68);
    addedFeatures.push({
      id: uid('feat'),
      name: `QR Plaque (${content.replace(/^https?:\/\//i, '').slice(0, 18)})`,
      kind: 'qr_plaque',
      operation: 'solid',
      groupId: null,
      suppressed: false,
      visible: true,
      locked: false,
      color: '#1F2937',
      transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: { content, size, baseThickness: 2.6, qrHeight: 1.4, border: 4 },
    });
    return {
      summary: `Generated real scannable ${size}×${size} mm 3D QR plaque encoding "${content}".`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 5. 3D Name Sign / Desk Plate / Keychain
  if (/\b(name\s*sign|nameplate|keychain|desk\s*sign|text\s*sign|plaque|saying|reads)\b/i.test(lower)) {
    const quoted = prompt.match(/["']([^"']+)["']/);
    const saying = prompt.match(/\b(?:saying|reads|text|word)\s+([a-z0-9@._&!+\- ]{2,24}?)(?:\s+with\b|$)/i);
    const signText = (quoted?.[1] || saying?.[1] || 'BENCHCRAFT').trim().toUpperCase();
    const keychainHole = /\b(keychain|keyring|hole|tag)\b/i.test(lower);
    const letterHeight = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*(?:tall|height|letters?)/i, keychainHole ? 10 : 14);
    addedFeatures.push({
      id: uid('feat'),
      name: `3D Sign "${signText}"`,
      kind: 'name_sign_3d',
      operation: 'solid',
      groupId: null,
      suppressed: false,
      visible: true,
      locked: false,
      color: '#D97706',
      transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: { text: signText, letterHeight, baseThickness: 3, textDepth: 3.5, padding: 8, keychainHole },
    });
    return {
      summary: `Generated 3D raised-letter sign "${signText}"${keychainHole ? ' with keychain ring hole' : ''}.`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 6. Spur Gear
  if (/\b(gear|cog|sprocket)\b/i.test(lower)) {
    const teeth = Math.round(extractNumberAfter(lower, /(\d+)\s*(?:tooth|teeth|t\b)/i, 20));
    const boreDia = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*(?:bore|shaft|hole)/i, 6);
    const mod = extractNumberAfter(lower, /module\s*(\d+(?:\.\d+)?)/i, 2.0);
    const thickness = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*thick/i, 8);
    addedFeatures.push({
      id: uid('feat'),
      name: `${teeth}T Spur Gear`,
      kind: 'spur_gear',
      operation: 'solid',
      groupId: null,
      suppressed: false,
      visible: true,
      locked: false,
      color: '#D97706',
      transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: { teeth, module: mod, thickness, boreDia },
    });
    return {
      summary: `Generated ${teeth}-tooth involute spur gear (module ${mod}, ${boreDia} mm bore, ${thickness} mm thick).`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 7. Metric Threaded Bolt & Nut
  if (/\b(bolt|screw|threaded|nut)\b/i.test(lower)) {
    const mDia = extractNumberAfter(lower, /\bm(\d+(?:\.\d+)?)\b/i, 10);
    const pitch = mDia <= 6 ? 1.0 : mDia <= 8 ? 1.25 : mDia <= 12 ? 1.5 : 2.0;
    const len = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*(?:long|length)/i, 30);
    const wantBolt = /\b(bolt|screw|threaded)\b/i.test(lower) || !/\bnut\b/i.test(lower);
    const wantNut = /\bnut\b/i.test(lower);

    if (wantBolt) {
      addedFeatures.push({
        id: uid('feat'),
        name: `M${mDia}×${len}mm Hex Bolt`,
        kind: 'threaded_bolt',
        operation: 'solid',
        groupId: null,
        suppressed: false,
        visible: true,
        locked: false,
        color: '#475569',
        transform: { x: wantNut ? -mDia * 1.6 : 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
        params: { diameter: mDia, pitch, length: len, headHeight: Math.max(4, Math.round(mDia * 0.65)) },
      });
    }
    if (wantNut) {
      addedFeatures.push({
        id: uid('feat'),
        name: `M${mDia} Matching Hex Nut`,
        kind: 'threaded_nut',
        operation: 'solid',
        groupId: null,
        suppressed: false,
        visible: true,
        locked: false,
        color: '#64748B',
        transform: { x: wantBolt ? mDia * 1.6 : 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
        params: { diameter: mDia, pitch, height: Math.max(5, Math.round(mDia * 0.8)), clearance: 0.35 },
      });
    }
    return {
      summary: `Generated ISO metric M${mDia} (pitch ${pitch} mm)${wantBolt && wantNut ? ' bolt + matching clearance nut' : wantNut ? ' threaded hex nut' : ` × ${len} mm hex bolt`}.`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 8. Print-in-Place Hinge
  if (/\bhinge\b/i.test(lower)) {
    const length = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*(?:long|length)?/i, 54);
    addedFeatures.push({
      id: uid('feat'),
      name: `Print-in-Place Hinge (${length}mm)`,
      kind: 'print_in_place_hinge',
      operation: 'solid',
      groupId: null,
      suppressed: false,
      visible: true,
      locked: false,
      color: '#16A34A',
      transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: { length, width: 34, thickness: 5, segments: 5, clearance: 0.4 },
    });
    return {
      summary: `Generated ${length} mm print-in-place articulated hinge with 0.4 mm knuckle clearance.`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 9. IKEA Skådis Pegboard Hook
  if (/\b(skadis|skådis|pegboard|hook)\b/i.test(lower)) {
    const armLength = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm/i, 42);
    addedFeatures.push({
      id: uid('feat'),
      name: `Skådis Hook (${armLength}mm)`,
      kind: 'skadis_hook',
      operation: 'solid',
      groupId: null,
      suppressed: false,
      visible: true,
      locked: false,
      color: '#2563EB',
      transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: { armLength, hookTipHeight: 12, width: 10, thickness: 4.5 },
    });
    return {
      summary: `Generated IKEA Skådis pegboard tool hook (${armLength} mm arm, flat print orientation).`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 10. Flexi Articulated Chain
  if (/\b(flexi|articulated|chain|fidget)\b/i.test(lower)) {
    const segments = Math.round(extractNumberAfter(lower, /(\d+)\s*(?:segment|link|piece)/i, 6));
    addedFeatures.push({
      id: uid('feat'),
      name: `Flexi Articulated Strip (${segments} links)`,
      kind: 'flexi_strip',
      operation: 'solid',
      groupId: null,
      suppressed: false,
      visible: true,
      locked: false,
      color: '#7C3AED',
      transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: { segments, segmentLen: 16, width: 18, height: 10, clearance: 0.5 },
    });
    return {
      summary: `Generated ${segments}-segment print-in-place flexi articulated strip.`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 11. Heat-Set Insert Boss
  if (/\b(heat[\s-]?set|insert\s+boss|standoff)\b/i.test(lower)) {
    const screwSize = Math.round(extractNumberAfter(lower, /\bm([2-6])\b/i, 3));
    const height = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*(?:tall|high)/i, 12);
    addedFeatures.push({
      id: uid('feat'),
      name: `M${screwSize} Heat-Set Boss`,
      kind: 'heat_set_boss',
      operation: 'solid',
      groupId: null,
      suppressed: false,
      visible: true,
      locked: false,
      color: '#B45309',
      transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: { screwSize, height, wallThickness: 2.2 },
    });
    return {
      summary: `Added M${screwSize} brass heat-set insert mounting boss (${height} mm tall).`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 12. Hole Cutout or Cylinder
  if (isHole || /\b(cylinder|rod|post|dowel|pipe|tube)\b/i.test(lower)) {
    const dia = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*(?:dia|diameter|wide)/i, 0);
    const rad =
      dia > 0
        ? dia / 2
        : extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*(?:radius|rad)/i, 0) ||
          extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm/i, 14) / 2;
    const height = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*(?:tall|high|deep|long)/i, isHole ? 60 : 28);
    addedFeatures.push({
      id: uid('feat'),
      name: isHole ? `Ø${(rad * 2).toFixed(1)}mm Hole Cutout` : `Cylinder Ø${(rad * 2).toFixed(1)}mm`,
      kind: 'cylinder',
      operation: isHole ? 'hole' : 'solid',
      groupId: isHole ? firstSolidGroup : null,
      suppressed: false,
      visible: true,
      locked: false,
      color: isHole ? '#DC2626' : '#0F766E',
      transform: { x: 0, y: isHole ? -2 : 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: { radius: rad, height, segments: 48 },
    });
    return {
      summary: isHole
        ? `Added Ø${(rad * 2).toFixed(1)} mm cylindrical hole cutter${firstSolidGroup ? ' grouped for live CSG subtraction' : ''}.`
        : `Added Ø${(rad * 2).toFixed(1)} × ${height} mm cylinder.`,
      addedFeatures,
      addedVariables,
      replaceScene,
      source: 'local_parser',
    };
  }

  // 13. Fallback: Parametric Beveled Box (extract WxDxH if present)
  const triple = extractDimsTriple(lower);
  const pair = !triple ? extractDimsPair(lower) : null;
  const w = triple ? triple[0] : pair ? pair[0] : 50;
  const d = triple ? triple[1] : pair ? pair[1] : 36;
  const h = triple ? triple[2] : extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*(?:tall|high|thick)/i, 20);
  const bevel = extractNumberAfter(lower, /(\d+(?:\.\d+)?)\s*mm\s*(?:bevel|fillet|chamfer)/i, 2);

  addedFeatures.push({
    id: uid('feat'),
    name: `Beveled Block (${w}×${d}×${h}mm)`,
    kind: 'box',
    operation: 'solid',
    groupId: null,
    suppressed: false,
    visible: true,
    locked: false,
    color: '#D97706',
    transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
    params: { width: w, depth: d, height: h, bevel },
  });
  return {
    summary: `Created ${w}×${d}×${h} mm beveled block (${bevel} mm edge chamfer). Tip: try prompts like "2x3 Gridfinity bin", "63mm to 38mm dust port adapter", "24 tooth gear", or "3D name sign saying WORKSHOP".`,
    addedFeatures,
    addedVariables,
    replaceScene,
    source: 'local_parser',
  };
}

/**
 * Optional Bring-Your-Own AI Key CAD Agent (runs directly from user's browser to Gemini or OpenAI).
 */
export async function runPromptCadWithOptionalAi(
  prompt: string,
  existingFeatures: CadFeature[],
  byok: ByokAiSettings
): Promise<PromptCadResult> {
  if (byok.provider === 'none' || !byok.apiKey.trim()) {
    return parsePromptToCad(prompt, existingFeatures);
  }

  const systemInstruction = `You are a parametric 3D CAD generator for BenchCraft CAD Studio.
Convert the user's request into a JSON object with shape:
{"summary":"short explanation","replaceScene":false,"features":[{"name":"Part Name","kind":"box|cylinder|tube|sphere|cone|torus|prism|wedge|enclosure_box|gridfinity_bin|gridfinity_baseplate|dust_port_adapter|spur_gear|threaded_bolt|threaded_nut|heat_set_boss|print_in_place_hinge|skadis_hook|name_sign_3d|qr_plaque|flexi_strip","operation":"solid|hole","color":"#D97706","transform":{"x":0,"y":0,"z":0,"rx":0,"ry":0,"rz":0},"params":{}}]}
Return ONLY valid JSON with millimeter dimensions.`;

  try {
    let rawJsonText = '';
    if (byok.provider === 'gemini') {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(byok.apiKey.trim())}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${systemInstruction}\n\nUser request: ${prompt}` }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawJsonText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${byok.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: prompt },
          ],
        }),
      });
      if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawJsonText = data.choices?.[0]?.message?.content || '';
    }

    const parsed = JSON.parse(rawJsonText) as {
      summary?: string;
      replaceScene?: boolean;
      features?: Array<Partial<CadFeature>>;
    };
    const rawList = Array.isArray(parsed.features) ? parsed.features : [];
    if (rawList.length === 0) {
      return parsePromptToCad(prompt, existingFeatures);
    }

    const groupId = rawList.some((f) => f.operation === 'hole') ? uid('grp') : null;
    const addedFeatures: CadFeature[] = rawList.slice(0, 12).map((f, idx) => ({
      id: uid(`ai${idx}`),
      name: String(f.name || `AI Part ${idx + 1}`).slice(0, 48),
      kind: (f.kind || 'box') as CadFeature['kind'],
      operation: f.operation === 'hole' ? 'hole' : 'solid',
      groupId,
      suppressed: false,
      visible: true,
      locked: false,
      color: typeof f.color === 'string' && f.color.startsWith('#') ? f.color : '#D97706',
      transform: {
        x: f.transform?.x ?? 0,
        y: f.transform?.y ?? 0,
        z: f.transform?.z ?? 0,
        rx: f.transform?.rx ?? 0,
        ry: f.transform?.ry ?? 0,
        rz: f.transform?.rz ?? 0,
      },
      params: f.params && typeof f.params === 'object' ? f.params : {},
    }));

    return {
      summary: parsed.summary || `AI generated ${addedFeatures.length} parametric part(s).`,
      addedFeatures,
      addedVariables: [],
      replaceScene: Boolean(parsed.replaceScene),
      source: byok.provider === 'gemini' ? 'gemini_byok' : 'openai_byok',
    };
  } catch {
    const fallback = parsePromptToCad(prompt, existingFeatures);
    return {
      ...fallback,
      summary: `${fallback.summary} (BYO AI request fell back to built-in parser)`,
    };
  }
}

export interface SellerListingDraft {
  seoTitle: string;
  description: string;
  tags: string[];
  recommendedPrice: string;
  estimatedProfit: string;
}

/**
 * PrintPal-Style Etsy / Shopify / Craft-Fair Listing Generator built from live 3D CAD geometry.
 */
export function generateSellerListing(
  projectName: string,
  materialId: string,
  analysis: PrintabilityAnalysis,
  features: CadFeature[]
): SellerListingDraft {
  const mat = CAD_FILAMENTS.find((m) => m.id === materialId) || CAD_FILAMENTS[0];
  const [sx, sy, sz] = analysis.sizeMm;
  const inX = (sx / 25.4).toFixed(2);
  const inY = (sy / 25.4).toFixed(2);
  const inZ = (sz / 25.4).toFixed(2);

  const hasGridfinity = features.some((f) => f.kind.startsWith('gridfinity'));
  const hasEnclosure = features.some((f) => f.kind === 'enclosure_box');
  const hasDust = features.some((f) => f.kind === 'dust_port_adapter');
  const hasSign = features.some((f) => f.kind === 'name_sign_3d' || f.kind === 'qr_plaque');

  const categoryHook = hasGridfinity
    ? 'Modular Gridfinity Workshop Organizer'
    : hasEnclosure
      ? 'Custom Electronics & Maker Project Enclosure'
      : hasDust
        ? 'Precision Shop-Vac Dust Collection Adapter'
        : hasSign
          ? 'Custom 3D-Printed Studio Sign & Countertop Display'
          : 'Custom Precision 3D-Printed Workshop Accessory';

  const seoTitle = `${projectName} | ${categoryHook} | Durable ${mat.id} | Handmade to Order (${inX}" × ${inY}")`.slice(
    0,
    140
  );

  const description = [
    `Upgrade your workbench with this custom-engineered ${projectName}, precision 3D-printed to order in durable ${mat.name}.`,
    '',
    'KEY FEATURES:',
    `• Exact Dimensions: ${sx.toFixed(1)} × ${sy.toFixed(1)} × ${sz.toFixed(1)} mm (${inX}" × ${inY}" × ${inZ}")`,
    `• Workshop-Grade Material: Printed in ${mat.name} (~${Math.max(1, Math.round(analysis.estimatedWeightG))} g solid weight) for lasting durability.`,
    '• Precision Tolerance Checked: Designed in BenchCraft CAD Studio with tight fitment and clean edge chamfers.',
    '• Custom Sizing Available: Need a different diameter, mounting hole spacing, or color? Message us before ordering!',
    '',
    'SHIPPING & CARE:',
    `• Avoid leaving standard PLA in hot cars above 50°C; select PETG or ASA for garage/outdoor use.`,
    '• Made to order in our independent makerspace workshop.',
  ].join('\n');

  const baseTags = [
    '3d printed organizer',
    'workshop gift',
    'maker accessories',
    `${mat.id.toLowerCase()} 3d print`,
    'custom 3d print',
    'woodworking shop',
    'workbench storage',
    'small batch craft',
  ];
  if (hasGridfinity) baseTags.push('gridfinity bin', 'drawer organizer', 'tool chest insert', '42mm grid', 'shop organization');
  else if (hasEnclosure) baseTags.push('esp32 case', 'arduino enclosure', 'electronics box', 'heat set insert', 'diy project box');
  else if (hasDust) baseTags.push('dust collector', 'shop vac adapter', 'dust port reducer', 'woodshop hose', 'sander adapter');
  else if (hasSign) baseTags.push('custom desk sign', 'craft fair display', 'qr code sign', 'business plaque', 'booth display');
  else baseTags.push('functional 3d print', 'diy maker tool', 'custom hardware', 'garage organizer', 'benchcraft');

  const estFees = analysis.suggestedRetailUsd * 0.12 + 0.45;
  const estProfit = Math.max(1, analysis.suggestedRetailUsd - analysis.totalUnitCostUsd - estFees);

  return {
    seoTitle,
    description,
    tags: baseTags.slice(0, 13),
    recommendedPrice: `$${analysis.suggestedRetailUsd.toFixed(2)}`,
    estimatedProfit: `$${estProfit.toFixed(2)} net (after filament, power & ~12% marketplace fees)`,
  };
}
