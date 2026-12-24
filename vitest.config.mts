import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// As datas do app são locais: um fuso fixo deixa os testes iguais em qualquer máquina.
process.env.TZ = "America/Sao_Paulo";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "") } },
  test: { include: ["lib/**/*.test.ts"], environment: "node" },
});
