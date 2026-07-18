import { Request, Response } from "express";
import { Op } from "sequelize";
import { Pedido } from "../models/pedido.js";
import { Cliente } from "../models/cliente.js";
import { ItemPedido } from "../models/itemPedido.js";
import { PagamentoPedido } from "../models/pagamentoPedido.js";

const formasValidas = ["dinheiro", "pix", "cartao", "nota"] as const;
const statusValidos = ["em_preparo", "concluido", "pago"] as const;
const centavos = (valor: unknown) => Math.round(Number(valor || 0) * 100);
const reais = (valor: number) => valor / 100;

function inicioDoDia(data: string) {
    const resultado = new Date(`${data}T00:00:00`);
    return Number.isNaN(resultado.getTime()) ? null : resultado;
}

function fimDoDia(data: string) {
    const resultado = new Date(`${data}T23:59:59.999`);
    return Number.isNaN(resultado.getTime()) ? null : resultado;
}

function chaveDia(data: Date | string) {
    const valor = new Date(data);
    const ano = valor.getFullYear();
    const mes = String(valor.getMonth() + 1).padStart(2, "0");
    const dia = String(valor.getDate()).padStart(2, "0");
    return `${ano}-${mes}-${dia}`;
}

function pagamentosDoPedido(pedido: Pedido) {
    if (pedido.pagamentos?.length) {
        return pedido.pagamentos.map(pagamento => ({
            id: pagamento.id,
            valor: centavos(pagamento.valor),
            forma: pagamento.formaPagamento,
            data: pagamento.data,
            descricao: pagamento.descricao
        }));
    }

    if (pedido.status === "pago" && pedido.formaPagamento) {
        return [{
            id: null,
            valor: centavos(pedido.total),
            forma: pedido.formaPagamento,
            data: pedido.data,
            descricao: "Pagamento integral"
        }];
    }

    return [];
}

export const obterFaturamento = async (req: Request, res: Response) => {
    try {
        const dataInicioTexto = String(req.query.dataInicio || "");
        const dataFimTexto = String(req.query.dataFim || "");
        const clienteFiltro = String(req.query.cliente || "").trim().toLocaleLowerCase("pt-BR");
        const produtoFiltro = String(req.query.produto || "").trim().toLocaleLowerCase("pt-BR");
        const formaFiltro = String(req.query.formaPagamento || "todos");
        const statusFiltro = String(req.query.status || "todos");

        if (formaFiltro !== "todos" && !formasValidas.includes(formaFiltro as any)) {
            return res.status(400).json({ msg: "Forma de pagamento inválida" });
        }
        if (statusFiltro !== "todos" && !statusValidos.includes(statusFiltro as any)) {
            return res.status(400).json({ msg: "Status inválido" });
        }

        const where: Record<string, any> = {};
        if (dataInicioTexto || dataFimTexto) {
            const inicio = dataInicioTexto ? inicioDoDia(dataInicioTexto) : new Date(0);
            const fim = dataFimTexto ? fimDoDia(dataFimTexto) : new Date(8640000000000000);
            if (!inicio || !fim || inicio > fim) {
                return res.status(400).json({ msg: "Período informado é inválido" });
            }
            where.data = { [Op.between]: [inicio, fim] };
        }
        if (statusFiltro !== "todos") where.status = statusFiltro;

        let pedidos = await Pedido.findAll({
            where,
            include: [
                { model: Cliente, attributes: ["nome"] },
                { model: ItemPedido, as: "itens" },
                { model: PagamentoPedido, as: "pagamentos" }
            ],
            order: [["data", "DESC"]]
        });

        if (clienteFiltro) {
            pedidos = pedidos.filter(pedido =>
                (pedido.Cliente?.nome || "").toLocaleLowerCase("pt-BR").includes(clienteFiltro)
            );
        }
        if (produtoFiltro) {
            pedidos = pedidos.filter(pedido => pedido.itens?.some(item =>
                String(item.produtoId) === produtoFiltro || item.descricao.toLocaleLowerCase("pt-BR").includes(produtoFiltro)
            ));
        }
        if (formaFiltro !== "todos") {
            pedidos = pedidos.filter(pedido => pagamentosDoPedido(pedido).some(pagamento => pagamento.forma === formaFiltro));
        }

        let valorPedidos = 0;
        let totalRecebido = 0;
        let totalEmAberto = 0;
        let quantidadeItens = 0;
        const porForma: Record<string, { valor: number; transacoes: number }> = {};
        const porDia: Record<string, { valorPedidos: number; recebido: number; emAberto: number; pedidos: number }> = {};
        const porProduto: Record<string, { produtoId: number; quantidade: number; valor: number; pedidos: Set<number> }> = {};
        const porCliente: Record<string, { pedidos: number; valorPedidos: number; recebido: number }> = {};
        const porStatus: Record<string, { pedidos: number; valor: number }> = {};

        const detalhes = pedidos.map(pedido => {
            const totalPedido = centavos(pedido.total);
            const pagamentos = pagamentosDoPedido(pedido);
            const recebidoPedido = pagamentos.reduce((soma, pagamento) => soma + pagamento.valor, 0);
            const saldoPedido = Math.max(0, totalPedido - recebidoPedido);
            const pagamentosConsiderados = formaFiltro === "todos"
                ? pagamentos
                : pagamentos.filter(pagamento => pagamento.forma === formaFiltro);
            const recebidoConsiderado = pagamentosConsiderados.reduce((soma, pagamento) => soma + pagamento.valor, 0);
            const dia = chaveDia(pedido.data);
            const cliente = pedido.Cliente?.nome || "Sem cliente";

            valorPedidos += totalPedido;
            totalRecebido += recebidoConsiderado;
            totalEmAberto += saldoPedido;
            quantidadeItens += (pedido.itens || []).reduce((soma, item) => soma + item.quantidade, 0);

            if (!porDia[dia]) porDia[dia] = { valorPedidos: 0, recebido: 0, emAberto: 0, pedidos: 0 };
            porDia[dia].valorPedidos += totalPedido;
            porDia[dia].recebido += recebidoConsiderado;
            porDia[dia].emAberto += saldoPedido;
            porDia[dia].pedidos += 1;

            pagamentosConsiderados.forEach(pagamento => {
                if (!porForma[pagamento.forma]) porForma[pagamento.forma] = { valor: 0, transacoes: 0 };
                porForma[pagamento.forma].valor += pagamento.valor;
                porForma[pagamento.forma].transacoes += 1;
            });

            (pedido.itens || []).forEach(item => {
                const chave = `${item.produtoId}:${item.descricao}`;
                if (!porProduto[chave]) {
                    porProduto[chave] = { produtoId: item.produtoId, quantidade: 0, valor: 0, pedidos: new Set() };
                }
                porProduto[chave].quantidade += item.quantidade;
                porProduto[chave].valor += centavos(item.precoUnitario * item.quantidade);
                porProduto[chave].pedidos.add(pedido.id);
            });

            if (!porCliente[cliente]) porCliente[cliente] = { pedidos: 0, valorPedidos: 0, recebido: 0 };
            porCliente[cliente].pedidos += 1;
            porCliente[cliente].valorPedidos += totalPedido;
            porCliente[cliente].recebido += recebidoConsiderado;

            if (!porStatus[pedido.status]) porStatus[pedido.status] = { pedidos: 0, valor: 0 };
            porStatus[pedido.status].pedidos += 1;
            porStatus[pedido.status].valor += totalPedido;

            return {
                id: pedido.id,
                data: pedido.data,
                cliente,
                status: pedido.status,
                total: reais(totalPedido),
                recebido: reais(recebidoPedido),
                recebidoFiltrado: reais(recebidoConsiderado),
                saldo: reais(saldoPedido),
                formasPagamento: [...new Set(pagamentos.map(pagamento => pagamento.forma))],
                itens: (pedido.itens || []).map(item => ({
                    id: item.id,
                    produtoId: item.produtoId,
                    descricao: item.descricao,
                    quantidade: item.quantidade,
                    precoUnitario: Number(item.precoUnitario),
                    total: reais(centavos(item.precoUnitario * item.quantidade))
                })),
                pagamentos: pagamentos.map(pagamento => ({
                    id: pagamento.id,
                    data: pagamento.data,
                    formaPagamento: pagamento.forma,
                    valor: reais(pagamento.valor),
                    descricao: pagamento.descricao
                }))
            };
        });

        const quantidadePedidos = pedidos.length;
        return res.json({
            filtros: {
                dataInicio: dataInicioTexto || null,
                dataFim: dataFimTexto || null,
                cliente: String(req.query.cliente || ""),
                produto: String(req.query.produto || ""),
                formaPagamento: formaFiltro,
                status: statusFiltro
            },
            resumo: {
                valorPedidos: reais(valorPedidos),
                recebido: reais(totalRecebido),
                emAberto: reais(totalEmAberto),
                pedidos: quantidadePedidos,
                itens: quantidadeItens,
                ticketMedio: quantidadePedidos ? reais(Math.round(valorPedidos / quantidadePedidos)) : 0,
                percentualRecebido: valorPedidos ? Number(((totalRecebido / valorPedidos) * 100).toFixed(1)) : 0
            },
            porFormaPagamento: Object.entries(porForma)
                .map(([formaPagamento, dados]) => ({
                    formaPagamento,
                    valor: reais(dados.valor),
                    transacoes: dados.transacoes,
                    percentual: totalRecebido ? Number(((dados.valor / totalRecebido) * 100).toFixed(1)) : 0
                }))
                .sort((a, b) => b.valor - a.valor),
            porDia: Object.entries(porDia)
                .map(([data, dados]) => ({
                    data,
                    valorPedidos: reais(dados.valorPedidos),
                    recebido: reais(dados.recebido),
                    emAberto: reais(dados.emAberto),
                    pedidos: dados.pedidos
                }))
                .sort((a, b) => a.data.localeCompare(b.data)),
            produtos: Object.entries(porProduto)
                .map(([chave, dados]) => ({
                    produtoId: dados.produtoId,
                    descricao: chave.slice(chave.indexOf(":") + 1),
                    quantidade: dados.quantidade,
                    valor: reais(dados.valor),
                    pedidos: dados.pedidos.size
                }))
                .sort((a, b) => b.valor - a.valor),
            clientes: Object.entries(porCliente)
                .map(([cliente, dados]) => ({
                    cliente,
                    pedidos: dados.pedidos,
                    valorPedidos: reais(dados.valorPedidos),
                    recebido: reais(dados.recebido)
                }))
                .sort((a, b) => b.valorPedidos - a.valorPedidos),
            porStatus: Object.entries(porStatus).map(([status, dados]) => ({
                status,
                pedidos: dados.pedidos,
                valor: reais(dados.valor)
            })),
            pedidos: detalhes
        });
    } catch (error) {
        console.error("Erro ao carregar faturamento:", error);
        return res.status(500).json({ msg: "Erro ao carregar faturamento" });
    }
};
