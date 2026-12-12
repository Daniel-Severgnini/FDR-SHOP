export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  const { acao, authid, nome, valor, skin_id, secret } = req.query;

  const SUPA_URL = process.env.STORAGE_SUPABASE_URL;
  const SUPA_KEY = process.env.STORAGE_SUPABASE_SERVICE_ROLE_KEY;

  try {
    if (!SUPA_URL || !SUPA_KEY) {
      return res.status(500).send("ERRO_CONFIG_SUPABASE");
    }

    const headers = {
      "apikey": SUPA_KEY,
      "Authorization": `Bearer ${SUPA_KEY}`,
      "Content-Type": "application/json"
    };
    const readJson = async (response, errorCode) => {
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`${errorCode}: ${detail}`);
      }
      return response.json();
    };
    // --- ROTAS PÚBLICAS DO SITE (MOTD / NAVEGADOR) ---
    if (acao === "loja_web") {
      const rSkins = await fetch(`${SUPA_URL}/rest/v1/skins?select=*&ativo=eq.true&order=id.asc`, { headers });
      const skins = await readJson(rSkins, "ERRO_SUPA_SKINS");

      let saldo = 0;
      let inventario = [];

      if (authid) {
        const rJog = await fetch(`${SUPA_URL}/rest/v1/jogadores?authid=eq.${encodeURIComponent(authid)}`, { headers });
        const jogs = await readJson(rJog, "ERRO_SUPA_JOGADOR");
        if (jogs.length > 0) saldo = jogs[0].moedas;

        const rInv = await fetch(`${SUPA_URL}/rest/v1/inventario?authid=eq.${encodeURIComponent(authid)}`, { headers });
        inventario = await readJson(rInv, "ERRO_SUPA_INVENTARIO");
      }

      return res.status(200).json({ saldo, skins, inventario });
    }

    if (acao === "comprar_web") {
      const rComp = await fetch(`${SUPA_URL}/rest/v1/rpc/comprar_skin`, {
        method: "POST",
        headers,
        body: JSON.stringify({ p_authid: authid, p_skin_id: parseInt(skin_id, 10) })
      });
      const resComp = await readJson(rComp, "ERRO_SUPA_RPC_COMPRA");
      return res.status(200).json(resComp);
    }

    if (acao === "equipar_web") {
      const rEq = await fetch(`${SUPA_URL}/rest/v1/rpc/equipar_skin`, {
        method: "POST",
        headers,
        body: JSON.stringify({ p_authid: authid, p_skin_id: parseInt(skin_id, 10) })
      });
      const resEq = await readJson(rEq, "ERRO_SUPA_RPC_EQUIPAR");
      return res.status(200).json(resEq);
    }

    if (acao === "desequipar_web") {
      const rDes = await fetch(`${SUPA_URL}/rest/v1/rpc/desequipar_skin`, {
        method: "POST",
        headers,
        body: JSON.stringify({ p_authid: authid, p_skin_id: parseInt(skin_id, 10) })
      });
      const resDes = await readJson(rDes, "ERRO_SUPA_RPC_DESEQUIPAR");
      return res.status(200).json(resDes);
    }

    // --- ROTAS PROTEGIDAS DO SERVIDOR CS 1.6 ---
    if (!process.env.FDR_API_SECRET || secret !== process.env.FDR_API_SECRET) {
      return res.status(403).send("ERRO_AUTH");
    }

    if (acao === "lista_modelos") {
      const r = await fetch(`${SUPA_URL}/rest/v1/skins?select=modelo_caminho&ativo=eq.true`, { headers });
      const skins = await readJson(r, "ERRO_SUPA_MODELOS");
      return res.status(200).send(skins.map(s => s.modelo_caminho).filter(Boolean).join("\n"));
    }

    if (acao === "top15") {
      const r = await fetch(
        `${SUPA_URL}/rest/v1/jogadores?select=nome,moedas&order=moedas.desc,authid.asc&limit=15`,
        { headers }
      );
      const jogadores = await readJson(r, "ERRO_SUPA_TOP15");
      const linhas = jogadores.map((jogador, index) => {
        const nome = String(jogador.nome || "Player").replace(/[|\r\n]/g, " ").trim().slice(0, 24) || "Player";
        const moedas = Math.max(0, parseInt(jogador.moedas, 10) || 0);
        return `${index + 1}|${nome}|${moedas}`;
      });
      return res.status(200).send(linhas.join("\n") || "TOP15_VAZIO");
    }

    if (acao === "sync") {
      if (!authid) {
        return res.status(400).send("ERRO_AUTHID_AUSENTE");
      }
      const addMoedas = parseInt(valor || "0", 10);
      let rJog = await fetch(`${SUPA_URL}/rest/v1/jogadores?authid=eq.${encodeURIComponent(authid)}`, { headers });
      let jogadores = await readJson(rJog, "ERRO_SUPA_SELECT");
      let saldoAtual = 0;

      if (jogadores.length === 0) {
        saldoAtual = Math.max(0, addMoedas);
        const rPost = await fetch(`${SUPA_URL}/rest/v1/jogadores`, {
          method: "POST",
          headers: { ...headers, "Prefer": "return=representation" },
          body: JSON.stringify({ authid, nome: nome || "Player", moedas: saldoAtual })
        });
        if (!rPost.ok) {
          const erroSupa = await rPost.text();
          return res.status(500).send(`ERRO_SUPA_POST: ${erroSupa}`);
        }
      } else {
        saldoAtual = Math.max(0, jogadores[0].moedas + addMoedas);
        const bodyUpdate = { moedas: saldoAtual, atualizado_em: new Date().toISOString() };
        if (nome) bodyUpdate.nome = nome;

        const rPatch = await fetch(`${SUPA_URL}/rest/v1/jogadores?authid=eq.${encodeURIComponent(authid)}`, {
          method: "PATCH",
          headers,
          body: JSON.stringify(bodyUpdate)
        });
        if (!rPatch.ok) {
          const erroSupa = await rPatch.text();
          return res.status(500).send(`ERRO_SUPA_PATCH: ${erroSupa}`);
        }
      }

      const rInv = await fetch(
        `${SUPA_URL}/rest/v1/inventario?authid=eq.${encodeURIComponent(authid)}&equipada=eq.true&select=skins(categoria,modelo_caminho)`,
        { headers }
      );
      const inv = await readJson(rInv, "ERRO_SUPA_INVENTARIO_EQUIPADO");
      const equipadas = inv
        .filter(item => item.skins)
        .map(item => `${item.skins.categoria}|${item.skins.modelo_caminho}`)
        .join(";");

      return res.status(200).send(`SALDO=${saldoAtual}\nEQUIPADAS=${equipadas}`);
    }

    return res.status(400).send("ACAO_INVALIDA");
  } catch (err) {
    return res.status(500).send(err instanceof Error ? err.message : "ERRO_SERVIDOR_DESCONHECIDO");
  }
}
