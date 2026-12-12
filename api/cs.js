export default async function handler(req, res) {
  const { acao, authid, nome, valor, skin_id, secret } = req.query;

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
      const skins = await r.json();
      return res.status(200).send(skins.map(s => s.modelo_caminho).join("\n"));
    }

    if (acao === "catalogo") {
      const rSkins = await fetch(`${SUPA_URL}/rest/v1/skins?select=id,nome,categoria,preco,modelo_caminho&order=id.asc`, { headers });
      const skins = await rSkins.json();

      const rInv = await fetch(`${SUPA_URL}/rest/v1/inventario?authid=eq.${encodeURIComponent(authid)}`, { headers });
      const inv = await rInv.json();
      const mapInv = {};
      inv.forEach(i => { mapInv[i.skin_id] = i.equipada ? 2 : 1; });

      const linhas = skins.map(s => `${s.id}|${s.categoria}|${s.preco}|${mapInv[s.id] || 0}|${s.nome}`);
      return res.status(200).send(linhas.join("\n"));
    }

    if (acao === "acao_skin") {
      const idSkin = parseInt(skin_id, 10);
      const rInv = await fetch(`${SUPA_URL}/rest/v1/inventario?authid=eq.${encodeURIComponent(authid)}&skin_id=eq.${idSkin}`, { headers });
      const inv = await rInv.json();

      if (inv.length === 0) {
        const rComp = await fetch(`${SUPA_URL}/rest/v1/rpc/comprar_skin`, {
          method: "POST",
          headers,
          body: JSON.stringify({ p_authid: authid, p_skin_id: idSkin })
        });
        const resComp = await rComp.json();
        if (!resComp.sucesso) return res.status(200).send(`ERRO|${resComp.erro}`);
      }

      await fetch(`${SUPA_URL}/rest/v1/rpc/equipar_skin`, {
        method: "POST",
        headers,
        body: JSON.stringify({ p_authid: authid, p_skin_id: idSkin })
      });

      return res.status(200).send("OK|Skin equipada com sucesso!");
    }

    if (acao === "sync") {
      const addMoedas = parseInt(valor || "0", 10);
      let rJog = await fetch(`${SUPA_URL}/rest/v1/jogadores?authid=eq.${encodeURIComponent(authid)}`, { headers });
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
    return res.status(500).send("ERRO_SERVIDOR");
  }
}
