/** Data local no formato AAAA-MM-DD. */
export function dayKey(at: number | Date = Date.now()) {
  const date = new Date(at);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Meio-dia evita que o horário de verão pule ou repita um dia. */
function noonOf(key: string, plus = 0) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year!, month! - 1, day! + plus, 12);
}

export const addDays = (key: string, amount: number) => dayKey(noonOf(key, amount));

/** Dias no calendário entre duas datas AAAA-MM-DD. */
export const daysBetween = (from: string, to: string) => Math.round((noonOf(to).getTime() - noonOf(from).getTime()) / 86_400_000);

const relative = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });
/** "hoje", "amanhã", "em 5 dias". */
export const relativeDay = (from: string, to: string) => relative.format(daysBetween(from, to), "day");
