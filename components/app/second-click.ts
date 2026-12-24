import type { MouseEvent } from "react";

/** Segundo clique de um clique duplo: ele cairia no que acabou de aparecer no lugar do botão. */
export const isSecondClick = (event: MouseEvent) => event.detail > 1;
