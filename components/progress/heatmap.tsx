import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { HeatDay } from "@/lib/progress";
import { cn } from "@/lib/utils";

const STEPS = ["bg-surface border border-line", "bg-seq-1", "bg-seq-2", "bg-seq-3", "bg-seq-4", "bg-seq-5"];
const WEEKDAYS = ["", "seg", "", "qua", "", "sex", ""];

const fullDate = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long" });
const monthName = new Intl.DateTimeFormat("pt-BR", { month: "short" });
const toDate = (key: string) => new Date(`${key}T12:00:00`);

const describe = (day: HeatDay) =>
  `${fullDate.format(toDate(day.date))}: ${day.amount === 0 ? "sem estudo" : `${day.reviews} frases e ${day.kana} sílabas digitadas`}`;

/** Um quadrado por dia: quanto mais estudo, mais forte. */
export function Heatmap({ weeks }: { weeks: (HeatDay | null)[][] }) {
  const studied = weeks.flat().filter((day) => day !== null && day.amount > 0) as HeatDay[];
  const active = studied.length;
  const monthOf = (index: number) => weeks[index]?.[0]?.date.slice(0, 7);
  // Um mês que só tem a primeira coluna não tem espaço para o nome.
  const startsMonth = (index: number) => (index === 0 ? monthOf(0) === monthOf(1) : monthOf(index) !== monthOf(index - 1));
  return (
    <figure className="flex min-w-0 flex-col gap-3">
      <figcaption className="text-sm text-ink-soft">
        {active} {active === 1 ? "dia de estudo" : "dias de estudo"} nas últimas {weeks.length} semanas
      </figcaption>
      {/* Da direita para a esquerda, a rolagem no celular começa na semana atual. */}
      <div className="overflow-x-auto pb-2" dir="rtl" tabIndex={0} role="group" aria-label="Calendário de estudo, semana a semana">
        <div role="img" aria-label={`Calendário de estudo com ${active} dias ativos`} dir="ltr" className="mr-auto flex w-fit gap-1">
          <div className="flex flex-col gap-1 pr-1">
            <span className="h-5" />
            {WEEKDAYS.map((name, index) => (
              <span key={index} className="flex h-4 items-center font-mono text-mono-xs text-ink-muted">
                {name}
              </span>
            ))}
          </div>
          {weeks.map((week, index) => (
            <div key={week[0]?.date ?? index} className="flex w-4 flex-col gap-1">
              <span className="h-5 font-mono text-mono-xs whitespace-nowrap text-ink-muted">
                {startsMonth(index) && week[0] ? monthName.format(toDate(week[0].date)).replace(".", "") : ""}
              </span>
              {week.map((day, row) =>
                day ? <span key={day.date} title={describe(day)} className={cn("size-4 rounded-mark", STEPS[day.step])} /> : <span key={row} className="size-4" />,
              )}
            </div>
          ))}
        </div>
      </div>
      <p aria-hidden="true" className="flex items-center gap-1.5 font-mono text-mono-xs text-ink-muted">
        menos
        {STEPS.map((step) => (
          <span key={step} className={cn("size-4 rounded-mark", step)} />
        ))}
        mais
      </p>
      {active > 0 && (
        <details>
          <summary className="w-fit cursor-pointer rounded-mark font-mono text-mono-xs text-accent-text underline-offset-4 hover:underline">
            ver os dias em tabela
          </summary>
          <Table className="mt-3 font-mono text-mono-xs" containerClassName="max-w-measure">
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Dia</TableHead>
                <TableHead scope="col" className="text-right">
                  Frases
                </TableHead>
                <TableHead scope="col" className="text-right">
                  Sílabas digitadas
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...studied].reverse().map((day) => (
                <TableRow key={day.date}>
                  <TableHead scope="row" className="font-normal text-ink">
                    {fullDate.format(toDate(day.date))}
                  </TableHead>
                  <TableCell className="text-right">{day.reviews}</TableCell>
                  <TableCell className="text-right">{day.kana}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </details>
      )}
    </figure>
  );
}
