import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { inflateSync } from "node:zlib";
import express from "express";

process.env.MANAS_DATABASE_PATH = ":memory:";

let sequelize;
let servidor;
let base;
let cliente;
let outroCliente;
let pedidoParcial;
let Pedido;
let PagamentoPedido;
let gerarFaturamentoPdf;

before(async () => {
    ({ sequelize } = await import("../dist/database/database.js"));
    const { connectDB } = await import("../dist/database/index.js");
    await connectDB();
    const { Cliente } = await import("../dist/models/cliente.js");
    const { ItemPedido } = await import("../dist/models/itemPedido.js");
    const { Produto } = await import("../dist/models/produto.js");
    ({ Pedido } = await import("../dist/models/pedido.js"));
    ({ PagamentoPedido } = await import("../dist/models/pagamentoPedido.js"));
    ({ gerarFaturamentoPdf } = await import("../dist/services/faturamentoPdf.js"));

    cliente = await Cliente.create({ nome: "Brustruque" });
    outroCliente = await Cliente.create({ nome: cliente.nome });
    const produto = await Produto.create({ nome: "Almoço atual", preco: 50 });

    async function registrar(data, precos, opcoes = {}) {
        const pedido = await Pedido.create({
            clienteId: cliente.id, data: new Date(data), total: 8, formaPagamento: null, ...opcoes
        });
        await ItemPedido.bulkCreate(precos.map(precoUnitario => ({
            pedidoId: pedido.id, produtoId: produto.id, descricao: "Almoço histórico", precoUnitario, quantidade: 1
        })));
        return pedido;
    }

    await registrar("2026-12-01T02:59:59.999Z", [8]);
    pedidoParcial = await registrar("2026-12-01T03:00:00.000Z", [0.1, 0.2], { total: 0.25, status: "concluido" });
    await registrar("2026-12-01T16:00:00Z", [0.1], { total: 0.1 });
    await registrar("2026-12-03T02:59:59.999Z", [0.3], { total: 0.3, status: "pago", formaPagamento: "nota" });
    await registrar("2026-12-03T03:00:00.000Z", [8]);
    await registrar("2026-12-02T13:00:00Z", [8], { clienteId: outroCliente.id });
    const cancelado = await registrar("2026-12-02T13:00:00Z", []);
    await sequelize.query("UPDATE pedidos SET status = 'cancelado' WHERE id = ?", { replacements: [cancelado.id] });
    const excluido = await registrar("2026-12-02T13:00:00Z", []);
    await excluido.destroy();
    await registrar("2018-11-04T02:59:59.999Z", [8]);
    await registrar("2018-11-04T03:00:00.000Z", [8]);
    for (const valor of [0.05, 0.1]) {
        await PagamentoPedido.create({ pedidoId: pedidoParcial.id, valor, formaPagamento: "pix" });
    }

    const { default: rotas } = await import("../dist/route.js");
    const app = express().use("/api", rotas);
    servidor = app.listen(0, "127.0.0.1");
    await once(servidor, "listening");
    base = `http://127.0.0.1:${servidor.address().port}/api/caixa/faturamento/clientes`;
});

after(async () => {
    if (servidor) await new Promise(resolve => servidor.close(resolve));
    await sequelize?.close();
});

function consultar(inicio, fim, id = cliente.id, sufixo = "") {
    return fetch(`${base}/${id}${sufixo}?dataInicio=${inicio}&dataFim=${fim}`);
}

function conteudoPdf(bytes) {
    const pdf = bytes.toString("latin1");
    return [...pdf.matchAll(/\/Length (\d+)[^>]*>>\nstream\n/g)].flatMap(cabecalho => {
        const inicio = cabecalho.index + cabecalho[0].length;
        const dados = inflateSync(bytes.subarray(inicio, inicio + Number(cabecalho[1]))).toString("latin1");
        return [...dados.matchAll(/\[(.*?)\] TJ/g)].map(([, linha]) =>
            [...linha.matchAll(/<([\da-f]+)>/gi)].map(([, hex]) => Buffer.from(hex, "hex").toString("latin1")).join("")
        );
    });
}

test("consulta por ID, usa preços históricos, concilia ajustes e pagamentos sem duplicar registros", async () => {
    const clientes = await (await fetch(base)).json();
    assert.deepEqual(clientes.map(({ id, nome }) => [id, nome]), [[cliente.id, cliente.nome], [outroCliente.id, outroCliente.nome]]);

    const resposta = await consultar("2026-12-01", "2026-12-02");
    assert.equal(resposta.status, 200);
    const dados = await resposta.json();
    assert.deepEqual(dados.resumo, { pedidos: 3, itens: 4, total: 65, recebido: 45, emAberto: 20 });
    assert.deepEqual(dados.pedidos.map(pedido => pedido.status), ["concluido", "em_preparo", "pago"]);
    assert.deepEqual(dados.linhas.map(linha => [linha.data, linha.quantidade, linha.unitario, linha.total]), [
        ["2026-12-01", 2, 10, 20],
        ["2026-12-01", 1, 20, 20],
        ["2026-12-01", null, null, -5],
        ["2026-12-02", 1, 30, 30]
    ]);
    const isolado = await (await consultar("2026-12-01", "2026-12-02", outroCliente.id)).json();
    assert.equal(isolado.resumo.total, 800);
    assert.deepEqual(await (await consultar("2026-12-01", "2026-12-02")).json(), dados);
    assert.equal((await pedidoParcial.reload()).status, "concluido");
    assert.equal(await PagamentoPedido.count({ where: { pedidoId: pedidoParcial.id } }), 2);
    assert.equal(await Pedido.count(), 9);
});

test("valida períodos, fronteiras do dia em São Paulo e períodos sem movimentação", async () => {
    const diaUnico = await (await consultar("2026-12-02", "2026-12-02")).json();
    assert.equal(diaUnico.resumo.total, 30);
    const horarioVerao = await (await consultar("2018-11-04", "2018-11-04")).json();
    assert.equal(horarioVerao.resumo.pedidos, 1);
    assert.equal(horarioVerao.linhas[0].data, "2018-11-04");
    const vazio = await (await consultar("2026-11-01", "2026-11-29")).json();
    assert.deepEqual(vazio.resumo, { pedidos: 0, itens: 0, total: 0, recebido: 0, emAberto: 0 });
    assert.deepEqual(vazio.linhas, []);
    assert.equal((await consultar("2026-12-03", "2026-12-01")).status, 400);
    assert.equal((await consultar("2026-02-30", "2026-03-10")).status, 400);
    assert.equal((await consultar("", "2026-12-02")).status, 400);
    assert.equal((await consultar("2026-12-01", "2026-12-02", "1x")).status, 400);
    assert.equal((await consultar("2026-12-01", "2026-12-02", 999)).status, 404);
});

test("PDF usa o mesmo total da consulta e repete o cabeçalho em várias páginas", async () => {
    const dados = await (await consultar("2026-12-01", "2026-12-02")).json();
    const resposta = await consultar("2026-12-01", "2026-12-02", cliente.id, "/pdf");
    assert.equal(resposta.status, 200);
    assert.equal(resposta.headers.get("content-type"), "application/pdf");
    assert.equal(resposta.headers.get("content-disposition"), 'inline; filename="faturamento-brustruque-2026-12-01-a-2026-12-02.pdf"');
    const total = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(dados.resumo.total / 100);
    assert.ok(conteudoPdf(Buffer.from(await resposta.arrayBuffer())).includes(total));
    const download = await fetch(`${base}/${cliente.id}/pdf?dataInicio=2026-12-01&dataFim=2026-12-02&download=1`);
    assert.match(download.headers.get("content-disposition"), /^attachment;/);
    await download.arrayBuffer();

    const descricaoLonga = "Descrição extensa para verificar quebra de linha. ".repeat(5).trim();
    const variasLinhas = Array.from({ length: 100 }, () => ({ ...dados.linhas[0], descricao: descricaoLonga }));
    const pdf = await gerarFaturamentoPdf({ ...dados, linhas: variasLinhas });
    const paginas = (pdf.toString("latin1").match(/\/Type \/Page\b/g) || []).length;
    const texto = conteudoPdf(pdf);
    assert.ok(paginas >= 3);
    assert.equal(texto.filter(linha => linha === "Descrição").length, paginas);
    assert.equal(texto.filter(linha => linha === "Total faturado").length, 1);
    assert.equal(texto.filter(linha => linha === "Demonstrativo de faturamento • Não comprova pagamento".replace("•", "\x95")).length, paginas);
    assert.ok(texto.includes(`${paginas} / ${paginas}`));

    const linhaLonga = { ...dados.linhas[0], descricao: ("palavra ".repeat(600) + "Fim da descrição") };
    const relatorioLongo = { ...dados, linhas: [linhaLonga] };
    const primeiraEmissao = await gerarFaturamentoPdf(relatorioLongo, { emissao: new Date("2026-12-05T10:00:00Z") });
    const segundaEmissao = await gerarFaturamentoPdf(relatorioLongo, { emissao: new Date("2026-12-05T19:00:00Z") });
    assert.deepEqual(primeiraEmissao, segundaEmissao);
    const textoLongo = conteudoPdf(primeiraEmissao).join(" ");
    assert.equal((textoLongo.match(/\bpalavra\b/g) || []).length, 600);
    assert.ok(textoLongo.includes("Fim da descrição"));
});
