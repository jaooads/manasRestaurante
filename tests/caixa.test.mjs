import assert from "node:assert/strict";
import { after, before, test } from "node:test";

process.env.MANAS_DATABASE_PATH = ":memory:";

let sequelize;
let Caixa;
let Cliente;
let ItemPedido;
let PagamentoPedido;
let Pedido;
let Produto;
let caixaController;
let historicoCaixaController;
let pedidoController;

function executar(controller, { params = {}, body = {} } = {}) {
    let status = 200;
    let dados;
    const response = {
        status(codigo) {
            status = codigo;
            return this;
        },
        json(payload) {
            dados = payload;
            return this;
        }
    };

    return Promise.resolve(controller({ params, body }, response))
        .then(() => ({ status, dados }));
}

before(async () => {
    ({ sequelize } = await import("../dist/database/database.js"));
    const database = await import("../dist/database/index.js");
    await database.connectDB();

    ({ Caixa } = await import("../dist/models/caixa.js"));
    ({ Cliente } = await import("../dist/models/cliente.js"));
    ({ ItemPedido } = await import("../dist/models/itemPedido.js"));
    ({ PagamentoPedido } = await import("../dist/models/pagamentoPedido.js"));
    ({ Pedido } = await import("../dist/models/pedido.js"));
    ({ Produto } = await import("../dist/models/produto.js"));
    caixaController = await import("../dist/controllers/caixaController.js");
    historicoCaixaController = await import("../dist/controllers/historioCaixaController.js");
    pedidoController = await import("../dist/controllers/pedidoController.js");
});

after(async () => {
    await sequelize.close();
});

test("o caixa não herda recebimentos antigos e contabiliza pagamentos parciais", async () => {
    const cliente = await Cliente.create({ nome: "Cliente teste" });
    const produto = await Produto.create({ nome: "Produto teste", preco: 100 });

    const primeiraAbertura = await executar(caixaController.abrirCaixa);
    assert.equal(primeiraAbertura.status, 201);
    const primeiroCaixaId = primeiraAbertura.dados.caixaId;

    const primeiroFechamento = await executar(caixaController.fecharCaixa);
    assert.equal(primeiroFechamento.status, 200);
    assert.equal(primeiroFechamento.dados.totalVendido, 0);

    // Simula o dado que disparava o bug na versão antiga: pagamento registrado
    // fora de qualquer caixa e capturado indevidamente na abertura seguinte.
    const pedidoAntigo = await Pedido.create({
        clienteId: cliente.id,
        caixaId: primeiroCaixaId,
        total: 75,
        status: "pago",
        formaPagamento: "dinheiro"
    });
    await ItemPedido.create({
        pedidoId: pedidoAntigo.id,
        produtoId: produto.id,
        descricao: produto.nome,
        quantidade: 1,
        precoUnitario: 75
    });
    const pagamentoOrfao = await PagamentoPedido.create({
        pedidoId: pedidoAntigo.id,
        caixaId: null,
        valor: 75,
        formaPagamento: "dinheiro"
    });

    const segundaAbertura = await executar(caixaController.abrirCaixa);
    assert.equal(segundaAbertura.status, 201);

    const caixaZerado = await executar(caixaController.caixaAtual);
    assert.equal(caixaZerado.status, 200);
    assert.equal(caixaZerado.dados.totalVendido, 0);
    assert.deepEqual(caixaZerado.dados.movimentacoes, []);

    const segundoFechamento = await executar(caixaController.fecharCaixa);
    assert.equal(segundoFechamento.status, 200);
    assert.equal(segundoFechamento.dados.totalVendido, 0);
    assert.equal((await pagamentoOrfao.reload()).caixaId, null);

    const pagamentoSemCaixa = await executar(pedidoController.registrarPagamento, {
        params: { id: pedidoAntigo.id },
        body: { formaPagamento: "pix", valor: 1, itens: [] }
    });
    assert.equal(pagamentoSemCaixa.status, 400);
    assert.match(pagamentoSemCaixa.dados.msg, /caixa fechado/i);

    const terceiraAbertura = await executar(caixaController.abrirCaixa);
    assert.equal(terceiraAbertura.status, 201);

    const criacaoPedido = await executar(pedidoController.criarPedido, {
        body: {
            clienteNome: "Cliente parcial",
            itens: [{
                produtoId: produto.id,
                descricao: produto.nome,
                quantidade: 1,
                precoUnitario: 100
            }]
        }
    });
    assert.equal(criacaoPedido.status, 201);
    assert.equal(criacaoPedido.dados.pedido.caixaId, terceiraAbertura.dados.caixaId);

    const pedidoParcialId = criacaoPedido.dados.pedido.id;
    const pagamentoParcial = await executar(pedidoController.registrarPagamento, {
        params: { id: pedidoParcialId },
        body: { formaPagamento: "pix", valor: 40, itens: [] }
    });
    assert.equal(pagamentoParcial.status, 200);
    assert.equal(pagamentoParcial.dados.quitado, false);

    const caixaComParcial = await executar(caixaController.caixaAtual);
    assert.equal(caixaComParcial.dados.totalVendido, 40);
    assert.equal(caixaComParcial.dados.totaisPorPagamento.pix, 40);
    assert.equal(caixaComParcial.dados.movimentacoes.length, 1);

    const terceiroFechamento = await executar(caixaController.fecharCaixa);
    assert.equal(terceiroFechamento.status, 200);
    assert.equal(terceiroFechamento.dados.totalVendido, 40);
    assert.equal((await Caixa.findByPk(terceiraAbertura.dados.caixaId)).totalVendido, 40);

    const pagamentoRegistrado = await PagamentoPedido.findOne({
        where: { pedidoId: pedidoParcialId }
    });
    assert.equal(pagamentoRegistrado.caixaId, terceiraAbertura.dados.caixaId);

    const edicaoAposFechamento = await executar(pedidoController.atualizarFormaPagamento, {
        params: { id: pedidoParcialId },
        body: { pagamentoId: pagamentoRegistrado.id, formaPagamento: "dinheiro" }
    });
    assert.equal(edicaoAposFechamento.status, 200);
    assert.equal((await pagamentoRegistrado.reload()).formaPagamento, "dinheiro");

    const historicoAtualizado = await executar(historicoCaixaController.historicoCaixa);
    const terceiroCaixaNoHistorico = historicoAtualizado.dados.find(
        caixa => caixa.caixaId === terceiraAbertura.dados.caixaId
    );
    assert.equal(terceiroCaixaNoHistorico.totalVendido, 40);
    assert.equal(terceiroCaixaNoHistorico.totaisPorPagamento.dinheiro, 40);
    assert.equal(terceiroCaixaNoHistorico.totaisPorPagamento.pix, 0);

    const itemAposPagamento = await executar(pedidoController.adicionarItem, {
        params: { id: pedidoParcialId },
        body: { produtoId: produto.id, quantidade: 1 }
    });
    assert.equal(itemAposPagamento.status, 400);
    assert.match(itemAposPagamento.dados.msg, /após registrar pagamento/i);
});
