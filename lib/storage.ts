const KEY = "hkk-guardar";
const ASK_AGAIN_MS = 7 * 86_400_000;

/**
 * Pede ao navegador que não apague o progresso por conta própria, como quando o disco enche. O Firefox
 * pergunta à pessoa: por isso o pedido vem só depois de um treino concluído, no máximo uma vez por semana.
 */
export async function keepProgress(at = Date.now()) {
  // Fora de HTTPS e de localhost, o navegador não oferece esse pedido.
  const storage = navigator.storage as StorageManager | undefined;
  if (!storage?.persist || (await storage.persisted())) return;
  if (at - Number(localStorage.getItem(KEY)) < ASK_AGAIN_MS) return;
  localStorage.setItem(KEY, String(at));
  await storage.persist();
}
