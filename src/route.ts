import { Router } from "express";
import * as PedidoController from "./controllers/pedidoController.js";
import * as CaixaController from "./controllers/caixaController.js";
import * as ProdutoController from "./controllers/produtoController.js";
import * as historicoCaixaController from "./controllers/historioCaixaController.js";
import * as relatorioController from "./controllers/relatorioController.js";
import * as faturamentoController from "./controllers/faturamentoController.js";
import * as faturamentoCliente from "./controllers/faturamentoClienteController.js";
const router = Router();

// --------- PEDIDOS ---------
router.post("/pedido", PedidoController.criarPedido);
router.get("/pedidos", PedidoController.listarPedidos);
router.patch("/pedido/:pedidoId/status", PedidoController.atualizarStatusPedido);
router.patch("/pedido/:id/pagamento", PedidoController.registrarPagamento);
router.patch("/pedido/:id/forma-pagamento", PedidoController.atualizarFormaPagamento);
router.post("/pedidos/:id/adicionarItens", PedidoController.adicionarItem);
router.get("/pedidos/:id", PedidoController.buscarPedidoPorId);
router.delete("/pedidos/:pedidoId/removerItem/:itemId", PedidoController.removerItem);


// --------- CAIXA ---------
router.post("/caixa/abrir", CaixaController.abrirCaixa);
router.post("/caixa/fechar", CaixaController.fecharCaixa);
router.get("/caixa/atual", CaixaController.caixaAtual);
router.get("/caixas", CaixaController.listarCaixas);
router.get("/caixaVendas", CaixaController.caixaVendas);

// --------- PRODUTO ---------
router.post("/produto", ProdutoController.criarProduto);
router.get("/produtos", ProdutoController.listarProdutos);
router.post("/editarProduto" , ProdutoController.editarProduto);

// --------- HISTORICO CAIXA ---------
router.get("/caixa/historico", historicoCaixaController.historicoCaixa);

// --------- RELATORIO ---------

router.post("/relatorios/gerar", relatorioController.gerarRelatorio);
router.get("/relatorios", relatorioController.listarRelatorios);

// --------- FATURAMENTO ---------
router.get("/faturamento", faturamentoController.obterFaturamento);
router.get("/caixa/faturamento/clientes", faturamentoCliente.listarClientes);
router.get("/caixa/faturamento/clientes/:clienteId", faturamentoCliente.consultar);
router.get("/caixa/faturamento/clientes/:clienteId/pdf", faturamentoCliente.exportarPdf);


export default router;
