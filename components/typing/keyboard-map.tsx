import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";

const ROWS = ["1234567890-", "qwertyuiop", "asdfghjkl", "zxcvbnm,."];
const HOME_KEYS = "fj";

/** Teclado com a próxima tecla em destaque. */
export function KeyboardMap({ next, wrong }: { next?: string; wrong?: string }) {
  return (
    <div aria-hidden="true" className="hidden flex-col items-center gap-1.5 md:flex">
      {ROWS.map((row, index) => (
        <div key={row} className="flex gap-1.5" style={{ paddingInlineStart: `${index * 0.9}rem` }}>
          {[...row].map((key) => (
            <Kbd
              key={key}
              className={cn(
                "size-10 justify-center text-mono-sm uppercase transition-colors duration-fast",
                HOME_KEYS.includes(key) && "border-b-2 border-b-line-control",
                key === next && "border-accent-edge bg-accent text-on-accent",
                key === wrong && key !== next && "border-danger-text text-danger-text",
              )}
            >
              {key}
            </Kbd>
          ))}
        </div>
      ))}
    </div>
  );
}
