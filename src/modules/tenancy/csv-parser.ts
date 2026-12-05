export interface ParsedUnitRow {
  lineNumber: number;
  blockName: string | null;
  identifier: string;
  floor: string | null;
}

export interface CsvParseError {
  lineNumber: number;
  raw: string;
  reason: string;
}

export interface CsvUnitParseResult {
  rows: ParsedUnitRow[];
  errors: CsvParseError[];
}

function normalizeCell(cell: string | undefined): string {
  return (cell ?? "").replace(/^"|"$/g, "").trim();
}

/**
 * Faz o parse de um CSV de unidades suportando vírgula (,) ou ponto-e-vírgula (;).
 * Formato esperado com ou sem cabeçalho:
 *   bloco,unidade,andar
 *   Torre A,101,1
 *   ,Casa 01,Térreo
 */
export function parseUnitsCsv(csvContent: string): CsvUnitParseResult {
  const lines = csvContent
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n");

  const rows: ParsedUnitRow[] = [];
  const errors: CsvParseError[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i] ?? "";
    const trimmed = rawLine.trim();
    const lineNumber = i + 1;

    if (!trimmed) continue;

    const delimiter = trimmed.includes(";") ? ";" : ",";
    const cols = trimmed.split(delimiter).map(normalizeCell);

    // Detecta cabeçalho opcional na primeira linha útil
    if (
      rows.length === 0 &&
      errors.length === 0 &&
      (cols[0]?.toLowerCase() === "bloco" ||
        cols[0]?.toLowerCase() === "torre" ||
        cols[0]?.toLowerCase() === "unidade")
    ) {
      continue;
    }

    let blockName: string | null = null;
    let identifier = "";
    let floor: string | null = null;

    if (cols.length === 1) {
      identifier = cols[0] ?? "";
    } else {
      blockName = cols[0] ? cols[0] : null;
      identifier = cols[1] ?? "";
      floor = cols[2] ? cols[2] : null;
    }

    if (!identifier) {
      errors.push({
        lineNumber,
        raw: trimmed,
        reason: "Identificação da unidade ausente.",
      });
      continue;
    }

    if (identifier.length > 40) {
      errors.push({
        lineNumber,
        raw: trimmed,
        reason: "Identificação da unidade excede 40 caracteres.",
      });
      continue;
    }

    if (blockName && blockName.length > 60) {
      errors.push({
        lineNumber,
        raw: trimmed,
        reason: "Nome do bloco excede 60 caracteres.",
      });
      continue;
    }

    const dedupeKey = `${(blockName ?? "").toLowerCase()}::${identifier.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) {
      errors.push({
        lineNumber,
        raw: trimmed,
        reason: `Unidade duplicada no CSV (${blockName ? `${blockName} - ` : ""}${identifier}).`,
      });
      continue;
    }

    seenKeys.add(dedupeKey);
    rows.push({
      lineNumber,
      blockName,
      identifier,
      floor,
    });
  }

  return { rows, errors };
}

export function validateUnitQuota(params: {
  existingUnitsCount: number;
  incomingCount: number;
  maxUnits: number;
}): { allowed: boolean; remaining: number; message?: string } {
  const remaining = Math.max(0, params.maxUnits - params.existingUnitsCount);
  if (params.existingUnitsCount + params.incomingCount > params.maxUnits) {
    return {
      allowed: false,
      remaining,
      message: `Limite do plano excedido: seu plano permite até ${params.maxUnits} unidades (${params.existingUnitsCount} cadastradas, ${remaining} disponíveis).`,
    };
  }
  return { allowed: true, remaining: remaining - params.incomingCount };
}
