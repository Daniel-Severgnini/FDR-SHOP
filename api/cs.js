export default async function handler(req, res) {
  const { acao, authid, nome, valor, secret } = req.query;

  if (secret !== "FDR_SEGREDO_2026") {
    return res.status(403).send("ERRO_AUTH");
  }

  const SUPA_URL = process.env.STORAGE_SUPABASE_URL;
  const SUPA_KEY = process.env.STORAGE_SUPABASE_SERVICE_ROLE_KEY || process.env.STORAGE_SUPABASE_SECRET_KEY;

  const headers = {
    "apikey": SUPA_KEY,
    "Content-Type": "application/json"
  };

  try {
    if (acao === "lista_modelos") {
      const r = await fetch(`${SUPA_URL}/rest/v1/skins?select=modelo_caminho`, { headers });
      if (!r.ok) return res.status(500).send(await r.text());
      const skins = await r.json();
      return res.status(200).send(skins.map(s => s.modelo_caminho).join("\n"));
    }

    if (acao === "sync") {
      const addMoedas = parseInt(valor || "0", 10);
      let rJog = await fetch(`${SUPA_URL}/rest/v1/jogadores?authid=eq.${encodeURIComponent(authid)}`, { headers });
      if (!rJog.ok) return res.status(500).send(await rJog.text());
      let jogadores = await rJog.json();
      let saldoAtual = 0;

      if (jogadores.length === 0) {
        saldoAtual = Math.max(0, addMoedas);
        await fetch(`${SUPA_URL}/rest/v1/jogadores`, {
          method: "POST",
          headers,
          body: JSON.stringify({ authid, nome: nome || "Player", moedas: saldoAtual })
        });
      } else {
        saldoAtual = Math.max(0, jogadores[0].moedas + addMoedas);
        const bodyUpdate = { moedas: saldoAtual, atualizado_em: new Date().toISOString() };
        if (nome) bodyUpdate.nome = nome;

        await fetch(`${SUPA_URL}/rest/v1/jogadores?authid=eq.${encodeURIComponent(authid)}`, {
          method: "PATCH",
          headers,
          body: JSON.stringify(bodyUpdate)
        });
      }

      const rInv = await fetch(
        `${SUPA_URL}/rest/v1/inventario?authid=eq.${encodeURIComponent(authid)}&equipada=eq.true&select=skins(categoria,modelo_caminho)`,
        { headers }
      );
      const inv = await rInv.json();
      const equipadas = inv.map(item => `${item.skins.categoria}|${item.skins.modelo_caminho}`).join(";");

      return res.status(200).send(`SALDO=${saldoAtual}\nEQUIPADAS=${equipadas}`);
    }

    return res.status(400).send("ACAO_INVALIDA");
  } catch (err) {
    return res.status(500).send("ERRO: " + err.message);
  }
}
