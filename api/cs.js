export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  const { acao, authid, nome, valor, skin_id, secret, origem, destino, auth_a, auth_b, moedas_a, moedas_b, skins_a, skins_b } = req.query;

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
      const rPacotes = await fetch(
        `${SUPA_URL}/rest/v1/pacotes?ativo=eq.true&select=*,pacote_itens(skin_id,skins(nome))&order=id.asc`,
        { headers }
      );
      const pacotes = await readJson(rPacotes, "ERRO_SUPA_PACOTES");

      let saldo = 0;
      let inventario = [];

      if (authid) {
        const rJog = await fetch(`${SUPA_URL}/rest/v1/jogadores?authid=eq.${encodeURIComponent(authid)}`, { headers });
        const jogs = await readJson(rJog, "ERRO_SUPA_JOGADOR");
        if (jogs.length > 0) saldo = jogs[0].moedas;

        const rInv = await fetch(`${SUPA_URL}/rest/v1/inventario?authid=eq.${encodeURIComponent(authid)}`, { headers });
        inventario = await readJson(rInv, "ERRO_SUPA_INVENTARIO");
      }

      return res.status(200).json({ saldo, skins, inventario, pacotes });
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

    if (acao === "comprar_pacote_web") {
      const pacoteId = parseInt(req.query.pacote_id, 10);
      if (!authid || !Number.isInteger(pacoteId) || pacoteId <= 0) {
        return res.status(400).json({ sucesso: false, erro: "Dados invalidos" });
      }
      const rPacote = await fetch(`${SUPA_URL}/rest/v1/rpc/comprar_pacote`, {
        method: "POST",
        headers,
        body: JSON.stringify({ p_authid: authid, p_pacote_id: pacoteId })
      });
      const resPacote = await readJson(rPacote, "ERRO_SUPA_RPC_PACOTE");
      return res.status(200).json(resPacote);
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
    if (secret !== "FDR_SEGREDO_2026") {
      return res.status(403).send("ERRO_AUTH");
    }

    if (acao === "pix") {
      const valorPix = parseInt(valor, 10);
      if (!origem || !destino || origem === destino || !Number.isInteger(valorPix) || valorPix <= 0) {
        return res.status(400).send("ERRO|Dados invalidos");
      }

      const rPix = await fetch(`${SUPA_URL}/rest/v1/rpc/transferir_moedas`, {
        method: "POST",
        headers,
        body: JSON.stringify({ p_origem: origem, p_destino: destino, p_valor: valorPix })
      });
      const resPix = await readJson(rPix, "ERRO_SUPA_RPC_PIX");
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      if (resPix && resPix.sucesso) {
        return res.status(200).send(`OK|${resPix.saldo}`);
      }
      const erro = String(resPix && resPix.erro ? resPix.erro : "Transferencia recusada").replace(/[|\r\n]/g, " ");
      return res.status(200).send(`ERRO|${erro}`);
    }

    if (acao === "inv_trade") {
      if (!authid) {
        return res.status(400).send("ERRO|AuthID ausente");
      }
      const rInvTrade = await fetch(
        `${SUPA_URL}/rest/v1/inventario?authid=eq.${encodeURIComponent(authid)}&equipada=eq.false&select=skin_id,skins(nome)&order=skin_id.asc`,
        { headers }
      );
      const inventarioTrade = await readJson(rInvTrade, "ERRO_SUPA_INVENTARIO_TRADE");
      const linhas = inventarioTrade.map((item) => {
        const nomeSkin = String(item.skins && item.skins.nome ? item.skins.nome : "Skin")
          .replace(/[|\r\n]/g, " ");
        return `${item.skin_id}|${nomeSkin}`;
      });
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      return res.status(200).send(linhas.join("\n"));
    }

    if (acao === "trade") {
      const moedasOfertaA = parseInt(moedas_a || "0", 10);
      const moedasOfertaB = parseInt(moedas_b || "0", 10);
      const parseSkinList = (value) => {
        if (!value) return [];
        const values = String(value).split(",");
        const parsed = values.map((skinId) => parseInt(skinId, 10));
        if (parsed.some((skinId, index) => !Number.isInteger(skinId) || skinId <= 0 || String(skinId) !== values[index])) {
          return null;
        }
        return parsed;
      };
      const arrSkinsA = parseSkinList(skins_a);
      const arrSkinsB = parseSkinList(skins_b);
      if (!auth_a || !auth_b || auth_a === auth_b ||
          !Number.isInteger(moedasOfertaA) || moedasOfertaA < 0 ||
          !Number.isInteger(moedasOfertaB) || moedasOfertaB < 0 ||
          !arrSkinsA || !arrSkinsB || arrSkinsA.length > 5 || arrSkinsB.length > 5) {
        return res.status(400).send("ERRO|Dados invalidos");
      }

      const rTrade = await fetch(`${SUPA_URL}/rest/v1/rpc/executar_trade`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          p_auth_a: auth_a,
          p_auth_b: auth_b,
          p_moedas_a: moedasOfertaA,
          p_moedas_b: moedasOfertaB,
          p_skins_a: arrSkinsA,
          p_skins_b: arrSkinsB
        })
      });
      const resTrade = await readJson(rTrade, "ERRO_SUPA_RPC_TRADE");
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      if (resTrade && resTrade.sucesso) {
        return res.status(200).send("OK|Troca concluida com sucesso!");
      }
      const erro = String(resTrade && resTrade.erro ? resTrade.erro : "Troca recusada").replace(/[|\r\n]/g, " ");
      return res.status(200).send(`ERRO|${erro}`);
    }

    if (acao === "lista_modelos") {
      const r = await fetch(`${SUPA_URL}/rest/v1/skins?select=modelo_caminho&ativo=eq.true`, { headers });
      const skins = await readJson(r, "ERRO_SUPA_MODELOS");
      return res.status(200).send(skins.map(s => s.modelo_caminho).filter(Boolean).join("\n"));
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
